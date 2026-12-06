import os
import tempfile
import uuid
from pathlib import Path

TEST_DIR = Path(tempfile.mkdtemp(prefix="pm-ai-tests-"))
os.environ["DATABASE_URL"] = f"sqlite:///{(TEST_DIR / 'test.db').as_posix()}"
os.environ["AI_MOCK"] = "true"
os.environ["DEV_MODE"] = "true"
os.environ["SECRET_KEY"] = "test-secret-key"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

API = "/api"
PASSWORD = "password123"


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(scope="session")
def bootstrap(client):
    """Первый пользователь системы — администратор (создаётся один раз).

    Дальше новые пользователи появляются только по приглашению, как и в
    реальном сценарии внедрения.
    """
    email = "root@example.com"
    response = client.post(
        f"{API}/auth/register",
        json={
            "email": email,
            "password": PASSWORD,
            "full_name": "Первый Администратор",
            "organization_name": "Первая организация",
        },
    )
    assert response.status_code == 201, response.text
    token = response.json()["access_token"]
    me = client.get(f"{API}/auth/me", headers=auth(token)).json()
    return token, me["organizations"][0]["id"]


def unique_email(prefix: str = "user") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}@example.com"


def auth(token: str, org_id: str | None = None) -> dict[str, str]:
    headers = {"Authorization": f"Bearer {token}"}
    if org_id:
        headers["X-Organization-Id"] = org_id
    return headers


def create_org(client: TestClient, admin_token: str, name: str | None = None) -> str:
    response = client.post(
        f"{API}/organizations",
        headers=auth(admin_token),
        json={"name": name or f"Организация {uuid.uuid4().hex[:6]}"},
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def invite_user(
    client: TestClient,
    admin_token: str,
    org_id: str,
    email: str,
    role: str = "member",
    full_name: str = "Приглашённый Пользователь",
) -> str:
    """Приглашает пользователя в организацию и возвращает его access-токен."""
    invite = client.post(
        f"{API}/organizations/current/members/invite",
        headers=auth(admin_token, org_id),
        json={"email": email, "role": role},
    )
    assert invite.status_code == 200, invite.text
    body = invite.json()

    if body["status"] == "added":
        login = client.post(f"{API}/auth/login", json={"email": email, "password": PASSWORD})
        assert login.status_code == 200, login.text
        return login.json()["access_token"]

    registration = client.post(
        f"{API}/auth/register",
        json={
            "email": email,
            "password": PASSWORD,
            "full_name": full_name,
            "invite_token": body["invite_token"],
        },
    )
    assert registration.status_code == 201, registration.text
    return registration.json()["access_token"]
