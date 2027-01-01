"""Test isolation is unconditional, including when the shell has live settings."""
import asyncio
import os
import subprocess
import tempfile
from pathlib import Path
import uuid
import socket
from unittest.mock import patch

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from database import Database

os.environ.update(DATABASE_URL="postgresql:///never_connect?host=/nonexistent", DATABASE_SCHEMA="test", RUN_WORKER="0",
                  ADMIN_ACCOUNTS="", CLERK_PUBLISHABLE_KEY="pk_test_local", CLERK_SECRET_KEY="local-only",
                  PREDICTION_ENC_KEY=Fernet.generate_key().decode(), CALLBACK_SECRET="local",
                  BACKUP_KEY=Fernet.generate_key().decode(), PUBLIC_ORIGIN="https://example.test",
                  CORS_ORIGINS="https://example.test", PAYHERO_CHANNEL_ID="8",
                  PAYHERO_ACCOUNT_ID="42", PAYHERO_BASIC_TOKEN="", PAYHERO_API_USERNAME="test",
                  PAYHERO_API_PASSWORD="fake", PAYHERO_LIPWA_HANDLE="", PAYHERO_MERCHANT="",
                  ONFON_API_KEY="", ONFON_CLIENT_ID="", ONFON_ACCESS_KEY="", ONFON_SENDER_ID="",
                  ONFON_COUNTRY_CODES="", ONFON_OTP_SECRET="", BLOG_AUTO_REFRESH="0", SCOREBOARD_AUTO_REFRESH="0",
                  WEBHOOK_CRON_SECRET="local", FOOTYSTATS_API_KEY="", ESPN_FOOTBALL_ENABLED="0", EMERGENT_LLM_KEY="",
                  WHATSAPP_ACCESS_TOKEN="", WHATSAPP_PHONE_NUMBER_ID="", WHATSAPP_WELCOME_TEMPLATE="",
                  WHATSAPP_LANGUAGE="en_US")
with patch("dotenv.load_dotenv"):
    import server
    import core


@pytest.fixture(scope="session")
def cluster():
    # Build a new cluster per pytest worker. No supplied DSN or existing PGDATA is trusted.
    binaries = Path(subprocess.check_output(["pg_config", "--bindir"], text=True).strip())
    with tempfile.TemporaryDirectory(prefix="oa-", dir="/tmp") as path:
        data = path + "/data"
        clean = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
        subprocess.run([binaries / "initdb", "-D", data, "-A", "trust", "--no-locale", "-E", "UTF8"],
                       env=clean, check=True, stdout=subprocess.DEVNULL)
        ctl = [str(binaries / "pg_ctl"), "-D", data]
        subprocess.run([*ctl, "-l", path + "/server.log", "-o", f"-k {path} -c listen_addresses='' -F", "start"],
                       env=clean, check=True)
        try:
            yield f"postgresql:///postgres?host={path}"
        finally:
            subprocess.run([*ctl, "-m", "fast", "stop"], env=clean, check=True)


@pytest.fixture(autouse=True)
def isolated(monkeypatch, tmp_path, cluster, request):
    def offline(*args, **kwargs):
        raise AssertionError("Network disabled during tests")

    monkeypatch.setattr(socket, "create_connection", offline)
    original = socket.socket.connect

    def local_only(sock, address):
        if sock.family in (socket.AF_INET, socket.AF_INET6):
            offline()
        return original(sock, address)

    monkeypatch.setattr(socket.socket, "connect", local_only)
    monkeypatch.setenv("BACKUP_DIR", str(tmp_path))
    database = Database(cluster, "test_" + uuid.uuid4().hex)
    asyncio.run(database.initialize(fresh=True))

    # TestClient and synchronous fixtures use separate event loops.
    async def unpooled():
        pass

    monkeypatch.delenv("VERCEL", raising=False)
    if "api_client" in request.fixturenames:
        monkeypatch.setattr(database, "start", unpooled)
    import sys
    old = core.db
    for module in list(sys.modules.values()):
        if getattr(module, "__dict__", {}).get("db") is old:
            monkeypatch.setattr(module, "db", database)
    yield database
    server.app.dependency_overrides.clear()


@pytest.fixture
def api_client():
    with TestClient(server.app, base_url="https://example.test") as client:
        yield client


@pytest.fixture
def admin_headers(api_client):
    server.app.dependency_overrides[core.current_member] = lambda: {"user_id": "staff", "role": "admin"}
    return {}
