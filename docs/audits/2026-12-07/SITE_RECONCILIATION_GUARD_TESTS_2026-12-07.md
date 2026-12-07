# Site reconciliation guard tests — 2026-12-07

## Change under test

Added:
- `maintenance-site/netlify/functions/lib/site-reconciliation.js`
- `maintenance-site/test/site-reconciliation.test.js`

The pure helper is a fail-closed decision guard for a proposed legacy-to-canonical site mapping. It requires:
- a well-formed canonical site-ID catalogue;
- a proposed site ID that exactly exists in that catalogue;
- evidence verification explicitly set to true;
- non-empty, distinct reviewer and approver identifiers;
- confirmation that the source row has not changed since review;
- explicit approval.

It returns `approved_for_separate_execution_review`, not permission to write production. It performs no database, network, identity, evidence, or audit-register operations. The caller must obtain all booleans and identities from trusted systems; this helper does not authenticate or validate them.

## CI evidence

- Commit: `9ca5e00b041b2c56c1d7c2af38dbd10ce540251d`
- GitHub Actions run: [47756860300](https://github.com/Mezo1993/maintenance/actions/runs/47756860300)
- Job: `data-function` — success
- Browser bundle syntax check: success
- Node test suite: **132 passed, 0 failed, 0 cancelled, 0 skipped, 0 todo**

The 8 new test cases cover successful fully-gated review, malformed inputs/catalogue, non-canonical proposals, unverified evidence, non-independent reviewers, changed source row, missing explicit approval, and non-boolean/missing gates.

## Limitations

These are isolated unit tests. They do not prove that reviewer identities or evidence are genuine, that a controlled register exists, that a source row is locked, or that a production transaction is safe. The helper is not imported by the live Netlify handler and does not modify production data.

## Safety decision

No production query or mutation was performed as part of this helper change. No schema, RLS, grants, Auth users, memberships, Netlify configuration, merge, or deployment changed. PR #1 remains Draft.
