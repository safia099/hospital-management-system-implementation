import test from 'node:test';
import assert from 'node:assert/strict';
import {validName,validPhone,available,toUTC,pakistanTime} from './rules.js';
const day='2030-01-02';
const visit={id:'a',patient_id:'p',doctor_id:'d',status:'Confirmed',starts_at:toUTC(day,'09:00')};
const free=(p,d,id,record=visit)=>available([record],p,d,day,id,0).includes('09:00');
test('trimmed names and phone validation',()=>{
  assert(validName('Test Patient') && !validName('  '));
  assert(validPhone('03000000000') && !validPhone('03bad'));
});
test('PKT conversion',()=>{
  assert.equal(visit.starts_at,'2030-01-02T04:00:00.000Z');
  assert.equal(pakistanTime(visit.starts_at),day+'T09:00');
});
test('same doctor or same patient blocks the slot',()=>{
  assert(!free('other','d') && !free('p','other') && free('other','other'));
});
test('cancellation and rescheduling release a slot',()=>{
  assert(free('p','d','a') && free('p','d',null,{...visit,status:'Cancelled'}));
});
test('past times excluded',()=>{
  assert.equal(available([],'p','d',day,null,Date.parse(visit.starts_at))[0],'09:30');
});

import {actions,labels,slots} from './rules.js';
test('only the administrator has Team controls',()=>{
  assert.deepEqual(Object.keys(labels).filter(r=>labels[r].includes('Team')),['Administrator']);
});
test('front desk, nurse, doctor workflow',()=>{
  assert(actions('Receptionist','Confirmed').includes('checkin'));
  assert.deepEqual(actions('Nurse','Checked in'),['ready']);
  assert.deepEqual(actions('Doctor','Ready'),['complete']);
  assert.deepEqual(actions('Patient','Confirmed'),['move','cancel']);
  assert.deepEqual(actions('Doctor','Confirmed'),[]);
  assert.deepEqual(actions('Nurse','Ready'),[]);
});
test('booked and doctor-blocked slots stay unavailable',()=>{
  for(const status of ['Ready','Completed','Checked in']){
    assert(!free('p','d',null,{...visit,status}));
  }
  const blocked={starts_at:visit.starts_at,doctor_id:'d'};
  assert(!free('p','d',null,blocked));
  assert(free('p','different',null,blocked));
});
test('clinic opens at 09:00, closes at 17:00',()=>{
  assert.equal(slots.length,16);
  assert.equal(slots[0],'09:00');
  assert.equal(slots.at(-1),'16:30');
});
