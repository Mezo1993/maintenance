# Endpoint-to-Action and Collection-Scope Matrix — 2026-12-07

**Status:** Static design audit only. No runtime integration or production change.  
**Branch:** `maintenance/security-remediation-2026-12-06`

## 1. Evidence reviewed

Current branch files were re-read:

- `maintenance-site/netlify/functions/data.js` — blob `7d9b6ef6a78df337a7dee8bcc4229bd19fb2787b`
- `maintenance-site/netlify/functions/lib/authorization-policy.js` — blob `69ce22ebf20e7774c4dcbd6c7ce7d08b903359f1`
- `maintenance-site/netlify/functions/lib/site-resolution.js` — blob `5d75d91d3f9644bb751336f48b279cefe5a2d8cf`

The handler remains a generic whole-array GET/POST endpoint and does not import either helper. The matrices below describe the missing future contract, not currently enforced permissions.

## 2. Critical integration finding

The current handler exposes generic collection operations rather than business actions. There is no trustworthy route-level mapping such as `POST /work-orders/:id/close` → `work_order.close`. Therefore, a route/action matrix must be implemented before the helper can protect real operations.

Do not add `authorize()` once around the existing whole-array GET or POST. Collection reads must filter each record using its trusted resolved scope and the caller's action; writes must identify one record and one permitted command, then validate related records and concurrency state.

## 3. Role/action coverage already present in the policy helper

Canonical role names in the helper are the six approved roles:

- مدير النظام
- مدير الصيانة
- مهندس الصيانة
- مشرف الصيانة
- الفني
- مسؤول الصيانة

The helper currently contains actions for operational/audit reads, work-order lifecycle/assignment/execution, fault triage/diagnosis, PM, inventory counts/adjustments, purchase requests, supplier workflows, transfers, spare parts, user account/role management, and security administration.

Important policy semantics:
- System administrator is granted `operational.read`, but the helper still requires non-empty resource site scope and membership for that action. Global actions are only `user.role.manage`, `security.manage`, and `security_audit.read`; global account management is a special case. This means global cross-site operational dashboards are **not actually granted** by the current helper despite the role's operational-read entry.
- Technician read/execute/technical-update and selected operational actions require the trusted server to supply `assignedToUserId === actor.userId`. A collection-level call without per-record assignment resolution must fail.
- Maintenance-manager account management remains site-scoped; role/security management is global admin-only.
- Cross-site operations require every resource site to be included in the trusted actor's site membership.

## 4. Endpoint/action matrix to implement

The HTTP paths below are illustrative logical endpoints. They do not exist yet. The action names refer to constants in `authorization-policy.js` unless marked **MISSING ACTION**.

