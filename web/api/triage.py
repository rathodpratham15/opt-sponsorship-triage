"""
Vercel Python Serverless Function — POST /api/triage

Gates 1-5 (timeline-input, sponsorship-evidence, role-match,
SOC/cognitive-pivot, timeline-risk) against the real dataset in ../../data/.
Gate 6 (liveness) is deliberately NOT here -- see liveness.py -- because it
makes real, possibly-slow network calls per shortlisted company and
deserves its own request/timeout budget, not one bundled into every triage
submission.

This file is a thin HTTP translation layer only: JSON request -> Python
args -> engine/opt_sponsorship_triage.py's real run_pipeline() -> JSON
response. It never reimplements gate logic -- that stays in engine/, the
single source of truth for both the CLI and this API.
"""
from __future__ import annotations

import json
import sys
from datetime import date
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "engine"))
sys.path.insert(0, str(REPO_ROOT / "engine" / "ats"))

from opt_sponsorship_triage import (  # noqa: E402
    DEFAULT_CSV,
    DEFAULT_DOL_LCA_CSV,
    DEFAULT_SOC_CSV,
    run_pipeline,
)
from opt_stem_timeline import parse_date  # noqa: E402


class RequestError(ValueError):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def _require_date(body: dict[str, Any], field: str, label: str) -> date:
    raw = body.get(field)
    if not raw or not isinstance(raw, str):
        raise RequestError(400, f"'{label}' is required (YYYY-MM-DD). Gate 1 has no silent default.")
    try:
        return parse_date(raw)
    except Exception as exc:
        raise RequestError(400, f"'{label}' must be a valid YYYY-MM-DD date.") from exc


def handle_triage_request(body: dict[str, Any]) -> dict[str, Any]:
    """Validates a JSON request body (Gate 1, web-worded) and runs the real
    Gates 2-5 pipeline. Raises RequestError for a bad request."""
    if not isinstance(body, dict):
        raise RequestError(400, "Request body must be a JSON object.")

    program_end = _require_date(body, "program_end", "program_end")
    opt_start = _require_date(body, "opt_start", "opt_start")

    if opt_start <= program_end:
        raise RequestError(
            400,
            "opt_start must fall after program_end (post-completion OPT cannot start before "
            "the program it follows).",
        )

    stem_opt_elected_raw = body.get("stem_opt_elected")
    if stem_opt_elected_raw not in ("yes", "no"):
        raise RequestError(400, "'stem_opt_elected' must be \"yes\" or \"no\". Gate 1 assumes neither.")

    as_of_raw = body.get("as_of")
    as_of = parse_date(as_of_raw) if as_of_raw else None

    raw_keywords = body.get("keywords")
    if not isinstance(raw_keywords, list) or not all(isinstance(k, str) for k in raw_keywords):
        raise RequestError(400, "'keywords' must be a list of strings.")
    keywords = [k.strip() for k in raw_keywords if k and k.strip()]
    if len(keywords) < 2:
        raise RequestError(
            400,
            f"At least 2 niche keywords are required (got {len(keywords)}). Gate 1 never "
            "substitutes generic terms for missing input.",
        )

    result = run_pipeline(
        program_end=program_end,
        opt_start=opt_start,
        stem_opt_elected=stem_opt_elected_raw == "yes",
        keywords=keywords,
        as_of=as_of,
        csv_path=DEFAULT_CSV,
        soc_csv=DEFAULT_SOC_CSV,
        dol_lca_csv=DEFAULT_DOL_LCA_CSV,
        check_liveness=False,
    )
    return result["report_json"]


class handler(BaseHTTPRequestHandler):
    def do_POST(self) -> None:
        try:
            length = int(self.headers.get("Content-Length", 0) or 0)
            raw_body = self.rfile.read(length) if length else b"{}"
            body = json.loads(raw_body or b"{}")
            report = handle_triage_request(body)
            self._send_json(200, report)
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
