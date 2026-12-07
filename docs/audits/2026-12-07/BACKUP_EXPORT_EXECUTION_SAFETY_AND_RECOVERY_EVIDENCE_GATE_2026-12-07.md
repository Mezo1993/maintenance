# Backup Export Execution Safety and Recovery Evidence Gate — 2026-12-07

## Status
**Not recovery-ready. No backup artifact or successful restore has been evidenced.** This is a procedural revalidation, not a backup operation.

## Fresh platform/source evidence
- Re-read production project metadata: `ccypshhswmzsyevprzyt` remains `ACTIVE_HEALTHY`, PostgreSQL 17.6.1.166.
- The previously documented organization metadata reports Free tier. The current Supabase backup documentation says automatic daily backups are for Pro, Team, and Enterprise; Free projects should regularly export with Supabase CLI `db dump` and keep off-site copies. See https://supabase.com/docs/guides/platform/backups and https://supabase.com/kb/faqs/platform/free-plan-backups.
- No connected read-only Supabase action exposes a list of manual export artifacts, backup timestamps, PITR points, or restore test results. This is an observability limitation, not proof that no backup exists.
- Production Supabase Storage was previously counted at zero buckets and zero objects. This does not mean the application has no images: 45 legacy image-key rows (42 invoice + 3 spare-part) were found in `public.app_storage`, totalling 9,069,519 JSONB bytes. The inspected branch stores image payloads as JSONB in the database.
- The deployed Netlify artifact identity is not verified, so recovery validation must reconcile deployed code with this branch before relying on source-derived assumptions.

## CLI v3 safety requirement
Supabase's 2026-11-04 CLI v3 breaking change makes database commands target the local stack by default. The `--remote` flag is required to target a hosted project; legacy `--linked`, `--project-ref`, and `--db-url` flags are deprecated. Therefore:
- Do not copy/paste an old CLI backup command without first checking the installed CLI version and `supabase db dump --help`.
- For a future authorized export, explicitly verify the target project and use the currently documented remote-targeting syntax. Do not use `--yes` to bypass confirmation.
- Never put connection strings, access tokens, database passwords, dumps, or image payloads in GitHub or chat.

Official changelog: https://supabase.com/changelog?types=breaking-change

## Required evidence before declaring backup readiness
1. Identify the approved off-site backup location and its owner.
2. Verify a recent encrypted database export, timestamp, file size, SHA-256, retention, and successful completion record.
3. Verify that the export includes all required schema/data and especially `public.app_storage.value` JSONB image payloads; avoid exposing the payloads during validation.
4. Separately verify configuration inventory and application release identity (Git commit, Netlify deploy/function identity, environment variable names and secret ownership; never record secret values).
5. Restore the export into an isolated environment, never over production. Compare aggregate table/key-family counts, referential checks, JSONB byte totals, and representative image rendering.
6. Record recovery point objective (RPO), recovery time objective (RTO), restore operator, and a reconciliation procedure for all writes accepted after the backup timestamp.

## Stop conditions
- No export, restore, PITR activation, plan upgrade, project clone, SQL write, Storage write, production configuration change, or deployment was performed.
- Do not run an in-place restore or roll production back to an older point. Such a restore may cause downtime and discard accepted later writes unless separately reconciled.
- Do not assume database export alone covers Supabase Storage API objects; re-check bucket/object counts and deployed implementation at the time of the actual backup.

## Next action
The next practical gate is an owner/operator check of the approved off-site backup location and its latest encrypted database-export record. If none exists, prepare a separately reviewed export procedure on an approved workstation, with explicit target verification and an isolated restore destination before any production backup command is run.

## Change record
Read-only metadata and documentation review. No production data, database schema, permissions, Auth, Storage, backups, restore state, billing, Netlify, deployment, merge, or application runtime changed.
