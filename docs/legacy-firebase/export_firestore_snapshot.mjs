#!/usr/bin/env node
// READ-ONLY Firestore -> JSON snapshot for scripts/legacy_import.py. Writes/deletes nothing in GCP.
//   GOOGLE_APPLICATION_CREDENTIALS=/path/key.json FIRESTORE_DATABASE_ID=<db id> \
//   node scripts/export_firestore_snapshot.mjs /root/firestore-snapshot.json
import { initializeApp, cert, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { readFileSync, writeFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(new URL('./firebase-applet-config.legacy.json', import.meta.url), 'utf8'));
const out = process.argv[2] || 'firestore-snapshot.json';
const databaseId = process.env.FIRESTORE_DATABASE_ID || '(default)';
const app = initializeApp({ projectId: cfg.projectId, credential: applicationDefault() });
const db = getFirestore(app, databaseId);

const plain = (v) => {
  if (v && typeof v.toDate === 'function') return v.toDate().toISOString();
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  return v;
};
const snapshot = {};
for (const name of ['users', 'marketingPlans', 'customProductions']) {
  const snap = await db.collection(name).get();
  snapshot[name] = Object.fromEntries(snap.docs.map((d) => [d.id, plain(d.data())]));
  console.log(`${name}: ${snap.size} documents`);
}
writeFileSync(out, JSON.stringify(snapshot, null, 2), { mode: 0o600 });
console.log('Wrote', out);
