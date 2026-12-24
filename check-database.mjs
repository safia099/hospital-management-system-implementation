// Isolated, in-memory PostgreSQL. No network access or Supabase credentials used.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const pg=new PGlite();
const admin='4a29ed0b-d329-4722-add6-33b281098e57';
const member='00000000-0000-4000-8000-000000000001';
const other='00000000-0000-4000-8000-000000000002';
const login=uid=>pg.query("select set_config('clinic.test_user',$1,false)",[uid]);
const call=async(op,payload={})=>(await pg.query('select public.clinic_action($1,$2::text::jsonb) as result',[op,JSON.stringify(payload)])).rows[0].result;
try{
 await pg.exec(`
   create role authenticated;
   create role anon;
   create schema auth;
   create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz);
   create function auth.uid() returns uuid language sql as $$select current_setting('clinic.test_user')::uuid$$;
   insert into auth.users values ('${admin}','admin@example.test',now(),null),
    ('${member}','staff@example.test',now(),null),('${other}','patient@example.test',now(),null);
 `);
 for(const file of ['20261224000100_clinic','20261224000200_shared_clinic']){
   await pg.exec(readFileSync('supabase/migrations/'+file+'.sql','utf8'));
 }
 await pg.exec('set role authenticated');
 await login(admin);
 assert.equal((await call('load')).role,'Administrator');
 await call('demo');
 const state=await call('load');
 const doctor=state.doctors.find(x=>x.name==='Dr. Ahmed Khan').id;
 const patient=state.patients[0].id;
 const nurse=state.staff.find(x=>x.job==='Nurse').id;
 const front=state.staff.find(x=>x.job==='Receptionist').id;
 const time='2099-01-02T10:00:00+05:00';
 const link=(kind,id)=>call('link',{email:'staff@example.test',kind,id});
 await link('Doctor',doctor);
 await login(member);
 assert.equal((await call('load',{preview:'Administrator'})).role,'Doctor');
 await assert.rejects(call('doctor',{name:'Test Doctor',specialty:'Medicine'}));
 await assert.rejects(pg.exec('select * from public.patients'));
 await call('block',{time});
 await login(admin);
 await assert.rejects(call('book',{doctor,patient,time}));
 await call('open',{preview:'Doctor',asId:doctor,time});
 const {id}=await call('book',{doctor,patient,time});
 await assert.rejects(call('book',{doctor,patient,time}));
 await call('move',{id,doctor,time:'2099-01-02T11:00:00+05:00'});
 await login(other);
 await call('register',{name:'Second Patient',phone:'03000000001'});
 assert.equal((await call('load')).appointments.length,0);
 await assert.rejects(call('cancel',{id}));
 await login(admin);
 await call('checkin',{preview:'Receptionist',asId:front,id});
 await call('ready',{preview:'Nurse',asId:nurse,id});
 await login(member);
 await call('complete',{id});
 await login(admin);
 assert.equal((await call('load')).appointments[0].status,'Completed');
 await call('deleteVisit',{id});
 const second=await call('book',{doctor,patient,time});
 await call('cancel',{id:second.id});
 await call('deleteVisit',{id:second.id});
 await call('unlink',{id:doctor});
 await call('remove',{kind:'Nurse',id:nurse});
 await call('remove',{kind:'Doctor',id:doctor});
 await call('remove',{kind:'Patient',id:patient});
 console.log('PASS: PostgreSQL migrations, access checks, scheduling and CRUD.');
} finally {await pg.close()}
