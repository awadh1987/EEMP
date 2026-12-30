"""Pytest safety guardrails preventing accidental mutation of live production EEMP.

Remediation: EEMP-QA-001.
- `--collect-only` is always allowed for read-only inventory.
- Running live-mutating integration tests against port 8110 or database `eemp_db`
  is BLOCKED unless `EEMP_TEST_ALLOW_LIVE_MUTATIONS=I_ACCEPT_PRODUCTION_MUTATION`
  is explicitly set in the environment.
"""
from __future__ import annotations

import os
from urllib.parse import urlparse

import pytest


def _is_production_target() -> list[str]:
    reasons: list[str] = []
    base_url = (os.environ.get("EEMP_TEST_BASE_URL") or "http://127.0.0.1:8110").strip()
    parsed_base = urlparse(base_url)
    if parsed_base.port == 8110 or parsed_base.hostname in ("marketing-ye.online", "www.marketing-ye.online"):
        reasons.append(f"EEMP_TEST_BASE_URL points to live service ({base_url})")

    db_url = (os.environ.get("DATABASE_URL") or os.environ.get("EEMP_DB_URL") or "").strip()
    if db_url:
        db_name = (urlparse(db_url).path or "").lstrip("/").split("?", 1)[0].strip().lower()
        if db_name == "eemp_db" or db_name.startswith("eemp_tenant_"):
            reasons.append(f"DATABASE_URL points to live database '{db_name}'")
    return reasons


def pytest_configure(config: pytest.Config) -> None:
    if config.option.collectonly:
        return
    if os.environ.get("EEMP_TEST_ALLOW_LIVE_MUTATIONS") == "I_ACCEPT_PRODUCTION_MUTATION":
        return
    reasons = _is_production_target()
    if reasons:
        detail = "; ".join(reasons)
        pytest.exit(
            f"SAFETY BLOCK (EEMP-QA-001): Refusing to execute mutating tests against live EEMP target: {detail}. "
            "Point EEMP_TEST_BASE_URL and DATABASE_URL at an isolated test instance/DB "
            "(or explicitly set EEMP_TEST_ALLOW_LIVE_MUTATIONS=I_ACCEPT_PRODUCTION_MUTATION for approved staging).",
            returncode=2,
        )
