import test from 'node:test';
import assert from 'node:assert/strict';
import {createAcademy} from './helpers.mjs';

const origin='https://admin-student-messages.example',adminPassword='Admin-Student-Messages-Password';
function client(app,ip){let cookie='',csrf='';return {async call(path,data,options={}){const method=options.method||(data===undefined?'GET':'POST'),r=await app.handle(new Request(origin+'/api'+path,{method,headers:{origin,'content-type':'application/json','x-academy-client-ip':ip,...(cookie?{cookie}:{}),...(csrf?{'x-csrf-token':csrf}:{}),...options.headers},...(method==='GET'?{}:{body:JSON.stringify(data||{})})}));if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];const body=await r.json();if(body.csrf)csrf=body.csrf;return {status:r.status,body}}}}
const register=(c,email)=>c.call('/register',{name:'محمد أحمد علي عبدالله',email,password:'Student-Password-12'});
const make=()=>createAcademy({databasePath:':memory:',adminPassword,publicUrl:origin});

test('admin can message an individual student from the student record and the student receives a private notification',async()=>{
 const app=make();
 try{
  const admin=client(app,'admin'),student=client(app,'student'),other=client(app,'other');
  assert.equal((await admin.call('/admin/login',{password:adminPassword})).status,200);
  const studentId=(await register(student,'record-student@example.invalid')).body.auth.id;
  await register(other,'other-student@example.invalid');
  const payload={requestId:'c1b2c3d4-1111-4222-8333-123456789abc',studentId,title:'متابعة أكاديمية',message:'يرجى مراجعة ملفك الدراسي.'};
  const sent=await admin.call('/admin/student-message',payload);
  assert.equal(sent.status,200);
  assert.equal(sent.body.delivered,1);
  const received=await student.call('/notifications');
  assert.equal(received.status,200);
  assert.equal(received.body.total,1);
  assert.equal(received.body.items[0].kind,'admin-student-message');
  assert.equal(received.body.items[0].title,payload.title);
  assert.equal(received.body.items[0].message,payload.message);
  assert.equal((await other.call('/notifications')).body.total,0);
  assert.equal((await admin.call('/admin/student-message',payload)).status,200);
  assert.equal((await student.call('/notifications')).body.total,1);
  assert.equal((await student.call('/admin/student-message',payload)).status,403);
  assert.equal((await admin.call('/admin/student-message',{...payload,requestId:'d1b2c3d4-1111-4222-8333-123456789abc',studentId:'not-a-student'})).status,404);
 }finally{app.close()}
});
