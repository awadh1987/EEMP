#!/usr/bin/env python3
"""Create / rotate EEMP platform & tenant accounts directly in PostgreSQL (no credentials in code or git).

Password sources (never printed): $EEMP_BOOTSTRAP_PASSWORD (one-time env secret), interactive prompt, or --generate
(random 24+ chars written to --out-file, mode 0600, which you must read once and delete).

  # Super-Admin (adopts the legacy studio uid with the same e-mail so imported plans stay attached)
  EEMP_BOOTSTRAP_PASSWORD='...' scripts/auth_bootstrap.py super-admin
  scripts/auth_bootstrap.py super-admin --generate --out-file /root/eemp-superadmin-initial.txt
  scripts/auth_bootstrap.py studio-user  --email me@example.com --name "Me" --generate --out-file /root/x.txt
  scripts/auth_bootstrap.py tenant-user  --tenant auslob --email a@b.com --role tenant_admin
  scripts/auth_bootstrap.py revoke-sessions --email admin@example.com

DATABASE_URL must be the local eemp_db DSN (load it from the service environment, do not store it).
"""
import argparse
import getpass
import os
import re
import secrets
import sys
import uuid
from pathlib import Path

import psycopg

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
SUPER_EMAIL = os.environ.get("EEMP_SUPER_ADMIN_EMAIL", "").strip().lower()
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def die(msg):
    sys.exit(f"ERROR: {msg}")


def local_only():
    url = os.environ.get("DATABASE_URL") or die("DATABASE_URL is required (local PostgreSQL only).")
    host = psycopg.conninfo.conninfo_to_dict(url).get("host", "")
    if host not in ("127.0.0.1", "localhost", "") and not host.startswith("/"):
        die(f"refusing non-local database host: {host}")
    return url


