require('dotenv').config();
const express = require('express');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false });
const uploadDir = path.join(__dirname, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '1mb' }));
app.use(session({
  store: new PgSession({ pool, tableName: 'user_sessions', createTableIfMissing: true }),
  secret: process.env.SESSION_SECRET || 'development-only-change-this-secret',
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 8 * 60 * 60 * 1000 }
}));
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
const storage = multer.diskStorage({ destination: uploadDir, filename: (_req, file, cb) => cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${path.extname(file.originalname).slice(0,10)}`) });
const upload = multer({ storage, limits: { fileSize: 8 * 1024 * 1024 }, fileFilter: (_req, file, cb) => {
  const ok = /\.(pdf|png|jpe?g|docx?|xlsx?)$/i.test(file.originalname);
  cb(ok ? null : new Error('Тек PDF, сурет, Word немесе Excel файлын тіркеуге болады.'), ok);
}});

async function logEvent(req, userId, schoolId, event) {
  await pool.query('INSERT INTO audit_logs(user_id, school_id, event, ip, user_agent) VALUES($1,$2,$3,$4,$5)', [userId || null, schoolId || null, event, req.ip, req.get('user-agent') || '']);
}
function auth(req, res, next) { if (!req.session.user) return res.status(401).json({ error: 'Алдымен жүйеге кіріңіз.' }); next(); }
function roles(...allowed) { return (req,res,next) => allowed.includes(req.session.user.role) ? next() : res.status(403).json({error:'Бұл әрекетке рұқсатыңыз жоқ.'}); }
function sameSchool(req,res,next) { if (req.session.user.role === 'super_admin' || req.session.user.school_id) return next(); return res.status(403).json({error:'Пайдаланушыға мектеп бекітілмеген.'}); }

app.post('/api/login', loginLimiter, async (req,res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const q = await pool.query('SELECT id,school_id,name,email,password_hash,role,active FROM users WHERE email=$1', [email]);
    const u = q.rows[0];
    if (!u || !u.active || !(await bcrypt.compare(password, u.password_hash))) return res.status(401).json({error:'Логин немесе құпиясөз қате.'});
    req.session.user = { id:u.id, school_id:u.school_id, name:u.name, email:u.email, role:u.role };
    await logEvent(req,u.id,u.school_id,'Кіру');
    res.json({user:req.session.user});
  } catch(e) { console.error(e); res.status(500).json({error:'Сервер қатесі.'}); }
});
app.post('/api/logout', auth, async (req,res) => { const u=req.session.user; await logEvent(req,u.id,u.school_id,'Шығу'); req.session.destroy(()=>res.json({ok:true})); });
app.get('/api/me', (req,res) => res.json({user:req.session.user || null}));
app.get('/api/schools', auth, async (req,res) => {
  const q = req.session.user.role === 'super_admin' ? await pool.query('SELECT id,name,city FROM schools ORDER BY name') : await pool.query('SELECT id,name,city FROM schools WHERE id=$1',[req.session.user.school_id]);
  res.json(q.rows);
});
app.post('/api/schools', auth, roles('super_admin'), async (req,res) => {
  const name=String(req.body.name||'').trim(); if(!name) return res.status(400).json({error:'Мектеп атауын енгізіңіз.'});
  const q=await pool.query('INSERT INTO schools(name,city) VALUES($1,$2) RETURNING id,name,city',[name,String(req.body.city||'').trim()]); res.status(201).json(q.rows[0]);
});
app.post('/api/users', auth, roles('super_admin','director'), async (req,res) => {
  const {name,email,password,role}=req.body;
  const allowed=['deputy','teacher','director'];
  if(!String(name||'').trim() || !/^\S+@\S+\.\S+$/.test(String(email||'')) || String(password||'').length<10 || !allowed.includes(role)) return res.status(400).json({error:'Аты-жөні, дұрыс email, кемінде 10 таңбалы құпиясөз және рөл қажет.'});
  const schoolId=req.session.user.role==='super_admin' ? (req.body.school_id||null) : req.session.user.school_id;
  if(!schoolId) return res.status(400).json({error:'Алдымен мектепті таңдаңыз немесе мектеп құрыңыз.'});
  if(req.session.user.role==='director' && role==='director') return res.status(403).json({error:'Директор басқа директор аккаунтын аша алмайды.'});
  try { const hash=await bcrypt.hash(password,12); const q=await pool.query('INSERT INTO users(school_id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5) RETURNING id,name,email,role,school_id',[schoolId,String(name).trim(),String(email).toLowerCase(),hash,role]); res.status(201).json(q.rows[0]); }
  catch(e){ if(e.code==='23505') return res.status(409).json({error:'Бұл email бұрын тіркелген.'}); throw e; }
});
app.get('/api/users', auth, roles('super_admin','director','deputy'), async (req,res) => {
  const q=req.session.user.role==='super_admin' ? await pool.query('SELECT id,name,email,role,school_id,active FROM users ORDER BY name') : await pool.query('SELECT id,name,email,role,school_id,active FROM users WHERE school_id=$1 ORDER BY name',[req.session.user.school_id]); res.json(q.rows);
});
app.post('/api/records', auth, sameSchool, upload.single('file'), async (req,res) => {
  const sections=['equipment','quality','reports_method','student_awards','teacher_awards','training'];
  const {section,title,details,school_year,quarter,subject}=req.body;
  if(!sections.includes(section)||!String(title||'').trim()) return res.status(400).json({error:'Бөлім мен тақырыпты толтырыңыз.'});
  const schoolId=req.session.user.school_id;
  if(!schoolId) return res.status(400).json({error:'Мектеп аккаунтына тіркелмеген.'});
  const f=req.file;
  const q=await pool.query('INSERT INTO records(school_id,created_by,section,title,details,school_year,quarter,subject,file_name,file_path) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',[schoolId,req.session.user.id,section,String(title).trim(),details||'',school_year||'',quarter||'',subject||'',f?.originalname||null,f?.filename||null]);
  res.status(201).json(q.rows[0]);
});
app.get('/api/records', auth, sameSchool, async (req,res) => {
  const section=req.query.section; const params=[req.session.user.school_id]; let sql='SELECT r.*,u.name AS author FROM records r JOIN users u ON u.id=r.created_by WHERE r.school_id=$1';
  if(section){params.push(section);sql+=' AND r.section=$2';} sql+=' ORDER BY r.created_at DESC LIMIT 300'; const q=await pool.query(sql,params); res.json(q.rows);
});
app.get('/api/files/:id', auth, async (req,res) => {
  const q=await pool.query('SELECT file_name,file_path,school_id FROM records WHERE id=$1',[req.params.id]); const f=q.rows[0];
  if(!f||!f.file_path) return res.sendStatus(404); if(req.session.user.role!=='super_admin' && req.session.user.school_id!==f.school_id) return res.sendStatus(403);
  res.download(path.join(uploadDir,path.basename(f.file_path)),f.file_name);
});
app.get('/api/audit', auth, roles('super_admin','director','deputy'), async (req,res) => {
  const q=req.session.user.role==='super_admin' ? await pool.query('SELECT a.*,u.name,u.email FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.created_at DESC LIMIT 500') : await pool.query('SELECT a.*,u.name,u.email FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id WHERE a.school_id=$1 ORDER BY a.created_at DESC LIMIT 500',[req.session.user.school_id]); res.json(q.rows);
});
app.use(express.static(path.join(__dirname,'public')));
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
app.use((err,_req,res,_next)=>{ console.error(err); res.status(400).json({error:err.message||'Қате орын алды.'}); });
const port=process.env.PORT||3000;
app.listen(port,()=>console.log(`Smart Dalabai is running on ${port}`));
