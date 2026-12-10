# Frontend Source Recovery Revalidation — 2026-12-07

## Scope and safety
Read-only Git history and file inspection. No application file, database, account, permission, Netlify setting, or production deployment was changed. This report is documentation only.

## Confirmed repository facts

1. Historical readable frontend source exists at commit `f381a7b31eaf3d3bc1c5af490023186ecb11f9e8`, path `maintenance-site/index.html`. It is a full React 18.2 + ReactDOM + Babel Standalone page and was 2,245 lines / approximately 119 KB in the earlier repository inventory. It includes the legacy `ImportPanel` implementation.
   - https://github.com/Mezo1993/maintenance/blob/f381a7b31eaf3d3bc1c5af490023186ecb11f9e8/maintenance-site/index.html

2. Commit `3df7a2ed7eb1af8d0023846fec95f94c34d76718` removed the historical `maintenance-site/index.html`; at that commit the path is an empty blob (SHA `e69de29...`).
   - https://github.com/Mezo1993/maintenance/commit/3df7a2ed7eb1af8d0023846fec95f94c34d76718

3. Commit `c7839f6ad78c7588c1af32cac342ac37b9603be8` subsequently added a new 68-line HTML shell and `maintenance-site/app.js`. The shell loads `app.js?v=1793097450361`; the app.js blob at this commit is 317,046 characters (blob SHA `72777108e4502853e64e5c2e1596a9f061dc20e6`). The commit diff shows the HTML shell addition, while GitHub did not provide a textual app.js patch.
   - https://github.com/Mezo1993/maintenance/commit/c7839f6ad78c7588c1af32cac342ac37b9603be8

4. The current default-branch HTML shell has blob SHA `16b6692a1f4038d4d8a5ff11df07c317c04297b7`, is approximately 5.3 KB, and loads `app.js?v=1793099656692`. The current default-branch app.js has blob SHA `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0` and is approximately 314,781 characters. The same current app.js blob is present at commit `9c3474464d6b3394dcf58acf3668ab01a6eac694`.
   - https://github.com/Mezo1993/maintenance/blob/main/maintenance-site/index.html
   - https://github.com/Mezo1993/maintenance/blob/main/maintenance-site/app.js

5. The checked current `maintenance-site/app.js.map` path returns 404. No `package.json`, lockfile, or recognizable build configuration was found by the earlier repository inventory/search. Absence from this inspected path/search is not proof that no external build process or local source archive exists.

6. The older readable source at `f381a7b` is not the same artifact as the current deployment entry point. The current shell and compiled bundle were introduced later. The historic source predates the shell/bundle transition and may contain behavior not present in the current bundle or omit later changes.

7. Additional branch comparison: `security-fixes` and `security-hardening` both contain the same current default-branch app.js blob SHA `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`, the same HTML shell SHA, and no adjacent source map or package manifest at the checked paths. The remediation branch contains its intentionally modified app.js blob SHA `72a7cabe725e9f655039fb8e670748b1e2c273a8` (314,841 characters), while retaining the same HTML shell. This branch-only difference must not be mistaken for a recovered readable source tree.

## Assessment

- **Confirmed:** readable historical source is recoverable from Git history.
- **Confirmed:** the current app is served from a small HTML shell plus a compiled/minified `app.js`.
- **Confirmed:** no source map was found at the expected adjacent path.
- **Not established:** exact source revision and build command that generated the current 314,781-character bundle.
- **Not established:** byte-for-byte or full behavioral equivalence between the historic 2,245-line source and the current compiled bundle.
- **Not established:** whether the currently deployed Netlify artifact exactly matches the GitHub default branch or a particular commit. The Netlify status/deploy configuration still needs independent verification.

## Static text/feature-marker comparison (heuristic; not a functional test)

A read-only comparison was run between the full historical source at `f381a7b` (119,476 characters) and the current default-branch bundle at `main` (314,781 characters). After decoding JavaScript Unicode escape sequences, a simple quoted-string extractor found 273 unique Arabic string literals in the historical source and 191 in the bundle; 134 matched exactly and 139 historical literals did not match exactly. This metric is only a search aid: minification, string concatenation, template interpolation, changed wording, and runtime construction can all create false differences. It must not be interpreted as 139 missing features.

Specific marker check: the historical source contains the identifier `ImportPanel`; the current bundle text does not. This agrees with the prior static bundle audit that the old named ImportPanel component is absent from the shipped bundle, but does not by itself establish whether an equivalent import workflow exists under another implementation. The bundle still contains other import/export and merge markers, so these workflows must be traced individually rather than assuming all import behavior was removed.

This comparison does not establish source equivalence or justify restoration. A proper next comparison must map each historical component/handler to the current bundle's runtime behavior and test all read/write flows against a sanitized fixture in an isolated environment.

## Feature trace: full-data import versus equipment-file merge

A focused static trace was performed for the historical `ImportPanel`, `MergeEquipmentPanel`, and `Reports` components against the current default-branch bundle after decoding Unicode escapes.

