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
      v.id !== editing && v.status === 'Confirmed' &&
      (v.patient_id === patient || v.doctor_id === doctor) &&
      Date.parse(v.starts_at) === stamp);
  });
}
