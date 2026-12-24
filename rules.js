export function validName(value) {
  return value.trim().length >= 2 && value.trim().length <= 70;
}
export const validPhone = phone => /^03[0-9]{9}$/.test(phone);
export const slots = Array.from({length:16}, (_,i) =>
  String(9+Math.floor(i/2)).padStart(2,'0') + (i%2 ? ':30' : ':00'));
export const pakistanTime = instant =>
  new Date(new Date(instant).getTime()+5*3600000).toISOString().slice(0,16);
export const toUTC = (date,time) => new Date(date+'T'+time+':00+05:00').toISOString();
export function available(records, patient, doctor, date, editing, now=Date.now()) {
  if (!patient || !doctor || !date) return [];
  return slots.filter(time => {
    const stamp = Date.parse(toUTC(date,time));
    return stamp > now && !records.some(v =>
      v.id !== editing && v.status !== 'Cancelled' &&
      (v.patient_id === patient || v.doctor_id === doctor) &&
      Date.parse(v.starts_at) === stamp);
  });
}

export const labels = {
  Administrator:['Overview','Patients','Doctors','Team','Appointments','Activity'],
  Receptionist:['Overview','Patients','Appointments','Activity'],
  Doctor:['Overview','My schedule','Availability','Activity'],
  Patient:['Overview','Find a doctor','My visits','Activity'],
  Nurse:['Overview','Assigned visits','Activity']
};
export function actions(role,status){
  const list=[];
  if(status==='Confirmed'){
    if(['Administrator','Patient','Receptionist'].includes(role)) list.push('move','cancel');
    if(role==='Receptionist') list.push('checkin');
  }
  if(status==='Checked in' && role==='Nurse') list.push('ready');
  if(['Ready','Checked in'].includes(status) && role==='Doctor') list.push('complete');
  if(['Administrator','Receptionist'].includes(role)) list.push('deleteVisit');
  return list;
}
