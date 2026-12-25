import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { URL } from "node:url";
import process from "node:process";
import console from "node:console";

const db = new PGlite();
const root = new URL("../", import.meta.url);
const student = "f0000000-0000-4000-8000-000000000001";
const admin = "f0000000-0000-4000-8000-000000000002";
const value = async sql => (await db.query(sql)).rows[0].value;
const login = async id => db.exec(`reset role; select set_config('request.jwt.claim.sub','${id}',false); set role authenticated;`);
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
    if (file.endsWith(".sql")) await db.exec(await readFile(new URL("migrations/" + file, root), "utf8"));
  }
  await db.exec(await readFile(new URL("seed.sql", root), "utf8"));
  await db.exec(`insert into auth.users values
    ('${student}','learner@example.test','{"display_name":"Learner"}'),
    ('${admin}','faculty@example.test','{"display_name":"Faculty"}');
    update public.profiles set role='admin' where id='${admin}';`);
  await login(student);
  const attempt = await value("select public.start_quiz_attempt('30000000-0000-4000-8000-000000000001','test') as value");
  await assert.rejects(() => value("select public.admin_get_student_activity() as value"), /Administrator/);
  await assert.rejects(() => value(`select public.admin_get_student_activity_detail('quiz','${attempt.id}') as value`), /Administrator/);
  await value(`select public.save_quiz_answer('${attempt.id}','${attempt.questions[0].id}','1'::jsonb,'high',false) as value`);
  await login(admin);
  const open = await value("select public.admin_get_student_activity() as value");
  assert.equal(open.total, 1);
  assert.equal(open.rows[0].email, "learner@example.test");
  assert.equal(open.rows[0].answered, 1);
  assert.equal(open.rows[0].total, attempt.questions.length);
  assert.equal(open.rows[0].status, "in_progress");
  const detail = await value(`select public.admin_get_student_activity_detail('quiz','${attempt.id}') as value`);
  assert.equal(detail.questions.length, attempt.questions.length);
  assert.equal(detail.questions[0].selected, 1);
  assert.equal(detail.questions[0].confidence, "high");
  assert.equal((await value("select public.admin_get_student_activity(p_search=>'missing') as value")).total, 0);
  assert.equal((await value("select public.admin_get_student_activity(p_search=>'LEARNER@') as value")).total, 1);
  assert.equal((await value("select public.admin_get_student_activity(p_page=>1) as value")).rows.length, 0);
  await assert.rejects(() => value("select public.admin_get_student_activity(p_page=>-1) as value"), /Invalid page/);
  await login(student);
  await value(`select public.submit_quiz_attempt('${attempt.id}') as value`);
  await login(admin);
  const submitted = await value("select public.admin_get_student_activity(p_status=>'submitted') as value");
  assert.equal(submitted.submitted_quizzes, 1);
  assert.equal(submitted.rows[0].answered, 1, "Unanswered graded questions are not counted as answers");
  await db.exec(`reset role;
    insert into public.code_submissions(user_id,challenge_id,request_id,code,run_kind,state,outcome)
    values ('${student}','70000000-0000-4000-8000-000000000001',gen_random_uuid(),'pass','submit','completed','independent_pass'),
    ('${student}','70000000-0000-4000-8000-000000000001',gen_random_uuid(),'pass','run','completed',null),
    ('${admin}','70000000-0000-4000-8000-000000000001',gen_random_uuid(),'pass','submit','completed',null);`);
  await login(admin);
  const debug = await value("select public.admin_get_student_activity(p_type=>'debug') as value");
  assert.equal(debug.total, 1, "Faculty submissions and Run checks excluded");
  assert.equal(debug.python_submissions, 1);
  assert.equal((await value(`select public.admin_get_student_activity_detail('debug','${debug.rows[0].id}') as value`)).code, "pass");
  await db.exec("reset role; set role anon");
  await assert.rejects(() => value("select public.admin_get_student_activity() as value"), /permission denied/);
  console.log("Student Activity permissions, counts, filters, pagination, details and exclusions passed.");
} catch (error) {
  console.error(error.stack);
  process.exitCode = 1;
} finally { await db.close(); }

