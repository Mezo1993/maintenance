# Production Auth and Storage Recovery Inventory — 2026-12-07

## Scope

Read-only aggregate inspection of production Supabase project `ccypshhswmzsyevprzyt` to clarify whether legacy application users and attachment references are represented in Supabase Auth and Storage. No user identities, email addresses, object names, file contents, tokens, or credential values were selected.

## Confirmed aggregate results

A metadata query confirmed the `auth` and `storage` schemas and their standard tables exist. Aggregate counts returned:

| Source | Rows |
|---|---:|
| `auth.users` | 0 |
| `storage.buckets` | 0 |
| `storage.objects` | 0 |

A grouped bucket/object inventory also returned no rows.

Earlier read-only application-data inspection found 9 legacy application user records in `public.app_storage` (collection-based application store). Those records are not represented as Supabase Auth users at this time. This confirms a split between the legacy app user store and Supabase Auth, not that employee accounts have disappeared.

## Implications

1. The existing nine legacy application users must not be deleted, recreated, or automatically migrated. Authentication migration requires an explicit identity mapping and controlled transition plan.
2. Supabase Auth currently has no user records to include in an Auth user migration or backup. Future Auth adoption must account for preserving legacy user IDs, usernames, and application relationships without exposing or copying legacy password values into GitHub or chat.
3. Supabase Storage currently has no buckets or object rows. The app's previously inspected image-key references therefore must not be assumed to point to Supabase Storage.
4. Before backup planning, trace the deployed app's actual attachment/image resolution path and identify whether files are stored as Netlify assets, external object storage, embedded data, another service, or a legacy mechanism. Do not infer storage location from an `image_key` field name.
5. A database-only export will not protect external files. The backup inventory must include the actual storage provider and object bytes once identified.
6. No files or accounts were accessed or modified by this inspection.

## Relationship to prior evidence

- The legacy app previously loaded and authenticated its nine user records from the `users` collection in `app_storage`.
- The current source review found the browser application performing local username/password comparison against the loaded user collection, while the Netlify data handler did not verify a Supabase Auth bearer token.
- The current Supabase Auth count of zero is consistent with that source-level legacy authentication design; it does not prove what exact code is currently deployed to Netlify.

## Required next checks

1. Trace image/file reads and writes in the exact deployed frontend and Netlify function artifacts.
2. Identify external storage providers, deployment asset paths, or embedded/legacy image storage.
3. Produce an aggregate inventory of file references and resolved/missing references without revealing file names or contents.
4. Define an export procedure for the actual storage provider and verify file checksums in an isolated recovery environment.
5. Keep Auth migration blocked until a complete legacy identity mapping is approved and tested.

## Change record

Read-only metadata/count inspection and documentation only. No application rows, Auth users, Storage buckets/objects, credentials, schema, permissions, deployment, or files were changed.
