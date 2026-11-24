function makeDemoPdf(){
 const stream='BT /F1 16 Tf 50 760 Td (Academic demo preview - read the Arabic sample in the academy reader.) Tj ET';
 const objects=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  '<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'\nendstream'
 ];
 let pdf='%PDF-1.4\n',offsets=[0];
 for(let i=0;i<objects.length;i++){offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+' 0 obj\n'+objects[i]+'\nendobj\n'}
 const xref=Buffer.byteLength(pdf);pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
 return Buffer.from(pdf,'binary');
}
import {randomUUID} from 'node:crypto';

export function installLibrary({database,requireStudent,requireAdmin,rate,demo=false}){
 const get=(sql,...a)=>database.prepare(sql).get(...a),all=(sql,...a)=>database.prepare(sql).all(...a),run=(sql,...a)=>database.prepare(sql).run(...a);
 const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
 const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
 const clean=(v,n=300)=>String(v??'').trim().slice(0,n);
 const norm=s=>String(s||'').normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ؤ/g,'و').replace(/ئ/g,'ي').replace(/ة/g,'ه').replace(/\s+/g,' ').trim();
 database.exec(`
 CREATE TABLE IF NOT EXISTS library_categories(id TEXT PRIMARY KEY,title TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',sort_order INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS library_books(id TEXT PRIMARY KEY,category_id TEXT NOT NULL REFERENCES library_categories(id) ON DELETE CASCADE,title TEXT NOT NULL,author TEXT NOT NULL DEFAULT '',description TEXT NOT NULL DEFAULT '',file_name TEXT NOT NULL,mime TEXT NOT NULL DEFAULT 'application/pdf',size INTEGER NOT NULL,bytes BLOB NOT NULL,active INTEGER NOT NULL DEFAULT 1,demo INTEGER NOT NULL DEFAULT 0,demo_text TEXT NOT NULL DEFAULT '',created INTEGER NOT NULL,updated INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS idx_library_books_category ON library_books(category_id,active,created);
 CREATE TABLE IF NOT EXISTS library_pages(book_id TEXT NOT NULL REFERENCES library_books(id) ON DELETE CASCADE,page INTEGER NOT NULL,text TEXT NOT NULL,normalized TEXT NOT NULL,PRIMARY KEY(book_id,page));
 CREATE TABLE IF NOT EXISTS library_terms(term TEXT NOT NULL,book_id TEXT NOT NULL,page INTEGER NOT NULL,PRIMARY KEY(term,book_id,page));
 CREATE INDEX IF NOT EXISTS idx_library_terms_lookup ON library_terms(term,book_id,page);
 CREATE INDEX IF NOT EXISTS idx_library_pages_book ON library_pages(book_id,page);
 CREATE TABLE IF NOT EXISTS library_bookmarks(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,book_id TEXT NOT NULL REFERENCES library_books(id) ON DELETE CASCADE,page INTEGER NOT NULL,label TEXT NOT NULL DEFAULT '',created INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS idx_library_bookmarks_user ON library_bookmarks(user_id,book_id,page);
 CREATE TABLE IF NOT EXISTS library_notes(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,book_id TEXT NOT NULL REFERENCES library_books(id) ON DELETE CASCADE,page INTEGER NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS idx_library_notes_user ON library_notes(user_id,book_id,updated);
 CREATE TABLE IF NOT EXISTS library_progress(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,book_id TEXT NOT NULL REFERENCES library_books(id) ON DELETE CASCADE,page INTEGER NOT NULL DEFAULT 1,zoom REAL NOT NULL DEFAULT 1,theme TEXT NOT NULL DEFAULT 'paper',updated INTEGER NOT NULL,PRIMARY KEY(user_id,book_id));
 `);
 if(!database.prepare('PRAGMA table_info(library_books)').all().some(c=>c.name==='demo'))database.exec('ALTER TABLE library_books ADD COLUMN demo INTEGER NOT NULL DEFAULT 0');
 if(!database.prepare('PRAGMA table_info(library_books)').all().some(c=>c.name==='demo_text'))database.exec("ALTER TABLE library_books ADD COLUMN demo_text TEXT NOT NULL DEFAULT ''");
 if(demo){
  const samples=[
   {categoryId:'00000000-0000-4000-8000-000000000001',bookId:'00000000-0000-4000-8000-000000000101',category:'الفقه المالكي',title:'مدخل تجريبي إلى الفقه المالكي',file:'fiqh-maliki-demo.pdf',description:'نموذج تجريبي أصلي يعرّف بطريقة دراسة المسائل الفقهية في المذهب المالكي. ليس كتاباً تراثياً ولا فتوى.',text:'يعرض هذا النموذج معنى الفقه المالكي وطريقة تنظيم المسائل الفقهية. يبدأ الدارس بتصور المسألة ثم تحرير محل النزاع ثم معرفة الحكم ودليله ومراعاة شروطه واستثناءاته. في مسائل الطهارة يحدد الطالب نوع الماء وصفة التغير وسببه ثم يرجع إلى كتب المذهب وشروحها. أسئلة للمراجعة: ما المقصود بتحرير محل النزاع؟ ولماذا يجب التمييز بين الحكم وشروطه وموانعه؟'},
   {categoryId:'00000000-0000-4000-8000-000000000002',bookId:'00000000-0000-4000-8000-000000000102',category:'أصول الفقه',title:'مبادئ أولية في أصول الفقه',file:'usul-fiqh-demo.pdf',description:'نموذج تجريبي أصلي في الأدلة الإجمالية وطرق الاستدلال ومناهج البحث الأصولي.',text:'أصول الفقه علم يبحث في الأدلة الإجمالية وطرق الاستفادة منها وحال المستفيد. ينبغي التمييز بين الدليل وطريقة الاستدلال وبين دلالة اللفظ ودرجة ثبوته. يبدأ البحث بتحديد الواقعة ثم جمع الأدلة ثم دراسة الثبوت والدلالة ثم النظر في الجمع والترجيح عند الحاجة مع توثيق النقول. تدريب: حدد نوع دلالة نص مختار وابحث عما يخصصه أو يقيده.'},
   {categoryId:'00000000-0000-4000-8000-000000000003',bookId:'00000000-0000-4000-8000-000000000103',category:'الحديث النبوي',title:'مبادئ في دراسة الحديث النبوي',file:'hadith-study-demo.pdf',description:'نموذج تجريبي للتدريب على مصطلحات الحديث والتخريج والتوثيق دون أحكام حديثية.',text:'يدرس علم مصطلح الحديث أحوال السند والمتن من حيث القبول والرد. التخريج هو الدلالة على موضع الحديث في مصادره الأصلية مع ذكر بيانات المصدر. لا يكفي العثور على نص متداول للحكم عليه؛ ينبغي جمع الطرق ومقارنة الألفاظ ومراجعة كلام أهل الاختصاص والتفريق بين الحكم على الإسناد والحكم على الحديث بمجموع طرقه. هذا النموذج لا يصدر أحكاماً على صحة أحاديث بعينها.'},
   {categoryId:'00000000-0000-4000-8000-000000000004',bookId:'00000000-0000-4000-8000-000000000104',category:'القواعد الفقهية',title:'مدخل إلى القواعد الفقهية',file:'qawaid-fiqhiyya-demo.pdf',description:'نموذج تجريبي أصلي للتعريف بالقواعد الفقهية ومناهج دراسة تطبيقاتها واستثناءاتها.',text:'القاعدة الفقهية صياغة كلية أو أغلبية تندرج تحتها مسائل فقهية متعددة. تدرس القاعدة بتحرير ألفاظها وبيان معناها ومستندها ومجال تطبيقها ثم جمع أمثلة الفروع وما يخرج عنها. لا يصح تطبيق القاعدة بمجرد التشابه اللفظي بل يجب التحقق من تحقق مناطها وعدم وجود نص خاص أو مانع أو استثناء معتبر. نشاط: اختر قاعدة واذكر مثالين لتطبيقها ومثالاً لا تدخل فيه مع التعليل.'}
  ];
  for(let i=0;i<samples.length;i++){
   const s=samples[i],now=Date.now(),bytes=makeDemoPdf();
   run('INSERT OR IGNORE INTO library_categories(id,title,description,sort_order,created) VALUES (?,?,?,?,?)',s.categoryId,s.category,'قسم يضم مادة تجريبية للعرض.',i+1,now);
   run('INSERT OR IGNORE INTO library_books(id,category_id,title,author,description,file_name,mime,size,bytes,active,demo,demo_text,created,updated) VALUES (?,?,?,?,?,?,?,?,?,1,1,?,?,?)',s.bookId,s.categoryId,s.title,'إعداد تجريبي — أكاديمية الفقه المالكي',s.description,s.file,'application/pdf',bytes.length,bytes,s.text,now,now);
   const normalized=norm(s.title+' '+s.text);
   run('INSERT OR IGNORE INTO library_pages(book_id,page,text,normalized) VALUES (?,?,?,?)',s.bookId,1,s.title+'\n'+s.text,normalized);
   for(const term of new Set(normalized.split(/[^\\p{L}\\p{N}]+/u).filter(x=>x.length>1)))run('INSERT OR IGNORE INTO library_terms(term,book_id,page) VALUES (?,?,1)',term,s.bookId);
  }
 }
  function bookExists(id){const b=get('SELECT id FROM library_books WHERE id=? AND active=1',id);if(!b)fail(404,'الكتاب غير موجود أو غير منشور.');return b}
 function handle({request,path,method,session,url}){
  if(!path.startsWith('/api/library')&&!path.startsWith('/api/admin/library'))return null;
  if(!session)fail(401,'سجّل الدخول أولاً.');
  const isAdmin=session.user.role==='admin';
  if(!isAdmin&&session.user.role!=='student')fail(403,'المكتبة متاحة للطلاب والإدارة فقط.');
  const uid=session.user.id;
  if(method!=='GET'){if(request.headers.get('x-csrf-token')!==session.csrf)fail(403,'انتهت صلاحية الجلسة. أعد تحميل الصفحة.');const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)fail(403,'مصدر الطلب غير مسموح.');}
  if(method==='GET'&&path==='/api/library/catalog'){
   const categories=all('SELECT id,title,description,sort_order sortOrder FROM library_categories ORDER BY sort_order,title');
   const books=all('SELECT b.id,b.category_id categoryId,c.title category,b.title,b.author,b.description,b.file_name fileName,b.size,b.created,b.demo isDemo,b.demo_text demoText, (SELECT COUNT(*) FROM library_pages p WHERE p.book_id=b.id) indexedPages FROM library_books b JOIN library_categories c ON c.id=b.category_id WHERE b.active=1 ORDER BY b.created DESC');
   return json({categories,books});
  }
  if(method==='POST'&&path==='/api/admin/library/category'){
   if(!isAdmin)fail(403,'إدارة المكتبة للإدارة الرئيسية فقط.');
   const body=awaitBody(request);return body.then(v=>{const title=clean(v.title,120);if(!title)fail(400,'اسم القسم مطلوب.');const id=randomUUID();run('INSERT INTO library_categories(id,title,description,sort_order,created) VALUES (?,?,?,?,?)',id,title,clean(v.description,500),Number(v.sortOrder)||0,Date.now());return json({id,title})});
  }
  if(method==='PUT'&&path==='/api/admin/library/category'){
   if(!isAdmin)fail(403,'إدارة المكتبة للإدارة الرئيسية فقط.');
   return awaitBody(request).then(v=>{const id=clean(v.id,80),title=clean(v.title,120);if(!get('SELECT id FROM library_categories WHERE id=?',id))fail(404,'القسم غير موجود.');if(!title)fail(400,'اسم القسم مطلوب.');run('UPDATE library_categories SET title=?,description=?,sort_order=? WHERE id=?',title,clean(v.description,500),Number(v.sortOrder)||0,id);return json({ok:true})});
  }
  if(method==='DELETE'&&path==='/api/admin/library/category'){
   if(!isAdmin)fail(403,'إدارة المكتبة للإدارة الرئيسية فقط.');
   return awaitBody(request).then(v=>{if(get('SELECT id FROM library_books WHERE category_id=?',clean(v.id,80)))fail(409,'انقل الكتب أو احذفها قبل حذف القسم.');run('DELETE FROM library_categories WHERE id=?',clean(v.id,80));return json({ok:true})});
  }
  if(method==='POST'&&path==='/api/admin/library/book'){
   if(!isAdmin)fail(403,'رفع الكتب للإدارة فقط.');
   return request.formData().then(form=>{const categoryId=clean(form.get('categoryId'),80),title=clean(form.get('title'),240),author=clean(form.get('author'),200),description=clean(form.get('description'),2000),file=form.get('file');if(!get('SELECT id FROM library_categories WHERE id=?',categoryId))fail(400,'اختر قسماً صحيحاً.');if(!title)fail(400,'عنوان الكتاب مطلوب.');if(!file||typeof file.arrayBuffer!=='function')fail(400,'اختر ملف PDF.');if(file.size>60*1024*1024)fail(413,'الحد المؤقت للكتاب 60 ميغابايت.');return file.arrayBuffer().then(raw=>{const bytes=Buffer.from(raw);if(bytes.subarray(0,5).toString()!=='%PDF-')fail(400,'الملف ليس PDF صالحاً.');const id=randomUUID(),name=clean(file.name,240)||title+'.pdf';run('INSERT INTO library_books(id,category_id,title,author,description,file_name,mime,size,bytes,active,created,updated) VALUES (?,?,?,?,?,?,?,?,?,1,?,?)',id,categoryId,title,author,description,name,'application/pdf',bytes.length,bytes,Date.now(),Date.now());return json({id,title,size:bytes.length})})});
  }
  if(method==='DELETE'&&path==='/api/admin/library/book'){
   if(!isAdmin)fail(403,'حذف الكتب للإدارة فقط.');
   return awaitBody(request).then(v=>{run('DELETE FROM library_books WHERE id=?',clean(v.id,80));return json({ok:true})});
  }
  if(method==='GET'&&/^\/api\/library\/book\/[a-f0-9-]+$/i.test(path)){
   const id=path.split('/').at(-1);bookExists(id);const b=get('SELECT bytes,file_name,size FROM library_books WHERE id=?',id);
   return new Response(b.bytes,{headers:{'content-type':'application/pdf','content-length':String(b.size),'content-disposition':'inline; filename="library-book.pdf"','cache-control':'private, no-store','x-content-type-options':'nosniff','accept-ranges':'bytes'}});
  }
  if(method==='GET'&&path==='/api/library/student-notes'){return json({notes:all('SELECT n.id,n.book_id bookId,b.title,b.author,n.page,n.body,n.created,n.updated FROM library_notes n JOIN library_books b ON b.id=n.book_id WHERE n.user_id=? ORDER BY b.title,n.page,n.updated DESC',uid)});}
  if(method==='GET'&&path==='/api/library/student-data'){
   const bookId=clean(url.searchParams.get('bookId'),80);bookExists(bookId);
   return json({bookmarks:all('SELECT id,book_id bookId,page,label,created FROM library_bookmarks WHERE user_id=? AND book_id=? ORDER BY page,created',uid,bookId),notes:all('SELECT id,book_id bookId,page,body,created,updated FROM library_notes WHERE user_id=? AND book_id=? ORDER BY updated DESC',uid,bookId),progress:get('SELECT page,zoom,theme,updated FROM library_progress WHERE user_id=? AND book_id=?',uid,bookId)||{page:1,zoom:1,theme:'paper'}});
  }
  if(method==='POST'&&path==='/api/library/bookmark'){
   return awaitBody(request).then(v=>{const bookId=clean(v.bookId,80),page=Number(v.page),label=clean(v.label,120);bookExists(bookId);if(!Number.isInteger(page)||page<1)fail(400,'رقم الصفحة غير صحيح.');const count=get('SELECT COUNT(*) count FROM library_bookmarks WHERE user_id=? AND book_id=?',uid,bookId).count;if(count>=7)fail(409,'يمكنك حفظ سبع علامات مرجعية فقط لهذا الكتاب. احذف أو عدّل إحدى العلامات أولاً.');const id=randomUUID();run('INSERT INTO library_bookmarks(id,user_id,book_id,page,label,created) VALUES (?,?,?,?,?,?)',id,uid,bookId,page,label,Date.now());return json({id})});
  }
  if((method==='PUT'||method==='DELETE')&&path==='/api/library/bookmark'){
   return awaitBody(request).then(v=>{const id=clean(v.id,80),r=get('SELECT id,page FROM library_bookmarks WHERE id=? AND user_id=?',id,uid);if(!r)fail(404,'العلامة غير موجودة.');if(method==='DELETE')run('DELETE FROM library_bookmarks WHERE id=? AND user_id=?',id,uid);else{const page=Number(v.page??r.page);if(!Number.isInteger(page)||page<1)fail(400,'رقم الصفحة غير صحيح.');run('UPDATE library_bookmarks SET label=?,page=? WHERE id=? AND user_id=?',clean(v.label,120),page,id,uid)}return json({ok:true})});
  }
  if(method==='POST'&&path==='/api/library/note'){
   return awaitBody(request).then(v=>{const bookId=clean(v.bookId,80),page=Number(v.page),body=String(v.body??'').slice(0,12000);bookExists(bookId);if(!Number.isInteger(page)||page<1||!body.trim())fail(400,'اكتب الملاحظة وحدد الصفحة.');const id=randomUUID(),now=Date.now();run('INSERT INTO library_notes(id,user_id,book_id,page,body,created,updated) VALUES (?,?,?,?,?,?,?)',id,uid,bookId,page,body,now,now);return json({id,created:now})});
  }
  if((method==='PUT'||method==='DELETE')&&path==='/api/library/note'){
   return awaitBody(request).then(v=>{const id=clean(v.id,80),r=get('SELECT id,page FROM library_notes WHERE id=? AND user_id=?',id,uid);if(!r)fail(404,'الملاحظة غير موجودة.');if(method==='DELETE')run('DELETE FROM library_notes WHERE id=? AND user_id=?',id,uid);else{const body=String(v.body??'').slice(0,12000),page=Number(v.page??r.page);if(!body.trim())fail(400,'الملاحظة فارغة.');if(!Number.isInteger(page)||page<1)fail(400,'رقم الصفحة غير صحيح.');run('UPDATE library_notes SET body=?,page=?,updated=? WHERE id=? AND user_id=?',body,page,Date.now(),id,uid)}return json({ok:true})});
  }
  if(method==='POST'&&path==='/api/library/progress'){
   return awaitBody(request).then(v=>{const bookId=clean(v.bookId,80),page=Number(v.page),zoom=Number(v.zoom),theme=['paper','sepia','night'].includes(v.theme)?v.theme:'paper';bookExists(bookId);if(!Number.isInteger(page)||page<1||!Number.isFinite(zoom)||zoom<0.5||zoom>2.5)fail(400,'إعدادات القراءة غير صحيحة.');run('INSERT INTO library_progress(user_id,book_id,page,zoom,theme,updated) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id,book_id) DO UPDATE SET page=excluded.page,zoom=excluded.zoom,theme=excluded.theme,updated=excluded.updated',uid,bookId,page,zoom,theme,Date.now());return json({ok:true})});
  }
  if(method==='POST'&&path==='/api/admin/library/index'){
   if(!isAdmin)fail(403,'فهرسة الكتب للإدارة فقط.');
   return awaitBody(request).then(v=>{const bookId=clean(v.bookId,80),pages=Array.isArray(v.pages)?v.pages:[];bookExists(bookId);if(!pages.length||pages.length>100)fail(400,'أرسل من 1 إلى 100 صفحة في كل دفعة.');for(const p of pages){const page=Number(p.page),raw=String(p.text||'').slice(0,100000);if(!Number.isInteger(page)||page<1)continue;run('INSERT INTO library_pages(book_id,page,text,normalized) VALUES (?,?,?,?) ON CONFLICT(book_id,page) DO UPDATE SET text=excluded.text,normalized=excluded.normalized',bookId,page,raw,norm(raw));run('DELETE FROM library_terms WHERE book_id=? AND page=?',bookId,page);for(const term of new Set(norm(raw).split(/[^\p{L}\p{N}]+/u).filter(x=>x.length>1)))run('INSERT OR IGNORE INTO library_terms(term,book_id,page) VALUES (?,?,?)',term,bookId,page)}return json({ok:true,indexed:pages.length})});
  }
  if(method==='GET'&&path==='/api/library/search'){
   const q=clean(url.searchParams.get('q'),250),bookId=clean(url.searchParams.get('bookId'),80),categoryId=clean(url.searchParams.get('categoryId'),80);if(q.length<2)fail(400,'أدخل كلمتين أو حرفين على الأقل.');const needle=norm(q),terms=[...new Set(needle.split(/[^\p{L}\p{N}]+/u).filter(x=>x.length>1))].slice(0,12);if(!terms.length)fail(400,'عبارة البحث غير صالحة.');const marks=terms.map(()=>'?').join(',');let sql='SELECT p.book_id bookId,b.title,b.author,p.page,p.text FROM library_pages p JOIN library_books b ON b.id=p.book_id WHERE p.book_id||\':\'||p.page IN (SELECT book_id||\':\'||page FROM library_terms WHERE term IN ('+marks+') GROUP BY book_id,page HAVING COUNT(DISTINCT term)=?) AND b.active=1';const args=[...terms,terms.length];if(bookId){sql+=' AND p.book_id=?';args.push(bookId)}if(categoryId){sql+=' AND b.category_id=?';args.push(categoryId)}sql+=' ORDER BY b.title,p.page LIMIT 100';const candidates=all(sql,...args),exact=candidates.filter(r=>norm(r.text).includes(needle)),sourceHits=exact.length?exact:candidates;const hits=sourceHits.map(r=>{const normalized=norm(r.text),pos=normalized.indexOf(needle);return {...r,snippet:r.text.slice(Math.max(0,pos<0?0:pos-90),Math.min(r.text.length,(pos<0?0:pos)+q.length+150)),exactMatch:pos>=0}});return json({query:q,normalized:needle,results:hits,indexed:all('SELECT COUNT(*) n FROM library_pages').at(0).n});
  }
  return null;
 }
 return {handle};
}
async function awaitBody(request){try{const v=await request.json();if(!v||typeof v!=='object'||Array.isArray(v))throw Error();return v}catch{throw Object.assign(new Error('بيانات الطلب غير صالحة.'),{status:400})}}
