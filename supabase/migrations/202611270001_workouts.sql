-- Only the server function can access this table. Browser roles have no privileges.
create table if not exists public.sotochka_workouts (
 id uuid primary key default gen_random_uuid(),
 participant_id text not null check (participant_id in ('person1','person2','person3')),
 activity_type text not null check (activity_type in ('йога','стрейчинг','пилатес','бег','велосипед','бассейн','силовая/зал','табата','степ','другое')),
 custom_activity text not null default '' check (char_length(custom_activity)<=60),
 activity_date date not null,
 comment text not null default '' check (char_length(comment)<=300),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 request_key uuid not null unique,
 check (activity_type<>'другое' or char_length(btrim(custom_activity))>0)
);
alter table public.sotochka_workouts enable row level security;
revoke all on public.sotochka_workouts from anon, authenticated;
grant select,insert,update,delete on public.sotochka_workouts to service_role;
create or replace function public.sotochka_validate_workout() returns trigger
language plpgsql set search_path = '' as $$
declare
 local_today date := (statement_timestamp() at time zone 'Asia/Yekaterinburg')::date;
 week_start date := date_trunc('week',statement_timestamp() at time zone 'Asia/Yekaterinburg')::date;
begin
 if TG_OP in ('UPDATE','DELETE') then
  if old.activity_date < week_start or old.activity_date > local_today then
   raise exception 'Записи завершённых недель доступны только для просмотра';
  end if;
 end if;
 if TG_OP='DELETE' then return old; end if;
 if new.activity_date < greatest(week_start,date '2026-11-09') or new.activity_date > local_today then
  raise exception 'Разрешены только дни текущей недели до сегодняшнего дня по Тюмени';
 end if;
 if TG_OP='UPDATE' then
  if new.participant_id<>old.participant_id or new.id<>old.id or new.request_key<>old.request_key or new.created_at<>old.created_at then
   raise exception 'Нельзя менять владельца и служебные поля записи';
  end if;
 end if;
 new.updated_at := statement_timestamp();
 return new;
end $$;
revoke all on function public.sotochka_validate_workout() from public;
drop trigger if exists sotochka_validate on public.sotochka_workouts;
create trigger sotochka_validate before insert or update or delete on public.sotochka_workouts
for each row execute function public.sotochka_validate_workout();
-- Obtain the date from PostgreSQL rather than a device clock.
create or replace function public.sotochka_today() returns text
language sql stable set search_path = '' as $$
 select to_char(statement_timestamp() at time zone 'Asia/Yekaterinburg','YYYY-MM-DD');
$$;
revoke all on function public.sotochka_today() from public,anon,authenticated;
grant execute on function public.sotochka_today() to service_role;

-- Membership is controlled by the owner, never by editable user_metadata.
create table if not exists public.sotochka_members (
 user_id uuid primary key references auth.users(id) on delete cascade,
 participant_id text not null unique check (participant_id in ('person1','person2','person3'))
);
alter table public.sotochka_members enable row level security;
revoke all on public.sotochka_members from anon, authenticated;
grant select on public.sotochka_members to service_role;
