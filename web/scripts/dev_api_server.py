#!/usr/bin/env python3
"""
Local-only dev server for web/api/*.py, so `npm run dev` can hit the real
engine without needing the Vercel CLI. Deliberately kept OUTSIDE web/api/ so
Vercel's build never mistakes it for a third function -- it is not deployed.

Runs the exact same handler classes Vercel calls in production
(web/api/triage.py, web/api/liveness.py), each on its own local port -- two
plain http.server.HTTPServer instances, no path-based dispatch tricks.
vite.config.ts proxies /api/triage -> TRIAGE_PORT and /api/liveness ->
LIVENESS_PORT during `npm run dev`.

Run:
    python3 web/scripts/dev_api_server.py
"""
from __future__ import annotations

import sys
import threading
from http.server import HTTPServer
from pathlib import Path

API_DIR = Path(__file__).resolve().parents[1] / "api"
sys.path.insert(0, str(API_DIR))

import triage  # noqa: E402
import liveness  # noqa: E402

TRIAGE_PORT = 8787
LIVENESS_PORT = 8788


def serve(port: int, handler_cls, name: str) -> None:
    server = HTTPServer(("127.0.0.1", port), handler_cls)
    print(f"[{name}] http://127.0.0.1:{port}")
    server.serve_forever()


def main() -> None:
    t1 = threading.Thread(target=serve, args=(TRIAGE_PORT, triage.handler, "triage"), daemon=True)
    t2 = threading.Thread(target=serve, args=(LIVENESS_PORT, liveness.handler, "liveness"), daemon=True)
    t1.start()
    t2.start()
    print("Dev API servers running. Ctrl+C to stop.")
    try:
        t1.join()
        t2.join()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
