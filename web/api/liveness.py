"""
Vercel Python Serverless Function — POST /api/liveness

Gate 6 only: for each given company name, detect its real ATS platform
(Greenhouse/Lever/Ashby, via engine/ats/detect_ats.py's real name-guess-then-
verify logic) and query its real, live job board. Separate from /api/triage
because this makes real network calls per company and can be slow; it is
opt-in client-side, called only once the user asks for a live check.

ATS slug detection is real engine logic (a documented, imperfect name-guess
heuristic -- see engine/ats/scrapers/ashby/scraper.py's own docstring for its
measured hit rate) and is never reimplemented in the frontend: this endpoint
is the only place Gate 6 runs, on the server, importing the same functions
the CLI's --check-liveness uses.
"""
from __future__ import annotations

import json
import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "engine"))
sys.path.insert(0, str(REPO_ROOT / "engine" / "ats"))

from opt_sponsorship_triage import run_liveness_gate  # noqa: E402

MAX_COMPANIES_PER_REQUEST = 80


class RequestError(ValueError):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def handle_liveness_request(body: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(body, dict):
        raise RequestError(400, "Request body must be a JSON object.")

    company_names = body.get("company_names")
    if not isinstance(company_names, list) or not all(isinstance(c, str) for c in company_names):
        raise RequestError(400, "'company_names' must be a list of strings.")
    company_names = [c.strip() for c in company_names if c and c.strip()]
    if not company_names:
        raise RequestError(400, "'company_names' must contain at least 1 company.")
    if len(company_names) > MAX_COMPANIES_PER_REQUEST:
        raise RequestError(
            400,
            f"'company_names' has {len(company_names)} entries; this endpoint checks at most "
            f"{MAX_COMPANIES_PER_REQUEST} per request (real, rate-limited network calls per "
            "company -- split the shortlist across multiple requests instead of raising this).",
        )

    raw_keywords = body.get("keywords")
    if not isinstance(raw_keywords, list) or not all(isinstance(k, str) for k in raw_keywords):
        raise RequestError(400, "'keywords' must be a list of strings.")
    keywords = [k.strip() for k in raw_keywords if k and k.strip()]
    if len(keywords) < 2:
        raise RequestError(400, f"At least 2 keywords are required (got {len(keywords)}).")

    delay = body.get("delay", 0.3)
    if not isinstance(delay, (int, float)) or delay < 0:
        delay = 0.3

    table1 = [{"company_name": name} for name in company_names]
    results = run_liveness_gate(table1, keywords, float(delay))
    return {"liveness_results": results}


class handler(BaseHTTPRequestHandler):
    def do_POST(self) -> None:
        try:
            length = int(self.headers.get("Content-Length", 0) or 0)
            raw_body = self.rfile.read(length) if length else b"{}"
            body = json.loads(raw_body or b"{}")
            result = handle_liveness_request(body)
            self._send_json(200, result)
        except RequestError as exc:
            self._send_json(exc.status, {"error": exc.message})
        except json.JSONDecodeError:
            self._send_json(400, {"error": "Request body must be valid JSON."})
        except Exception as exc:  # last-resort guard for a public endpoint
            self._send_json(500, {"error": "internal_error", "detail": str(exc)})

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._cors_headers()
        self.end_headers()

    def _send_json(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self._cors_headers()
        self.end_headers()
        self.wfile.write(body)

    def _cors_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
