import test from 'node:test';
import assert from 'node:assert/strict';
import {createAcademy} from './helpers.mjs';

const origin='https://course-messages.example',adminPassword='Course-Messages-Admin-Password';
function client(app,ip){let cookie='',csrf='';return {async call(path,data,options={}){const method=options.method||(data===undefined?'GET':'POST'),r=await app.handle(new Request(origin+'/api'+path,{method,headers:{origin,'content-type':'application/json','x-academy-client-ip':ip,...(cookie?{cookie}:{}),...(csrf?{'x-csrf-token':csrf}:{}),...options.headers},...(method==='GET'?{}:{body:JSON.stringify(data||{})})}));if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];const body=await r.json();if(body.csrf)csrf=body.csrf;return {status:r.status,body}}}}
const register=(c,email)=>c.call('/register',{name:'محمد أحمد علي عبدالله',email,password:'Student-Password-12'});
const make=()=>createAcademy({databasePath:':memory:',adminPassword,publicUrl:origin});

test('course messages target enrolled students and appear as private in-platform notifications',async()=>{
 const app=make();
 try{
  const admin=client(app,'admin'),student=client(app,'student'),other=client(app,'other');
  assert.equal((await admin.call('/admin/login',{password:adminPassword})).status,200);
  const studentId=(await register(student,'course-student@example.invalid')).body.auth.id;
  const otherId=(await register(other,'not-enrolled@example.invalid')).body.auth.id;
  assert.equal((await student.call('/enroll',{courseId:1})).status,200);
  const listing=await admin.call('/admin/course-message?courseId=1',undefined,{method:'GET'});
  assert.equal(listing.status,200);
  assert.deepEqual(listing.body.students.map(x=>x.id),[studentId]);
  const payload={courseId:1,requestId:'a1b2c3d4-1111-4222-8333-123456789abc',title:'تنبيه الدورة',message:'يرجى مراجعة الدرس القادم.',recipientIds:[studentId]};
  assert.equal((await admin.call('/admin/course-message',payload)).status,200);
  assert.equal((await admin.call('/admin/course-message',payload)).body.delivered,1);
  const received=await student.call('/notifications');
  assert.equal(received.status,200);
  assert.equal(received.body.total,1);
  assert.equal(received.body.items[0].kind,'course-message');
  assert.equal(received.body.items[0].title,payload.title);
  assert.equal(received.body.items[0].message,payload.message);
  assert.equal((await other.call('/notifications')).body.total,0);
  assert.equal((await admin.call('/admin/course-message',{...payload,requestId:'b1b2c3d4-1111-4222-8333-123456789abc',recipientIds:[otherId]})).status,409);
  assert.equal((await student.call('/admin/course-message?courseId=1',undefined,{method:'GET'})).status,403);
 }finally{app.close()}
});


test('course messaging permission is enforced for staff on both recipient lookup and sending',async()=>{
 const app=make();
 try{
  const admin=client(app,'permission-admin'),student=client(app,'permission-student'),staffDenied=client(app,'permission-staff-denied'),staffAllowed=client(app,'permission-staff-allowed');
  assert.equal((await admin.call('/admin/login',{password:adminPassword})).status,200);
  const studentId=(await register(student,'permission-student@example.invalid')).body.auth.id;
  assert.equal((await student.call('/enroll',{courseId:1})).status,200);
  const createStaff=async(c,name,email,messageStudents)=>{
   const response=await admin.call('/admin/staff',{name,password:'Staff-Password-123',enabled:true,permissions:{createCourses:false,deleteOwnCourses:false,reviewArticles:false,messageStudents,courseIds:[1]}});
   assert.equal(response.status,200);
   const account=response.body.accounts.find(x=>x.name===name);
   assert(account);
   assert.equal((await c.call('/staff/login',{name,password:'Staff-Password-123'})).status,200);
   return account.id;
  };
  await createStaff(staffDenied,'مدرس غير مخول','',false);
  await createStaff(staffAllowed,'مدرس مخول','',true);
  assert.equal((await staffDenied.call('/admin/course-message?courseId=1',undefined,{method:'GET'})).status,403);
  const payload={courseId:1,requestId:'c1b2c3d4-1111-4222-8333-123456789abc',title:'تنبيه الدورة',message:'رسالة اختبار',recipientIds:[studentId]};
  assert.equal((await staffDenied.call('/admin/course-message',payload)).status,403);
  assert.equal((await staffAllowed.call('/admin/course-message?courseId=1',undefined,{method:'GET'})).status,200);
  assert.equal((await staffAllowed.call('/admin/course-message',payload)).status,200);
  assert.equal((await student.call('/notifications')).body.total,1);
 }finally{app.close()}
});
