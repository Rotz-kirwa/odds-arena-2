"""Test isolation is unconditional, including when the shell has live settings."""
import os
import socket
from unittest.mock import patch

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

os.environ.update(MONGO_URL="mongodb://127.0.0.1:1", DB_NAME="arena_test",
                  CLERK_PUBLISHABLE_KEY="pk_test_local", CLERK_SECRET_KEY="local-only",
                  PREDICTION_ENC_KEY=Fernet.generate_key().decode(), CALLBACK_SECRET="local",
                  BACKUP_KEY=Fernet.generate_key().decode(), PUBLIC_ORIGIN="https://example.test",
                  CORS_ORIGINS="https://example.test", PAYHERO_CHANNEL_ID="8", AT_API_KEY="",
                  WEBHOOK_CRON_SECRET="local", FOOTYSTATS_API_KEY="", EMERGENT_LLM_KEY="")
with patch("dotenv.load_dotenv"), patch("motor.motor_asyncio.AsyncIOMotorClient", AsyncMongoMockClient):
    import server
    import core


@pytest.fixture(autouse=True)
def isolated(monkeypatch, tmp_path):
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
    database = AsyncMongoMockClient().arena_test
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
