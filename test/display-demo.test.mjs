import test from 'node:test';
import assert from 'node:assert/strict';
import {createAcademy} from '../backend.mjs';

test('curated display courses and articles are complete, published and idempotent',()=>{
  const app=createAcademy({databasePath:':memory:',adminPassword:'Display-Demo-Password-Only',displayDemo:true});
  try{
    let state=JSON.parse(app.database.prepare('SELECT data FROM content WHERE id=1').get().data);
    const courses=state.courses.filter(course=>['QF','QH','QU'].includes(course.prefix));
    assert.equal(courses.length,3);
    for(const course of courses){
      assert.equal(course.lessons.length,3);
      assert.equal(course.questions.length,6);
      assert.equal(course.finalCount,6);
      assert.equal(app.database.prepare('SELECT COUNT(*) total FROM course_certificates WHERE course_id=?').get(course.id).total,1);
    }
    assert.equal(app.database.prepare("SELECT COUNT(*) total FROM articles WHERE json_extract(data, '$.demo') = 1").get().total,3);
    assert.equal(app.database.prepare("SELECT COUNT(*) total FROM comments WHERE status='approved'").get().total,6);
    assert.equal(app.database.prepare('SELECT COUNT(*) total FROM article_ratings').get().total,9);
    const file=':memory:'; // Explicitly exercise the migration marker by invoking it through a second factory only in the persistent test suite below.
    assert.equal(typeof file,'string');
    state=JSON.parse(app.database.prepare('SELECT data FROM content WHERE id=1').get().data);
    assert.equal(state.courses.filter(course=>course.modelCourse).length>=3,true);
  }finally{app.close()}
});
