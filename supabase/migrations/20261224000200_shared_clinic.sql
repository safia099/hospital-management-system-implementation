-- Add one shared clinic to the existing SE282 project. No records are removed.
create schema if not exists clinic_private;
revoke all on schema clinic_private from public,anon,authenticated;
grant usage on schema clinic_private to authenticated;

create table clinic_private.settings (
 singleton boolean primary key default true check(singleton),
 admin_id uuid not null references auth.users(id) on delete restrict
);
-- Bind this installation to the owner of the verified demo patient.
insert into clinic_private.settings(admin_id) values ('4a29ed0b-d329-4722-add6-33b281098e57');

create table clinic_private.staff(
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(trim(name)) between 2 and 70),
 job text not null check(job in ('Nurse','Receptionist')),
 doctor_id uuid references public.doctors(id) on delete restrict,
 check ((job='Nurse')=(doctor_id is not null))
);
create table clinic_private.links(
 account uuid primary key references auth.users(id) on delete cascade,
 job text not null check(job in ('Doctor','Nurse','Receptionist','Patient')),
 record_id uuid not null unique
);
create table clinic_private.blocks(
 doctor_id uuid references public.doctors(id) on delete cascade,
 starts_at timestamptz not null,
 primary key(doctor_id,starts_at)
);
create table clinic_private.events(
 id uuid primary key default gen_random_uuid(),
 at_time timestamptz default now(),
 patient_id uuid references public.patients(id) on delete cascade,
 doctor_id uuid references public.doctors(id) on delete cascade,
 message text not null
);
revoke all on all tables in schema clinic_private from public,anon,authenticated;
alter table public.appointments drop constraint appointments_status_check;
alter table public.appointments add constraint clinic_status check(status in ('Confirmed','Checked in','Ready','Completed','Cancelled'));
-- Keep the existing confirmed-booking indexes. These cover the whole visit lifecycle.
create unique index clinic_doctor_busy on public.appointments(owner_id,doctor_id,starts_at) where status<>'Cancelled';
create unique index clinic_patient_busy on public.appointments(owner_id,patient_id,starts_at) where status<>'Cancelled';

-- All browser access goes through the scoped API below. RLS stays enabled.
revoke all on public.appointments,public.patients,public.doctors from public,anon,authenticated;
drop policy own_patients on public.patients;
drop policy own_doctors on public.doctors;
drop policy own_appointments on public.appointments;

