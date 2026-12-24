import {createClient} from '@supabase/supabase-js';
import {art,icon} from './artwork.js';
import {validName,validPhone,available,pakistanTime,toUTC} from './rules.js';

const $ = id => document.getElementById(id);
const dialog = document.querySelector('dialog');
const nav = document.querySelector('nav');
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const configured = url?.startsWith('https://') && key?.startsWith('sb_publishable_')
  && !key.includes('REPLACE_ME');
const db = configured ? createClient(url,key) : null;
const screens = {
  patients:['Patients','Register a patient or update contact details.','Register patient',2],
  doctors:['Doctors','Manage the clinic directory and specialties.','Add doctor',1],
  appointments:['Appointments','Book a 30-minute visit or change a scheduled time.','Book visit',3]
};
let page='patients', records={}, loading=false, writing=false;
$('art').innerHTML = $('scene').innerHTML = art;
const button = (title,action,css='') => {
  const node=document.createElement('button');
  node.textContent=title;
  node.className=css;
  node.onclick=action;
  return node;
};
function message(text='') {
  $('msg').textContent=text;
  $('msg').hidden=!text;
}
function explain(error) {
  return ({
    '23505':'That doctor or patient is already booked. Refresh and choose another slot.',
    '23503':'This record is linked to a visit or no longer exists. Refresh and check appointments.',
    '23514':'Check the name, phone and clinic hours.',
    '22007':'Choose a future date and time.',
    '42501':'Check your sign-in and database permissions.',
    'PGRST116':'This record changed. Refresh the list.',
    'PGRST205':'Clinic tables unavailable. Check the project and migration.'
  })[error.code] || error.message || 'Connection failed. Try again.';
}

function navigate(next) {
  page=next;
  $('search').value='';
  message();
  render();
}
function render() {
  nav.replaceChildren();
  for(const [id,[label,,,symbol]] of Object.entries(screens)){
    const tab=button(label,()=>navigate(id),id===page?'active':'');
    tab.insertAdjacentHTML('afterbegin',icon(symbol));
    nav.append(tab);
  }
  const [title,summary,action]=screens[page];
  $('title').textContent=title;
  $('subtitle').textContent=summary;
  $('add').textContent='+ '+action;
  $('add').disabled=loading || !records[page];
  $('refresh').disabled=loading;
  $('rows').replaceChildren();
  $('count').textContent=loading?'Loading…':'Records';
  if(loading || !records[page]) return;
  const find=(table,id)=>records[table].find(x=>x.id===id)?.name || 'Unavailable';
  let count=0;
  for(const item of records[page]){
    const visit=page==='appointments';
    const title=visit ? find('patients',item.patient_id)+' · '+find('doctors',item.doctor_id) : item.name;
    const detail=visit ? pakistanTime(item.starts_at).replace('T',' ')+' · '+item.status+' · '+item.id.slice(0,8)
                       : item.phone || item.specialty;
    if(!(title+' '+detail).toLowerCase().includes($('search').value.trim().toLowerCase())) continue;
    const row=document.createElement('div');
    row.className='row line';
    row.innerHTML='<div><strong></strong><small></small></div><div class="actions"></div>';
    row.querySelector('strong').textContent=title;
    row.querySelector('small').textContent=detail;
    const actions=row.lastElementChild;
    if(!visit) actions.append(button('Edit',()=>openForm(item)));
    else if(item.status==='Confirmed'){
      actions.append(button('Reschedule',()=>openForm(item)));
      actions.append(button('Cancel visit',()=>openForm(item,'cancel')));
    }
    actions.append(button('Delete',()=>openForm(item,'delete'),'danger'));
    $('rows').append(row);
    count++;
  }
  $('count').textContent=count+' record'+(count===1?'':'s');
  if(!count){
    const hint=document.createElement('p');
    hint.textContent=$('search').value?'No matches. Try a different search.':'No records yet. Use the button above to get started.';
    $('rows').append(hint);
  }
}

// Fetch every page so slot checks also see records beyond the first API response.
async function readTable(table){
  const rows=[];
  for(;;){
    const {data,error,count}=await db.from(table).select('*',{count:'exact'})
      .order(table==='appointments'?'starts_at':'name').order('id')
      .range(rows.length,rows.length+499);
    if(error) throw error;
    rows.push(...data);
    if(!data.length || rows.length>=count) return rows;
  }
}
async function refresh(note=''){
  if(loading) return;
  loading=true;
  message();
  render();
  try {
    records=Object.fromEntries(await Promise.all(Object.keys(screens).map(async table=>
      [table,await readTable(table)])));
    message(note);
  } catch(error){
    records={};
    message([note,explain(error)].filter(Boolean).join(' '));
  } finally {
    loading=false;
    render();
  }
}

