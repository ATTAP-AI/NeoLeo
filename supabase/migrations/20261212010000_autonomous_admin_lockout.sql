-- Autonomous Mode: lock out repeated wrong admin passwords.
--
-- The admin password is the NEOLEO_ADMIN_TOKEN Edge Function secret. Each
-- wrong attempt is recorded here (by the same salted visitor hash as runs).
-- A visitor is locked out after 5 wrong attempts in 15 minutes, and everyone
-- after 30 wrong attempts in an hour, so a memorable password cannot be
-- guessed by trying many. Only the Edge Function can use these, as before.

create table if not exists public.auto_admin_fails (
  id       bigint generated always as identity primary key,
  visitor  text not null,
  at       timestamptz not null default now()
);
create index if not exists auto_admin_fails_at on public.auto_admin_fails (at);

alter table public.auto_admin_fails enable row level security;
revoke all on public.auto_admin_fails from anon, authenticated;

-- Is admin access locked for this visitor right now?
create or replace function public.auto_admin_locked(p_visitor text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_mine int; v_all int;
begin
  select count(*) into v_mine from auto_admin_fails
   where visitor = p_visitor and at > now() - interval '15 minutes';
  select count(*) into v_all from auto_admin_fails
   where at > now() - interval '1 hour';
  return jsonb_build_object('locked', v_mine >= 5 or v_all >= 30);
end $$;

-- Record a wrong password, and keep a day of history.
create or replace function public.auto_admin_failed(p_visitor text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  insert into auto_admin_fails (visitor) values (p_visitor);
  delete from auto_admin_fails where at < now() - interval '1 day';
  return jsonb_build_object('ok', true);
end $$;

revoke execute on function public.auto_admin_locked(text) from public, anon, authenticated;
revoke execute on function public.auto_admin_failed(text) from public, anon, authenticated;
grant execute on function public.auto_admin_locked(text) to service_role;
grant execute on function public.auto_admin_failed(text) to service_role;
