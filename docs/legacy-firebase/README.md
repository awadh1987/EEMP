# Legacy Firebase / Firestore artifacts (NOT used at runtime)

EEMP data now lives in local PostgreSQL (`eemp_db` + `eemp_tenant_<slug>`). Firebase Auth / Google Sign-In
and the Firestore client have been **fully removed** — sign-in is PostgreSQL (`/api/auth/*`, Super-Admin `<REDACTED>`).

These files are kept for reference / rollback only: `firestore.rules`, `firebase-blueprint.json`, `security_spec.md`.
Legacy Firestore snapshot import: see `scripts/legacy_import.py` (dry-run by default).

## Importing a live Firestore snapshot into PostgreSQL

Firestore database id of the legacy project: `ai-studio-3e59677d-5205-4dc4-9660-d0ba4f92ad65`
(removed from `firebase-applet-config.json`; pass it explicitly below).

```bash
# 1) READ-ONLY export (needs a service-account key with Datastore/Firestore viewer role; keep the file chmod 600)
cd /srv/eemp/app
GOOGLE_APPLICATION_CREDENTIALS=/path/key.json \
FIRESTORE_DATABASE_ID=ai-studio-3e59677d-5205-4dc4-9660-d0ba4f92ad65 \
node scripts/export_firestore_snapshot.mjs /root/firestore-snapshot.json

# 2) DRY-RUN (default; writes nothing). DATABASE_URL must be the local eemp_db DSN (loaded from the service env).
export DATABASE_URL="$(tr '\0' '\n' < /proc/$(systemctl show -p MainPID --value eemp-python)/environ | grep '^DATABASE_URL=' | cut -d= -f2-)"
/srv/eemp/venv/bin/python scripts/legacy_import.py --firestore-export /root/firestore-snapshot.json

# 3) APPLY (idempotent: ON CONFLICT DO NOTHING, original ids/owners/timestamps preserved)
/srv/eemp/venv/bin/python scripts/legacy_import.py --firestore-export /root/firestore-snapshot.json --apply
```

Guardrails: refuses any non-local DB host; JSON files in `.eemp-data/` are archived losslessly (sha256-deduplicated) into
`eemp.legacy_import_archive`.

## Auth cutover note

Firebase Auth/Google Sign-In and the Firestore client were removed; sign-in is PostgreSQL (`/api/auth/*`).
`export_firestore_snapshot.mjs` is kept only for historical snapshots: it needs `npm i --no-save firebase-admin` and a
local copy of the old project config as `firebase-applet-config.legacy.json` (`{"projectId": "gen-lang-client-0646275082"}`).
