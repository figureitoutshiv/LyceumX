import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { URL } from "node:url";
import process from "node:process";
import console from "node:console";

const db = new PGlite();
const root = new URL("../", import.meta.url);
const query = async (sql) => (await db.query(sql)).rows;
const value = async (sql) => (await query(sql))[0].value;
const student = "f0000000-0000-4000-8000-000000000001";
const peer = "f0000000-0000-4000-8000-000000000002";
const admin = "f0000000-0000-4000-8000-000000000003";
const login = async (id) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub','${id}',false); set role authenticated;`);
};
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to anon,authenticated,service_role;
  `);
  for (const file of (await readdir(new URL("migrations/", root))).sort()) {
    if (!file.endsWith(".sql")) continue;
    try { await db.exec(await readFile(new URL(`migrations/${file}`, root), "utf8")); }
    catch (error) { throw new Error(`Migration ${file}: ${error.message}`); }
  }
  await db.exec(await readFile(new URL("seed.sql", root), "utf8"));
  await db.exec(`insert into auth.users values
    ('${student}','student@example.test','{"display_name":"Student"}'),
    ('${peer}','peer@example.test','{}'),('${admin}','admin@example.test','{}');
    update public.profiles set role='admin' where id='${admin}';`);
  await login(student);
  await db.exec(`insert into public.workspace_feedback(user_id,category,message)
    values ('${student}','general','A useful feedback message');`);
  assert.equal((await query("select * from public.workspace_feedback")).length, 0);
  await assert.rejects(() => db.exec(`insert into public.workspace_feedback(user_id,category,message)
    values ('${peer}','general','Impersonated feedback message')`), /row-level security/);
  await login(admin);
  assert.equal((await query("select * from public.workspace_feedback")).length, 1);
  await login(student);
  const dashboard = await value("select public.get_student_dashboard() as value");
  assert.equal(dashboard.display_name, "Student");
  assert.equal(dashboard.summary.topics_started, 0);
  assert.ok(dashboard.recommended);
  assert.equal((await value("select public.get_student_progress() as value")).quiz_attempts, 0);
  assert.deepEqual((await value("select public.get_review_queue() as value")).due_now, []);
  await assert.rejects(() => query("select public.admin_get_content_analytics()"), /Admin access required/);
  await assert.rejects(() => query("select public.admin_get_catalog_structure()"), /Faculty access required/);
  await assert.rejects(() => query("select public.admin_manage_catalog('course','save',null,null,'{}')"), /Faculty access required/);
  const quiz = await value("select public.start_quiz_attempt('30000000-0000-4000-8000-000000000001') as value");
  await value(`select public.save_quiz_answer('${quiz.id}','${quiz.questions[0].id}','0'::jsonb,'high',false) as value`);
  await value(`select public.submit_quiz_attempt('${quiz.id}') as value`);
  const progress = await value("select public.get_student_progress() as value");
  assert.equal(progress.quiz_attempts, 1);
  assert.ok(progress.concepts.every(c => c.n > 0 && c.correct <= c.n));
  assert.equal((await value("select public.get_student_progress(null,now()+interval '1 day',null) as value")).quiz_attempts, 0);
  assert.ok((await value("select public.get_review_queue() as value")).due_now.length > 0);
  await db.exec("reset role");
  await db.exec(`insert into public.review_items(user_id,source_type,source_version_id,question_id,reason)
    select '${peer}','quiz',activity_version_id,id,'incorrect' from public.mcq_questions limit 1;
    insert into public.activity_progress(user_id,topic_id,activity_version_id,state,completed_at)
    select '${peer}',topic_id,id,'completed',now() from public.activity_versions where type='industry' limit 1;
    insert into public.debug_events(user_id,challenge_id,event_type,event_value)
    select '${peer}',id,'hint','{"level":1}' from public.code_challenges limit 1;
    insert into public.code_submissions(user_id,challenge_id,request_id,code,run_kind,state,outcome)
    select u.id,c.id,gen_random_uuid(),'test','submit','completed',u.outcome
    from (values ('${student}'::uuid,'independent_pass'),('${peer}'::uuid,'assisted_pass')) u(id,outcome)
    cross join (select id from public.code_challenges limit 1) c;`);
  const item = await value(`select id as value from public.review_items where user_id='${peer}' limit 1`);
  await login(student);
  assert.equal((await value("select public.get_student_progress() as value")).independent_debug_solves, 1);
  assert.equal((await query(`select * from public.review_items where user_id='${peer}'`)).length, 0);
  assert.equal((await query(`select * from public.activity_progress where user_id='${peer}'`)).length, 0);
  await assert.rejects(() => query(`select public.act_on_review_item('${item}','dismiss')`), /unavailable/);
  await login(peer);
  const queue = await value("select public.get_review_queue() as value");
  assert.equal(queue.due_now.length, 1);
  assert.equal((await value(`select public.act_on_review_item('${item}','mark_reviewed') as value`)).review_stage, 1);
  assert.equal((await value("select public.get_review_queue() as value")).upcoming.length, 1);
  await value(`select public.act_on_review_item('${item}','snooze') as value`);
  await value(`select public.act_on_review_item('${item}','dismiss') as value`);
  assert.equal((await value("select public.get_review_queue() as value")).upcoming.length, 0);
  await login(admin);
  const preview = await value("select public.start_quiz_attempt('30000000-0000-4000-8000-000000000001') as value");
  await value(`select public.submit_quiz_attempt('${preview.id}') as value`);
  const analytics = await value("select public.admin_get_content_analytics() as value");
  assert.equal(analytics.quiz_attempts, 1);
  assert.equal(analytics.quiz.insufficient_data, true);
  assert.equal(analytics.debug.n, 2);
  assert.equal(analytics.debug.independent, 1);
  assert.equal(analytics.debug.hints, 1);
  const course = await value(`select public.admin_manage_catalog('course','save',null,null,'{"title":"New course","slug":"new-course"}') as value`);
  await value(`select public.admin_manage_catalog('course','save','${course.id}',null,'{"title":"Updated course","slug":"new-course","position":2}') as value`);
  await value(`select public.admin_manage_catalog('course','publish','${course.id}') as value`);
  const module = await value(`select public.admin_manage_catalog('module','save',null,'${course.id}','{"title":"Module","slug":"module"}') as value`);
  await value(`select public.admin_manage_catalog('module','save','${module.id}','${course.id}','{"title":"Updated module","slug":"module","position":1}') as value`);
  await value(`select public.admin_manage_catalog('module','publish','${module.id}') as value`);
  const topic = await value(`select public.admin_manage_catalog('topic','save',null,'${module.id}','{"title":"Topic","slug":"topic","objectives":["Learn"]}') as value`);
  await value(`select public.admin_manage_catalog('topic','save','${topic.id}','${module.id}','{"title":"Edited topic","slug":"topic","objectives":["Learn"]}') as value`);
  const structure = await value("select public.admin_get_catalog_structure() as value");
  assert.equal(structure.topics.find(t => t.id === topic.id).metadata.title, "Edited topic");
  await assert.rejects(() => query(`select public.admin_manage_catalog('module','delete','${module.id}')`), /Only unused drafts/);
  await db.exec(`reset role;
    insert into public.activity_versions(topic_id,type,version_no,state) values('${topic.id}','quiz',1,'draft');
    insert into public.mcq_questions(activity_version_id,external_id,question,options,concept_tag,difficulty,question_type)
      select v.id,q.external_id,q.question,q.options,q.concept_tag,q.difficulty,q.question_type
      from public.activity_versions v cross join (select * from public.mcq_questions limit 1) q where v.topic_id='${topic.id}';`);
  await login(admin);
  assert.equal((await value("select public.admin_get_catalog_structure() as value")).topics.find(t => t.id === topic.id).can_delete, true);
  await value(`select public.admin_manage_catalog('topic','delete','${topic.id}') as value`);
  await value(`select public.admin_manage_catalog('module','archive','${module.id}') as value`);
  await value(`select public.admin_manage_catalog('module','restore','${module.id}') as value`);
  await value(`select public.admin_manage_catalog('module','delete','${module.id}') as value`);
  await value(`select public.admin_manage_catalog('course','archive','${course.id}') as value`);
  await value(`select public.admin_manage_catalog('course','restore','${course.id}') as value`);
  await value(`select public.admin_manage_catalog('course','delete','${course.id}') as value`);
  const existing = "30000000-0000-4000-8000-000000000001";
  const parent = "20000000-0000-4000-8000-000000000001";
  await value(`select public.admin_manage_catalog('topic','save','${existing}','${parent}','{"title":"Updated draft","slug":"naive-bayes","objectives":["Learn"]}') as value`);
  assert.equal(await value(`select title as value from public.topic_versions where topic_id='${existing}' and status='published'`), "Naive Bayes");
  await assert.rejects(() => query(`select public.admin_manage_catalog('topic','delete','${existing}')`), /Only unused drafts/);
  await value(`select public.admin_manage_catalog('topic','archive','${existing}') as value`);
  await value(`select public.admin_manage_catalog('topic','restore','${existing}') as value`);
  assert.equal(await value(`select status::text as value from public.topics where id='${existing}'`), "published");
  await assert.rejects(() => query("select public.get_student_dashboard()"), /Student sign-in required/);
  await db.exec("reset role; set role anon");
  await assert.rejects(() => query("select public.get_student_dashboard()"), /permission denied/);
  console.log("Step 9 migrations and ownership checks passed.");
} catch (error) {
  console.error(error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
