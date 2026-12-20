# 07 — Financial Reports Audit

**Audit Date:** 2026-12-20  
**Scope:** Audit of all financial statements, operational accounting reports, calculation accuracy, drill-down, filtering, and export capabilities across `eemp_api.py` and `src/components/AccountingSystemHub.tsx`.

---

## 1. Financial Statement & Report Coverage Matrix

| Report / Statement | Audit Status | Severity | Implementation Evidence | Key Deficiencies |
| :--- | :--- | :---: | :--- | :--- |
| **Trial Balance (`ميزان المراجعة`)** | `IMPLEMENTED BUT DEFECTIVE` | `CRITICAL` | `AccountingSystemHub.tsx:101-134,840-885` | Computed client-side from `_load_commerce_snapshot`'s `LIMIT 300` JEs (`eemp_api.py:3150`); no date-range/period filter; silently breaks >300 JEs. |
| **Income Statement / P&L (`قائمة الدخل`)** | `IMPLEMENTED BUT DEFECTIVE` | `CRITICAL` | `AccountingSystemHub.tsx:138-146,890-975` | Same `LIMIT 300` client-side truncation risk; no period/date filter (`YTD`/`MTD`/custom); no comparative period column. |
| **General Ledger Listing (`دفتر الأستاذ`)** | `PARTIALLY IMPLEMENTED` | `HIGH` | `AccountingSystemHub.tsx` (`ledger` tab) | Capped at latest 300 entries; no running account balance per account, no account filter, no pagination or date search. |
| **Balance Sheet (`الميزانية العمومية`)** | `MISSING` | `HIGH` | None | Core IAS 1 statement absent (`Assets = Liabilities + Equity` view does not exist). |
| **Cash Flow Statement (`قائمة التدفقات النقدية`)** | `MISSING` | `HIGH` | None | Core IAS 7 statement (Operating / Investing / Financing cash flows) absent. |
| **Statement of Changes in Equity** | `MISSING` | `MEDIUM` | None | Core IAS 1 equity movement statement absent. |
| **Notes to Financial Statements** | `MISSING` | `MEDIUM` | None | No policy disclosures or account breakdown schedules. |
| **AR Aging & Customer Statements** | `MISSING` | `HIGH` | None | Invoices store `due_date` (`eemp_api.py:2991`), but no 0–30 / 31–60 / 61–90 / 90+ aging table or per-customer statement exists. |
| **AP Aging & Vendor Statements** | `MISSING` | `HIGH` | None | No AP sub-ledger or vendor bill tracking exists. |
| **VAT Return & Tax Reconciliation** | `MISSING` | `HIGH` | KPI card (`2100` balance, `L149,466`) only | No period-filtered taxable sales vs. VAT collected vs. input VAT report for tax filing. |
| **Bank Reconciliation Report** | `MISSING` | `HIGH` | None | No book-vs-bank statement reconciliation view. |
| **Budget vs. Actual / Client Profitability** | `MISSING` | `MEDIUM` | None | No budgets and no `client_id` dimension on journal entries. |

---

## 2. Calculation & Accuracy Audit (Client-Side vs. SQL)

### 2.1 How Balances Are Currently Computed (`AccountingSystemHub.tsx:101-149`)
1. `App.tsx:3363` calls `GET /api/commerce/snapshot?tenantSlug=<slug>`.
2. `_load_commerce_snapshot` (`eemp_api.py:3146-3154`) executes:
   ```sql
   SELECT id, entry_number, date, description, source_type, source_ref, tenant_slug, lines, created_at_ms
   FROM eemp.accounting_journal_entries
   WHERE tenant_slug = %s
   ORDER BY created_at_ms DESC LIMIT 300;
   ```
3. `AccountingSystemHub.tsx:101-134` loops over `snapshot.journalEntries` in JavaScript (`Number` floats via `round2`), sums `debitUsd` and `creditUsd` per `accountCode`, and computes `net = normalSide === 'debit' ? totalDebit - totalCredit : totalCredit - totalDebit`.
4. Top KPI cards (`L138-149`) read directly from that client-side `trialBalance`:
   - `saasRevenueUsd = balanceOf('4010')`
   - `oneTimeRevenueUsd = balanceOf('4020')`
   - `totalExpensesUsd = sum(type === 'expense')`
   - `netProfitUsd = totalRevenueUsd - totalExpensesUsd`
   - `receivablesUsd = balanceOf('1100')`
   - `vatPayableUsd = balanceOf('2100')` (verified consistent with `DEFAULT_CHART_OF_ACCOUNTS:2857` and `commerce_create_invoice:3262`).

### 2.2 Why Current Reported Figures Cannot Be Trusted at Scale
- **Hard Truncation Cliff (`LIMIT 300`):** At entry #301, entry #1 vanishes from `trialBalance`, silently altering Cash, AR, VAT, Revenue, and Net Profit while `trialBalance.isBalanced` may **still falsely display "Balanced / متوازن 100%"** (because each dropped JE was itself balanced!).
- **No Period Cutoff (`All-Time Only`):** P&L sums all returned entries regardless of fiscal year or quarter — there is no closing boundary separating FY2025 from FY2026.
- **Static FX Display Distortion:** Switching the currency toggle (`USD` → `SAR`/`AED`/`YER`) multiplies historical USD balances by a hardcoded constant (`landingDefaults.ts:200`) rather than historical transaction rates or closing-date rates (IAS 21).
- **Opening-Balance Clarity (Verified Positive):** When `invoices`, `journalEntries`, and `expenses` are all `0`, `AccountingSystemHub.tsx:507-521` now renders an explicit bilingual status banner confirming the 13-account COA is initialized with `0.00` opening balances.

---

## 3. Drill-Down, Search & Export Capabilities

| Capability | Current Status | Evidence / Gap |
| :--- | :---: | :--- |
| **CSV Export** | `PARTIALLY IMPLEMENTED` | Basic client-side CSV download exists in `AccountingSystemHub.tsx`, bounded to the `LIMIT 200/300` snapshot slice. |
| **Print / PDF** | `PARTIALLY IMPLEMENTED` | Browser `window.print()` only; no structured server-side PDF financial statement layout with headers, period dates, preparer/approver signatures, or bilingual Arabic RTL PDF rendering. |
| **Excel (`.xlsx`) Export** | `MISSING` | No multi-sheet workbook export (TB + P&L + Balance Sheet + GL). |
| **Drill-Down to Source Docs** | `MISSING` | Clicking a Trial Balance row does not open the filtered Account Ledger, and clicking a GL `sourceRef` (`INV-...` / `EXP-...`) does not open the underlying source invoice/expense modal. |
| **Search, Date Filters & Pagination** | `MISSING` | No server-side query parameters (`?fromDate=&toDate=&accountCode=&page=`) on `/api/commerce/snapshot` or report endpoints. |