function openForm(item=null,mode='save'){
  const visit=page==='appointments';
  if(visit && (!records.patients.length || !records.doctors.length)){
    message('Register a patient and add a doctor before booking.');
    return;
  }
  const fields=$('fields');
  $('problem').textContent='';
  $('save').textContent='Save';
  if(mode!=='save'){
    $('heading').textContent=mode==='delete'?'Delete permanently?':'Cancel this appointment?';
    fields.textContent=(item.name || 'Visit '+item.id.slice(0,8))+
      (mode==='delete'?' will be removed from the database.':' will remain in the history and release the slot.');
    $('save').textContent='Confirm';
  } else if(!visit){
    $('heading').textContent=item?'Edit record':screens[page][2];
    fields.innerHTML='<label>Full name<input id="full" minlength="2" maxlength="70" required></label>'+
      (page==='patients'?'<label>Mobile number<input type="tel" id="phone" pattern="03[0-9]{9}" placeholder="03000000000" required></label>':
      '<label>Specialty<input id="specialty" minlength="2" maxlength="60" required></label>');
    $('full').value=item?.name || '';
    if(page==='patients') $('phone').value=item?.phone || '';
    else $('specialty').value=item?.specialty || '';
  } else {
    $('heading').textContent=item?'Reschedule visit':'Book appointment';
    fields.innerHTML='<label>Patient<select required id="patient"></select></label>'+
      '<label>Doctor<select required id="doctor"></select></label>'+
      '<label>Date<input id="date" type="date" required></label>'+
      '<label>Available time (PKT)<select id="time" required></select></label>';
    for(const p of records.patients) $('patient').add(new Option(p.name+' · '+p.phone,p.id));
    for(const d of records.doctors) $('doctor').add(new Option(d.name+' · '+d.specialty+' · '+d.id.slice(0,4),d.id));
    $('date').min=pakistanTime(Date.now()).slice(0,10);
    if(item){
      $('patient').value=item.patient_id;
      $('patient').disabled=true;
      $('doctor').value=item.doctor_id;
      $('date').value=pakistanTime(item.starts_at).slice(0,10);
    }
    function showSlots(){
      const list=available(records.appointments,$('patient').value,$('doctor').value,$('date').value,item?.id);
      $('time').replaceChildren(new Option(list.length?'Choose a time':$('date').value?'No free slots. Try another date.':'Select a date first',''));
      for(const t of list) $('time').add(new Option(t,t));
      if(item && list.includes(pakistanTime(item.starts_at).slice(11))) $('time').value=pakistanTime(item.starts_at).slice(11);
    }
    for(const id of ['patient','doctor','date']) $(id).onchange=showSlots;
    showSlots();
  }
  $('edit').onsubmit=async event=>{
    event.preventDefault();
    if(writing) return;
    writing=true;
    $('save').disabled=$('back').disabled=true;
    try{
      let query=db.from(page);
      if(mode==='delete') query=query.delete().eq('id',item.id);
      else if(mode==='cancel') query=query.update({status:'Cancelled'}).eq('id',item.id);
      else {
        let values;
        if(visit){
          const starts_at=toUTC($('date').value,$('time').value);
          if(Date.parse(starts_at)<=Date.now()) throw Error('Choose a future time.');
          values={patient_id:$('patient').value,doctor_id:$('doctor').value,starts_at};
        } else {
          values={name:$('full').value.trim()};
          if(!validName(values.name)) throw Error('Enter a full name of at least two characters.');
          if(page==='patients'){
            values.phone=$('phone').value.trim();
            if(!validPhone(values.phone)) throw Error('Use 11 digits starting with 03.');
          } else {
            values.specialty=$('specialty').value.trim();
            if(values.specialty.length<2) throw Error('Enter the specialty.');
          }
        }
        query=item?query.update(values).eq('id',item.id):query.insert(values);
        if(visit && item) query=query.eq('status','Confirmed');
      }
      const {data,error}=await query.select('id').single();
      if(error) throw error;
      dialog.close();
      $('search').value='';
      await refresh((mode==='delete'?'Deleted':mode==='cancel'?'Cancelled':'Saved')+' · '+data.id.slice(0,8));
    } catch(error){ $('problem').textContent=explain(error); }
    finally { writing=false; $('save').disabled=$('back').disabled=false; }
  };
  dialog.showModal();
}
dialog.oncancel=event=>{if(writing)event.preventDefault()};
$('back').onclick=()=>dialog.close();
$('add').onclick=()=>openForm();
$('search').oninput=render;
$('refresh').onclick=()=>refresh();
$('exit').onclick=async()=>{
  const {error}=await db.auth.signOut({scope:'local'});
  if(error) message(error.message);
};
$('login').onsubmit=async event=>{
  event.preventDefault();
  if(!db) return;
  const form=new FormData(event.target);
  $('authError').textContent='Signing in…';
  const {error}=await db.auth.signInWithPassword({email:form.get('email').trim(),password:form.get('password')});
  $('authError').textContent=error?.message || '';
  event.target.reset();
};
if(!db){
  $('authError').textContent='Configure .env.local using the setup guide, then restart the dev server.';
  $('login').hidden=true;
}else{
  let currentUser;
  db.auth.onAuthStateChange((event,session)=>{
    const user=session?.user;
    if(user?.id===currentUser) return;
    if(currentUser){location.reload();return}
    currentUser=user?.id;
    if(user){
      $('entry').hidden=true;
      $('desk').hidden=false;
      $('account').textContent=user.email;
      setTimeout(()=>refresh(),0);
    }
  });
}
