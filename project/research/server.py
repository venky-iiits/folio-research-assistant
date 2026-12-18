import hashlib
import json
import re
import secrets
import time
from pathlib import Path
from urllib.parse import urlparse

import httpx
from fastapi import FastAPI, HTTPException, Request, Response, UploadFile
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

import config
from . import library as lib
from .library import db, require
from .assistant import workflow, TASKS

app = FastAPI()
app.add_middleware(
    TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"]
)


@app.middleware("http")
async def local_only(request: Request, call_next):
    origin = request.headers.get("origin")
    if origin and urlparse(origin).netloc != request.headers.get("host"):
        return JSONResponse({"detail": "Invalid origin"}, 403)
    res = await call_next(request)
    res.headers["X-Content-Type-Options"] = "nosniff"
    res.headers["Cache-Control"] = "no-store"
    res.headers["X-Frame-Options"] = "SAMEORIGIN"
    return res


@app.exception_handler(httpx.HTTPError)
async def network_error(request, exc):
    return JSONResponse(
        {"detail": "Could not reach the paper provider. Check the ID or upload a PDF."},
        502,
    )


def user(req):
    token = req.cookies.get("research")
    with db() as c:
        uid = 1
        if token:
            row = c.execute(
                "SELECT uid FROM sessions WHERE token=? AND expiry>?",
                (token, time.time()),
            ).fetchone()
            require(row, "Session expired. Sign in again.", 401)
            uid = row[0]
        return dict(
            c.execute(
                "SELECT id,email,name,level,interests,goal FROM users WHERE id=?",
                (uid,),
            ).fetchone()
        )


@app.post("/api/account/{action}")
def account(action: str, data: dict, res: Response, req: Request):
    if action == "logout":
        with db() as c:
            c.execute(
                "DELETE FROM sessions WHERE token=?", (req.cookies.get("research"),)
            )
        res.delete_cookie("research")
        return {}
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    require(
        re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) and 8 <= len(password) <= 256,
        "Enter an email and a password of 8–256 characters.",
    )
    with db() as c:
        row = c.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        salt = row["secret"][:32] if row else secrets.token_hex(16)
        secret = (
            salt
            + hashlib.pbkdf2_hmac(
                "sha256", password.encode(), bytes.fromhex(salt), 600000
            ).hex()
        )
        if action == "register":
            require(not row, "Email already registered.")
            uid = c.execute(
                "INSERT INTO users(email,secret,name) VALUES(?,?,?)",
                (email, secret, email.split("@")[0][:50]),
            ).lastrowid
        else:
            require(
                row and secrets.compare_digest(secret, row["secret"]),
                "Invalid email or password.",
                401,
            )
            uid = row["id"]
        token = secrets.token_urlsafe(32)
        c.execute(
            "INSERT INTO sessions VALUES(?,?,?)",
            (token, uid, int(time.time()) + 604800),
        )
        res.set_cookie(
            "research", token, httponly=True, samesite="strict", max_age=604800
        )
    return {}


@app.get("/api/state")
def state(req: Request):
    profile = user(req)
    return dict(
        profile=profile, papers=lib.papers(profile["id"]), model=config.LLM_MODEL
    )


@app.post("/api/profile")
def profile(req: Request, data: dict):
    uid = user(req)["id"]
    require(
        data["level"] in ("Beginner", "Intermediate", "Advanced")
        and data["name"].strip(),
        "Check your name and level.",
    )
    with db() as c:
        c.execute(
            "UPDATE users SET name=?,level=?,interests=?,goal=? WHERE id=?",
            (
                data["name"][:60],
                data["level"],
                data["interests"][:300],
                data["goal"][:500],
                uid,
            ),
        )
    return {}


@app.post("/api/upload")
def upload(req: Request, file: UploadFile):
    return {
        "id": lib.add(
            user(req)["id"], file.file.read(lib.LIMIT + 1), file.filename or "paper.pdf"
        )
    }


@app.post("/api/arxiv")
def import_paper(req: Request, data: dict):
    return {"id": lib.arxiv(user(req)["id"], str(data.get("ref", "")).strip())}