def get_password(a):
    if a.generate:
        pw = secrets.token_urlsafe(24)
        out = Path(a.out_file or die("--generate requires --out-file"))
        fd = os.open(out, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w") as fh:
            fh.write(f"email: {a.email}\npassword: {pw}\n(rotate after first login, then delete this file: shred -u {out})\n")
        print(f"Generated password written to {out} (mode 600). It is NOT printed here.")
        return pw
    pw = os.environ.get("EEMP_BOOTSTRAP_PASSWORD")
    if not pw:
        pw = getpass.getpass("New password: ")
        if pw != getpass.getpass("Repeat password: "):
            die("passwords do not match")
    if len(pw) < 12:
        die("password must be at least 12 characters")
    return pw


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("super-admin", "studio-user", "tenant-user"):
        sp = sub.add_parser(name)
        sp.add_argument("--email", default=SUPER_EMAIL if name == "super-admin" else None)
        sp.add_argument("--name", default="")
        sp.add_argument("--generate", action="store_true")
        sp.add_argument("--out-file")
        if name == "tenant-user":
            sp.add_argument("--tenant", required=True)
            sp.add_argument("--role", choices=["tenant_admin", "client"], default="client")
    rs = sub.add_parser("revoke-sessions")
    rs.add_argument("--email", required=True)
    a = ap.parse_args()
    url = local_only()
    import eemp_api as e

    if a.cmd == "revoke-sessions":
        with psycopg.connect(url) as conn:
            e._ensure_auth_schema(conn)
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE eemp.auth_sessions SET revoked_at = NOW(), revoked_reason = 'cli_revoke' "
                    "WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM eemp.auth_users WHERE LOWER(email) = %s)",
                    (a.email.lower(),),
                )
                n = cur.rowcount
            e._auth_audit(conn, "cli.revoke_sessions", None, "", a.email.lower())
            conn.commit()
        print(f"revoked {n} session(s)")
        return

    a.email = (a.email or die("--email required")).strip().lower()
    if not EMAIL_RE.match(a.email):
        die("invalid email")
    if a.cmd == "super-admin" and a.email != SUPER_EMAIL:
        die(f"super-admin must be {SUPER_EMAIL}")
    pw = get_password(a)

    if a.cmd in ("super-admin", "studio-user"):
        role = "super_admin" if a.cmd == "super-admin" else "studio_user"
        with psycopg.connect(url) as conn:
            e._ensure_auth_schema(conn)
            e._ensure_studio_schema(conn)
            with conn.cursor() as cur:
                cur.execute("SELECT id FROM eemp.auth_users WHERE LOWER(email) = %s", (a.email,))
                row = cur.fetchone()
                if row:
                    uid = row[0]
                    cur.execute(
                        "UPDATE eemp.auth_users SET password_hash=%s, role=%s, status='active', failed_attempts=0, "
                        "locked_until=NULL, updated_at=NOW(), display_name=COALESCE(NULLIF(%s,''), display_name) WHERE id=%s",
                        (e._auth_hash_password(pw), role, a.name, uid),
                    )
                    cur.execute("UPDATE eemp.auth_sessions SET revoked_at=NOW(), revoked_reason='password_rotated' WHERE user_id=%s AND revoked_at IS NULL", (uid,))
                    action = "rotated"
                else:
                    # adopt the legacy studio uid (owner of imported plans/productions) when the e-mail matches
                    cur.execute("SELECT uid FROM eemp.studio_user_profiles WHERE LOWER(email) = %s LIMIT 1", (a.email,))
                    legacy = cur.fetchone()
                    uid = legacy[0] if legacy else f"u_{uuid.uuid4().hex[:20]}"
                    cur.execute(
                        "INSERT INTO eemp.auth_users (id, email, display_name, role, password_hash) VALUES (%s,%s,%s,%s,%s)",
                        (uid, a.email, a.name or a.email, role, e._auth_hash_password(pw)),
                    )
                    action = "created" + (" (adopted legacy studio uid)" if legacy else "")
            e._auth_audit(conn, f"cli.{a.cmd}.{action.split()[0]}", None, uid, a.email)
            conn.commit()
        print(f"{role} {a.email}: {action}; id={uid}")
        return

    # tenant-user (tenant portal accounts live in eemp_tenant_<slug>)
    slug = e.normalize_tenant_slug(a.tenant)
    if slug in (e.PLATFORM_SLUG, "all"):
        die("invalid tenant")
    with psycopg.connect(url) as mconn, mconn.cursor() as mc:
        mc.execute("SELECT 1 FROM eemp.tenants WHERE slug = %s", (slug,))
        if not mc.fetchone():
            die(f"unknown tenant: {slug}")
    salt, digest = e._hash_portal_password(pw)
    with e.connect_tenant_db(slug) as conn:
        e.ensure_tenant_tables(conn)
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM eemp.portal_users WHERE tenant_slug=%s AND LOWER(email)=%s", (slug, a.email))
            row = cur.fetchone()
            if row:
                cur.execute(
                    "UPDATE eemp.portal_users SET password_hash=%s, salt=%s, role=%s, status='active' WHERE id=%s",
                    (digest, salt, a.role, row[0]),
                )
                cur.execute("DELETE FROM eemp.portal_sessions WHERE user_id=%s", (row[0],))
                action, uid = "rotated", row[0]
            else:
                uid = f"pu_{uuid.uuid4().hex[:16]}"
                cur.execute(
                    "INSERT INTO eemp.portal_users (id, tenant_slug, email, full_name, job_title, company_name, whatsapp, city, tier, "
                    "avatar_data_url, bio, preferred_lang, notifications, password_hash, salt, security_question, security_answer_hash, role, status) "
                    "VALUES (%s,%s,%s,%s,'',%s,'','','growth','','','en',%s::jsonb,%s,%s,'','',%s,'active')",
                    (uid, slug, a.email, a.name or a.email, a.name or slug, __import__("json").dumps(e.DEFAULT_PORTAL_NOTIFICATIONS), digest, salt, a.role),
                )
                action = "created"
        conn.commit()
    print(f"{a.role} {a.email} @ {slug}: {action}; id={uid}")


if __name__ == "__main__":
    main()
