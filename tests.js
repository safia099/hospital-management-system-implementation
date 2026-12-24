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