| Logical endpoint / command | Collection(s) | Required action | Role policy already present | Trusted resource scope | Additional enforcement |
|---|---|---|---|---|---|
| GET current profile | users | **MISSING ACTION:** `user.profile.read` | No explicit self-profile action | Target must equal verified principal's mapped app-user ID | Return allowlisted profile only; never password fields |
| GET site directory / dashboard overview | sites + scoped aggregates | **MISSING ACTION:** `site.directory.read` / `dashboard.global.read` | No clear separate global oversight permission | Authorized site IDs; optional separate admin global read permission | Global read must not imply global write; dashboard queries must aggregate only authorized rows |
| GET equipment list / detail | equipment | `operational.read` or new `equipment.read` | All six have operational.read | equipment.site_id | Per-record filter; pagination; field projection |
| POST equipment create | equipment | **MISSING ACTION:** `equipment.create` | Not represented | Proposed site_id validated against trusted membership | Immutable asset/barcode rules; duplicate prevention; audit |
| PATCH equipment fields | equipment | **MISSING ACTION:** `equipment.update` | Not represented | Existing equipment.site_id, and destination site if location changes | Field-level allowlist; immutable identifiers; optimistic version |
| Archive / retire equipment | equipment | **MISSING ACTION:** `equipment.retire` | Not represented | Existing equipment.site_id | No permanent delete; lifecycle state and reason required |
| GET work-order list/detail | workorders + equipment | `work_order.read` | All roles listed | Resolve through linked equipment.site_id; technician also assignedToUserId | Filter each record; orphan fails closed; do not trust client site_id |
| POST open work order | workorders + equipment | `work_order.open` | Manager, engineer | Linked equipment site | Validate equipment, required fields, request linkage, idempotency |
| POST assign/reassign | workorders + users | `work_order.assign` or `work_order.assign_override` | Supervisor assign; manager override | Work-order equipment site and target technician's authorized membership | Persist assignment; verify active target; immutable assignment event; prevent client-supplied actor |
| PATCH technician execution | workorders | `work_order.execute` + `work_order.technical_update` | Technician; also engineering technical update | Equipment site + persisted assignment | Field allowlist; assignment must be active; append execution history |
| POST close work order | workorders + equipment + spareparts | `work_order.close` plus closure validation | Manager, engineer, supervisor | Equipment site; related parts same/authorized site | Required close evidence; performer/approver; version check; preserve closed cycle |
| POST reopen work order | workorders | `work_order.reopen` | Manager, engineer | Equipment site | Reason required; create new cycle; never erase prior closure evidence |
| POST technical diagnosis / severity | workorders | `fault.technical_diagnosis`, `fault.severity_assess` | Engineer | Equipment site | Technical fields only; record provenance |
| POST fault triage / priority | workorders | `fault.observation`, `fault.coordinate`, `fault.operational_triage`, `priority.set`, `priority.recommend`, `priority.approve_critical` | Role-specific | Equipment site | Critical priority approval and safety isolation workflow |
| GET PM plan | pmplans + equipment | `operational.read` | All roles listed | Linked equipment site; helper supports equipment link | Resolve linked equipment; orphan fail closed |
| POST define PM plan | pmplans + equipment | `pm.define` | Engineer | Equipment site | Checklist/frequency validation |
| POST approve PM plan | pmplans | `pm.approve` | Manager | Equipment site | Approval version and actor |
| POST distribute PM plan | pmplans + users | `pm.distribute` | Supervisor | Equipment site | Assignment and schedule validation |
| POST execute PM task | pmplans + workorders | `pm.execute` | Technician | Equipment site + trusted assignment | Readings/checklist evidence and timestamps |
| POST schedule/track PM | pmplans | `pm.schedule_track` | Officer | Equipment site | Scheduling does not imply technical approval |
| GET spare parts | spareparts | `operational.read` | All roles listed | Direct site_id; optionally linked equipment consistency | Unresolved legacy site references remain restricted |
| POST request spare part | spareparts + workorders | `spare_part.request` | Technician | Part site and work-order site | Quantity/reason; no stock balance mutation |
| POST receive/use spare part | spareparts + workorders | `spare_part.receive` / `spare_part.use` | Technician | Site + assigned work order where applicable | Movement ledger; no direct balance edit |
| POST approve spare-part exception | spareparts | `spare_part.manager_approval` | Manager | Part site | Approval evidence |
| POST engineering/supervisor spare review | spareparts | `spare_part.engineering_review` / `spare_part.supervisor_review` | Engineer / supervisor | Part site | Distinct review state and actor |
| POST inventory count/review | spareparts | `inventory.count_record` / `inventory.count_review` | Supervisor | Part site | Count variance evidence |
| POST inventory adjustment approval | spareparts | `inventory_adjustment.approve` | Manager | Part site | Before/after, reason, actor, approver, transaction ledger |
| GET purchase requests | purchaserequests | `operational.read` or new `purchase_request.read` | All roles listed | Validated request/equipment/part/requester relationship | 10/24 unresolved in last metadata audit; unresolved rows restricted |
| POST create purchase request | purchaserequests | `purchase_request.create` | Technician, officer | Requester and related site/equipment | Idempotency; requester derived from principal |
| POST justify/technical review/track/approve | purchaserequests | `purchase_request.justify`, `purchase_request.technical_review`, `purchase_request.track`, `purchase_request.maintenance_approve` | Supervisor / engineer / officer / manager | Request's validated site | Separate states; manager final approval |
| GET transfer | transfers + equipment/accessories | **MISSING ACTION:** `transfer.read` | No dedicated read action | Both source and destination sites | Both site memberships; missing source is restricted |
| POST request/coordinate transfer | transfers + equipment | **MISSING ACTION:** `transfer.request`; `equipment_transfer.coordinate` | Officer/supervisor coordinate | Source and destination sites | Validate both sites and current equipment location |
| POST transfer technical review/evidence | transfers + equipment | `equipment_transfer.technical_review` / `equipment_transfer.evidence` | Engineer / technician | Both sites; technician assignment/context as applicable | Evidence-only step must not move asset |
| POST approve transfer | transfers + equipment | `equipment_transfer.approve` | Manager | Both source and destination memberships | Final approval; no location update until receipt |
| POST handover / destination receipt | transfers + equipment | **MISSING ACTION:** `transfer.handover` / `transfer.receive` | Role must be explicitly defined | Source actor for handover; destination actor for receipt | Preserve chain of custody; update location only after verified receipt |
| GET invoices | invoices + equipment | **MISSING ACTION:** `invoice.read` | No invoice-specific action | Invoice.site_id must match all linked equipment sites | 25/51 unresolved site references in last metadata audit remain restricted |
| POST create/update invoice | invoices + image keys | **MISSING ACTION:** `invoice.create` / `invoice.update` | No invoice-specific action | Invoice site and linked equipment | Atomic metadata/attachment references; idempotency; size/type validation |
| GET invoice/part image | image keys + owning record | **MISSING ACTION:** `attachment.read` | No attachment action | Resolve parent invoice/part and its site | Never authorize by key format alone; short-lived access |
| POST image upload/delete | image keys + owning record | **MISSING ACTION:** `attachment.create` / `attachment.delete` | No attachment action | Parent record scope | Content inspection, size limits, lifecycle retention, no orphan uploads |
| GET operational activity | activitylog | `audit.read` | All roles listed | Event's immutable resource/site references | Existing 109-event shape lacks site/resource refs; legacy history restricted |
| GET security audit | security audit store | `security_audit.read` | System admin | Global security audit | Separate from operational history; sensitive field projection |
| POST activity event | activitylog | **No client action** | No client role | Server derives actor/resource/site | Server-authored append-only event; same transaction/outbox |
| GET user directory | users | **MISSING ACTION:** `user.directory.read` | No explicit role matrix | Authorized site(s); admin global only if approved | Minimal fields; no password/hash/token material |
| POST/edit/disable account | users | `user.account.manage` | Admin and manager in helper | Manager target user site-scoped; admin global | Admin can manage roles separately; manager cannot change role/security |
| Change role/permissions | users/roles | `user.role.manage` | System admin only | Global security action | Explicit approval, audit, no bulk reassignment |
| Global security/session controls | Auth/session system | `security.manage` | System admin only | Global | Re-authentication, high-assurance audit |
| Read readings/devices (future) | readings/device registry | **MISSING ACTIONS** | Not in current scope | Equipment site + device-to-equipment link | Do not activate until device identity/ingestion design approved |

