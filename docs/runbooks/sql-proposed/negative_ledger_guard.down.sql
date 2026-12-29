-- ROLLBACK of negative_ledger_guard.up.sql. Removes only the trigger and its function; no data is touched.
drop trigger if exists app_storage_guard_negative_ledger on public.app_storage;
drop function if exists public.app_storage_guard_negative_ledger();
