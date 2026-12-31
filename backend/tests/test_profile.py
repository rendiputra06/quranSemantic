"""Tests for self-service profile editing and password change endpoints."""
from __future__ import annotations

from fastapi.testclient import TestClient


def _login(client: TestClient, username: str, password: str) -> str:
    res = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert res.status_code == 200
    return res.json()["data"]["csrf_token"]


def test_profile_and_password_auth_and_csrf_guards(client: TestClient) -> None:
    # Unauthenticated -> 401
    assert (
        client.patch(
            "/api/v1/auth/me",
            json={"full_name": "Test", "email": "test@example.com"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/auth/me/password",
            json={
                "current_password": "StrongUserPass123!",
                "new_password": "NewStrongUserPass456!",
            },
        ).status_code
        == 401
    )

    # Login as regular user; missing CSRF -> 403
    csrf = _login(client, "user_test", "StrongUserPass123!")
    assert (
        client.patch(
            "/api/v1/auth/me",
            json={"full_name": "Test", "email": "test@example.com"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/auth/me/password",
            json={
                "current_password": "StrongUserPass123!",
                "new_password": "NewStrongUserPass456!",
            },
        ).status_code
        == 403
    )

    headers = {"X-CSRF-Token": csrf}

    # Privilege escalation attempt via extra fields -> 422
    esc = client.patch(
        "/api/v1/auth/me",
        headers=headers,
        json={"full_name": "Hacker", "email": "hacker@test.local", "role": "admin"},
    )
    assert esc.status_code == 422


def test_update_profile_uniqueness_and_audit(client: TestClient) -> None:
    csrf = _login(client, "user_test", "StrongUserPass123!")
    headers = {"X-CSRF-Token": csrf}

    # Duplicate email belonging to admin_test -> 409
    dup = client.patch(
        "/api/v1/auth/me",
        headers=headers,
        json={"full_name": "Regular User", "email": "admin@test.local"},
    )
    assert dup.status_code == 409

    # Valid update -> 200
    upd = client.patch(
        "/api/v1/auth/me",
        headers=headers,
        json={"full_name": "  Peneliti Al-Quran  ", "email": "  Peneliti@Test.Local "},
    )
    assert upd.status_code == 200
    data = upd.json()["data"]
    assert data["full_name"] == "Peneliti Al-Quran"
    assert data["email"] == "peneliti@test.local"
    assert data["role"] == "user"

    # Persisted on GET /auth/me
    me = client.get("/api/v1/auth/me").json()["data"]
    assert me["full_name"] == "Peneliti Al-Quran"
    assert me["email"] == "peneliti@test.local"

    # Verify audit log as admin
    _login(client, "admin_test", "StrongAdminPass123!")
    audit = client.get("/api/v1/admin/audit-logs?action=auth.profile.updated")
    assert audit.status_code == 200
    assert audit.json()["data"]["total"] >= 1


def test_change_password_flow_and_audit(client: TestClient) -> None:
    csrf = _login(client, "user_test", "StrongUserPass123!")
    headers = {"X-CSRF-Token": csrf}

    # Wrong current password -> 400
    bad = client.post(
        "/api/v1/auth/me/password",
        headers=headers,
        json={
            "current_password": "WrongPassword123!",
            "new_password": "BrandNewPassword456!",
        },
    )
    assert bad.status_code == 400

    # Same password as current -> 400
    same = client.post(
        "/api/v1/auth/me/password",
        headers=headers,
        json={
            "current_password": "StrongUserPass123!",
            "new_password": "StrongUserPass123!",
        },
    )
    assert same.status_code == 400

    # Too short -> 422
    short = client.post(
        "/api/v1/auth/me/password",
        headers=headers,
        json={
            "current_password": "StrongUserPass123!",
            "new_password": "short",
        },
    )
    assert short.status_code == 422

    # Valid change -> 200 with rotated csrf_token
    ok = client.post(
        "/api/v1/auth/me/password",
        headers=headers,
        json={
            "current_password": "StrongUserPass123!",
            "new_password": "BrandNewPassword456!",
        },
    )
    assert ok.status_code == 200
    assert ok.json()["data"]["csrf_token"] != csrf

    # Old password fails, new password works
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"username": "user_test", "password": "StrongUserPass123!"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"username": "user_test", "password": "BrandNewPassword456!"},
        ).status_code
        == 200
    )

    # Verify both success and failure audit logs recorded
    _login(client, "admin_test", "StrongAdminPass123!")
    chg = client.get("/api/v1/admin/audit-logs?action=auth.password.changed")
    fail = client.get("/api/v1/admin/audit-logs?action=auth.password.change_failed")
    assert chg.json()["data"]["total"] >= 1
    assert fail.json()["data"]["total"] >= 1