## 5. Collection resolver coverage and known mismatches

The current `site-resolution.js` is a pure helper and not connected to the API.

| Collection | Resolver behavior | Audit concern / required decision |
|---|---|---|
| equipment | Requires direct valid `site_id` | Matches current equipment model |
| workorders | Resolves linked equipment; if no equipment ID, falls back to record site | Existing production records had equipment links, no own site_id; missing/orphan links must fail closed |
| pmplans | Resolves linked equipment; fallback direct site | Existing records have equipment links |
| purchaserequests | Included in equipment-linked set | Some records lack equipment/site or have dangling equipment; resolver must also validate requester/part relationships; unresolved rows restricted |
| spareparts | Included in equipment-linked set, but if no equipment it requires record site | 45/97 legacy records had unresolved site references; current helper will fail closed for unknown site, which is correct but needs exception workflow |
| invoices | Direct site and all equipment links must match | 25/51 unresolved site refs; helper validates direct site and equipment arrays |
| transfers | Requires valid from/to sites and valid asset link; returns both sites | Production inventory found 2 missing source sites and no lifecycle status; restricted until individually understood |
| accessories | Requires direct site; if linked equipment, requires matching site | Last count was zero; do not activate merely because resolver exists |
| users | Requires direct site | User auth principal mapping and directory projection need separate logic; this resolver is not sufficient for self-profile |
| activitylog | Global-restricted | Correct fail-closed posture until event linkage is reliable |
| sites | Global-restricted | Needs explicit separate site-directory/global oversight action |
| readings | Equipment-linked | Last count zero; future scope only |

