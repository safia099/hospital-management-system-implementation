-- Each authenticated student owns a separate fictional clinic.
create table public.patients (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 70),
  phone text not null check (phone ~ '^03[0-9]{9}$'),
  unique(owner_id,id)
);

create table public.doctors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 70),
  specialty text not null check (char_length(btrim(specialty)) between 2 and 60),
  unique(owner_id,id)
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  patient_id uuid not null,
  doctor_id uuid not null,
  starts_at timestamptz not null,
  status text not null default 'Confirmed' check (status in ('Confirmed','Cancelled')),
  foreign key (owner_id,patient_id) references public.patients(owner_id,id),
  foreign key (owner_id,doctor_id) references public.doctors(owner_id,id),
  check (extract(minute from starts_at at time zone 'Asia/Karachi') in (0,30)
    and extract(second from starts_at at time zone 'Asia/Karachi') = 0
    and extract(hour from starts_at at time zone 'Asia/Karachi') between 9 and 16)
);

-- Partial indexes enforce conflicts even if two browser tabs book at once.
create unique index doctor_slot on public.appointments(owner_id,doctor_id,starts_at)
  where status='Confirmed';
create unique index patient_slot on public.appointments(owner_id,patient_id,starts_at)
  where status='Confirmed';

create function public.validate_clinic_time() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status='Confirmed' and new.starts_at <= now() then
    raise exception 'Select a future appointment.' using errcode = '22007';
  end if;
  return new;
end;
$$;
create trigger valid_clinic_time before insert or update on public.appointments
  for each row execute function public.validate_clinic_time();

alter table public.patients enable row level security;
alter table public.doctors enable row level security;
alter table public.appointments enable row level security;
revoke all on public.patients, public.doctors, public.appointments from anon, public, authenticated;
grant select,insert,update,delete on public.patients, public.doctors, public.appointments to authenticated;
create policy own_patients on public.patients for all to authenticated
 using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy own_doctors on public.doctors for all to authenticated
 using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy own_appointments on public.appointments for all to authenticated
 using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
