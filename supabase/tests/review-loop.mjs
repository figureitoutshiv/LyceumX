// Step 06 review-loop checks for docs/learner-experience.
// Runs real migrations and seed against in-memory Postgres (PGlite).
// Covers focused detail, previous response, retries, scheduling, repeated
// actions, ownership, debug items, and replaced releases.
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

  // A wrong high-confidence answer creates a due quiz review item.
  await login(student);
  const attempt = await value(`select public.start_quiz_attempt('${topic}','test') as value`);
  const question = attempt.questions[0].id;
  await value(`select public.save_quiz_answer('${attempt.id}','${question}','0'::jsonb,'high',false) as value`);
  await value(`select public.submit_quiz_attempt('${attempt.id}') as value`);
  const queue = await value("select public.get_review_queue() as value");
  const item = queue.due_now.find(i => i.question_id === question);
  assert.ok(item, "Expected the missed question in the due queue");
  assert.equal(item.source_type, "quiz");

  // Focused detail shows the exact question and the previous response, not the key.
  const detail = await value(`select public.get_review_item_detail('${item.id}') as value`);
  assert.equal(detail.question.id, question);
  assert.equal(detail.question.options.length, 4);
  assert.equal(detail.previous_answer.selected_option, 0);
  assert.equal(detail.previous_answer.correct, false);
  assert.equal(detail.topic.title, "Naive Bayes");
  assert.equal(detail.release_published, true);
  assert.ok(!JSON.stringify(detail).includes("correct_option"), "Detail leaks the answer key");
  assert.ok(!JSON.stringify(detail).includes("explanation"), "Detail leaks the explanation");

  // Another learner can neither read nor act on the item.
  await login(peer);
  await assert.rejects(() => query(`select public.get_review_item_detail('${item.id}')`), /Review item unavailable/);
  await assert.rejects(() => query(`select public.submit_review_retry('${item.id}','1'::jsonb)`), /Review item unavailable/);
  await assert.rejects(() => query(`select public.act_on_review_item('${item.id}','mark_reviewed')`), /Review item unavailable/);

  // A wrong retry explains the result and advances the schedule.
  await login(student);
  const wrong = await value(`select public.submit_review_retry('${item.id}','0'::jsonb) as value`);
  assert.equal(wrong.correct, false);
  assert.ok(wrong.explanation.length > 0);
  assert.equal(wrong.review.review_stage, 1);
  assert.ok(new Date(wrong.review.due_at) > new Date());
  // Repeated retries keep one item and never exceed the final stage.
  const again = await value(`select public.submit_review_retry('${item.id}','0'::jsonb) as value`);
  assert.equal(again.review.review_stage, 2);
  const third = await value(`select public.submit_review_retry('${item.id}','0'::jsonb) as value`);
  assert.equal(third.review.review_stage, 3);
  assert.equal(await value(`select count(*)::int as value from public.review_items where user_id='${student}' and question_id='${question}'`), 1);

  // A correct retry returns correctness and the explanation.
  const right = await value(`select public.submit_review_retry('${item.id}','1'::jsonb) as value`);
  assert.equal(right.correct, true);
  assert.ok(right.explanation.length > 0);

  // The item moved to upcoming, and repeated mark_reviewed is idempotent.
  const upcoming = await value("select public.get_review_queue() as value");
  assert.ok(!upcoming.due_now.some(i => i.id === item.id));
  assert.ok(upcoming.upcoming.some(i => i.id === item.id));
  const first = await value(`select public.act_on_review_item('${item.id}','mark_reviewed') as value`);
  const second = await value(`select public.act_on_review_item('${item.id}','mark_reviewed') as value`);
  assert.equal(second.due_at, first.due_at);
  assert.equal(second.review_stage, first.review_stage);

  // Snooze and dismiss remain explicit controls.
  assert.equal((await value(`select public.act_on_review_item('${item.id}','snooze') as value`)).state, "snoozed");
  assert.equal((await value(`select public.act_on_review_item('${item.id}','dismiss') as value`)).state, "dismissed");
  await assert.rejects(() => query(`select public.act_on_review_item('${item.id}','snooze')`), /Review item unavailable/);

  // Debug items open the intended challenge and cannot be retried from the quiz screen.
  await db.exec(`reset role; insert into public.review_items(user_id,source_type,source_version_id,challenge_id,reason)
    select '${student}','debug',activity_version_id,id,'hint_used' from public.code_challenges limit 1;`);
  await login(student);
  const debugItem = await value(`select id as value from public.review_items where user_id='${student}' and source_type='debug'`);
  const debugDetail = await value(`select public.get_review_item_detail('${debugItem}') as value`);
  assert.ok(debugDetail.challenge.title.length > 0);
  assert.equal(debugDetail.question, null);
  await assert.rejects(() => query(`select public.submit_review_retry('${debugItem}','0'::jsonb)`), /debugging lab/);

  // A replaced release keeps the item readable with a clear fallback and blocks retries.
  const oldItem = await value(`select id as value from public.review_items where user_id='${student}' and source_type='quiz'`);
  await db.exec(`reset role; update public.activity_versions set state='archived'
    where id=(select source_version_id from public.review_items where id='${oldItem}');`);
  await login(student);
  const oldDetail = await value(`select public.get_review_item_detail('${oldItem}') as value`);
  assert.equal(oldDetail.release_published, false);
  assert.equal(oldDetail.topic.title, "Naive Bayes");
  await assert.rejects(() => query(`select public.submit_review_retry('${oldItem}','1'::jsonb)`), /replaced/);

  console.log("Step 06 review-loop checks passed.");
} catch (error) {
  console.error(error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