**Potential design defect to resolve before use:** `EQUIPMENT_LINKED` includes `spareparts` and `purchaserequests`. If a record contains an `equipment_id`, the resolver requires that equipment record and rejects a mismatched direct `site_id`. This is fail-closed, but it does not validate a request linked only to a spare-part record or requester site. Those relationship paths need explicit resolution rules before endpoints are implemented.

## 6. Gaps in the current authorization vocabulary

The following action families are missing or too broad to safely map to distinct commands:

- Equipment: read/create/update/retire/relocate.
- Site directory and dashboard overview, including explicit global read-only oversight decision for system admin.
- User self-profile read and scoped user directory read.
- Invoice read/create/update/attachment operations.
- Transfer request, handover, receipt, and dedicated read.
- Attachment read/upload/delete.
- Explicit purchase-request read.
- Device/readings read and device administration (future only).
- A dedicated read for collection rows that are not work orders.
- Explicit export actions; export must not silently bypass row-level filtering or field projections.

Do not solve these gaps by reusing `OPERATIONAL_READ` for every endpoint indefinitely. Add the smallest action vocabulary that corresponds to business commands and resource types, then test explicit allow and deny cases for every role.

## 7. Scope decisions that require business confirmation

These are unresolved policy decisions, not code changes:

1. **System administrator global operational visibility:** approved role definition says general oversight. Current helper's `OPERATIONAL_READ` is still site-scoped. Decide whether to add a separate global read-only dashboard/report action. It must not allow global operational writes.
2. **Maintenance manager visibility:** current policy requires explicit site membership. Do not make manager automatically global.
3. **Technician list view:** the technician must receive only assigned work orders; list filtering must happen server-side per row using trusted persisted assignment.
4. **Supervisor close authority:** helper grants close; closure evidence validator and approval semantics must distinguish supervisor verification from the actual performer/approver fields.
5. **Transfer handover/receipt:** define which role may record source handover and destination receipt. Do not infer from the current helper's generic coordinate/evidence actions.
6. **Account directory:** define whether manager can see all users in assigned sites, and which personal fields are visible. Never expose authentication secrets.
7. **Exports:** decide whether admin may export all sites, and ensure all other exports are scope-filtered. Exports should have a separate auditable action.

## 8. Implementation sequence (design only)

1. Freeze the logical endpoint list and action names.
2. Resolve the six policy decisions above.
3. Add unit tests for action coverage and site-scope resolution, including every unresolved legacy shape.
4. Implement a server-side principal resolver using verified Auth subject mapping and trusted current memberships.
5. Implement narrow record-level command handlers with per-record site resolution, field allowlists, version checks, idempotency, and server-authored audit.
6. Test against isolated data with all six roles and multi-site/cross-site cases.
7. Prove backup/restore and concurrent-write behavior.
8. Only then request explicit approval for any production migration or rollout.

## 9. Safety decision

No source code, tests, database schema/data, Auth users, RLS, grants, roles, memberships, Netlify configuration, merge, or deployment were changed by this audit.

**Production remains NOT READY.** Keep PR #1 Draft. This matrix is a design artifact, not evidence of runtime authorization.
