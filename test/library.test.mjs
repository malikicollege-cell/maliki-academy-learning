import test from 'node:test';import {spawnSync} from 'node:child_process';import assert from 'node:assert/strict';import {mkdtempSync,unlinkSync,rmdirSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createAcademy} from './helpers.mjs';
test('academic library: admin upload, student PDF access, private notes/bookmarks/progress and indexed Arabic search',async()=>{
 const root=mkdtempSync(join(tmpdir(),'maliki-library-')),file=join(root,'library.sqlite'),origin='https://library.example';let app=createAcademy({databasePath:file,adminPassword:'Library-Admin-Password',publicUrl:origin});
 function client(){let cookie='',csrf='';return async(path,{method='POST',data,form,raw,headers={}}={})=>{const h={origin,cookie,'x-csrf-token':csrf,...headers};if(form){ }else if(raw){h['content-type']='application/pdf'}else h['content-type']='application/json';const body=form||raw||(data===undefined?undefined:JSON.stringify(data));const response=await app.handle(new Request(origin+'/api'+path,{method,headers:h,...(body===undefined?{}:{body})}));if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const type=response.headers.get('content-type')||'';if(type.includes('application/pdf'))return {status:response.status,bytes:Buffer.from(await response.arrayBuffer())};const result=await response.json();if(result.csrf)csrf=result.csrf;return {status:response.status,body:result};}}
 try{
  const admin=client(),student=client(),other=client(),guest=client();await admin('/admin/login',{data:{password:'Library-Admin-Password'}});
  const category=await admin('/admin/library/category',{data:{title:'الفقه المالكي',description:'مصادر الفقه'}});assert.equal(category.status,200);
  const form=new FormData();form.set('categoryId',category.body.id);form.set('title','المدونة');form.set('author','سحنون');form.set('file',new Blob([Buffer.from('%PDF-1.7\\nmock pdf')],{type:'application/pdf'}),'mudawwana.pdf');
  const upload=await admin('/admin/library/book',{form});assert.equal(upload.status,200);
  const catalog=await student('/library/catalog',{method:'GET'});assert.equal(catalog.status,401);
  await student('/register',{data:{name:'طالب تجربة عبدالله محمد صالح',email:'lib1@example.invalid',password:'Library-Student-Password'}});
  const list=await student('/library/catalog',{method:'GET'});assert.equal(list.status,200);assert.equal(list.body.books.length,1);
  const pdf=await student('/library/book/'+upload.body.id,{method:'GET'});assert.equal(pdf.status,200);assert.equal(pdf.bytes.subarray(0,5).toString(),'%PDF-');
  assert.equal((await guest('/library/book/'+upload.body.id,{method:'GET'})).status,401);
  const index=await admin('/admin/library/index',{data:{bookId:upload.body.id,pages:[{page:1,text:'قال الإمام مالك رحمه الله في المدونة رواية سحنون'}]}});assert.equal(index.status,200);
  const search=await student('/library/search?q=الامام+مالك',{method:'GET'});assert.equal(search.status,200);assert.equal(search.body.results.length,1);
  const mark=await student('/library/bookmark',{data:{bookId:upload.body.id,page:1,label:'موضع مهم'}});assert.equal(mark.status,200);
  const note=await student('/library/note',{data:{bookId:upload.body.id,page:1,body:'ملاحظة علمية خاصة'}});assert.equal(note.status,200);
  assert.equal((await student('/library/progress',{data:{bookId:upload.body.id,page:2,zoom:1.2,theme:'sepia'}})).status,200);
  const personal=await student('/library/student-data?bookId='+upload.body.id,{method:'GET'});assert.equal(personal.body.bookmarks.length,1);assert.equal(personal.body.notes.length,1);assert.equal(personal.body.progress.page,2);
  await other('/register',{data:{name:'طالب آخر محمد عبدالله صالح',email:'lib2@example.invalid',password:'Library-Student-Password'}});
  const isolated=await other('/library/student-data?bookId='+upload.body.id,{method:'GET'});assert.equal(isolated.body.bookmarks.length,0);assert.equal(isolated.body.notes.length,0);
  assert.equal((await student('/library/note',{method:'PUT',data:{id:note.body.id,body:'تعديل غير مصرح به'}})).status,200);
  assert.equal((await student('/library/note',{method:'DELETE',data:{id:note.body.id}})).status,200);
 }finally{app.close();for(const name of ['library.sqlite','library.sqlite-wal','library.sqlite-shm'])try{unlinkSync(join(root,name))}catch{}rmdirSync(root);}
});

test('library browser scripts are valid JavaScript',()=>{for(const file of ['public/app.js','public/library.js']){const result=spawnSync(process.execPath,['--check',file],{encoding:'utf8'});assert.equal(result.status,0,result.stderr||result.stdout)}});
