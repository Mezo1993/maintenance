-- PROPOSED, NOT APPLIED ANYWHERE. Needs the owner's explicit approval before it is run on any Supabase project.
-- Purpose: fence against the OLD published server (and any other writer) appending a NEGATIVE line to the stock ledger.
-- Rule: a write to app_storage key 'stockledger' is rejected when it introduces a negative-qty line (by move_id) that the stored value did not
--       already contain. Existing legacy negative lines stay valid and untouched; other keys are not affected; no data is read or changed.
-- Failure mode is fail-closed: the old server gets an error (SQLSTATE 23514) instead of silently writing a negative quantity.
create or replace function public.app_storage_guard_negative_ledger() returns trigger
language plpgsql set search_path = pg_catalog, public as $f$
declare bad int;
begin
  if new.key is distinct from 'stockledger' then return new; end if;
  if jsonb_typeof(new.value) is distinct from 'array' then return new; end if;
  select count(*) into bad
  from jsonb_array_elements(new.value) e
  where jsonb_typeof(e->'qty') = 'number' and (e->>'qty')::numeric < 0
    and not exists (
      select 1
      from jsonb_array_elements(case when tg_op = 'UPDATE' and jsonb_typeof(old.value) = 'array' then old.value else '[]'::jsonb end) o
      where o->>'move_id' = e->>'move_id' and jsonb_typeof(o->'qty') = 'number' and (o->>'qty')::numeric < 0);
  if bad > 0 then raise exception 'negative_ledger_not_allowed' using errcode = '23514'; end if;
  return new;
end $f$;

drop trigger if exists app_storage_guard_negative_ledger on public.app_storage;
create trigger app_storage_guard_negative_ledger before insert or update on public.app_storage
  for each row execute function public.app_storage_guard_negative_ledger();
