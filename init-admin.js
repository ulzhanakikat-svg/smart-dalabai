require('dotenv').config();
const {Pool}=require('pg'); const bcrypt=require('bcryptjs');
(async()=>{const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.NODE_ENV==='production'?{rejectUnauthorized:false}:false});
try{await pool.query(require('fs').readFileSync('./schema.sql','utf8'));
const email=process.env.BOOTSTRAP_EMAIL; const password=process.env.BOOTSTRAP_PASSWORD; const name=process.env.BOOTSTRAP_NAME||'Жүйе әкімшісі';
if(!email||!password||password.length<12) throw new Error('.env ішіне BOOTSTRAP_EMAIL және кемінде 12 таңбалы BOOTSTRAP_PASSWORD жазыңыз.');
const exists=await pool.query('SELECT id FROM users WHERE email=$1',[email.toLowerCase()]); if(exists.rowCount){console.log('Әкімші аккаунты бұрыннан бар.');} else {const hash=await bcrypt.hash(password,12); await pool.query('INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,$4)',[name,email.toLowerCase(),hash,'super_admin']); console.log('Бас әкімші аккаунты құрылды:',email);}
}finally{await pool.end();}})().catch(e=>{console.error(e);process.exit(1)});
