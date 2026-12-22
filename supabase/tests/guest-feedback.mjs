// Step 04 guest-feedback checks for docs/learner-experience.
// Runs real migrations and seed against in-memory Postgres (PGlite).
// Covers successful feedback, wrong and correct answers, unauthorized questions,
// invalid selections, no writes, and signed-in attempts still working.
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
const otherTopic = "30000000-0000-4000-8000-000000000002";
const nbFirst = "60000000-0000-4000-8000-000000000001";
const nbSecond = "60000000-0000-4000-8000-000000000002";
const lrQuestion = "60000000-0000-4000-8000-000000000003";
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

  // A draft question exists that the guest endpoint must never grade.
  await db.exec(`insert into public.activity_versions(topic_id,type,version_no,state) values('${topic}','quiz',2,'draft');
    insert into public.mcq_questions(activity_version_id,external_id,question,options,concept_tag,difficulty,question_type)
      select id,'DRAFT-Q1','Draft question?','["a","b"]','Draft','Easy','single_choice'
      from public.activity_versions where topic_id='${topic}' and state='draft';`);
  const draftQuestion = await value(`select id as value from public.mcq_questions where external_id='DRAFT-Q1'`);

  await db.exec("set role anon");
  const sample = await value(`select public.start_quiz_attempt('${topic}') as value`);
  assert.equal(sample.guest, true);
  assert.equal(sample.questions.length, 2);
  assert.ok(!JSON.stringify(sample).includes("correct_option"));
  await db.exec("reset role");
  const attemptsBefore = await value(`select count(*)::int as value from public.quiz_attempts`);
  const answersBefore = await value(`select count(*)::int as value from public.quiz_answers`);
  await db.exec("set role anon");

  // Wrong answer: immediate correctness, explanation and the concept to revisit.
  const wrong = await value(`select public.grade_guest_sample('${topic}','${nbFirst}','0'::jsonb) as value`);
  assert.equal(wrong.correct, false);
  assert.equal(wrong.correct_option, 1);
  assert.ok(wrong.explanation.length > 0);
  assert.equal(wrong.concept_tag, "Conditional independence");
  // Correct answer, and repeated checks are stateless and consistent.
  const right = await value(`select public.grade_guest_sample('${topic}','${nbFirst}','1'::jsonb) as value`);
  assert.equal(right.correct, true);
  assert.deepEqual(await value(`select public.grade_guest_sample('${topic}','${nbFirst}','1'::jsonb) as value`), right);
  assert.equal((await value(`select public.grade_guest_sample('${topic}','${nbSecond}','2'::jsonb) as value`)).correct, true);

  // Questions outside the three-question sample, other topics and drafts are refused.
  await assert.rejects(() => query(`select public.grade_guest_sample('${topic}','${draftQuestion}','0'::jsonb)`), /not part of the guest sample/);
  await assert.rejects(() => query(`select public.grade_guest_sample('${topic}','${lrQuestion}','0'::jsonb)`), /not part of the guest sample/);
  await assert.rejects(() => query(`select public.grade_guest_sample('${otherTopic}','${nbFirst}','0'::jsonb)`), /not part of the guest sample/);
  // Malformed selections are rejected.
  await assert.rejects(() => query(`select public.grade_guest_sample('${topic}','${nbFirst}','"1"'::jsonb)`), /Invalid answer/);
  await assert.rejects(() => query(`select public.grade_guest_sample('${topic}','${nbFirst}','9'::jsonb)`), /Invalid answer/);
  await assert.rejects(() => query(`select public.grade_guest_sample('${topic}','${nbFirst}','null'::jsonb)`), /Select an answer first/);
  await assert.rejects(() => query(`select * from public.mcq_keys`));

  // Guest checks are read-only.
  await db.exec("reset role");
  assert.equal(await value(`select count(*)::int as value from public.quiz_attempts`), attemptsBefore);
  assert.equal(await value(`select count(*)::int as value from public.quiz_answers`), answersBefore);

  // Signed-in attempts, scoring and review still work.
  await login(student);
  const attempt = await value(`select public.start_quiz_attempt('${topic}','test') as value`);
  assert.equal(attempt.guest, false);
  await value(`select public.save_quiz_answer('${attempt.id}','${nbFirst}','1'::jsonb,'high',false) as value`);
  const result = await value(`select public.submit_quiz_attempt('${attempt.id}') as value`);
  assert.equal(result.score, 1);
  assert.ok((await value(`select count(*)::int as value from public.review_items where user_id='${student}'`)) > 0);

  console.log("Step 04 guest-feedback checks passed.");
} catch (error) {
  console.error(error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
