import {createClient} from '@supabase/supabase-js';
import {art,icon} from './artwork.js';
import {validName,validPhone,available,slots,pakistanTime,toUTC,labels,actions} from './rules.js';

const $=id=>document.getElementById(id);
const app=$('app'), dialog=document.querySelector('dialog');
const url=import.meta.env.VITE_SUPABASE_URL, key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const db=url && key?.startsWith('sb_publishable_') ? createClient(url,key) : null;
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const brand='<div class="brand"><b>+</b>MediCare</div>';
const today=()=>pakistanTime(Date.now()).slice(0,10);
const dateText=value=>new Date(value).toLocaleDateString('en-GB',{timeZone:'Asia/Karachi',day:'numeric',month:'short',year:'numeric'});
const timeText=value=>pakistanTime(value).slice(11);
const short=id=>id.slice(0,8).toUpperCase();
const find=(table,id)=>state[table].find(x=>x.id===id);
const button=(caption,task,id='',css='')=>`<button type="button" data-task="${task}" data-id="${esc(id)}" class="${css}">${esc(caption)}</button>`;
const primary=(label,task,id='')=>button(label,task,id,'primary');
const opt=(id,text)=>`<option value="${esc(id)}">${esc(text)}</option>`;
const select=(title,id,values)=>`<label>${title}<select required id="${id}" name="${id}">${values}</select></label>`;
const input=(title,name,value='',attrs='')=>`<label>${title}<input required id="${name}" name="${name}" value="${esc(value)}" ${attrs}></label>`;
let state,role,user,preview={},page='Overview',writing=false,timer,version=0,recovery=false;
function toast(text,bad=false){
  clearTimeout(timer);
  $('toast').hidden=false;
  $('toast').textContent=text;
  $('toast').className=bad?'bad':'';
  timer=setTimeout(()=>$('toast').hidden=true,5500);
}
function describe(e){
  return ({23505:'That slot or account is already assigned. Refresh and try another.',
    23503:'A visit or nurse still uses this record. Remove the link first.',
    23514:'Check the name, specialty, phone and time.',
    PGRST202:'Run the shared clinic migration in Supabase before opening this page.'})[e.code] || e.message;
}
async function rpc(op,fields={}){
  const {data,error}=await db.rpc('clinic_action',{op,payload:{...fields,...preview}});
  if(error)throw error;
  return data;
}
async function load(){
  const ticket=++version;
  try {
    const data=await rpc('load');
    if(ticket!==version)return;
    state=data;
    role=data.role;
    if(role==='Pending')return pending();
    if(!labels[role].includes(page))page='Overview';
    render();
  }catch(e){
    if(ticket!==version)return;
    app.innerHTML=`<main><section class="panel"><h2>Unable to open clinic</h2><p>${esc(describe(e))}</p>${button('Retry','return')} ${button('Sign out','logout')}</section></main>`;
  }
}
function auth(mode='signin'){
  const title={signin:'Welcome back',signup:'Create account',reset:'Reset password',recover:'Choose a password'}[mode];
  app.innerHTML=`<main id="entry"><section class="cover"><div class="copy">${brand}
  <h1>Care starts<br>with a visit.</h1><p>Book a doctor, manage clinic hours and follow your appointments.</p></div>
  <div id="art">${art}</div></section><section class="choose"><div class="label">Hospital Management System</div>
  <h1>${title}</h1><p>${mode==='signup'?'Patients can register after verification. Staff accounts are linked by the administrator.':'MediCare · University demo'}</p>
  <form id="login">${mode==='recover'?'':input('Email','email','','type="email" autocomplete="username"')}
  ${mode==='reset'?'':input('Password','password','',`type="password" autocomplete="${mode==='signin'?'current-password':'new-password'}" ${mode==='signin'?'':'minlength="10" placeholder="At least 10 characters"'}`)}
  <button class="primary">${{signin:'Sign in →',signup:'Register',reset:'Send recovery email',recover:'Save password'}[mode]}</button>
  </form><div class="line">${mode==='signin'?button('Create account','signup','','text')+button('Forgot password?','reset','','text'):button('Back to sign in',mode==='recover'?'logout':'signin','','text')}</div>
  <p id="notice" role="status"></p><small>Academic demonstration · Use fictional records only.</small></section></main>`;
  $('login').onsubmit=async e=>{
    e.preventDefault();
    const form=e.currentTarget, {email,password}=Object.fromEntries(new FormData(form));
    form.querySelector('button').disabled=true;
    const redirect=location.origin+location.pathname;
    try{
      const {data,error}=await (mode==='signin'?db.auth.signInWithPassword({email,password}):
        mode==='signup'?db.auth.signUp({email,password,options:{emailRedirectTo:redirect}}):
        mode==='reset'?db.auth.resetPasswordForEmail(email,{redirectTo:redirect+'?reset=1'}):db.auth.updateUser({password}));
      if(error)throw error;
      if(mode==='recover'){recovery=false;history.replaceState(null,'',location.pathname);await load();toast('Password updated.');}
      else if(mode==='reset'||(mode==='signup'&&!data.session)){
        auth();$('notice').textContent='Check your inbox for the link. Email delivery depends on the clinic’s Supabase settings.';
      }
    } catch(err){if($('notice'))$('notice').textContent=describe(err)}
    finally{form.querySelector('button').disabled=false}
  };
}
function pending(){
  app.innerHTML=`<main style="max-width:640px">${brand}<section class="panel"><h1>Set up your account</h1>
  <p>Signed in as ${esc(user.email)}.</p><br><h2>New patient</h2><p>Create a patient record for yourself.</p>
  ${primary('Register as patient','register')}<hr><h2>Staff or existing patient</h2>
  <p>Ask the administrator to link your confirmed email to your existing record. Then refresh here.</p><br>
  ${button('Refresh','refresh')} ${button('Sign out','logout')}</section></main>`;
}
const menuIcons={'Overview':5,'Patients':2,'Doctors':1,'Team':0,'Activity':4,'Availability':3,'Find a doctor':1};
function profile(){
  if(role==='Administrator')return 'Clinic administrator';
  return find(role==='Patient'?'patients':role==='Doctor'?'doctors':'staff',state.subject)?.name||role;
}
const canBook=()=>['Patient','Administrator','Receptionist'].includes(role);
const schedule=()=>labels[role].find(x=>['My visits','My schedule','Appointments','Assigned visits'].includes(x));
function render(){
  const admin=role==='Administrator';
  app.innerHTML=`${state.preview?'<div class="strip">Administrator preview · Changes are saved to the clinic. '+button('Return to admin','return')+'</div>':''}
  <div class="shell"><aside>${brand}<nav aria-label="Clinic">${labels[role].map(name=>
    `<button type="button" data-task="page" data-id="${name}" class="${name===page?'active':''}">${icon(menuIcons[name]??3)}${name}</button>`).join('')}</nav>
  <footer><small>SE282 · Part B<br>Pakistan Standard Time</small></footer>${button('Sign out','logout')}</aside>
  <div><header><div class="person"><span class="icon">${icon(2)}</span><div><strong>${esc(profile())}</strong><small>${role} · ${dateText(Date.now())}</small></div></div>
  <div class="actions">${admin?button('Preview role','preview'):''}${button('Refresh','refresh')}${button('Profile','profile')}</div></header>
  <main id="workspace"></main></div></div>`;
  if(page==='Overview')overview();
  else if(page==='Availability')availability();
  else if(page==='Activity')activity();
  else if(page===schedule())visits();
  else directory();
}
function overview(){
  const active=state.appointments.filter(x=>!['Cancelled','Completed'].includes(x.status));
  const upcoming=active.filter(x=>Date.parse(x.starts_at)>Date.now());
  const heading={Patient:'Your appointments',Doctor:'Your consultations',Administrator:'Clinic overview',Nurse:'Your care queue',Receptionist:'Front desk'}[role];
  const subtitle={Patient:'Find a specialist and manage upcoming visits.',Administrator:'Manage staff, patients and scheduled visits.',Doctor:'Review your schedule and set available hours.',Nurse:'Prepare arrivals for '+(find('doctors',state.assigned)?.name||'your doctor')+'.',Receptionist:'Register patients and check in arrivals.'}[role];
  const quick={Administrator:primary('+ Add doctor','doctor')+button('+ Add nurse','Nurse')+(!state.doctors.length&&!state.staff.length?button('Set up demo','demo'):''),Doctor:primary('Set availability','page','Availability'),Receptionist:primary('+ Register patient','patient'),Nurse:primary('View assigned visits','page',schedule()),Patient:primary('Find a doctor','page','Find a doctor')}[role];
  const stats=[[active.length,'Active visits'],[upcoming.length,'Upcoming'],[active.filter(v=>v.status==='Checked in').length,'Checked in']];
  $('workspace').innerHTML=`<section class="banner"><div><div class="label">${role} workspace</div><h1>${heading}</h1><p>${esc(subtitle)}</p><div class="actions">${quick}</div></div><div id="scene">${art}</div></section>
  <div class="stats">${stats.map(([n,s])=>`<div class="metric"><span>${n}</span><small>${s}</small></div>`).join('')}</div>
  <section class="panel"><div class="line"><h2>Active visits</h2><div class="actions">${button('View all','page',schedule())}${canBook()?primary('+ Book visit','book'):''}</div></div>
  ${active.slice(0,6).map(visitRow).join('')||empty('No active visits.')}</section>`;
}
const empty=text=>`<p class="empty">${esc(text)}</p>`;
const actionNames={move:'Reschedule',cancel:'Cancel visit',checkin:'Check in',ready:'Mark ready',complete:'Complete visit',deleteVisit:'Delete'};
function visitRow(v){
  const patient=find('patients',v.patient_id),doctor=find('doctors',v.doctor_id);
  const who=role==='Patient'?doctor?.name:patient?.name;
  const other=role==='Patient'?doctor?.specialty:doctor?.name;
  return `<div class="line row"><div class="person"><span class="icon">${icon(3)}</span><div>
  <strong>${esc(who)} · ${timeText(v.starts_at)}</strong><small>${dateText(v.starts_at)} · ${esc(other)} · APT-${short(v.id)}</small></div></div>
  <div class="actions"><span class="pill ${v.status}">${v.status}</span>
  ${actions(role,v.status).map(a=>button(actionNames[a],a,v.id,a==='deleteVisit'||a==='cancel'?'danger':a==='move'?'':'primary')).join('')}</div></div>`;
}
function visits(){
  $('workspace').innerHTML=`<div class="line"><h1>${page}</h1>${canBook()?primary('+ Book visit','book'):''}</div>
  <section class="panel"><div class="filters"><input type="search" id="query" aria-label="Search visits" placeholder="Name or reference">
  <input type="date" aria-label="Filter date" id="dateFilter"><select id="status" aria-label="Status">${opt('','All statuses')+['Confirmed','Checked in','Ready','Completed','Cancelled'].map(x=>opt(x,x)).join('')}</select></div><div id="rows"></div></section>`;
  function filter(){
    $('rows').innerHTML=state.appointments.filter(v=>
      (!$('status').value||$('status').value===v.status)&&(!$('dateFilter').value||pakistanTime(v.starts_at).startsWith($('dateFilter').value))&&
      [find('patients',v.patient_id)?.name,find('doctors',v.doctor_id)?.name,'APT-'+short(v.id)].join(' ').toLowerCase().includes($('query').value.toLowerCase())
    ).map(visitRow).join('')||empty('No matching visits.');
  }
  for(const id of ['query','dateFilter','status']) $(id).oninput=filter;
  filter();
}
function freeTimes(p,d,day,id){
  return available([...state.appointments,...state.blocks,...state.busy],p,d,day,id);
}
function directory(){
  const patients=page==='Patients', team=page==='Team',admin=role==='Administrator';
  const entries=patients?state.patients:team?state.staff:state.doctors;
  const add=patients?primary('+ Register patient','patient'):team?primary('+ Add nurse','Nurse')+button('+ Add receptionist','Receptionist'):admin?primary('+ Add doctor','doctor'):'';
  $('workspace').innerHTML=`<div class="line"><h1>${page}</h1><div class="actions">${add}</div></div>
   <div class="filters"><input id="query" type="search" aria-label="Search directory" placeholder="${patients?'Search by name or phone':'Search by name or specialty'}">
   ${role==='Patient'?'<input type="date" aria-label="Available on date" id="dateFilter" min="'+today()+'">':''}</div><div class="cards" id="cards"></div>`;
  function filter(){
    const day=$('dateFilter')?.value;
    $('cards').innerHTML=entries.filter(e=>[e.name,e.phone,e.specialty,e.job,short(e.id)].join(' ').toLowerCase().includes($('query').value.toLowerCase())
      &&(!day||freeTimes(state.subject,e.id,day,null).length)).map(e=>{
      const kind=patients?'Patient':team?e.job:'Doctor';
      const link=find('links',e.id);
      const info=e.phone||e.specialty||find('doctors',e.doctor_id)?.name||'Front desk';
      const edit=team?e.job:kind.toLowerCase();
      return `<article class="card"><div class="line"><span class="icon">${icon(patients?2:team?4:1)}</span><span class="pill">${kind}</span></div>
       <h2>${esc(e.name)}</h2><p>${esc(info)} · ${short(e.id)}</p>
       ${link?'<small>'+esc(link.email)+'</small>':''}<div class="actions">
       ${role==='Patient'?primary('Book appointment','book',e.id):
        button('Edit',edit,e.id)+(admin?button(link?'Unlink':'Link account',link?'unlink':'link',e.id):'')+
        (team?'':button('Book visit','book',e.id))+button('Delete','remove',e.id,'danger')}</div></article>`;
    }).join('')||empty('No matching records.');
  }
  $('query').oninput=filter;
  if($('dateFilter'))$('dateFilter').onchange=filter;
  filter();
}
let workingDay='';
function availability(){
  workingDay=workingDay>=today()?workingDay:today();
  $('workspace').innerHTML=`<h1>Availability</h1><section class="panel"><p>Open times can be booked. Select a time to block or reopen it.</p>
   ${input('Clinic date','day',workingDay,'type="date" min="'+today()+'"')}<div class="slots" id="slots"></div></section>`;
  function update(){
    workingDay=$('day').value;
    $('slots').innerHTML=!workingDay?'':slots.map(t=>{
      const stamp=toUTC(workingDay,t);
      const match=x=>Date.parse(x.starts_at)===Date.parse(stamp);
      if(state.appointments.some(x=>match(x)&&x.status!=='Cancelled'))return '<button disabled>'+t+' · Booked</button>';
      if(Date.parse(stamp)<=Date.now())return '<button disabled>'+t+' · Past</button>';
      return state.blocks.some(match)?button(t+' · Blocked','open',stamp):primary(t+' · Open','block',stamp);
    }).join('');
  }
  $('day').onchange=update;update();
}
function activity(){
  const soon=state.appointments.filter(v=>v.status==='Confirmed'&&Date.parse(v.starts_at)>Date.now()&&Date.parse(v.starts_at)-Date.now()<=86400000);
  $('workspace').innerHTML='<h1>Activity</h1><section class="panel"><h2>Next 24 hours</h2>'+ (soon.map(visitRow).join('')||empty('No upcoming reminders.'))+
  '</section><section class="panel"><h2>Recent updates</h2>'+ (state.events.map(e=>'<div class="row"><strong>'+esc(e.message)+'</strong><small>Updated '+dateText(e.at_time)+' · '+timeText(e.at_time)+'</small></div>').join('')||empty('Booking updates will appear here.'))+'</section>';
}

