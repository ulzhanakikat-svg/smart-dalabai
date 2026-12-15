import React, { useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { BookOpen, Building2, ChartNoAxesCombined, ClipboardList, GraduationCap, LogOut, Menu, Users, Award, FileBadge, ShieldCheck, Plus, Search, Upload, X, Activity } from 'lucide-react';

const url = import.meta.env.VITE_SUPABASE_URL;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = url && anon ? createClient(url, anon) : null;

const nav = [
  ['overview','Басты бет',Building2],
  ['equipment','Материалдық-техникалық база',ClipboardList],
  ['quality','Білім сапасы',ChartNoAxesCombined],
  ['reports','Есеп және әдістемелік бірлестіктер',BookOpen],
  ['students','Оқушы жетістіктері',GraduationCap],
  ['teachers','Мұғалім жетістіктері',Award],
  ['training','Біліктілікті арттыру',FileBadge],
  ['activity','Кіру/шығу журналы',Activity],
  ['users','Аккаунттар',Users]
];

export default function App(){
  const [session,setSession]=useState(null), [profile,setProfile]=useState(null), [page,setPage]=useState('overview');
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[loginError,setLoginError]=useState('');
  const [rows,setRows]=useState([]),[schools,setSchools]=useState([]),[busy,setBusy]=useState(false);
  const [modal,setModal]=useState(false),[notice,setNotice]=useState('');
  const [search,setSearch]=useState('');
  const [schoolName,setSchoolName]=useState('');
  const [form,setForm]=useState({title:'',description:'',school_id:'',year:String(new Date().getFullYear()),quarter:'1-тоқсан',subject:'',grade:'',value:'',category:''});
  const [file,setFile]=useState(null);
  const isAdmin=['super_admin','school_admin'].includes(profile?.role);
  const schoolId=profile?.school_id;

  useEffect(()=>{
    if(!supabase)return;
    supabase.auth.getSession().then(({data})=>setSession(data.session));
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_e,s)=>setSession(s));
    return ()=>subscription.unsubscribe();
  },[]);
  useEffect(()=>{ if(session) loadProfile(); else {setProfile(null);setRows([]);} },[session]);
  useEffect(()=>{ if(profile) {loadSchools();loadRows();logEvent('login');} },[profile?.id]);
  async function loadProfile(){
    const {data,error}=await supabase.from('profiles').select('*').eq('id',session.user.id).single();
    if(error){setLoginError('Аккаунт профилі табылмады. Әкімшіге хабарласыңыз.');return;}
    setProfile(data);
  }
  async function loadSchools(){
    let q=supabase.from('schools').select('*').order('name');
    if(profile?.role!=='super_admin')q=q.eq('id',profile.school_id);
    const {data}=await q;setSchools(data||[]);
  }
  async function loadRows(){
    const {data,error}=await supabase.from('records').select('*, schools(name)').order('created_at',{ascending:false});
    if(!error)setRows(data||[]);
  }
  async function logEvent(event){
    if(!session)return;
    await supabase.from('activity_logs').insert({user_id:session.user.id,event,details:event==='login'?'Жүйеге кірді':'Жүйеден шықты'});
  }
  async function signIn(e){
    e.preventDefault();setLoginError('');
    if(!supabase){setLoginError('Сервер бапталмаған. README нұсқаулығындағы Supabase қадамдарын орындау керек.');return;}
    const {error}=await supabase.auth.signInWithPassword({email,password});
    if(error)setLoginError('Логин немесе құпиясөз қате.'); 
  }
  async function signOut(){
    await logEvent('logout'); await supabase.auth.signOut(); setPage('overview');
  }
  async function saveRecord(e){
    e.preventDefault();setBusy(true);setNotice('');
    try{
      let file_path=null;
      if(file){
        const safe=`${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,'_')}`;
        const path=`${session.user.id}/${safe}`;
        const {error:upErr}=await supabase.storage.from('documents').upload(path,file);
        if(upErr)throw upErr; file_path=path;
      }
      const payload={...form,school_id:form.school_id||schoolId,created_by:session.user.id,file_path};
      const {error}=await supabase.from('records').insert(payload);
      if(error)throw error;
      setModal(false);setFile(null);setForm({title:'',description:'',school_id:'',year:String(new Date().getFullYear()),quarter:'1-тоқсан',subject:'',grade:'',value:'',category:''});
      await loadRows();setNotice('Мәлімет сәтті сақталды.');
    }catch(err){setNotice(err.message||'Сақтау кезінде қате шықты.');}
    setBusy(false);
  }
  async function addSchool(e){
    e.preventDefault();
    const {error}=await supabase.from('schools').insert({name:schoolName});
    if(error)setNotice(error.message);else{setSchoolName('');loadSchools();setNotice('Мектеп қосылды.');}
  }
  const current=nav.find(n=>n[0]===page)?.[1]||'Басты бет';
  const filtered=useMemo(()=>rows.filter(r=>[r.title,r.description,r.category,r.subject,r.grade,r.schools?.name].join(' ').toLowerCase().includes(search.toLowerCase()) && (page==='overview'||page==='activity'||page==='users'||r.category===page)),[rows,search,page]);
  if(!session)return <div className="login-shell"><div className="login-card"><div className="brand-mark"><Building2 size={27}/></div><p className="eyebrow">КӨПМЕКТЕПТІ БАСҚАРУ ПЛАТФОРМАСЫ</p><h1>Smart Dalabai</h1><p className="muted">Мектеп жұмысының ортақ цифрлық кеңістігі</p><form onSubmit={signIn}><label>Email / логин<input value={email} onChange={e=>setEmail(e.target.value)} type="email" placeholder="name@school.kz" required/></label><label>Құпиясөз<input value={password} onChange={e=>setPassword(e.target.value)} type="password" placeholder="Құпиясөз" required/></label><button className="primary wide">Жүйеге кіру</button></form>{loginError&&<p className="error">{loginError}</p>}<p className="tiny">Аккаунтты жүйе әкімшісі жасайды. Өз бетіңізше тіркелу өшірулі.</p></div></div>;
  return <div className="app"><aside className="sidebar"><div className="brand"><div className="brand-mark"><Building2/></div><div><b>Smart Dalabai</b><small>Білім басқару жүйесі</small></div></div><div className="school-chip">{profile?.school_name||'Мектеп кеңістігі'}</div><nav>{nav.filter(n=>n[0]!=='users'||isAdmin).map(([id,label,Icon])=><button key={id} className={page===id?'active':''} onClick={()=>setPage(id)}><Icon size={18}/><span>{label}</span></button>)}</nav><div className="side-bottom"><div className="user-mini"><div className="avatar">{(profile?.full_name||'U').slice(0,1)}</div><div><b>{profile?.full_name||session.user.email}</b><small>{profile?.role||'Қолданушы'}</small></div></div><button className="logout" onClick={signOut}><LogOut size={17}/> Шығу</button></div></aside>
  <main className="main"><header><div><p className="eyebrow">SMART DALABAI / {current.toUpperCase()}</p><h1>{current}</h1></div><div className="header-right"><span className="online-dot"/> Жүйеге кірдіңіз <button className="icon-btn" onClick={signOut}><LogOut size={18}/></button></div></header>
  {notice&&<div className="notice">{notice}<button onClick={()=>setNotice('')}><X size={15}/></button></div>}
  {page==='overview'?<><section className="welcome"><div><p className="eyebrow light">ҚОШ КЕЛДІҢІЗ</p><h2>Мектеп жұмысын бір жерден басқарыңыз</h2><p>Құжаттар, көрсеткіштер және жетістіктер — ортақ цифрлық кеңістікте.</p></div><ShieldCheck size={54}/></section><div className="stats"><Stat icon={Building2} label="Мектеп саны" value={schools.length}/><Stat icon={ClipboardList} label="Жазбалар саны" value={rows.length}/><Stat icon={Award} label="Жетістіктер" value={rows.filter(r=>['students','teachers'].includes(r.category)).length}/><Stat icon={FileBadge} label="Құжаттар" value={rows.filter(r=>r.file_path).length}/></div><section className="panel"><div className="panel-head"><h3>Соңғы енгізілген мәліметтер</h3><button className="secondary" onClick={()=>setModal(true)}><Plus size={16}/> Мәлімет қосу</button></div><RecordList rows={rows.slice(0,6)} supabase={supabase}/></section></>:null}
  {['equipment','quality','reports','students','teachers','training'].includes(page)&&<section className="panel"><div className="panel-head"><div><h3>{current}</h3><p className="muted">Мәліметтерді енгізіп, құжаттарды тіркеңіз.</p></div><button className="primary" onClick={()=>{setForm(f=>({...f,category:page}));setModal(true)}}><Plus size={17}/> Қосу</button></div><div className="toolbar"><div className="search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Іздеу..."/></div><span className="muted">{filtered.length} жазба</span></div><RecordList rows={filtered} supabase={supabase}/></section>}
  {page==='activity'&&<section className="panel"><div className="panel-head"><h3>Жүйеге кіру және шығу тарихы</h3></div><ActivityTable supabase={supabase}/></section>}
  {page==='users'&&isAdmin&&<section className="panel"><h3>Мектептер мен аккаунттар</h3><p className="muted">Қауіпсіздік үшін аккаунтты Supabase әкімшілік панелінен жасайсыз; төменде мектеп қосуға болады.</p>{profile?.role==='super_admin'&&<form className="inline-form" onSubmit={addSchool}><input value={schoolName} onChange={e=>setSchoolName(e.target.value)} placeholder="Мектеп атауы" required/><button className="primary">Мектеп қосу</button></form>}<div className="school-list">{schools.map(s=><div className="school-row" key={s.id}><Building2 size={18}/>{s.name}</div>)}</div><div className="tip"><b>Жаңа қолданушы қосу:</b> Supabase → Authentication → Users → Add user. Содан кейін profiles кестесіне сол қолданушының ID, аты-жөні, рөлі және school_id мәндерін енгізіңіз. Толық қадам README ішінде берілген.</div></section>}
  </main>
  {modal&&<div className="overlay"><div className="modal"><div className="panel-head"><h3>Жаңа мәлімет енгізу</h3><button className="icon-btn" onClick={()=>setModal(false)}><X/></button></div><form onSubmit={saveRecord} className="record-form"><label>Атауы<input required value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="Мәлімет атауы"/></label><label>Сипаттамасы<textarea value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="Қысқаша ақпарат"/></label>{profile?.role==='super_admin'&&<label>Мектеп<select value={form.school_id} onChange={e=>setForm({...form,school_id:e.target.value})}><option value="">Мектепті таңдаңыз</option>{schools.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}<div className="two"><label>Оқу жылы<input value={form.year} onChange={e=>setForm({...form,year:e.target.value})}/></label><label>Тоқсан<select value={form.quarter} onChange={e=>setForm({...form,quarter:e.target.value})}>{['1-тоқсан','2-тоқсан','3-тоқсан','4-тоқсан','Жылдық'].map(x=><option>{x}</option>)}</select></label></div>{page==='quality'&&<div className="two"><label>Пән<input value={form.subject} onChange={e=>setForm({...form,subject:e.target.value})}/></label><label>Сынып<input value={form.grade} onChange={e=>setForm({...form,grade:e.target.value})}/></label></div>}{page==='quality'&&<label>Білім сапасы (%)<input type="number" min="0" max="100" value={form.value} onChange={e=>setForm({...form,value:e.target.value})}/></label>}<label className="file-label"><Upload size={17}/> Құжат/грамота/сертификат тіркеу<input type="file" onChange={e=>setFile(e.target.files?.[0]||null)}/><small>{file?.name||'PDF, JPG, PNG, DOCX — файл таңдаңыз'}</small></label><button className="primary wide" disabled={busy}>{busy?'Сақталуда...':'Сақтау'}</button></form></div></div>}
  </div>
}
function Stat({icon:Icon,label,value}){return <div className="stat"><div><Icon size={20}/></div><small>{label}</small><b>{value}</b></div>}
function RecordList({rows,supabase}){if(!rows.length)return <div className="empty">Әзірге мәлімет жоқ. «Қосу» батырмасын басып, алғашқы жазбаны енгізіңіз.</div>;return <div className="records">{rows.map(r=><div className="record" key={r.id}><div className="record-icon"><FileBadge size={19}/></div><div className="record-info"><b>{r.title}</b><small>{r.schools?.name||'Мектеп'} · {r.year||''} · {r.quarter||''}</small>{r.description&&<p>{r.description}</p>}</div><span className="tag">{r.category}</span>{r.file_path&&<button className="secondary small" onClick={async()=>{const {data,error}=await supabase.storage.from('documents').createSignedUrl(r.file_path,60);if(error)alert(error.message);else window.open(data.signedUrl,'_blank')}}>Файлды ашу</button>}</div>)}</div>}
function ActivityTable({supabase}){const [items,setItems]=useState([]);useEffect(()=>{supabase.from('activity_logs').select('*,profiles(full_name),schools(name)').order('created_at',{ascending:false}).limit(100).then(({data})=>setItems(data||[]))},[]);return <div className="records">{items.length?items.map(x=><div className="record" key={x.id}><div className="record-icon"><Activity size={18}/></div><div className="record-info"><b>{x.profiles?.full_name||'Қолданушы'} — {x.event==='login'?'жүйеге кірді':'жүйеден шықты'}</b><small>{new Date(x.created_at).toLocaleString('kk-KZ')} · {x.schools?.name||''}</small></div></div>):<div className="empty">Журнал жазбалары әзірге жоқ.</div>}</div>}
