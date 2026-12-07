# Production Backup and Recovery Readiness Review — 2026-12-07

## Executive status

**Status: NOT VERIFIED / RELEASE BLOCKER.** The available Supabase organization metadata reports the organization on the Free plan. Supabase's current official backup documentation states that automatic daily database backups are provided for Pro, Team, and Enterprise projects; Free-plan projects should regularly export their data using the Supabase CLI `db dump` command and maintain off-site backups.

This does not prove that no manually created exports exist elsewhere. It does mean we have no verified evidence in the available connected tools of a current, complete, restorable backup for the live production project.

## Evidence collected (read-only)

- Production project ref: `ccypshhswmzsyevprzyt`.
- Project status: `ACTIVE_HEALTHY`.
- Organization: `Maintenance department`.
- Organization plan/tier returned by Supabase: `free` / `tier_free`.
- Supabase project branch listing returned no development branches.
- Available connected Supabase tools expose project metadata, SQL, advisors, and branch operations, but no read-only endpoint to list production backup artifacts or PITR recovery points.
- No backup export, restore, PITR enablement, project clone, or database write was initiated.
- No Supabase access token or database password was requested, read, or stored.

## Official platform behavior and implications

According to Supabase's official Database Backups documentation:
- Automatic daily database backups are provided for Pro, Team, and Enterprise plans.
- Free-plan projects should regularly export data with Supabase CLI `db dump` and keep off-site backups.
- Database backups do not include objects stored through the Storage API; they include only database metadata about those objects.
- Restoring a backup in place makes the project inaccessible during the restore process.
- Restoring an older point can lose transactions accepted after that point unless those writes are separately reconciled.
- Supabase offers a restore-to-new-project feature for eligible paid-plan projects with physical backups enabled; availability and cost must be checked before considering it.

Official references:
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/reference/cli/supabase-db-dump
- https://supabase.com/docs/guides/platform/clone-project

## Required backup package for this application

A production recovery package must cover more than the PostgreSQL database:

1. **Database logical export:** schema, data, constraints, indexes, functions, triggers, policies, grants, and required database metadata. Verify the export includes all required schemas and objects, including Auth-related data only through a supported, authorized method.
2. **Supabase Storage objects:** export all referenced buckets/objects, preserving object keys and verifying file bytes/checksums. A SQL dump alone is insufficient.
3. **Configuration inventory:** Auth providers/settings, redirect URLs, SMTP configuration references (never secrets in Git), Storage bucket policies, Edge Functions, secrets inventory, API settings, and relevant project configuration.
4. **Application release state:** exact Git commit, Netlify deploy identity, function bundle, environment variable names and secret ownership (not secret values), and deployment configuration.
5. **Recovery reconciliation:** preserve writes accepted after the backup timestamp. A restore must not simply roll production back and discard later activity.
6. **Restore verification:** restore into a separate isolated project/environment first; verify schema, row counts, relationships, object availability, Auth identity continuity, and application read-only smoke tests.

## Safe execution plan

### Step 1 — Verify whether off-site exports already exist
Check the organization's approved backup location and operator records for a recent database export and matching Storage export. Record timestamps, sizes, SHA-256 checksums, encryption status, retention, and responsible owner. Do not upload secrets or data exports to this Git repository.

### Step 2 — If no verified backup exists, create one through an authorized operator
Use an approved workstation and the official Supabase CLI process documented by Supabase. Confirm the CLI version and inspect the exact `db dump --help` options before running commands. Keep output encrypted and outside the application repository. Never paste access tokens, database passwords, connection strings, or dump contents into chat or GitHub.

Export Storage objects separately using an approved method. Record object counts and checksums without exposing private file contents.

### Step 3 — Prove recovery in isolation
Use a separate project or approved isolated database. Do not restore over production. Confirm schema, aggregate row counts, referential integrity, application compatibility, and Storage object availability. Preserve the production project untouched.

### Step 4 — Establish an ongoing backup policy
Choose an appropriate paid plan/PITR or a scheduled off-site export strategy only after reviewing cost, retention, RPO/RTO, data residency, and operational ownership. No plan upgrade or paid add-on is authorized by this report.

## Explicit stop conditions

Do not:
- invoke Supabase's in-place `restore_project` operation;
- restore an older backup over production;
- reset, recreate, pause, clone, or otherwise alter the production project;
- create a paid plan/add-on or incur costs;
- run unreviewed backup commands on the production host;
- place database dumps, Storage files, credentials, or personal data in GitHub;
- claim recovery readiness until a separate restore test succeeds.

Any production restore, project plan change, PITR purchase, or operational downtime requires explicit approval and a reconciliation/rollback plan.

## Conclusion

The production project is online, but backup readiness is not established. Given the Free-plan organization metadata and absence of verified export/restore evidence, backup and recovery remain a critical unresolved operational gate. The next safe action is to verify whether recent encrypted database and Storage exports already exist in the approved off-site location, then prove restoration in isolation.

## Change record

Documentation and read-only metadata review only. No production data, database schema, permissions, Auth, Storage objects, backup configuration, restore operation, plan, billing, GitHub merge, Netlify setting, or deployment was changed.
