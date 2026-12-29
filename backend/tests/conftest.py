"""Shared fixtures: source secrets from the running backend's process env (never print or open .env)."""
import os
import subprocess

import pytest
import requests


def _backend_env():
    out = subprocess.run(["pgrep", "-f", "uvicorn"], capture_output=True, text=True)
    pids = out.stdout.split()
    if not pids:
        out = subprocess.run(["pgrep", "-f", "server:app"], capture_output=True, text=True)
        pids = out.stdout.split()
    for pid in pids:
        try:
            with open(f"/proc/{pid}/environ", "rb") as fh:
                env = {}
                for kv in fh.read().split(b"\0"):
                    if b"=" in kv:
                        k, v = kv.split(b"=", 1)
                        env[k.decode()] = v.decode()
                if "CLERK_SECRET_KEY" in env:
                    return env
        except OSError:
            continue
    return {}


BACKEND_ENV = _backend_env()
os.environ.setdefault("CLERK_SECRET_KEY", BACKEND_ENV.get("CLERK_SECRET_KEY", ""))


BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    for line in open("/app/frontend/.env"):
        if line.startswith("REACT_APP_BACKEND_URL="):
            BASE_URL = line.split("=", 1)[1].strip().strip('"').rstrip("/")


@pytest.fixture(scope="session")
def base_url():
    return BASE_URL


@pytest.fixture
def api_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s