create function clinic_private.run(op text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 uid uuid := auth.uid();
 root_id uuid := (select admin_id from clinic_private.settings);
 job_name text;
 subject uuid;
 assigned uuid;
 target uuid := nullif(payload->>'id','')::uuid;
 doctor uuid := nullif(payload->>'doctor','')::uuid;
 patient uuid := nullif(payload->>'patient','')::uuid;
 stamp timestamptz := (payload->>'time')::timestamptz;
 who uuid;
 label text := trim(payload->>'name');
 kind text := payload->>'kind';
 item public.appointments%rowtype;
 event_text text;
 is_admin boolean;
 desk boolean;
begin
 if uid is null or root_id is null then raise exception 'Sign in first.'; end if;
 if op <> 'load' then
   -- Serialize small-clinic writes, including availability and booking races.
   perform 1 from clinic_private.settings for update;
 end if;
 if uid=root_id then
   job_name := coalesce(payload->>'preview','Administrator');
   subject := nullif(payload->>'asId','')::uuid;
   if job_name='Doctor' and not exists(select 1 from public.doctors where owner_id=root_id and id=subject) then raise exception 'Choose a doctor.'; end if;
   if job_name='Patient' and not exists(select 1 from public.patients where owner_id=root_id and id=subject) then raise exception 'Choose a patient.'; end if;
   if job_name in ('Nurse','Receptionist') and not exists(select 1 from clinic_private.staff where id=subject and job=job_name) then raise exception 'Choose a staff member.'; end if;
   if job_name not in ('Administrator','Doctor','Patient','Nurse','Receptionist') then raise exception 'Invalid view.'; end if;
 else
   select job,record_id into job_name,subject from clinic_private.links where account=uid;
   if job_name is null then
     if op='register' then
       insert into public.patients(owner_id,name,phone) values(root_id,label,payload->>'phone') returning id into subject;
       insert into clinic_private.links values(uid,'Patient',subject);
       return '{}'::jsonb;
     elsif op='load' then return jsonb_build_object('role','Pending');
     else raise exception 'Ask the administrator to link your account.'; end if;
   end if;
 end if;
 is_admin := job_name='Administrator';
 desk := job_name in ('Administrator','Receptionist');
 if job_name='Nurse' then select doctor_id into assigned from clinic_private.staff where id=subject;
 elsif job_name='Doctor' then assigned:=subject; end if;

 if op='load' then
   return jsonb_build_object(
   'role',job_name,'subject',subject,'assigned',assigned,'preview',uid=root_id and not is_admin,
   'patients',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'phone',p.phone) order by p.name)
     from public.patients p where p.owner_id=root_id and
     (desk or (job_name='Patient' and p.id=subject) or exists(
       select 1 from public.appointments a where a.owner_id=root_id and a.patient_id=p.id and a.doctor_id=assigned
       and (job_name='Doctor' or a.status in ('Confirmed','Checked in','Ready'))))), '[]'::jsonb),
   'doctors',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'name',d.name,'specialty',d.specialty) order by d.name)
     from public.doctors d where d.owner_id=root_id and (desk or job_name='Patient' or d.id=assigned)), '[]'::jsonb),
   'staff',coalesce((select jsonb_agg(to_jsonb(s) order by s.name) from clinic_private.staff s
     where is_admin or (job_name in ('Nurse','Receptionist') and s.id=subject)), '[]'::jsonb),
   'links',coalesce((select jsonb_agg(jsonb_build_object('id',l.record_id,'email',u.email)) from clinic_private.links l
     join auth.users u on u.id=l.account where is_admin), '[]'::jsonb),
   'appointments',coalesce((select jsonb_agg(to_jsonb(a)-'owner_id' order by a.starts_at) from public.appointments a
     where a.owner_id=root_id and (desk or (job_name='Patient' and a.patient_id=subject)
     or (a.doctor_id=assigned and (job_name='Doctor' or a.status in ('Confirmed','Checked in','Ready'))))), '[]'::jsonb),
   'busy',coalesce((select jsonb_agg(jsonb_build_object('doctor_id',a.doctor_id,'starts_at',a.starts_at))
     from public.appointments a where job_name='Patient' and a.owner_id=root_id and a.patient_id<>subject
       and a.status<>'Cancelled' and a.starts_at>now()),'[]'::jsonb),
   'blocks',coalesce((select jsonb_agg(to_jsonb(b)) from clinic_private.blocks b where b.starts_at>now()
     and (desk or job_name='Patient' or b.doctor_id=assigned)), '[]'::jsonb),
   'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.at_time desc) from
      (select at_time,message from clinic_private.events where desk or doctor_id=assigned or (job_name='Patient' and patient_id=subject)
       order by at_time desc limit 40) e), '[]'::jsonb));
 elsif op='demo' and is_admin then
   if exists(select 1 from public.doctors where owner_id=root_id) or exists(select 1 from clinic_private.staff)
     then raise exception 'Demo setup is only available before adding staff.'; end if;
   insert into public.doctors(owner_id,name,specialty) values(root_id,'Dr. Ahmed Khan','Cardiology') returning id into doctor;
   insert into public.doctors(owner_id,name,specialty) values(root_id,'Dr. Ayesha Malik','Dermatology'),(root_id,'Dr. Sara Ahmed','General Medicine');
   insert into clinic_private.staff(name,job,doctor_id) values('Noor Malik','Nurse',doctor),('Amna Shah','Receptionist',null);
   if not exists(select 1 from public.patients where owner_id=root_id and name='Demo Patient') then
     insert into public.patients(owner_id,name,phone) values(root_id,'Demo Patient','03000000000');
   end if;
 elsif op='patient' and (desk or (job_name='Patient' and target=subject)) then
   if target is null then
     insert into public.patients(owner_id,name,phone) values(root_id,label,payload->>'phone') returning id into target;
   else
     update public.patients set name=label,phone=payload->>'phone' where owner_id=root_id and id=target;
     if not found then raise exception 'Patient missing.'; end if;
   end if;
 elsif op='doctor' and is_admin then
   if target is null then
     insert into public.doctors(owner_id,name,specialty) values(root_id,label,trim(payload->>'specialty')) returning id into target;
   else
     update public.doctors set name=label,specialty=trim(payload->>'specialty') where owner_id=root_id and id=target;
     if not found then raise exception 'Doctor missing.'; end if;
   end if;
 elsif op='staff' and is_admin then
   if doctor is not null and not exists(select 1 from public.doctors where owner_id=root_id and id=doctor) then raise exception 'Invalid doctor.'; end if;
   if target is null then
     insert into clinic_private.staff(name,job,doctor_id) values(label,kind,doctor) returning id into target;
   else
     update clinic_private.staff set name=label,doctor_id=doctor where id=target and job=kind;
     if not found then raise exception 'Staff record missing.'; end if;
   end if;
 elsif op='link' and is_admin then
   select id into who from auth.users where lower(email)=lower(trim(payload->>'email')) and email_confirmed_at is not null and deleted_at is null;
   if who is null or who=root_id then raise exception 'Use another confirmed account email.'; end if;
   if not ((kind='Doctor' and exists(select 1 from public.doctors where id=target and owner_id=root_id))
      or (kind='Patient' and exists(select 1 from public.patients where id=target and owner_id=root_id))
      or exists(select 1 from clinic_private.staff where id=target and job=kind)) or kind is null then
      raise exception 'Select a valid record.'; end if;
   insert into clinic_private.links values(who,kind,target);
 elsif op='unlink' and is_admin then
   delete from clinic_private.links where record_id=target;
 elsif op='remove' and (is_admin or (job_name='Receptionist' and kind='Patient')) then
   if exists(select 1 from clinic_private.links where record_id=target) then raise exception 'Unlink the account first.'; end if;
   if kind='Patient' then delete from public.patients where id=target and owner_id=root_id;
   elsif kind='Doctor' and is_admin then delete from public.doctors where id=target and owner_id=root_id;
   elsif is_admin then delete from clinic_private.staff where id=target;
   else raise exception 'Not permitted.'; end if;
 elsif op in ('block','open') and job_name='Doctor' then
   if stamp is null or stamp<=now() or extract(hour from stamp at time zone 'Asia/Karachi') not between 9 and 16
      or extract(minute from stamp) not in (0,30) or extract(second from stamp)<>0 then raise exception 'Invalid time.'; end if;
   if op='block' then
     if exists(select 1 from public.appointments where owner_id=root_id and doctor_id=subject and starts_at=stamp and status<>'Cancelled')
       then raise exception 'This slot is booked.'; end if;
     insert into clinic_private.blocks values(subject,stamp) on conflict do nothing;
   else delete from clinic_private.blocks where doctor_id=subject and starts_at=stamp; end if;
 elsif op in ('book','move') and (desk or job_name='Patient') then
   if job_name='Patient' then patient:=subject; end if;
   if stamp is null or stamp<=now() then raise exception 'Choose a future time.'; end if;
   if exists(select 1 from clinic_private.blocks where doctor_id=doctor and starts_at=stamp) then raise exception 'This slot is blocked.'; end if;
   if op='book' then
     insert into public.appointments(owner_id,patient_id,doctor_id,starts_at) values(root_id,patient,doctor,stamp) returning * into item;
     event_text:='Booked';
   else
     update public.appointments set doctor_id=doctor,starts_at=stamp where id=target and owner_id=root_id and status='Confirmed'
       and (desk or patient_id=subject) returning * into item;
     if not found then raise exception 'Visit unavailable for rescheduling.'; end if;
     event_text:='Rescheduled';
   end if;
 elsif op in ('cancel','checkin','ready','complete','deleteVisit') then
   select * into item from public.appointments where owner_id=root_id and id=target for update;
   if not found then raise exception 'Visit unavailable.'; end if;
   if op='deleteVisit' and desk then
     delete from public.appointments where id=target;
     event_text:='Deleted';
   else
     if op='cancel' and item.status='Confirmed' and (desk or (job_name='Patient' and item.patient_id=subject)) then event_text:='Cancelled';
     elsif op='checkin' and job_name='Receptionist' and item.status='Confirmed' then event_text:='Checked in';
     elsif op='ready' and job_name='Nurse' and assigned=item.doctor_id and item.status='Checked in' then event_text:='Ready';
     elsif op='complete' and job_name='Doctor' and subject=item.doctor_id and item.status in ('Ready','Checked in') then event_text:='Completed';
     else raise exception 'This change is unavailable for your role or visit status.'; end if;
     update public.appointments set status=event_text where id=target;
   end if;
 else raise exception 'Action not permitted.'; end if;
 if event_text is not null then
   insert into clinic_private.events(patient_id,doctor_id,message) values(item.patient_id,item.doctor_id,
      event_text||' · APT-'||upper(left(item.id::text,8))||' · '||to_char(item.starts_at at time zone 'Asia/Karachi','DD Mon YYYY, HH24')||' PKT');
 end if;
 return jsonb_build_object('id',coalesce(item.id,target),'event',event_text);
end;
$$;
revoke all on function clinic_private.run(text,jsonb) from public,anon,authenticated;
grant execute on function clinic_private.run(text,jsonb) to authenticated;

create function public.clinic_action(op text,payload jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path='' as $$
 select clinic_private.run(op,payload);
$$;
revoke all on function public.clinic_action(text,jsonb) from public,anon,authenticated;
grant execute on function public.clinic_action(text,jsonb) to authenticated;
notify pgrst,'reload schema';
