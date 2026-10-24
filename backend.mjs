import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash, randomInt } from 'node:crypto';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const hash=v=>createHash('sha256').update(v).digest('hex');
const passwordHash=p=>{const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(p,salt,64).toString('hex')};
const passwordMatches=(p,stored)=>{try{const [salt,value]=stored.split(':');return timingSafeEqual(scryptSync(p,salt,64),Buffer.from(value,'hex'))}catch{return false}};
const level=v=>{v=String(v||'').replace(/[ًٌٍَُِّْ]/g,'');return v==='متوسط'?'متوسط':['منتهي','منته','منتهى'].includes(v)?'منتهٍ':'مبتدئ'};
const fail=(status,message)=>{const e=new Error(message);e.status=status;throw e};
const parse=value=>JSON.parse(value);
const clone=value=>structuredClone(value);
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...headers}});
const LIMIT=16*1024*1024;
const text=(v,max=100000)=>String(v??'').slice(0,max);

export function createAcademy({databasePath='data/academy.sqlite',adminPassword,publicUrl='http://localhost:3000',seed}={}) {
  if(databasePath!==':memory:')mkdirSync(dirname(databasePath),{recursive:true});
  const database=new DatabaseSync(databasePath);
  database.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS content (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL,joined TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),csrf TEXT NOT NULL,expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS progress (user_id TEXT NOT NULL REFERENCES users(id),course_id INTEGER NOT NULL,data TEXT NOT NULL,PRIMARY KEY(user_id,course_id));
  CREATE TABLE IF NOT EXISTS certificates (id TEXT PRIMARY KEY,user_id TEXT,course_id INTEGER,is_test INTEGER NOT NULL DEFAULT 0,data TEXT NOT NULL,created INTEGER NOT NULL);
  CREATE UNIQUE INDEX IF NOT EXISTS one_student_certificate ON certificates(user_id,course_id) WHERE is_test=0;
  CREATE TABLE IF NOT EXISTS exams (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),course_id INTEGER NOT NULL,lesson_uid TEXT,questions TEXT NOT NULL,expires INTEGER NOT NULL,submitted INTEGER NOT NULL DEFAULT 0,result TEXT);
  CREATE TABLE IF NOT EXISTS articles (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY,value INTEGER NOT NULL DEFAULT 0);
  INSERT OR IGNORE INTO counters(name,value) VALUES ('visits',0);`);
  const query=(sql,...args)=>database.prepare(sql).get(...args);
  const rows=(sql,...args)=>database.prepare(sql).all(...args);
  const run=(sql,...args)=>database.prepare(sql).run(...args);
  const atomic=fn=>{database.exec('BEGIN IMMEDIATE');try{const r=fn();database.exec('COMMIT');return r}catch(e){database.exec('ROLLBACK');throw e}};
  if(!query('SELECT id FROM users WHERE role=?','admin')) {
    if(!adminPassword||adminPassword.length<12)throw new Error('Set ADMIN_PASSWORD to a unique password of at least 12 characters before first start.');
    run('INSERT INTO users VALUES (?,?,?,?,?,?)',randomUUID(),'admin@academy.internal','إدارة الأكاديمية',passwordHash(adminPassword),'admin',new Date().toISOString());
  }
  if(!query('SELECT id FROM content WHERE id=1')) {
    const data=clone(seed||JSON.parse(readFileSync(new URL('./seed.json',import.meta.url),'utf8')));
    delete data.settings.pin;
    for(const c of data.courses)for(const l of c.lessons)l.uid||=randomUUID();
    run('INSERT INTO content(id,data) VALUES (1,?)',JSON.stringify(data));
  }
  const content=()=>{const r=query('SELECT data,revision FROM content WHERE id=1');return {...parse(r.data),revision:r.revision}};
  const certs=uid=>rows('SELECT data FROM certificates WHERE user_id=? AND is_test=0',uid).map(r=>parse(r.data));
  const eligible=(c,u)=>{const required=level(c.level)==='متوسط'?'مبتدئ':level(c.level)==='منتهٍ'?'متوسط':null;return !required||!!u&&certs(u.id).some(cert=>cert.section===c.section&&level(cert.level)===required)};
  const progressFor=(uid,cid)=>{const r=query('SELECT data FROM progress WHERE user_id=? AND course_id=?',uid,cid);return r?parse(r.data):{lessons:{}}};
  const storeProgress=(uid,cid,p)=>run('INSERT INTO progress VALUES (?,?,?) ON CONFLICT(user_id,course_id) DO UPDATE SET data=excluded.data',uid,cid,JSON.stringify(p));
  const studentData=(u,config)=>{const progress={};for(const r of rows('SELECT course_id,data FROM progress WHERE user_id=?',u.id)){const p=parse(r.data),course=config.courses.find(c=>c.id===r.course_id);const lessons={};course?.lessons.forEach((l,i)=>{if(p.lessons[l.uid]!==undefined)lessons[i]=p.lessons[l.uid]});progress[r.course_id]={...p,lessons}}return {id:u.id,name:u.name,email:u.email,joined:u.joined,progress}};
  const state=(session)=>{const config=content(),isAdmin=session?.user.role==='admin',u=session?.user;delete config.settings.pin;const students=isAdmin?rows("SELECT id,name,email,joined FROM users WHERE role='student'").map(x=>studentData(x,config)):u?.role==='student'?[studentData(u,config)]:[];
    const courses=config.courses.filter(c=>isAdmin||!c.hidden).map(c=>{if(isAdmin)return c;const enrolled=u?.role==='student'&&!!query('SELECT user_id FROM progress WHERE user_id=? AND course_id=?',u.id,c.id),canRead=enrolled&&eligible(c,u);return {...c,questions:[],lessons:c.lessons.map(l=>canRead?{...l,questions:[]}:{title:l.title,uid:l.uid,questions:[]})}});
    const articles=rows('SELECT data FROM articles').map(x=>parse(x.data)).filter(a=>isAdmin||a.status==='approved'&&!a.hidden||u&&a.userId===u.id).map(a=>{if(isAdmin||u&&a.userId===u.id)return a;const result={...a};delete result.email;delete result.userId;delete result.reason;return result});
    const certificates=isAdmin?rows('SELECT data FROM certificates').map(x=>parse(x.data)):u?certs(u.id):[];
    return {state:{...config,courses,students,certificates,articles,visits:isAdmin?query('SELECT value FROM counters WHERE name=?','visits').value:0},revision:config.revision,auth:u?{id:u.id,role:u.role,name:u.name}:null,csrf:session?.csrf||null};
  };
  function sessionOf(request){const cookie=request.headers.get('cookie')||'',token=/(?:^|;\s*)academy_session=([A-Za-z0-9_-]+)/.exec(cookie)?.[1];if(!token)return null;const r=query('SELECT user_id,csrf,expires FROM sessions WHERE token_hash=?',hash(token));if(!r||r.expires<Date.now())return null;const u=query('SELECT id,email,name,role,joined FROM users WHERE id=?',r.user_id);return u?{user:u,csrf:r.csrf,token}:null}
  function openSession(user){const token=randomBytes(32).toString('base64url'),csrf=randomBytes(24).toString('hex');run('DELETE FROM sessions WHERE expires < ?',Date.now());run('INSERT INTO sessions VALUES (?,?,?,?)',hash(token),user.id,csrf,Date.now()+7*86400000);return {user,token,csrf}}
  function cookie(token,maxAge=604800){return `academy_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${publicUrl.startsWith('https://')?'; Secure':''}`}
  const limits=new Map();
  function rate(key,max,period){const now=Date.now(),old=limits.get(key);if(!old||old.until<now){if(limits.size>10000)limits.clear();limits.set(key,{count:1,until:now+period});return}if(++old.count>max)fail(429,'طلبات كثيرة. حاول لاحقاً.')}
  function validateConfig(data,old){for(const key of ['courses','sections','articleSections','news'])if(!Array.isArray(data[key]))fail(400,'بيانات إعدادات غير صالحة.');if(data.courses.length>650)fail(400,'عدد الدورات يتجاوز سعة الرموز المتاحة.');const ids=new Set(),prefixes=new Set(),fullCodes=new Set();for(const c of data.courses){if(!Number.isSafeInteger(c.id)||c.id<1||ids.has(c.id)||!c.title?.trim()||!data.sections.includes(c.section))fail(400,'دورة غير صالحة أو مكررة.');ids.add(c.id);const p=String(c.prefix||c.code?.split('-')[0]||'').toUpperCase();if(!/^[A-Z]{2}$/.test(p)||p==='ZZ'||prefixes.has(p)||!new RegExp('^'+p+'-\\d{4}-\\d{6}$').test(c.code)||fullCodes.has(c.code))fail(400,'رمز الدورة يجب أن يكون فريداً، وZZ محجوز للتجربة.');const before=old.courses.find(x=>x.id===c.id);if((old.prefixHistory||[]).includes(p)&&before?.prefix!==p)fail(400,'بادئة الرمز محجوزة لدورة سابقة.');prefixes.add(p);fullCodes.add(c.code);c.prefix=p;for(const [key,max] of [['pass',100],['lessonCount',100],['finalCount',200],['lessonTime',180],['finalTime',300]])if(!Number.isInteger(c[key])||c[key]<(key==='pass'?50:1)||c[key]>max)fail(400,'إعدادات اختبار غير صالحة.');if(!Array.isArray(c.lessons)||!Array.isArray(c.questions))fail(400,'دروس أو أسئلة غير صالحة.');const lessonIds=new Set();for(const l of c.lessons){l.uid||=randomUUID();if(lessonIds.has(l.uid))fail(400,'معرف درس مكرر.');lessonIds.add(l.uid);validateQuestions(l.questions)}validateQuestions(c.questions)}data.prefixHistory=[...new Set([...(old.prefixHistory||[]),...prefixes])];data.seq=Math.max(old.seq||0,...data.courses.map(c=>c.id));if(!data.settings||!/^#[0-9a-f]{6}$/i.test(data.settings.green)||!/^#[0-9a-f]{6}$/i.test(data.settings.gold))fail(400,'ألوان الهوية غير صالحة.');delete data.settings.pin;return data}
  function validateQuestions(questions){if(!Array.isArray(questions))fail(400,'بنك أسئلة غير صالح.');for(const q of questions)if(!q.text||!Array.isArray(q.options)||![2,4].includes(q.options.length)||!Number.isInteger(q.correct)||q.correct<0||q.correct>=q.options.length||q.options.some(x=>typeof x!=='string'||!x.trim()))fail(400,'خيارات السؤال أو الإجابة غير صالحة.')}
  function requireStudent(session){if(session?.user.role!=='student')fail(401,'سجّل الدخول بحساب طالب.');return session.user}
  function requireAdmin(session){if(session?.user.role!=='admin')fail(403,'هذه العملية متاحة للإدارة فقط.')}
  function accessibleCourse(id,u){const c=content().courses.find(c=>c.id===Number(id)&&!c.hidden);if(!c)fail(404,'الدورة غير متاحة.');if(!eligible(c,u))fail(403,'تحتاج شهادة من المستوى السابق في القسم نفسه.');return c}
  async function handle(request){try {
    const url=new URL(request.url),path=url.pathname,method=request.method,session=sessionOf(request),ip=request.headers.get('x-academy-client-ip')||'local';
    if(!path.startsWith('/api/'))return json({error:'غير موجود'},404);
    rate('all:'+ip,300,60000);
    if(method==='GET'&&path==='/api/state')return json(state(session));
    if(method==='GET'&&path==='/api/health')return json({ok:true});
    if(!['POST','PUT','DELETE'].includes(method))fail(405,'طريقة غير مدعومة.');
    const origin=request.headers.get('origin');if(origin&&origin!==new URL(publicUrl).origin)fail(403,'مصدر الطلب غير مسموح.');
    if(!(request.headers.get('content-type')||'').startsWith('application/json'))fail(415,'يلزم إرسال JSON.');
    const raw=await request.text();if(Buffer.byteLength(raw)>LIMIT)fail(413,'حجم الطلب كبير.');let body;try{body=raw?parse(raw):{}}catch{fail(400,'JSON غير صالح.')}
    const openPaths=['/api/login','/api/register','/api/admin/login','/api/verify','/api/visit'];if(!openPaths.includes(path)&&session&&request.headers.get('x-csrf-token')!==session.csrf)fail(403,'انتهى رمز الجلسة. أعد تحميل الصفحة.');
    if(path==='/api/visit'){run('UPDATE counters SET value=value+1 WHERE name=?','visits');return json({ok:true})}
    if(path==='/api/register'||path==='/api/login'||path==='/api/admin/login'){
      rate('auth:'+ip,20,900000);const isAdmin=path==='/api/admin/login',email=isAdmin?'admin@academy.internal':text(body.email,254).trim().toLowerCase(),password=text(body.password,256);let user=query('SELECT * FROM users WHERE email=?',email);
      if(path==='/api/register'){if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<8||text(body.name,200).trim().split(/\s+/).length<4)fail(400,'أدخل الاسم الرباعي وبريداً صحيحاً وكلمة مرور لا تقل عن 8 أحرف.');if(user)fail(409,'البريد مسجل بالفعل. استخدم تسجيل الدخول.');const id=randomUUID();run('INSERT INTO users VALUES (?,?,?,?,?,?)',id,email,text(body.name,200).trim(),passwordHash(password),'student',new Date().toISOString());user=query('SELECT * FROM users WHERE id=?',id)}
      else if(!user||user.role!==(isAdmin?'admin':'student')||!passwordMatches(password,user.password_hash))fail(401,'بيانات الدخول غير صحيحة.');
      const next=openSession(user);return json(state(next),200,{'set-cookie':cookie(next.token)});
    }
    if(path==='/api/logout'){if(session)run('DELETE FROM sessions WHERE token_hash=?',hash(session.token));return json({ok:true},200,{'set-cookie':cookie('',0)})}
    if(path==='/api/admin/content'){
      requireAdmin(session);return atomic(()=>{const old=content();if(body.revision!==old.revision)fail(409,'تغير المحتوى من جلسة أخرى. أعد تحميله قبل الحفظ.');const allowed=['sections','articleSections','courses','settings','news','about','aboutImage','rules','seq','prefixHistory','learningPathsVersion'],data={};for(const k of allowed)if(body.content[k]!==undefined)data[k]=body.content[k];validateConfig(data,old);run('UPDATE content SET data=?,revision=revision+1 WHERE id=1',JSON.stringify(data));return json({ok:true,revision:old.revision+1})});
    }
    if(path==='/api/admin/password'){requireAdmin(session);if(text(body.password).length<12)fail(400,'كلمة مرور الإدارة يجب أن تكون 12 حرفاً على الأقل.');run('UPDATE users SET password_hash=? WHERE id=?',passwordHash(body.password),session.user.id);run('DELETE FROM sessions WHERE user_id=? AND token_hash<>?',session.user.id,hash(session.token));return json({ok:true})}
    if(path==='/api/enroll'){const u=requireStudent(session),c=accessibleCourse(body.courseId,u);if(!c.lessons.length)fail(409,'لم تنشر دروس الدورة بعد.');if(!query('SELECT user_id FROM progress WHERE user_id=? AND course_id=?',u.id,c.id))storeProgress(u.id,c.id,{lessons:{}});return json(state(session))}
    if(path==='/api/exams/start'){
      const u=requireStudent(session),c=accessibleCourse(body.courseId,u),p=progressFor(u.id,c.id);if(!query('SELECT user_id FROM progress WHERE user_id=? AND course_id=?',u.id,c.id))fail(409,'التحق بالدورة أولاً.');const final=body.type==='final',lesson=final?null:c.lessons[Number(body.type)];if(!final&&!lesson)fail(404,'الدرس غير موجود.');if(final&&(!c.lessons.length||c.lessons.some(l=>p.lessons[l.uid]===undefined)))fail(403,'أكمل اختبارات الدروس أولاً.');const bank=final?c.questions:lesson.questions,count=final?c.finalCount:c.lessonCount;if(bank.length<count)fail(409,'بنك الأسئلة غير مكتمل.');run('DELETE FROM exams WHERE submitted=0 AND expires < ?',Date.now()-86400000);const existing=query('SELECT * FROM exams WHERE user_id=? AND course_id=? AND lesson_uid IS ? AND submitted=0 AND expires>?',u.id,c.id,lesson?.uid||null,Date.now());if(existing)return json(examView(existing));const questions=clone(bank);for(let i=questions.length-1;i>0;i--){const j=randomInt(i+1);[questions[i],questions[j]]=[questions[j],questions[i]]}const selected=questions.slice(0,count),id=randomUUID(),expires=Date.now()+(final?c.finalTime:c.lessonTime)*60000;run('INSERT INTO exams(id,user_id,course_id,lesson_uid,questions,expires) VALUES (?,?,?,?,?,?)',id,u.id,c.id,lesson?.uid||null,JSON.stringify(selected),expires);return json(examView(query('SELECT * FROM exams WHERE id=?',id)));
    }
    if(path==='/api/exams/submit'){
      const u=requireStudent(session);return atomic(()=>{const ex=query('SELECT * FROM exams WHERE id=? AND user_id=?',text(body.examId,100),u.id);if(!ex)fail(404,'الاختبار غير موجود.');if(ex.submitted)return json({...parse(ex.result),...state(session)});const c=accessibleCourse(ex.course_id,u),questions=parse(ex.questions),answers=Array.isArray(body.answers)?body.answers:[],expired=Date.now()>ex.expires+5000,score=expired?0:Math.round(questions.filter((q,i)=>Number.isInteger(answers[i])&&answers[i]===q.correct).length/questions.length*100),passed=score>=c.pass,p=progressFor(u.id,c.id);let certificate=null;if(passed){if(ex.lesson_uid){if(!c.lessons.some(l=>l.uid===ex.lesson_uid))fail(409,'حُذف الدرس أثناء الاختبار.');p.lessons[ex.lesson_uid]=score}else{if(c.lessons.some(l=>p.lessons[l.uid]===undefined))fail(403,'لم تجتز جميع الدروس الحالية.');const old=query('SELECT data FROM certificates WHERE user_id=? AND course_id=? AND is_test=0',u.id,c.id);certificate=old?parse(old.data):{id:c.code+'-'+randomBytes(8).toString('hex').toUpperCase(),courseCode:c.code,courseId:c.id,section:c.section,level:c.level,studentId:u.id,name:u.name,course:c.title,score,date:new Date().toLocaleDateString('ar-JO')};if(!old)run('INSERT INTO certificates VALUES (?,?,?,?,?,?)',certificate.id,u.id,c.id,0,JSON.stringify(certificate),Date.now());p.cert=certificate.id;p.score=certificate.score}storeProgress(u.id,c.id,p)}const result={score,passed,expired,certificate};run('UPDATE exams SET submitted=1,result=? WHERE id=?',JSON.stringify(result),ex.id);return json({...result,...state(session)})});
    }
    if(path==='/api/certificates/test'){requireAdmin(session);const config=content(),certificate={id:'ZZ-'+new Date().getFullYear()+'-'+randomBytes(8).toString('hex').toUpperCase(),isTest:true,name:'محمد أحمد عبد الله محمود',course:config.courses[0]?.title||'دورة تجريبية',courseCode:config.courses[0]?.code||'',score:95,date:new Date().toLocaleDateString('ar-JO')};run('INSERT INTO certificates VALUES (?,?,?,?,?,?)',certificate.id,null,null,1,JSON.stringify(certificate),Date.now());return json({certificate,...state(session)})}
    if(path==='/api/verify'){rate('verify:'+ip,30,60000);return atomic(()=>{const r=query('SELECT * FROM certificates WHERE id=?',text(body.id,150).trim().toUpperCase());if(!r)return json({valid:false},404);if(r.is_test)run('DELETE FROM certificates WHERE id=? AND is_test=1',r.id);const c=parse(r.data);return json({valid:true,isTest:!!r.is_test,certificate:{id:c.id,name:c.name,course:c.course,date:c.date,score:c.score}})})}
    if(path==='/api/articles'){const u=requireStudent(session),config=content();if(!config.articleSections.includes(body.section)||!text(body.title,300).trim()||!text(body.text).trim())fail(400,'أكمل عنوان المقال ونصه وقسمه.');const a={id:randomUUID(),userId:u.id,email:u.email,author:text(body.author||u.name,200),title:text(body.title,300),country:text(body.country,100),section:body.section,text:text(body.text),refs:text(body.refs),status:'pending',hidden:false};run('INSERT INTO articles VALUES (?,?,?)',a.id,u.id,JSON.stringify(a));return json(state(session))}
    if(path==='/api/admin/article'){requireAdmin(session);const old=query('SELECT data FROM articles WHERE id=?',text(body.id,100));if(!old)fail(404,'المقال غير موجود.');if(body.action==='delete')run('DELETE FROM articles WHERE id=?',body.id);else{const a=parse(old.data);if(body.action==='visibility')a.hidden=!!body.hidden;else if(['approved','rejected'].includes(body.status)){a.status=body.status;a.reason=body.status==='rejected'?text(body.reason,3000):'';if(a.status==='rejected'&&!a.reason.trim())fail(400,'أدخل سبب الرفض.')}else fail(400,'إجراء غير صالح.');run('UPDATE articles SET data=? WHERE id=?',JSON.stringify(a),a.id)}return json(state(session))}
    fail(404,'المسار غير موجود.');
  }catch(e){return json({error:e.status?e.message:'حدث خطأ في الخادم.'},e.status||500)}}
  function examView(ex){const c=content().courses.find(c=>c.id===ex.course_id),index=ex.lesson_uid?c.lessons.findIndex(l=>l.uid===ex.lesson_uid):'final';return {exam:{token:ex.id,id:ex.course_id,type:index,ends:ex.expires,questions:parse(ex.questions).map(q=>({type:q.type||'mcq',text:q.text,options:q.options}))}}}
  return {handle,close:()=>database.close(),database};
}
