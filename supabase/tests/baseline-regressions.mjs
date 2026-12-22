// Baseline regression checks for step 01 of docs/learner-experience.
// Runs the real migrations and seed against in-memory Postgres (PGlite).
// Every check documents observed behavior; it changes no data outside this process.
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
const topic = "30000000-0000-4000-8000-000000000001";
const quizVersion = "50000000-0000-4000-8000-000000000001";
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
  await db.exec(`insert into auth.users values ('${student}','student@example.test','{"display_name":"Student"}');`);

  // Content alignment: the naive-bayes topic, its metadata, quiz and case study agree.
  assert.equal(await value(`select slug as value from public.topics where id='${topic}'`), "naive-bayes");
  assert.equal(await value(`select title as value from public.topic_versions where topic_id='${topic}' and status='published'`), "Naive Bayes");
  assert.equal(await value(`select count(*)::int as value from public.mcq_questions q join public.activity_versions v on v.id=q.activity_version_id where v.topic_id='${topic}' and q.question ilike '%linear regression%'`), 0, "Linear Regression question attached to naive-bayes");
  assert.match(await value(`select c.title as value from public.case_studies c join public.activity_versions v on v.id=c.activity_version_id where v.topic_id='${topic}' and v.state='published'`), /Naive Bayes/);

  // Guest behavior: the public sample is ungraded and leaves no attempt behind.
  await db.exec("set role anon");
  const sample = await value(`select public.start_quiz_attempt('${topic}') as value`);
  assert.equal(sample.guest, true);
  assert.equal(sample.id, null, "Guest sample must not create an attempt");
  assert.equal(sample.questions.length, 2);
  assert.ok(!JSON.stringify(sample).includes("correct_option"), "Guest sample leaks the answer key");
  await assert.rejects(() => query("select * from public.mcq_keys"), /permission denied/);
  await db.exec("reset role");

  // Completion semantics: a submitted quiz is marked completed even with a zero score.
  await login(student);
  const attempt = await value(`select public.start_quiz_attempt('${topic}','test') as value`);
  const firstQuestion = attempt.questions[0].id;
  await value(`select public.save_quiz_answer('${attempt.id}','${firstQuestion}','0'::jsonb,'high',false) as value`);
  const result = await value(`select public.submit_quiz_attempt('${attempt.id}') as value`);
  assert.equal(result.score, 0);
  assert.equal(await value(`select state::text as value from public.activity_progress where user_id='${student}' and activity_version_id='${quizVersion}'`), "completed", "Zero-score submission still counts as completed");

  // Review routing: missed questions create incorrect review items for the learner.
  const reasons = (await query(`select reason from public.review_items where user_id='${student}'`)).map(r => r.reason);
  assert.ok(reasons.includes("incorrect"), `Expected an incorrect review item, saw ${JSON.stringify(reasons)}`);

  console.log("Step 01 baseline regressions passed.");
} catch (error) {
  console.error(error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