function modal(title,html,submit,callback){
  dialog.innerHTML=`<form id="edit"><h2 id="heading">${esc(title)}</h2>${html}<p id="problem" role="alert"></p>
   <div class="actions"><button id="save" class="primary">${esc(submit)}</button>${button('Back','close')}</div></form>`;
  $('edit').onsubmit=async e=>{
    e.preventDefault();
    if(writing)return;
    const values=Object.fromEntries(new FormData(e.currentTarget));
    writing=true;$('save').disabled=true;
    try{
      await callback(values);
      dialog.close();
    }catch(err){$('problem').textContent=describe(err)}
    finally{writing=false;if($('save'))$('save').disabled=false}
  };
  dialog.showModal();
}
dialog.oncancel=e=>{if(writing)e.preventDefault()};
async function save(op,fields){
  const result=await rpc(op,fields);
  await load();
  toast(result.event?result.event+' · APT-'+short(result.id):'Changes saved.');
}
function persons(kind){
  return kind==='Patient'?state.patients:kind==='Doctor'?state.doctors:state.staff.filter(x=>x.job===kind);
}
function options(kind){
  return persons(kind).map(x=>opt(x.id,x.name+' · '+(x.specialty||x.phone||short(x.id)))).join('');
}
function editPerson(task,id){
  const patient=['patient','register'].includes(task);
  const kind=patient?'Patient':task==='doctor'?'Doctor':task;
  const entry=id?persons(kind).find(x=>x.id===id):null;
  if(task==='Nurse'&&!state.doctors.length)throw Error('Add a doctor before assigning a nurse.');
  const html=input('Full name','name',entry?.name,'minlength="2" maxlength="70"')+
    (patient?input('Mobile number','phone',entry?.phone,'type="tel" pattern="03[0-9]{9}" placeholder="03000000000"'):
    task==='doctor'?input('Specialty','specialty',entry?.specialty,'minlength="2" maxlength="60"'):
    task==='Nurse'?select('Assigned doctor','doctor',options('Doctor')):'');
  modal((entry?'Edit ':patient?'Register ':'Add ')+kind.toLowerCase(),html,'Save',values=>{
    if(!validName(values.name)) throw Error('Enter a name of at least two characters.');
    if(patient&&!validPhone(values.phone)) throw Error('Use 11 digits starting with 03.');
    return save(['Nurse','Receptionist'].includes(task)?'staff':task,{id,kind,...values});
  });
  if(entry?.doctor_id)$('doctor').value=entry.doctor_id;
}
function booking(task,id){
  if(!state.patients.length||!state.doctors.length)throw Error('A registered patient and doctor are required.');
  const visit=task==='move'?find('appointments',id):null;
  const day=$('dateFilter')?.value||today();
  modal(visit?'Reschedule visit':'Book a visit',
    select('Patient','patient',options('Patient'))+select('Doctor','doctor',options('Doctor'))+
    input('Clinic date','day',visit?pakistanTime(visit.starts_at).slice(0,10):day,'type="date" min="'+today()+'"')+
    select('Available time · PKT','slot','')+'<p class="note">30-minute visits · 09:00–17:00</p>',
    visit?'Save new time':'Confirm booking',async values=>{
      const time=toUTC(values.day,values.slot);
      if(Date.parse(time)<=Date.now()) throw Error('Choose a future time.');
      await save(task,{id:visit?.id,doctor:values.doctor,patient:$('patient').value,time});
    });
  if(visit){$('doctor').value=visit.doctor_id;$('patient').value=visit.patient_id}
  else if(id){if(page==='Patients')$('patient').value=id;else $('doctor').value=id}
  $('patient').disabled=!!visit||role==='Patient';
  function update(){
    const list=freeTimes($('patient').value,$('doctor').value,$('day').value,visit?.id??null);
    $('slot').innerHTML=opt('',list.length?'Select time':'No times available. Try another day.')+list.map(t=>opt(t,t)).join('');
    if(visit&&list.includes(timeText(visit.starts_at)))$('slot').value=timeText(visit.starts_at);
  }
  for(const key of ['doctor','patient','day'])$(key).onchange=update;
  update();
}
function choosePreview(){
  modal('Preview a role',select('Role','kind',['Doctor','Patient','Nurse','Receptionist'].map(x=>opt(x,x)).join(''))+
   select('Record','person','')+'<p class="note">Only the administrator can preview a role. Actions change real demo records.</p>',
   'Open view',async v=>{
     preview={preview:v.kind,asId:v.person};page='Overview';await load();
   });
  function fill(){
    $('person').innerHTML=options($('kind').value)||opt('','Add a record for this role first.');
  }
  $('kind').onchange=fill;fill();
}
async function handle(task,id){
  if(writing)return;
  if(task==='close')return dialog.close();
  if(task==='logout'){
    const {error}=await db.auth.signOut({scope:'local'});if(error)throw error;
    return;
  }
  if(['signin','signup','reset'].includes(task))return auth(task);
  if(task==='page'){page=id;render();window.scrollTo(0,0);return}
  if(task==='refresh')return load();
  if(task==='return'){preview={};page='Overview';return load()}
  if(task==='demo')return modal('Set up the demo clinic','<p>Add three fictional doctors, a nurse assigned to Dr. Ahmed Khan and a receptionist. Add Demo Patient only if missing.</p>','Create records',()=>save('demo',{}));
  if(task==='preview')return choosePreview();
  if(task==='profile'){
    if(role==='Patient')return editPerson('patient',state.subject);
    return modal('Profile','<p>'+esc(profile())+' · '+role+'</p><p>'+esc(user.email)+'</p><p class="note">Staff records are managed by the clinic administrator.</p>','Done',()=>{});
  }
  if(['doctor','patient','Nurse','Receptionist','register'].includes(task))return editPerson(task,id);
  if(['book','move'].includes(task))return booking(task,id);
  if(['link','unlink','remove'].includes(task)){
    const record=find('staff',id)||find('doctors',id)||find('patients',id);
    const kind=record.job||(record.specialty?'Doctor':'Patient');
    const text=task==='link'?'Enter the verified email of the person who owns this record. Linking grants access to this role.':
     task==='unlink'?'Remove this account’s access to the record?':'Permanently delete this record?';
    return modal(escTitle(task)+' · '+record.name,'<p>'+text+'</p>'+(task==='link'?input('Confirmed email','email','','type="email"'):''),
       'Confirm',values=>save(task,{id,kind,...values}));
  }
  if(task==='block'||task==='open'){
    writing=true;
    try{await save(task,{time:id})}finally{writing=false}
    return;
  }
  if(actionNames[task]){
    const v=find('appointments',id);
    return modal(actionNames[task]+'?',`<p>APT-${short(id)} · ${dateText(v.starts_at)} · ${timeText(v.starts_at)}</p>
     <p>${esc(find('patients',v.patient_id)?.name)} · ${esc(find('doctors',v.doctor_id)?.name)}</p>
     ${task==='deleteVisit'?'<p class="note">This permanently removes the visit. Use Cancel to keep its history.</p>':''}`,
     'Confirm',()=>save(task,{id}));
  }
}
const escTitle=task=>({link:'Link account',unlink:'Unlink account',remove:'Delete'})[task];
document.addEventListener('click',e=>{
  const btn=e.target.closest('[data-task]');
  if(btn)handle(btn.dataset.task,btn.dataset.id).catch(err=>toast(describe(err),true));
});
if(!db)app.textContent='Configure .env.local and restart Vite.';
else {
  recovery=location.search.includes('reset=1')||location.hash.includes('type=recovery');
  db.auth.onAuthStateChange((event,session)=>{
    if(event==='PASSWORD_RECOVERY')recovery=true;
    if(!session){
      version++;state=null;user=null;preview={};page='Overview';dialog.close();
      if(event==='SIGNED_OUT'){recovery=false;history.replaceState(null,'',location.pathname)}
      auth();return;
    }
    if(user?.id!==session.user.id||event==='PASSWORD_RECOVERY'){
      user=session.user;
      if(recovery)auth('recover');
      else setTimeout(()=>{if(user&&!recovery)load()},0);
    }
  });
}
