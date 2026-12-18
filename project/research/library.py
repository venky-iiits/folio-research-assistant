import hashlib
import html
import os
import re
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from threading import Lock

import httpx
import pymupdf
from fastapi import HTTPException
from document_chunker import DocumentChunker

ROOT = Path(
    os.getenv("RESEARCH_DATA", Path(__file__).resolve().parents[2] / ".research-data")
)
ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
LIMIT = 25 * 1024 * 1024
SAMPLES = ["1706.03762", "1810.04805", "2005.11401", "2106.09685", "2005.14165"]
pdf_lock = Lock()


@contextmanager
def db():
    conn = sqlite3.connect(ROOT / "library.sqlite", timeout=30)
    conn.row_factory = sqlite3.Row
    try:
        with conn:
            yield conn
    finally:
        conn.close()


with db() as c:
    c.executescript("""
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE, secret TEXT,
      name TEXT, level TEXT DEFAULT 'Intermediate', interests TEXT DEFAULT '', goal TEXT DEFAULT '');
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, uid INTEGER, expiry INTEGER);
    CREATE TABLE IF NOT EXISTS papers(id INTEGER PRIMARY KEY AUTOINCREMENT, uid INTEGER, title TEXT,
      authors TEXT, year TEXT, url TEXT, starred INTEGER DEFAULT 0, notes TEXT DEFAULT '',
      digest TEXT, pages INTEGER, pdf BLOB, added TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(uid,digest));
    CREATE VIRTUAL TABLE IF NOT EXISTS chunks USING fts5(pid UNINDEXED, page UNINDEXED,
      parent UNINDEXED, body, tokenize='porter unicode61');
    CREATE TABLE IF NOT EXISTS chats(id INTEGER PRIMARY KEY, uid INTEGER, scope TEXT, question TEXT,
      result TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
    INSERT OR IGNORE INTO users(id,name) VALUES(1,'Guest');
    """)


def require(ok, message, status=400):
    if not ok:
        raise HTTPException(status, message)


def papers(uid):
    with db() as c:
        return [
            dict(row)
            for row in c.execute(
                """SELECT id,title,authors,year,url,starred,notes,pages,added
          FROM papers WHERE uid=? ORDER BY id DESC""",
                (uid,),
            )
        ]


def parse_pdf(data):
    require(0 < len(data) <= LIMIT, "Choose a PDF up to 25 MB.")
    try:
        with pdf_lock, pymupdf.open(stream=data, filetype="pdf") as doc:
            require(doc.is_pdf and not doc.needs_pass, "Use an unlocked PDF.")
            require(0 < len(doc) <= 250, "Select a paper with at most 250 pages.")
            meta = doc.metadata
            pages = []
            size = 0
            for page in doc:
                text = page.get_text(sort=True).strip()
                size += len(text)
                require(
                    size <= 1500000,
                    "This paper has too much text. Split it into sections.",
                )
                pages.append(text)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(400, "Unable to read this PDF.")
    require(any(pages), "No selectable text found. Run OCR on your scanned PDF first.")
    return pages, meta


def add(uid, data, filename, title="", authors="", year="", url=""):
    digest = hashlib.sha256(data).hexdigest()
    with db() as c:
        existing = c.execute(
            "SELECT id FROM papers WHERE uid=? AND digest=?", (uid, digest)
        ).fetchone()
        if existing:
            return existing[0]
    pages, meta = parse_pdf(data)
    title = title or meta.get("title") or Path(filename).stem
    authors = authors or meta.get("author") or ""
    year = (
        year
        or (re.findall(r"(?:19|20)\d\d", meta.get("creationDate") or "") or [""])[0]
    )
    splitter = DocumentChunker()
    rows = []
    for n, page in enumerate(pages, 1):
        parents, children = splitter.create_chunks_text(page, Path(f"{n}.md"), filename)
        lookup = {key: doc.page_content for key, doc in parents}
        rows.extend(
            (n, lookup[ch.metadata["parent_id"]], ch.page_content) for ch in children
        )
    require(rows, "No readable passages in this PDF.")
    with db() as c:
        cur = c.execute(
            """INSERT OR IGNORE INTO papers(uid,title,authors,year,url,digest,pages,pdf)
                     VALUES(?,?,?,?,?,?,?,?)""",
            (uid, title[:500], authors[:4000], year, url, digest, len(pages), data),
        )
        if not cur.rowcount:
            return c.execute(
                "SELECT id FROM papers WHERE uid=? AND digest=?", (uid, digest)
            ).fetchone()[0]
        pid = cur.lastrowid
        c.executemany("INSERT INTO chunks VALUES(?,?,?,?)", ((pid, *r) for r in rows))
    return pid


def arxiv(uid, ref):
    require(
        re.fullmatch(r"\d{4}\.\d{4,5}(v\d+)?", ref),
        "Enter a numeric arXiv ID, e.g. 1706.03762.",
    )
    url = "https://arxiv.org/abs/" + ref
    with httpx.Client(timeout=35, follow_redirects=True) as client:
        res = client.get(url)
        res.raise_for_status()

        def tags(key):
            return [
                html.unescape(x)
                for x in re.findall(
                    f'name="citation_{key}" content="([^"]+)"', res.text
                )
            ]

        authors = ", ".join(" ".join(reversed(a.split(", "))) for a in tags("author"))
        data = bytearray()
        with client.stream("GET", "https://arxiv.org/pdf/" + ref) as pdf:
            pdf.raise_for_status()
            for block in pdf.iter_bytes():
                data.extend(block)
                require(len(data) <= LIMIT, "PDF exceeds 25 MB.")
    return add(
        uid,
        bytes(data),
        ref + ".pdf",
        (tags("title") or [""])[0],
        authors,
        "20" + ref[:2],
        url,
    )
