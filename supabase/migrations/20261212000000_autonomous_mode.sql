-- Autonomous Mode: settings, kill switch and daily limits for the shared key.
--
-- Only the neoleo-autonomous Edge Function touches these tables, through the
-- functions below with the service role. Row Level Security is on with no
-- policies, and the functions are not executable by anon or authenticated
-- users, so the browser cannot read or change anything here.

create table if not exists public.auto_settings (
  id                  int primary key default 1 check (id = 1),
  shared_key_enabled  boolean not null default true,   -- the admin kill switch
  per_visitor_daily   int not null default 10,          -- runs per visitor per UTC day
  global_daily        int not null default 300,         -- runs per UTC day, all visitors
  max_calls_per_run   int not null default 6,           -- 1 plan + up to 5 critiques
  updated_at          timestamptz not null default now()
);
insert into public.auto_settings (id) values (1) on conflict (id) do nothing;

-- One row per run on the shared key. `visitor` is a salted SHA-256 of the
-- visitor's IP address, never the address itself.
create table if not exists public.auto_runs (
  id          uuid primary key default gen_random_uuid(),
  visitor     text not null,
  day         date not null default (now() at time zone 'utc')::date,
  calls       int not null default 1,
  created_at  timestamptz not null default now()
);
create index if not exists auto_runs_day_visitor on public.auto_runs (day, visitor);

alter table public.auto_settings enable row level security;
alter table public.auto_runs enable row level security;
revoke all on public.auto_settings from anon, authenticated;
revoke all on public.auto_runs from anon, authenticated;

-- What a visitor has left today.
create or replace function public.auto_status(p_visitor text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s auto_settings;
  v_today date := (now() at time zone 'utc')::date;
  v_mine int; v_all int;
begin
  select * into s from auto_settings where id = 1;
  select count(*) into v_all from auto_runs where day = v_today;
  select count(*) into v_mine from auto_runs where day = v_today and visitor = p_visitor;
  return jsonb_build_object(
    'enabled', s.shared_key_enabled,
    'visitorLeft', greatest(s.per_visitor_daily - v_mine, 0),
    'globalLeft', greatest(s.global_daily - v_all, 0),
    'perVisitorDaily', s.per_visitor_daily,
    'maxRounds', s.max_calls_per_run - 1);
end $$;

-- Start a run on the shared key, or say why not.
create or replace function public.auto_start_run(p_visitor text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s auto_settings;
  v_today date := (now() at time zone 'utc')::date;
  v_mine int; v_all int; v_id uuid;
begin
  -- Lock the settings row so concurrent starts are counted one at a time.
  select * into s from auto_settings where id = 1 for update;
  if not s.shared_key_enabled then
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;
  select count(*) into v_all from auto_runs where day = v_today;
  if v_all >= s.global_daily then
    return jsonb_build_object('ok', false, 'reason', 'global_limit');
  end if;
  select count(*) into v_mine from auto_runs where day = v_today and visitor = p_visitor;
  if v_mine >= s.per_visitor_daily then
    return jsonb_build_object('ok', false, 'reason', 'visitor_limit');
  end if;
  insert into auto_runs (visitor) values (p_visitor) returning id into v_id;
  -- Keep a month of history.
  delete from auto_runs where day < v_today - 31;
  return jsonb_build_object('ok', true, 'run', v_id,
    'visitorLeft', s.per_visitor_daily - v_mine - 1,
    'maxRounds', s.max_calls_per_run - 1);
end $$;

-- Count one more model call against a run. Refused when the run is unknown,
-- belongs to another visitor, is over 30 minutes old, has used its calls, or
-- the shared key has been switched off since it started.
create or replace function public.auto_use_run(p_run uuid, p_visitor text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s auto_settings;
  v_calls int;
begin
  select * into s from auto_settings where id = 1;
  if not s.shared_key_enabled then
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;
  update auto_runs set calls = calls + 1
   where id = p_run and visitor = p_visitor
     and calls < s.max_calls_per_run
     and created_at > now() - interval '30 minutes'
  returning calls into v_calls;
  if v_calls is null then
    return jsonb_build_object('ok', false, 'reason', 'run_invalid');
  end if;
  return jsonb_build_object('ok', true, 'calls', v_calls);
end $$;

-- Admin: read settings and today's usage, optionally changing settings.
-- The Edge Function checks the admin token before calling this.
create or replace function public.auto_admin(
  p_enabled boolean default null,
  p_per_visitor int default null,
  p_global int default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s auto_settings;
  v_today date := (now() at time zone 'utc')::date;
  v_runs int; v_calls int; v_visitors int;
begin
  update auto_settings set
    shared_key_enabled = coalesce(p_enabled, shared_key_enabled),
    -- (least/greatest skip NULLs, so test for NULL first)
    per_visitor_daily  = case when p_per_visitor is null then per_visitor_daily
                              else greatest(least(p_per_visitor, 1000), 0) end,
    global_daily       = case when p_global is null then global_daily
                              else greatest(least(p_global, 100000), 0) end,
    updated_at = case when p_enabled is null and p_per_visitor is null and p_global is null
                      then updated_at else now() end
   where id = 1
  returning * into s;
  select count(*), coalesce(sum(calls), 0), count(distinct visitor)
    into v_runs, v_calls, v_visitors
    from auto_runs where day = v_today;
  return jsonb_build_object(
    'sharedKeyEnabled', s.shared_key_enabled,
    'perVisitorDaily', s.per_visitor_daily,
    'globalDaily', s.global_daily,
    'updatedAt', s.updated_at,
    'today', jsonb_build_object('runs', v_runs, 'calls', v_calls, 'visitors', v_visitors));
end $$;

revoke execute on function public.auto_status(text) from public, anon, authenticated;
revoke execute on function public.auto_start_run(text) from public, anon, authenticated;
revoke execute on function public.auto_use_run(uuid, text) from public, anon, authenticated;
revoke execute on function public.auto_admin(boolean, int, int) from public, anon, authenticated;
grant execute on function public.auto_status(text) to service_role;
grant execute on function public.auto_start_run(text) to service_role;
grant execute on function public.auto_use_run(uuid, text) to service_role;
grant execute on function public.auto_admin(boolean, int, int) to service_role;