- Historical `ImportPanel` is a distinct full-data restore/import workflow. Its implementation accepts pasted JSON, parses the payload, validates that it is an object, writes the included collection keys through the server-list save path, then asks the user to reload. Its visible prompts include “النص الملصق ليس JSON صالحًا”, “الصق هنا النص الذي نسخته بزر (تصدير نسخة كاملة)”, and “استيراد الآن”.
- The current bundle retains a separate equipment-file import/merge workflow (`MergeEquipmentPanel` equivalent): visible strings include “استيراد الأصول”, “دمج معدات من ملف”, and “إضافة الناقص فقط”. This is not a replacement for full-data restore.
- The current bundle's report/export UI retains “تصدير نسخة كاملة (نسخ للحافظة)” and the report category labels for equipment, work orders, PM, purchase requests, spare parts, invoices, accessories, transfers, and readings.
- The current bundle contains no exact full-data-import prompts above and no `ImportPanel` identifier. In the inspected current report/export component, the full-data export action is present, while no corresponding pasted-JSON import action is present.

**Finding classification:** strong static evidence that the historical full-data import/restore UI was removed or is no longer reachable in the current shipped bundle; the equipment-only merge workflow remains. This is not proof that the backend has no other restore mechanism. The old full-data importer also appears to write collections through the existing array save mechanism, so restoring it without redesign could reintroduce stale-write/partial-write risks. Do not restore the old importer as-is.

**Recommendation:** preserve this as a documented functional gap. If a user-facing restore/import feature is required, design a separate controlled restore workflow with preview, schema/version validation, explicit conflict handling, idempotency, audit trail, and safe handling of images; test only against a disposable isolated fixture. Never use it to overwrite live collections wholesale.

## Current remediation-branch bundle cross-check

A second focused marker comparison was run against the current remediation-branch bundle (blob SHA `72a7cabe725e9f655039fb8e670748b1e2c273a8`, 314,841 raw characters; Unicode-decoded text approximately 273,386 characters), not only against `main`.

- The remediation-branch bundle does not contain the literal fallback password `admin123`; the default-branch bundle inspected for historical comparison still does. This is consistent with the already-recorded remediation that removed the hardcoded fallback administrator from the branch bundle. It does not prove authentication is secure; the legacy client-side user/password model and unauthenticated data loading remain separate risks.
- The remediation-branch bundle still contains the full-data export marker and the equipment-file merge/import markers, but not the historical full-data-import prompt “استيراد الآن”. This supports the full-data importer gap noted above.
- The six-role approved design is not implemented in the bundle: the literal “مشرف الصيانة” was absent from both the historical source and the remediation bundle, and prior static role mapping inspection found only the five legacy role labels. The pure six-role authorization helper remains separate and is not wired to the browser bundle or live data API.

The historical source itself contains the old `admin123` fallback, so it is demonstrably unsafe to restore wholesale even aside from its age and unverified equivalence.

## Exact role and section constants in the remediation bundle

The Unicode-decoded current remediation bundle exposes this role-rank object in readable text:

```js
var ROLE_RANK = {
  فني: 0,
  "مسؤول صيانة": 1,
  "مهندس صيانة": 2,
  "مدير الصيانة": 3,
  أدمن: 4
};
function rankOf(user) {
  return ROLE_RANK[user && user.role_name] ?? 0;
}
```

The actual minified identifiers are different, but the values above are the exact decoded object semantics. The object has five legacy roles; the approved `مشرف الصيانة` role is not represented, and unknown roles fall back to rank 0. This is a confirmed client-side authorization/UI compatibility gap. It is not a statement that role assignments were changed or that unauthorized access has been exploited.

The same bundle maps these operational sections: equipment, workorders, pmplans, purchaserequests, transfers, spareparts, users, sites, invoices, accessories, and readings. Their Arabic labels are present. The prior trace therefore isolates the full-data restore UI as a missing workflow while the core operational section labels remain present; this is not a full behavioral regression test of those pages.

## Decision — do not restore or replace source yet

Do not copy the historical HTML over the current shell, do not replace `app.js`, and do not hand-edit the minified bundle. A replacement could remove later UI functionality, alter data workflows, or disrupt the live system.

## Safe next steps

1. Continue commit-level comparison of the readable source, intermediate bundle versions, and current bundle; enumerate semantic differences before considering restoration.
2. Search available Git tags, branches, artifacts, and local project archives for the exact source and build metadata that generated the current bundle.
3. Recover the exact deployed commit and Netlify build context read-only before preparing any candidate rebuild.
4. If source reconstruction is necessary, perform it on a separate branch and isolated preview. Preserve the current bundle unchanged as a rollback artifact; compare all screens, data keys, save paths, and existing workflows before requesting approval.
5. Keep the six-role authorization and site-isolation remediation separate from source restoration; restoring readable source does not secure the current API or database.

## Status
Documentation/research only. No production, database, Netlify, user, or permission changes. No merge or deployment authorized.
