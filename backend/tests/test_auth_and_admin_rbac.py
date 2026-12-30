"""Authentication, CSRF double-submit, RBAC, and audit logging tests."""
from __future__ import annotations

from fastapi.testclient import TestClient


def _login(client: TestClient, username: str, password: str):
    return client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )


def test_admin_routes_require_auth(client: TestClient) -> None:
    assert client.get("/api/v1/admin/dashboard").status_code == 401
    assert client.get("/api/v1/admin/users").status_code == 401
    assert client.get("/api/v1/admin/audit-logs").status_code == 401


def test_non_admin_forbidden_on_admin_routes(client: TestClient) -> None:
    login_res = _login(client, "user_test", "StrongUserPass123!")
    assert login_res.status_code == 200
    assert client.get("/api/v1/admin/dashboard").status_code == 403
    assert client.get("/api/v1/admin/users").status_code == 403


def test_admin_login_cookies_csrf_and_crud(client: TestClient) -> None:
    # Bad password returns 401
    bad_login = _login(client, "admin_test", "wrong-password")
    assert bad_login.status_code == 401

    # Valid admin login sets HttpOnly access_token + readable csrf_token
    login_res = _login(client, "admin_test", "StrongAdminPass123!")
    assert login_res.status_code == 200
    set_cookie_headers = login_res.headers.get_list("set-cookie")
    assert any("access_token=" in h and "HttpOnly" in h for h in set_cookie_headers)
    assert any("csrf_token=" in h for h in set_cookie_headers)
    csrf_token = login_res.json()["data"]["csrf_token"]

    # Dashboard works for admin
    dash_res = client.get("/api/v1/admin/dashboard")
    assert dash_res.status_code == 200
    dash = dash_res.json()["data"]
    assert dash["surah_count"] == 2
    assert dash["verse_count"] == 4
    assert dash["fts_status"]["healthy"] is True

    # Mutating route WITHOUT CSRF header is rejected with 403
    no_csrf_res = client.post(
        "/api/v1/admin/users",
        json={
            "username": "new_user",
            "email": "new@test.local",
            "full_name": "New User",
            "role": "user",
            "password": "ValidPassword123!",
        },
    )
    assert no_csrf_res.status_code == 403

    # Mutating route WITH valid CSRF header succeeds
    headers = {"X-CSRF-Token": csrf_token}
    create_res = client.post(
        "/api/v1/admin/users",
        headers=headers,
        json={
            "username": "new_user",
            "email": "new@test.local",
            "full_name": "New User",
            "role": "user",
            "password": "ValidPassword123!",
        },
    )
    assert create_res.status_code == 201
    new_user_id = create_res.json()["data"]["id"]

    # Update role & status
    patch_res = client.patch(
        f"/api/v1/admin/users/{new_user_id}",
        headers=headers,
        json={"is_active": False},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["data"]["is_active"] is False

    # Self-delete blocked
    me_id = login_res.json()["data"]["user"]["id"]
    self_del_res = client.delete(f"/api/v1/admin/users/{me_id}", headers=headers)
    assert self_del_res.status_code == 400

    # Delete created user
    del_res = client.delete(f"/api/v1/admin/users/{new_user_id}", headers=headers)
    assert del_res.status_code == 200

    # Rebuild FTS5 index
    rebuild_res = client.post("/api/v1/admin/lexical/rebuild-index", headers=headers)
    assert rebuild_res.status_code == 200
    assert rebuild_res.json()["data"]["indexed_verses"] == 4

    # Audit log contains login failure, login success, user mutations, rebuild
    audit_res = client.get("/api/v1/admin/audit-logs")
    assert audit_res.status_code == 200
    actions = {item["action"] for item in audit_res.json()["data"]["items"]}
    assert "auth.login.failed" in actions
    assert "auth.login.success" in actions
    assert "user.created" in actions
    assert "user.deleted" in actions
    assert "lexical.rebuild_index" in actions

