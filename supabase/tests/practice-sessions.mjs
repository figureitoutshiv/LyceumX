// Step 05 practice-session checks for docs/learner-experience.
// Runs real migrations and seed against in-memory Postgres (PGlite).
// Covers small banks, concept coverage, stable resume, mode behavior, scoring,
// skipped confidence, and old-style attempts.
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
const smallTopic = "30000000-0000-4000-8000-000000000002";
const nbFirst = "60000000-0000-4000-8000-000000000001";
const nbSecond = "60000000-0000-4000-8000-000000000002";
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

  // Guests cannot start a saved practice session.
  await db.exec("set role anon");
  await assert.rejects(() => query(`select public.start_practice_session('${topic}',5)`), /permission denied/);
  await db.exec("reset role");

  await login(student);
  await assert.rejects(() => query(`select public.start_practice_session('${topic}',0)`), /between 1 and 50/);

  // Quick session is capped by the bank and visits each concept.
  const quick = await value(`select public.start_practice_session('${topic}',5) as value`);
  assert.equal(quick.guest, false);
  assert.equal(quick.questions.length, 2, "Two-question bank caps a five-question session");
  assert.deepEqual(quick.questions.map((q) => q.concept_tag).sort(), ["Conditional independence", "Laplace smoothing"]);
  assert.ok(!JSON.stringify(quick).includes("correct_option"), "Session leaks answer keys");

  // Resume returns the same attempt and the same saved set.
  const resumed = await value(`select public.start_practice_session('${topic}',5) as value`);
  assert.equal(resumed.id, quick.id);
  assert.deepEqual(resumed.questions.map((q) => q.id), quick.questions.map((q) => q.id));
  const explicit = await value(`select public.start_practice_session('${topic}',5,'${quick.id}') as value`);
  assert.deepEqual(explicit.questions.map((q) => q.id), quick.questions.map((q) => q.id));
  assert.deepEqual(await value(`select question_order as value from public.quiz_attempts where id='${quick.id}'`), quick.questions.map((q) => q.id));

  // Omitted confidence on a correct answer creates no low-confidence review.
  await value(`select public.save_quiz_answer('${quick.id}','${nbFirst}','1'::jsonb,null,false) as value`);
  await value(`select public.check_practice_answer('${quick.id}','${nbFirst}') as value`);
  assert.equal(await value(`select count(*)::int as value from public.review_items where user_id='${student}' and question_id='${nbFirst}'`), 0);
  const scored = await value(`select public.submit_quiz_attempt('${quick.id}') as value`);
  assert.equal(scored.score, 1);
  assert.equal(scored.total, 2);

  // An explicit low confidence on a correct answer does create one.
  const topicSession = await value(`select public.start_practice_session('${topic}',10) as value`);
  assert.equal(topicSession.questions.length, 2);
  await value(`select public.save_quiz_answer('${topicSession.id}','${nbSecond}','2'::jsonb,'low',false) as value`);
  await value(`select public.check_practice_answer('${topicSession.id}','${nbSecond}') as value`);
  assert.equal(await value(`select reason as value from public.review_items where user_id='${student}' and question_id='${nbSecond}'`), "low_confidence");
  await value(`select public.submit_quiz_attempt('${topicSession.id}') as value`);

  // Old-style full attempts still start, load, grade and score.
  const legacy = await value(`select public.start_quiz_attempt('${topic}','test') as value`);
  assert.equal(legacy.guest, false);
  assert.equal(legacy.questions.length, 2);
  await value(`select public.save_quiz_answer('${legacy.id}','${legacy.questions[0].id}','0'::jsonb,'high',false) as value`);
  const legacyResult = await value(`select public.submit_quiz_attempt('${legacy.id}') as value`);
  assert.equal(legacyResult.total, 2);
  assert.equal((await value(`select public.get_quiz_attempt_result('${legacy.id}') as value`)).score, legacyResult.score);

  // A ten-question request against a one-question bank is capped at one.
  const small = await value(`select public.start_practice_session('${smallTopic}',10) as value`);
  assert.equal(small.questions.length, 1);

  console.log("Step 05 practice-session checks passed.");
} catch (error) {
  console.error(error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
