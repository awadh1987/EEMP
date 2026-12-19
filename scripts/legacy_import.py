#!/usr/bin/env python3
"""One-time, idempotent legacy -> PostgreSQL import helper (dry-run by default).

Usage (DATABASE_URL must point at the local eemp_db):
  scripts/legacy_import.py                                   # dry-run, scans .eemp-data/
  scripts/legacy_import.py --firestore-export export.json    # dry-run Firestore export
  scripts/legacy_import.py --firestore-export export.json --scan-dir /root/backups/x --apply

* Firestore export shape: {"users": {uid: {...}}, "marketingPlans": {id: {...}}, "customProductions": {id: {...}}}
  (each collection may also be a list of objects carrying an "id"). Rows are keyed by their original ids and use
  ON CONFLICT DO NOTHING, so re-running never duplicates or overwrites.
* Every *.json found in --scan-dir is archived losslessly (sha256-deduplicated) into eemp.legacy_import_archive
  so nothing from legacy file stores (.eemp-data/commerce-ledger.json, portal-users.json, ...) is lost.
"""
import argparse
import hashlib
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

import psycopg

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,128}$")


def to_dt(v):
    if isinstance(v, dict):
        v = v.get("_seconds", v.get("seconds"))
    if isinstance(v, (int, float)):
        return datetime.fromtimestamp(v / 1000 if v > 1e11 else v, tz=timezone.utc)
    if isinstance(v, str):
        try:
            return datetime.fromisoformat(v.replace("Z", "+00:00"))
        except ValueError:
            pass
    return datetime.now(timezone.utc)


def items(coll):
    if isinstance(coll, dict):
        return [(k, v) for k, v in coll.items() if isinstance(v, dict)]
    if isinstance(coll, list):
        return [(str(v.get("id", "")), v) for v in coll if isinstance(v, dict)]
    return []


def exists(cur, table, key, val):
    cur.execute("SELECT to_regclass(%s)", (f"eemp.{table}",))
    if cur.fetchone()[0] is None:
        return False
    cur.execute(f"SELECT 1 FROM eemp.{table} WHERE {key} = %s", (val,))
    return cur.fetchone() is not None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="write changes (default: dry-run)")
    ap.add_argument("--firestore-export", action="append", default=[])
    ap.add_argument("--scan-dir", action="append", default=None)
    a = ap.parse_args()
    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL is required (local PostgreSQL only).")
    host = psycopg.conninfo.conninfo_to_dict(url).get("host", "")
    if host not in ("127.0.0.1", "localhost", "") and not host.startswith("/"):
        sys.exit(f"Refusing non-local database host: {host}")
    scan_dirs = a.scan_dir or [str(Path(__file__).resolve().parent.parent / ".eemp-data")]
    stats = {"insert": {}, "skip": {}}

    def bump(kind, table):
        stats[kind][table] = stats[kind].get(table, 0) + 1

    with psycopg.connect(url, connect_timeout=5) as conn:
        if a.apply:
            import eemp_api as e
            e._ensure_studio_schema(conn)
        with conn.cursor() as cur:
            for path in a.firestore_export:
                data = json.loads(Path(path).read_text(encoding="utf-8"))
                for uid, d in items(data.get("users")):
                    uid = d.get("uid") or uid
                    if not ID_RE.match(uid or ""):
                        continue
                    if exists(cur, "studio_user_profiles", "uid", uid):
                        bump("skip", "studio_user_profiles"); continue
                    bump("insert", "studio_user_profiles")
                    if a.apply:
                        mode = d.get("preferredViewMode") if d.get("preferredViewMode") in ("bilingual", "en", "ar") else "bilingual"
                        cur.execute(
                            "INSERT INTO eemp.studio_user_profiles (uid,email,display_name,preferred_view_mode,created_at,updated_at) "
                            "VALUES (%s,%s,%s,%s,%s,%s) ON CONFLICT (uid) DO NOTHING",
                            (uid, str(d.get("email", ""))[:254], str(d.get("displayName", ""))[:120], mode, to_dt(d.get("createdAt")), to_dt(d.get("updatedAt"))),
                        )
                for pid, d in items(data.get("marketingPlans")):
                    if not ID_RE.match(pid or "") or not d.get("ownerId"):
                        continue
                    if exists(cur, "studio_marketing_plans", "id", pid):
                        bump("skip", "studio_marketing_plans"); continue
                    bump("insert", "studio_marketing_plans")
                    if a.apply:
                        payload = {k: v for k, v in d.items() if k not in ("ownerId", "createdAt", "updatedAt", "id")}
                        cur.execute(
                            "INSERT INTO eemp.studio_marketing_plans (id,owner_uid,status,data,created_at,updated_at) "
                            "VALUES (%s,%s,%s,%s::jsonb,%s,%s) ON CONFLICT (id) DO NOTHING",
                            (pid, str(d["ownerId"])[:128], str(d.get("status", "draft")), json.dumps(payload, ensure_ascii=False), to_dt(d.get("createdAt")), to_dt(d.get("updatedAt"))),
                        )
                for pid, d in items(data.get("customProductions")):
                    if not ID_RE.match(pid or "") or not d.get("ownerId"):
                        continue
                    if exists(cur, "studio_custom_productions", "id", pid):
                        bump("skip", "studio_custom_productions"); continue
                    bump("insert", "studio_custom_productions")
                    if a.apply:
                        payload = {k: v for k, v in d.items() if k not in ("ownerId", "createdAt", "updatedAt", "id")}
                        cur.execute(
                            "INSERT INTO eemp.studio_custom_productions (id,owner_uid,slug,data,created_at,updated_at) "
                            "VALUES (%s,%s,%s,%s::jsonb,%s,%s) ON CONFLICT (id) DO NOTHING",
                            (pid, str(d["ownerId"])[:128], str(d.get("slug", ""))[:64], json.dumps(payload, ensure_ascii=False), to_dt(d.get("createdAt")), to_dt(d.get("updatedAt"))),
                        )
            for d in scan_dirs:
                for f in sorted(Path(d).glob("*.json")):
                    raw = f.read_bytes()
                    digest = hashlib.sha256(raw).hexdigest()
                    if exists(cur, "legacy_import_archive", "content_sha256", digest):
                        bump("skip", f"archive:{f.name}"); continue
                    bump("insert", f"archive:{f.name}")
                    if a.apply:
                        cur.execute(
                            "INSERT INTO eemp.legacy_import_archive (source_name,content_sha256,payload) VALUES (%s,%s,%s::jsonb) "
                            "ON CONFLICT (content_sha256) DO NOTHING",
                            (str(f), digest, raw.decode("utf-8")),
                        )
        if a.apply:
            conn.commit()
    print(("APPLIED" if a.apply else "DRY-RUN"), json.dumps(stats, indent=2))


if __name__ == "__main__":
    main()
