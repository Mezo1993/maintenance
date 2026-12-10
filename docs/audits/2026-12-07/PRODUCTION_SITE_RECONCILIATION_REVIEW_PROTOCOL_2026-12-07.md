# Production Site Reconciliation Review Protocol

**Date:** 2026-12-07  
**Scope:** Read-only review design for unresolved production site references  
**Environment:** Production metadata observations only; no production records were changed  
**Classification:** Anonymized aggregate report; no row identifiers, site names, usernames, descriptions, or payloads are included

## 1. Safety boundary

This document defines how unresolved references may be reviewed. It does not authorize or perform production updates.

- Do not infer a canonical site from a display name, partial text, old label, or current asset location alone.
- Do not bulk-update, delete, recreate, or overwrite production records.
- Preserve existing records and history. Any future correction must be attributable to a named reviewer, supported by evidence, and recorded in an append-only audit trail.
- A record remains unresolved until an authorized reviewer approves an exact canonical site ID.
- No database schema, RLS, grants, Auth identities, memberships, or application production settings are changed by this review.

## 2. Latest aggregate review scope

The latest documented metadata revalidation found:

| Collection / concern | Count | Current classification |
|---|---:|---|
| Purchase requests | 10 of 24 unresolved | 3 dangling equipment references; 7 without equipment or site reference |
| Spare parts | 45 of 97 unresolved | No equipment link; stored site reference did not match the current canonical site catalogue by ID, name, or known alias |
| Invoice headers | 25 of 51 unresolved | Header site reference did not match the current canonical site catalogue; 26 other headers contained equipment references, with 28 valid equipment links verified |
| User site assignments | 6 of 9 need review | 5 display-name-only matches; 1 unmatched; 3 exact canonical ID matches |
| Transfers | 2 of 5 incomplete references | Source site missing; all 5 had valid destination site references |
| Activity log | 109 records | Inspected record shape had no site/resource reference; classify as restricted global audit data until a trusted event-to-resource relationship exists |

These are aggregate counts from the latest recorded metadata inspection, not a claim that the live data cannot have changed since that inspection. Re-run a read-only aggregate check immediately before any future reconciliation batch.

## 3. Collection-specific handling

### 3.1 Purchase requests — 10 unresolved

- For the 3 records with dangling equipment references, verify whether the referenced asset exists under a current or historical identifier. Do not replace the reference automatically.
- For the 7 records without either an equipment reference or a site reference, require documentary evidence from the request originator or an authorized site/maintenance reviewer.
- If one request legitimately concerns multiple sites, retain that fact explicitly; do not force it into a single-site classification.

### 3.2 Spare parts — 45 unresolved

- The 45 records have no equipment relationship available to derive a site from.
- Require an approved warehouse/site source record, stocktake evidence, or other controlled business evidence.
- Do not infer a site's identity from the part description, quantity, current user, or a fuzzy match of legacy text.
- If stock is genuinely shared or central, record that as an explicit approved scope rather than assigning it to an arbitrary branch.

### 3.3 Invoice headers — 25 unresolved

- The invoice header carries its own site reference and may also contain an equipment ID array.
- The 26 headers with equipment arrays had 28 equipment references verified; all references resolved and their equipment sites agreed with the corresponding header site.
- For each of the remaining 25 headers, review the original invoice and accounting/source documentation. Where equipment links exist in related detail rows, verify those relationships independently before approving a site mapping.
- Do not rewrite invoice headers or related spare-part rows as a bulk operation.

### 3.4 User site assignments — 6 needing review

- Five records matched only by display name; one did not match.
- Display names are not authorization-grade identifiers. Duplicate normalized site display names exist in the current catalogue.
- Confirm each account's authorized site assignment with the responsible manager and the system administrator.
- Do not change roles, account status, login credentials, or site memberships during this data-reference review.
- Keep exact canonical site IDs as the only accepted final assignment key.

### 3.5 Transfers — 2 missing source site

- Destination references were valid for all five reviewed transfers.
- The current equipment location matched the recorded destination for all five; this does not prove transfer lifecycle completion.
- The records inspected did not contain a usable status/stage field. Therefore, do not infer whether a transfer is pending, completed, cancelled, or historical.
- Recover source-site evidence from the transfer document or authorized handover record. Preserve original source/destination facts and movement history.

### 3.6 Activity log — 109 records

- The inspected shape did not provide a dependable site/resource reference.
- Treat the log as global restricted audit information, accessible only through the approved security-audit path, until a trustworthy event-to-resource mapping is designed and verified.
- Do not manufacture site ownership for historical events based on the current state of an asset or user.

## 4. Required evidence and approval contract

A future correction proposal must include all of the following, kept in a controlled review record:

1. Collection and opaque record reference (not published in this repository).
2. Current reference category: exact ID, legacy label, dangling relationship, missing relationship, or conflicting relationship.
3. Evidence source and date (for example, approved source document, stocktake, signed handover, or accountable manager confirmation).
4. Proposed canonical site ID, checked against the current authoritative site catalogue.
5. Reviewer identity and approval timestamp.
6. Independent second-person approval for user access assignments, financial records, and inventory ownership changes.
7. Before/after values and reason, retained in an append-only audit event.
8. A reversible, narrowly scoped execution plan and post-change verification query.

A mapping proposal is **not** an approved mapping. No fuzzy, nearest-name, or majority-based automatic resolution is permitted.

## 5. Decision outcomes

Each reviewed record must receive exactly one review outcome:

- **APPROVED_EXACT_SITE:** evidence supports one exact canonical site ID.
- **APPROVED_MULTI_SITE:** evidence supports multiple sites and the application model can safely represent that scope.
- **RETAIN_GLOBAL_RESTRICTED:** record is genuinely global or its historical site cannot be established safely.
- **UNRESOLVED_NEEDS_EVIDENCE:** more source evidence is required.
- **CONFLICT_ESCALATE:** trusted sources disagree; stop and escalate without changing the record.

Only the first two outcomes may be considered for a future controlled correction, and only after the necessary technical design and explicit production approval.

## 6. Verification gates before any future write

Before a production correction is even proposed for execution:

- Re-run read-only counts and confirm the target set has not changed.
- Confirm a recent backup exists and that its restoreability is evidenced in an isolated environment.
- Confirm the proposed mapping against the current canonical site catalogue.
- Confirm the application can preserve concurrent writes and does not overwrite whole JSON collections.
- Define a per-record update strategy, audit trail, idempotency, and rollback procedure.
- Test the exact correction on a separate environment with representative synthetic data.
- Obtain explicit approval for the exact production change, target set, and execution window.

If any gate fails, stop. Do not execute a partial or guessed correction.

## 7. Current disposition

**No production data was modified.** The records remain in their current state pending evidence-based review. This protocol is documentation only and does not integrate the site resolver into the live Netlify handler or change Supabase security settings.