@app.get("/api/discover")
def discover(req: Request, q: str):
    user(req)
    require(1 <= len(q) <= 220, "Enter a research topic.")
    r = httpx.get(
        "https://api.openalex.org/works",
        params={
            "search": q,
            "per_page": 12,
            "select": "title,doi,publication_year,authorships,open_access,id",
        },
        timeout=15,
    )
    r.raise_for_status()
    return [
        dict(
            title=w["title"],
            authors=", ".join(
                a["author"]["display_name"] for a in w["authorships"][:3]
            ),
            year=w["publication_year"],
            url=w["doi"] or w["id"],
            pdf=w["open_access"]["oa_url"],
        )
        for w in r.json()["results"]
        if w.get("title")
    ]


@app.get("/api/paper/{pid}")
def pdf(req: Request, pid: int):
    uid = user(req)["id"]
    with db() as c:
        row = c.execute(
            "SELECT pdf FROM papers WHERE id=? AND uid=?", (pid, uid)
        ).fetchone()
    require(row, "Paper not found.", 404)
    return Response(
        bytes(row[0]),
        media_type="application/pdf",
        headers={"Content-Disposition": "inline; filename=paper.pdf"},
    )


@app.post("/api/paper/{pid}")
def edit(req: Request, pid: int, data: dict):
    uid = user(req)["id"]
    with db() as c:
        if data.get("delete"):
            if c.execute(
                "DELETE FROM papers WHERE id=? AND uid=?", (pid, uid)
            ).rowcount:
                c.execute("DELETE FROM chunks WHERE pid=?", (pid,))
                c.execute(
                    "DELETE FROM chats WHERE uid=? AND instr(','||scope||',',?)>0",
                    (uid, f",{pid},"),
                )
        else:
            for k in ("title", "authors", "year", "notes", "starred"):
                if k in data:
                    require(
                        isinstance(data[k], (str, int)) and len(str(data[k])) <= 30000,
                        "Invalid paper details.",
                    )
                    c.execute(
                        f"UPDATE papers SET {k}=? WHERE uid=? AND id=?",
                        (data[k], uid, pid),
                    )
    return {}


def selection(uid, ids):
    require(isinstance(ids, list) and 1 <= len(ids) <= 5, "Choose one to five papers.")
    chosen = [p for p in lib.papers(uid) if p["id"] in ids]
    require(len(chosen) == len(ids), "Paper unavailable.", 404)
    return chosen, ",".join(str(p["id"]) for p in chosen)


def history(uid, scope):
    with db() as c:
        rows = c.execute(
            "SELECT question,result FROM chats WHERE uid=? AND scope=? ORDER BY id DESC LIMIT 20",
            (uid, scope),
        ).fetchall()
        return [dict(question=r[0], **json.loads(r[1])) for r in rows[::-1]]


@app.post("/api/history")
def messages(req: Request, data: dict):
    uid = user(req)["id"]
    _, scope = selection(uid, data.get("ids"))
    if data.get("clear"):
        with db() as c:
            c.execute("DELETE FROM chats WHERE uid=? AND scope=?", (uid, scope))
    return history(uid, scope)


@app.post("/api/ask")
def ask(req: Request, data: dict):
    profile = user(req)
    uid = profile["id"]
    chosen, scope = selection(uid, data.get("ids"))
    task = data.get("task", "chat")
    question = str(data.get("question", "")).strip()
    require(task in TASKS and 0 < len(question) <= 2500, "Check your question.")
    require(
        task != "compare" or len(chosen) > 1, "Select at least two papers to compare."
    )
    prior = [
        dict(question=r["question"], answer=r["answer"][:1000])
        for r in history(uid, scope)[-2:]
        if r["mode"] == "ai"
    ]
    result = workflow.invoke(
        dict(papers=chosen, profile=profile, task=task, question=question, prior=prior)
    )
    output = {k: result[k] for k in ("answer", "sources", "mode", "notice")}
    with db() as c:
        c.execute(
            "INSERT INTO chats(uid,scope,question,result) VALUES(?,?,?,?)",
            (uid, scope, question, json.dumps(output)),
        )
    return dict(question=question, **output)


app.mount("/", StaticFiles(directory=Path(__file__).with_name("web"), html=True))
