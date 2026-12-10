# Equipment Register, Spare-Parts Inventory, and Transfer UI Review

**Date:** 2026-12-07  
**Scope:** Current shipped browser bundle UI configuration  
**Artifact:** `maintenance-site/app.js` blob `72a7cabe725e9f655039fb8e670748b1e2c273a8`  
**Classification:** Confirmed UI contract gaps and validation mismatch; source-level review only

## 1. Executive summary

The current UI supports a basic equipment register, spare-parts list, accessories, and a simple inter-site transfer form. However, the current editor contracts are narrower than the enterprise asset/inventory workflow required.

Confirmed findings:
1. Equipment editor exposes name/code, description, type, model, plate, barcode, operating status, technical condition, site (for the all-site/admin view), purchase year, and purchase value. It does not expose a dedicated serial-number field, warranty information, or the exported `asset_no` field in its editable field definition.
2. Spare-parts editor labels the equipment association as optional, but its save validator rejects a record unless a valid equipment is selected. This prevents creating an unassigned/central-stock spare-part record through this editor.
3. Transfer editor captures asset/accessory, source site, destination site, date, and reason, but does not capture separate manager approval, source handover, destination acceptance, receiver identity, or lifecycle event evidence.
4. Transfer persistence and asset-location update remain separate operations as documented in the existing transfer/concurrency audit; this report does not retest the live write path.

## 2. Equipment register

The current equipment editor's field definition includes:
- `name` (displayed as equipment code)
- `desc`
- `type`
- `model`
- `plate`
- `barcode`
- `status`
- `condition`
- `site_id` (shown in the all-site mode)
- `purchaseYear`
- `purchaseValue`

The export-column definition additionally includes `asset_no`, but the inspected editor's `fieldsDef` does not expose `asset_no` for editing.

Not exposed in the inspected editor:
- dedicated manufacturer serial number;
- warranty start/end and warranty provider;
- commissioning/installation date;
- supplier/manufacturer details as structured references;
- criticality/operational risk classification;
- maintenance responsibility/contract reference.

This is a UI-field inventory only. It does not prove those properties are absent from stored records or other workflows. Do not create new fields or backfill data before a legacy record-shape inventory.

## 3. Spare-parts inventory validation mismatch

The spare-parts editor's equipment field label says it is optional. However, the validation function rejects save when `equipment_id` is missing or does not resolve in the current equipment lookup.

Consequences:
- a central store item not yet assigned to a particular equipment item cannot be created through this form;
- general consumables and shared stock cannot be represented naturally unless they are artificially linked to an equipment item;
- the UI's stated optionality conflicts with actual save behavior.

**Classification:** Confirmed UI validation/label mismatch. Whether equipment association should truly be optional is a business rule that needs to be confirmed. The data model and site ownership rules should support site/warehouse stock independent of equipment if that is the intended operating model.

The current spare-parts editor also captures quantity, unit price, brand, country, equipment association, invoice reference, and received date. VAT and total are recalculated by the UI before save. This is not evidence of server-side financial validation.

## 4. Transfer workflow

The current transfer editor exposes:
- equipment or accessory;
- source site;
- destination site;
- transfer date;
- reason.

It does not expose explicit approval, source handover confirmation, destination receipt/acceptance, receiver identity, transfer evidence, or an immutable sequence of lifecycle events.

The isolated transfer lifecycle helper defines those richer states, but it uses a different camelCase contract and is not connected to the current UI/API. Direct integration is not approved until a lossless adapter is defined and the two-step transfer/location persistence risk is addressed with transactional or version-checked server operations.

## 5. Recommended direction (design only)

### Equipment
- Preserve current identifiers and unknown fields.
- Introduce a canonical asset profile only after mapping legacy `name`, `asset_no`, `barcode`, `plate`, and any existing serial-number variants.
- Treat serial number and asset number as distinct concepts; never copy one into the other automatically.
- Add warranty/commissioning/supplier/criticality fields only after requirements and legacy data shape are verified.

### Inventory
- Decide whether stock is warehouse/site-owned independently of equipment.
- If yes, make equipment association optional and add a separate issue/consumption transaction linking a part to a work order/equipment.
- Keep quantity adjustments attributable and auditable; do not permit silent direct quantity overwrites for production stock.
- Validate VAT, totals, and stock movement on the server in a future approved design.

### Transfers
- Adopt a request → approval → source handover → destination receipt → completion lifecycle.
- Require both source and destination scopes for cross-site transfer actions.
- Record actor, time, evidence, and asset version at each stage.
- Change the asset's current site only after accepted destination receipt, atomically with transfer completion.

## 6. Required next checks

1. Metadata-only inventory of actual equipment and spare-parts object field names, without reading values.
2. Reconcile current equipment identifiers and any serial/warranty variants without normalization writes.
3. Confirm central-stock vs equipment-attached inventory policy.
4. Review actual transfer event/field shapes and historical transfer records before any adapter.
5. Add tests for unassigned stock, invalid equipment references, duplicate identifiers, and transfer partial-failure recovery.
6. Keep all proposed changes behind an isolated test environment and explicit approval gates.

## 7. Non-actions

No production record payloads were read or changed. No SQL, schema, migration, RLS, grants, Auth, role/site assignment, runtime code, UI, CI, Netlify configuration, deployment, or PR merge occurred.
