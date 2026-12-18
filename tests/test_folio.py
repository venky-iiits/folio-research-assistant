"""Offline checks. Never use the running app's database or a live API key."""

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import pymupdf
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "project"))
storage = tempfile.TemporaryDirectory()
with patch.dict(os.environ, {"RESEARCH_DATA": storage.name}):
    from research.server import app
    from research import assistant


class FolioTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.login = {
            "email": self._testMethodName + "@example.org",
            "password": "personal-library",
        }
        self.assertEqual(
            self.client.post("/api/account/register", json=self.login).status_code, 200
        )
        with pymupdf.open() as doc:
            for text in [
                "A study about attention.",
                "The unique dataset includes fifty examples.",
            ]:
                doc.new_page().insert_text((72, 72), text)
            self.pdf = doc.tobytes()
        self.pid = self.upload()

    def upload(self):
        return self.client.post(
            "/api/upload", files={"file": ("study.pdf", self.pdf)}
        ).json()["id"]

    def test_isolation(self):
        self.assertEqual(self.pid, self.upload())
        self.assertEqual(len(self.client.get("/api/state").json()["papers"]), 1)
        path = f"/api/paper/{self.pid}"
        other = TestClient(app)
        self.assertEqual(other.get(path).status_code, 404)
        self.assertEqual(
            other.post(
                "/api/ask", json={"ids": [self.pid], "question": "dataset"}
            ).status_code,
            404,
        )
        other.post(path, json={"delete": True})
        self.assertEqual(self.client.get(path).content, self.pdf)
        self.client.post("/api/account/logout", json={})
        self.assertEqual(self.client.get(path).status_code, 404)
        self.client.post("/api/account/login", json=self.login)
        self.assertEqual(self.client.get(path).content, self.pdf)

    def test_profile_and_sources(self):
        profile = dict(
            name="Reader",
            level="Beginner",
            interests="linguistics",
            goal="understand training",
        )
        self.client.post("/api/profile", json=profile).raise_for_status()
        payload = {"ids": [self.pid], "question": "dataset"}
        with (
            patch.dict(os.environ, {"GOOGLE_API_KEY": "test-only"}),
            patch.object(assistant, "create_chat_model") as factory,
        ):
            factory.return_value.invoke.return_value.text = "Fifty [1]"
            r = self.client.post("/api/ask", json=payload).json()
            self.assertEqual(r["sources"][0]["page"], 2)
            self.assertEqual(r["mode"], "ai")
            prompt = str(factory.return_value.invoke.call_args)
            self.assertIn("linguistics", prompt)
            self.assertIn("everyday language", prompt)
            factory.return_value.invoke.return_value.text = "Invented [9]"
            self.assertEqual(
                self.client.post("/api/ask", json=payload).json()["mode"], "local"
            )
        self.assertEqual(len(self.client.post("/api/history", json=payload).json()), 2)
        self.client.post(f"/api/paper/{self.pid}", json={"delete": True})
        self.assertEqual(self.client.get("/api/state").json()["papers"], [])

    def test_invalid_upload_and_scope(self):
        self.assertEqual(
            self.client.post(
                "/api/upload", files={"file": ("bad.pdf", b"hello")}
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                "/api/ask",
                json={"ids": [self.pid], "task": "compare", "question": "compare"},
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                "/api/upload", headers={"Origin": "https://example.com"}
            ).status_code,
            403,
        )
