"""End-to-End Platform Wiring & Isolation Audit Test Suite.

Verifies:
  1. Zero dead /api/* frontend fetch routes across all audited studio, portal, E2E, and accounting components.
  2. POST /api/publish-webhook auth, tenant isolation (auslob=403), and SSRF protection (loopback/private=400).
  3. GET /api/workspaces/{slug}/audit-logs strict 401/403 isolation & 200 admin response.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import sys
import urllib.error
import urllib.request

import psycopg
import pytest

BASE_URL = os.environ.get("EEMP_TEST_BASE_URL", "http://127.0.0.1:8110")

_ENV_PATH = Path("/srv/eemp/config/eemp.env")
if _ENV_PATH.exists():
    for _ln in _ENV_PATH.read_text().splitlines():
        _ln = _ln.strip()
        if _ln and not _ln.startswith("#") and "=" in _ln:
            _k, _v = _ln.split("=", 1)
            os.environ.setdefault(_k.strip(), _v.strip().strip('"').strip("'"))

if "/srv/eemp/app" not in sys.path:
    sys.path.insert(0, "/srv/eemp/app")

import eemp_api  # noqa: E402


def _resolve_db_url() -> str:
    url = (os.environ.get("DATABASE_URL") or os.environ.get("EEMP_DB_URL") or "").strip()
    if not url:
        fn = getattr(eemp_api, "get_db_url", None)
        if callable(fn):
            url = str(fn() or "").strip()
    if not url:
        url = str(getattr(eemp_api, "DATABASE_URL", "") or "").strip()
    if not url:
        raise RuntimeError("DATABASE_URL / EEMP_DB_URL is not configured")
    return url


def http_req(method: str, path: str, headers: dict[str, str] | None = None, body: dict | None = None):
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    req = urllib.request.Request(BASE_URL + path, data=data, method=method)
    req.add_header("Accept", "application/json")
    if body is not None:
        req.add_header("Content-Type", "application/json")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return resp.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(raw)
        except Exception:
            parsed = raw
        return e.code, parsed


@pytest.fixture(scope="module")
def wiring_env():
    raw_admin_tok = "eemp_a_" + secrets.token_urlsafe(32)
    raw_refresh_tok = "eemp_r_" + secrets.token_urlsafe(32)
    admin_sess_id = "pytest_wire_" + secrets.token_hex(8)
    portal_hash = None

    with psycopg.connect(_resolve_db_url(), connect_timeout=5) as mconn:
        with mconn.cursor() as cur:
            cur.execute("SELECT id FROM eemp.auth_users WHERE status = 'active' ORDER BY created_at ASC LIMIT 1;")
            admin_uid = cur.fetchone()[0]
            exp = datetime.now(timezone.utc) + timedelta(minutes=15)
            cur.execute(
                """
                INSERT INTO eemp.auth_sessions (id, user_id, token_hash, refresh_hash, expires_at, refresh_expires_at)
                VALUES (%s, %s, %s, %s, %s, %s);
                """,
                (admin_sess_id, admin_uid, eemp_api._auth_sha(raw_admin_tok), eemp_api._auth_sha(raw_refresh_tok), exp, exp),
            )
        mconn.commit()

    portal_tok = ""
    with eemp_api.connect_tenant_db("eemp") as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM eemp.portal_users WHERE role = 'client' AND status = 'active' LIMIT 1;")
            pu = cur.fetchone()
            if pu:
                portal_tok = eemp_api._create_portal_session(conn, pu[0], "eemp")
                portal_hash = hashlib.sha256(portal_tok.encode("utf-8")).hexdigest()
        conn.commit()

    try:
        yield {"admin_token": raw_admin_tok, "portal_token": portal_tok}
    finally:
        if portal_hash:
            with eemp_api.connect_tenant_db("eemp") as conn:
                with conn.cursor() as cur:
                    cur.execute("DELETE FROM eemp.portal_sessions WHERE token_hash = %s;", (portal_hash,))
                conn.commit()
        with psycopg.connect(_resolve_db_url(), connect_timeout=5) as mconn:
            with mconn.cursor() as cur:
                cur.execute("DELETE FROM eemp.auth_sessions WHERE id = %s;", (admin_sess_id,))
            mconn.commit()


def _normalize_backend_api_path(path: str) -> str:
    clean = path.split("?")[0].rstrip("/") or "/"
    return re.sub(r"\{[^}]+\}", "{param}", clean)


def _normalize_frontend_api_path(url: str) -> str:
    clean = url.split("?")[0].rstrip("/") or "/"
    # Replace JS template interpolations `${...}` (handling nested braces cleanly)
    out: list[str] = []
    i = 0
    n = len(clean)
    while i < n:
        if clean[i : i + 2] == "${":
            depth = 1
            j = i + 2
            while j < n and depth > 0:
                if clean[j] == "{":
                    depth += 1
                elif clean[j] == "}":
                    depth -= 1
                j += 1
            out.append("{param}")
            i = j
        else:
            out.append(clean[i])
            i += 1
    return re.sub(r"\{[^}]+\}", "{param}", "".join(out))


def test_zero_dead_frontend_api_routes():
    """Every fetch('/api/...') across audited frontend modules must match a live route in eemp_api.py."""
    api_src = Path("/srv/eemp/app/eemp_api.py").read_text()
    raw_backend_paths: set[str] = set()
    # 1. Parse single- and double-quoted FastAPI route decorators (including multiline & api_route)
    for _quote, route_path in re.findall(
        r'@(?:app|router)\.(?:get|post|put|patch|delete|api_route)\(\s*([\'"])(/api/[^\'"]+)\1',
        api_src,
    ):
        raw_backend_paths.add(route_path)
    # 2. Union with live registered FastAPI routes on eemp_api.app
    fastapi_app = getattr(eemp_api, "app", None)
    for rt in getattr(fastapi_app, "routes", []) or []:
        rt_path = getattr(rt, "path", "")
        if isinstance(rt_path, str) and rt_path.startswith("/api/"):
            raw_backend_paths.add(rt_path)

    backend_routes: set[str] = set()
    backend_prefix_routes: list[str] = []
    for r in raw_backend_paths:
        if ":path}" in r:
            prefix = _normalize_backend_api_path(re.sub(r"\{[^}]*:path\}", "", r))
            backend_prefix_routes.append(prefix)
        backend_routes.add(_normalize_backend_api_path(r))

    audited_files = [
        "src/components/AccountingSystemHub.tsx",
        "src/components/AccountingPhase23Panels.tsx",
        "src/components/EndToEndMarketingSuite.tsx",
        "src/components/EndToEndGrowthHub.tsx",
        "src/components/BrandIdentityStudio.tsx",
        "src/components/MultiCampaignAdsStudio.tsx",
        "src/components/MediaPackageStudio.tsx",
        "src/components/GraphicGeneratorStudio.tsx",
        "src/components/ClientPortalAccess.tsx",
        "src/App.tsx",
    ]
    dead: list[tuple[str, str]] = []
    for rel in audited_files:
        txt = (Path("/srv/eemp/app") / rel).read_text()
        for _quote, url in re.findall(r"fetch\(\s*([`'\"])(/api/[^`'\"]+)\1", txt):
            norm = _normalize_frontend_api_path(url)
            if norm in backend_routes:
                continue
            if any(norm.startswith(pref + "/") or norm == pref for pref in backend_prefix_routes):
                continue
            dead.append((rel, url))
    assert dead == [], f"Dead frontend API routes found: {dead}"


def test_publish_webhook_auth_ssrf_and_isolation(wiring_env):
    """POST /api/publish-webhook enforces auth (401), tenant isolation (403), and blocks SSRF loopback/private URLs (400)."""
    adm_tok = wiring_env["admin_token"]

    st_u, _ = http_req(
        "POST",
        "/api/publish-webhook",
        headers={"X-Tenant-Slug": "eemp"},
        body={"tenantSlug": "eemp", "webhookUrl": "https://example.com/hook", "payload": {}},
    )
    assert st_u == 401

    st_xt, _ = http_req(
        "POST",
        "/api/publish-webhook",
        headers={"Authorization": f"Bearer {adm_tok}", "X-Tenant-Slug": "auslob", "X-Requested-With": "XMLHttpRequest"},
        body={"tenantSlug": "auslob", "webhookUrl": "https://example.com/hook", "payload": {}},
    )
    assert st_xt == 403

    for bad_url in ("http://127.0.0.1:8110/health", "https://127.0.0.1/secret", "https://localhost/admin"):
        st_ssrf, _ = http_req(
            "POST",
            "/api/publish-webhook",
            headers={"Authorization": f"Bearer {adm_tok}", "X-Tenant-Slug": "eemp", "X-Requested-With": "XMLHttpRequest"},
            body={"tenantSlug": "eemp", "webhookUrl": bad_url, "payload": {}},
        )
        assert st_ssrf == 400, f"SSRF URL {bad_url} expected 400, got {st_ssrf}"


def test_workspace_audit_logs_isolation(wiring_env):
    """GET /api/workspaces/{slug}/audit-logs enforces 401/403 isolation and returns 200 for eemp admin."""
    adm_tok = wiring_env["admin_token"]
    portal_tok = wiring_env["portal_token"]

    st_u, _ = http_req("GET", "/api/workspaces/eemp/audit-logs?limit=5", headers={"X-Tenant-Slug": "eemp"})
    assert st_u == 401

    if portal_tok:
        st_p, _ = http_req(
            "GET",
            "/api/workspaces/eemp/audit-logs?limit=5",
            headers={"Authorization": f"Bearer {portal_tok}", "X-Tenant-Slug": "eemp", "X-Tenant-Auth-Slug": "eemp"},
        )
        assert st_p == 403

    st_xt, _ = http_req(
        "GET",
        "/api/workspaces/auslob/audit-logs?limit=5",
        headers={"Authorization": f"Bearer {adm_tok}", "X-Tenant-Slug": "auslob"},
    )
    assert st_xt == 403

    st_ok, body = http_req(
        "GET",
        "/api/workspaces/eemp/audit-logs?limit=5",
        headers={"Authorization": f"Bearer {adm_tok}", "X-Tenant-Slug": "eemp"},
    )
    assert st_ok == 200 and isinstance(body, dict) and "logs" in body
