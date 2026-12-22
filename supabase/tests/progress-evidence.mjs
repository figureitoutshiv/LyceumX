// Step 07 progress and recommendation checks for docs/learner-experience.
// Runs real migrations and seed against in-memory Postgres (PGlite).
// Covers new learners, unfinished attempts, due reviews, repeated concept errors,
// low scores, assisted versus independent solutions, changed releases and isolation.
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
const topic = "30000000-0000-4000-8000-000000000001";
const login = async (id) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub','${id}',false); set role authenticated;`);
};
const dashboard = () => value("select public.get_student_dashboard() as value");
const progress = () => value("select public.get_student_progress() as value");
const startAttempt = (mode) => value(`select public.start_quiz_attempt('${topic}','${mode}') as value`);
const answerAndSubmit = async (selected) => {
  const attempt = await startAttempt("test");
  const question = attempt.questions[0].id;
  await value(`select public.save_quiz_answer('${attempt.id}','${question}','${selected}'::jsonb,'high',false) as value`);
  return value(`select public.submit_quiz_attempt('${attempt.id}') as value`);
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
    ('${peer}','peer@example.test','{"display_name":"Peer"}');`);

  // New learner: a real next topic, zeroed summaries, empty evidence.
  await login(student);
  const fresh = await dashboard();
  assert.equal(fresh.next_action.kind, "next_topic");
  assert.equal(fresh.next_action.reason, "Next published topic in your course");
  assert.match(fresh.next_action.path, /^\/topics\//);
  assert.equal(fresh.summary.topics_started, 0);
  const freshProgress = await progress();
  assert.equal(freshProgress.quiz.attempts, 0);
  assert.equal(freshProgress.concepts.length, 0);
  assert.equal(freshProgress.history.length, 0);
  assert.equal(freshProgress.independent_debug_solves, 0);

  // Unfinished work comes first.
  const open = await startAttempt("test");
  const unfinished = await dashboard();
  assert.equal(unfinished.next_action.kind, "resume");
  assert.ok(unfinished.next_action.path.includes(`/quiz/run/${open.id}`));
  assert.equal(unfinished.resume.attempt_id, open.id);

  // A submitted low-scoring attempt leads with due reviews, not completion.
  const low = await answerAndSubmit(0);
  assert.equal(low.score, 0);
  assert.ok(low.total >= 1);
  const afterFirst = await dashboard();
  assert.equal(afterFirst.next_action.kind, "due_reviews");
  assert.equal(afterFirst.next_action.path, "/review");
  assert.ok(afterFirst.due_count > 0);

  // Repeated misses on one concept beat the review queue once it is cleared.
  await answerAndSubmit(0);
  await db.exec(`reset role; delete from public.review_items where user_id='${student}';`);
  await login(student);
  const gaps = await dashboard();
  assert.equal(gaps.next_action.kind, "concept_errors");
  assert.match(gaps.next_action.reason, /missed answers on/);
  const scored = await progress();
  assert.equal(scored.quiz.attempts, 2);
  assert.equal(scored.quiz.correct, 0);
  assert.ok(scored.quiz.questions_answered > 0);
  assert.ok(scored.concepts.every(c => c.correct <= c.n));

  // Assisted solves stay distinct from independent solves; solution reviews are counted.
  await db.exec(`reset role;
    insert into public.code_submissions(user_id,challenge_id,request_id,code,run_kind,state,outcome)
      select '${student}',c.id,gen_random_uuid(),'test','submit','completed','assisted_pass'
      from public.code_challenges c limit 1;
    insert into public.debug_events(user_id,challenge_id,event_type,event_value)
      select '${student}',c.id,'reveal','{"level":3}' from public.code_challenges c limit 1;`);
  await login(student);
  const assisted = await progress();
  assert.equal(assisted.assisted_debug_solves, 1);
  assert.equal(assisted.independent_debug_solves, 0);
  assert.equal(assisted.solutions_reviewed, 1);

  // Another learner's activity never appears in this learner's reports.
  await login(peer);
  const peerFresh = await progress();
  assert.equal(peerFresh.quiz.attempts, 0);
  assert.equal(peerFresh.history.length, 0);
  await answerAndSubmit(0);
  const peerDash = await dashboard();
  assert.ok(peerDash.due_count > 0);
  await login(student);
  const isolated = await dashboard();
  assert.equal(isolated.due_count, 0);

  // A replaced release keeps historical attempts in the learner's history.
  const beforeArchive = (await progress()).history.filter(h => h.type === "quiz").length;
  await db.exec(`reset role; update public.activity_versions set state='archived' where id='50000000-0000-4000-8000-000000000001';`);
  await login(student);
  const afterArchive = await progress();
  assert.equal(afterArchive.history.filter(h => h.type === "quiz").length, beforeArchive);
  assert.equal(afterArchive.quiz.attempts, 2);

  console.log("Step 07 progress and evidence checks passed.");
} catch (error) {
  console.error(error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
