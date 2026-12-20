# 08 — Security and Internal Control Audit

**Audit Date:** 2026-12-20  
**Scope:** Evaluation of authentication, tenant isolation, RBAC, Segregation of Duties (SoD), approval/posting/reversal controls, period lock permissions, audit trail, and fraud/duplicate prevention for EEMP accounting.

---

## 1. Verified Security Strengths (`IMPLEMENTED`)

| Control | Status | Evidence & Live Verification |
| :--- | :---: | :--- |
| **Physical DB-per-Tenant Isolation** | `IMPLEMENTED` | Each workspace connects via `connect_tenant_db(tenant)` (`eemp_tenant_eemp` vs. `eemp_tenant_auslob`). Read-only inspection confirmed `auslob` has zero `accounting_*` tables initialized by `eemp` operations. |
| **Strict Tenant Scope Guard** | `IMPLEMENTED` | `_resolve_commerce_tenant` (`eemp_api.py:3184`) and `commerce_snapshot` (`L3207`) call `require_authenticated_scope(..., allow_all=False)` (`L989`), rejecting cross-tenant tokens and blocking platform super-admin access to isolated tenant `auslob` (`403` live-verified). |
| **Portal Client Isolation** | `IMPLEMENTED` | `_reject_portal_client(request, tenant)` (`L1184,3196,3208`) blocks client portal tokens from all `/api/commerce/*` endpoints (`403` live-verified on `pu_7ffd46bd358048fb`). |
| **Unauthenticated Denial** | `IMPLEMENTED` | Unauthenticated `GET /api/commerce/snapshot` and `POST /api/commerce/*` return `401` (live-verified). |
| **CSRF & Same-Origin Protection** | `IMPLEMENTED` | Cookie-authenticated state-changing requests require HMAC double-submit `eemp_csrf` cookie + `X-CSRF-Token` + same-origin check (`eemp_api.py:895-913`). |
| **No Client-Side Firebase / Secrets Leakage** | `IMPLEMENTED` | `dist/` zero-Firebase grep gate verified `0` matches for `firebase|firestore|firebaseapp.com`. |

---

## 2. Internal Control Deficiencies & Risks

### 2.1 Granular Accounting RBAC & Segregation of Duties (SoD) — `MISSING` (`HIGH`)
- **Evidence:** `_resolve_commerce_tenant` (`eemp_api.py:3184-3197`) verifies only two coarse conditions: (1) authenticated user belongs to the target tenant, and (2) user is not a portal client (`_reject_portal_client`).
- **Gap:** There are **no accounting-specific permissions** (e.g., `accounting:view`, `accounting:invoice.create`, `accounting:payment.record`, `accounting:expense.create`, `accounting:journal.post`, `accounting:journal.approve`, `accounting:period.lock`).
- **SoD Violation:** A single workspace staff user can create a fake vendor expense (`POST /api/commerce/expenses`), create/settle a client invoice, and post a manual adjustment journal (`POST /api/commerce/journal-entries`) with zero second-person review or monetary threshold limit.

### 2.2 Approval, Posting & Reversal Controls — `MISSING` (`HIGH`)
- **Evidence:** `eemp_api.py:3213-3471` posts every invoice, payment, expense, and manual JE immediately to the live ledger as final.
- **Gap:**
  - No `draft → submitted → approved → posted` state machine.
  - No multi-level approval workflow (e.g., expenses `> $1,000` or manual JEs requiring Finance Manager approval).
  - No reversal endpoint (`POST /api/commerce/journal-entries/{id}/reverse`) or credit-note workflow, forcing manual unlinked corrections.
  - No database-level immutability trigger preventing direct `UPDATE`/`DELETE` on posted `accounting_journal_entries`.

### 2.3 Period Lock Permissions — `MISSING` (`CRITICAL`)
- **Evidence:** No `accounting_periods` table and no `accounting:period.close` / `accounting:period.reopen` permission exists anywhere in `eemp_api.py`.
- **Risk:** Even after monthly management reports or VAT filings are submitted, any workspace staff member can post entries dated in prior months/years with no lock rejection or controller override audit event.

### 2.4 Financial Audit Trail & Change History — `MISSING` (`HIGH`)
- **Evidence:** Although `eemp.governance_audit_logs` exists (`eemp_api.py:1501,1754,14558`) and is exposed via `list_workspace_governance_audit_logs` (`L15466`), **none of the 4 accounting write handlers (`L3213, 3297, 3366, 3424`) insert an audit log entry**.
- **Schema Gap:** `accounting_invoices`, `accounting_expenses`, and `accounting_journal_entries` (`L2972-3028`) have **no `created_by`, `approved_by`, `updated_at`, or `ip_address` columns**.
- **Risk:** Complete loss of non-repudiation — cannot attribute financial postings to specific operator user IDs/emails.

### 2.5 Duplicate Transaction & Control-Account Abuse Prevention — `MISSING` (`CRITICAL`)
- **Duplicate Risk:** No `Idempotency-Key` enforcement, no `UNIQUE (tenant_slug, invoice_number)` / `UNIQUE (tenant_slug, reference)` constraint, and no duplicate vendor+amount+date expense check.
- **Control-Account Bypass:** `commerce_create_journal_entry` (`L3444`) accepts any code present in `accounting_accounts`, allowing operators to post arbitrary manual JEs directly to `1100` (AR) or `2100` (VAT Payable), causing the General Ledger to permanently diverge from the `accounting_invoices` sub-ledger.

---

## 3. Control Readiness Summary

| Control Pillar | Current Rating | Blocking Enterprise Go-Live? |
| :--- | :---: | :---: |
| Multi-Tenant & Portal Isolation | **Strong (`IMPLEMENTED`)** | No |
| CSRF & Transport Auth | **Strong (`IMPLEMENTED`)** | No |
| Accounting RBAC & Maker-Checker SoD | **Absent (`MISSING`)** | **Yes** |
| Approval, Posting & Reversal Lifecycle | **Absent (`MISSING`)** | **Yes** |
| Period Lock Enforcement | **Absent (`MISSING`)** | **Yes** |
| Financial Audit Trail (`created_by` + `governance_audit_logs`) | **Absent (`MISSING`)** | **Yes** |
| Idempotency & Control-Account Locks | **Absent (`MISSING`)** | **Yes** |
