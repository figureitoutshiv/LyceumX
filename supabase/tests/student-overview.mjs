// Overview integration checks against the project's migrations and seed.
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { URL } from "node:url";
import console from "node:console";

const db = new PGlite();
const root = new URL("../", import.meta.url);
const migrations = new URL("migrations/", root);
const overviewMigration = "20261222000008_student_overview.sql";
const student = "f0000000-0000-4000-8000-000000000001";
const peer = "f0000000-0000-4000-8000-000000000002";
const history = "f0000000-0000-4000-8000-000000000003";
const topic = "30000000-0000-4000-8000-000000000001";
const otherTopic = "30000000-0000-4000-8000-000000000002";
const quizRelease = "50000000-0000-4000-8000-000000000001";
const replacementRelease = "50000000-0000-4000-8000-000000000009";
const debugRelease = "50000000-0000-4000-8000-000000000002";
const caseRelease = "50000000-0000-4000-8000-000000000003";
const question = "60000000-0000-4000-8000-000000000001";
const challenge = "70000000-0000-4000-8000-000000000001";
const query = async sql => (await db.query(sql)).rows;
const value = async sql => (await query(sql))[0].value;
const login = id => db.exec(`reset role; select set_config('request.jwt.claim.sub','${id}',false); set role authenticated;`);
const overview = (zone = "UTC") => value(`select public.get_student_overview('${zone}') as value`);
const startSql = `select public.start_practice_session('${topic}',5) as value`;
const submit = id => value(`select public.submit_quiz_attempt('${id}') as value`);
const answer = id => value(`select public.save_quiz_answer('${id}','${question}','0'::jsonb,'high',false) as value`);
const markCase = read => value(`select public.mark_case_study_read('${topic}','${caseRelease}',${read}) as value`);
const insertDebug = (kind, state, outcome, when = "now()") => db.exec(`
  insert into public.code_submissions(user_id,challenge_id,request_id,code,run_kind,state,outcome,completed_at)
  values('${student}','${challenge}',gen_random_uuid(),'fixture','${kind}','${state}',${outcome},${when})
`);

try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to anon,authenticated,service_role;
    set timezone = 'UTC';
  `);
  for (const file of (await readdir(migrations)).sort().filter(file => file.endsWith(".sql") && file < overviewMigration)) {
    await db.exec(await readFile(new URL(file, migrations), "utf8"));
  }
  await db.exec(await readFile(new URL("seed.sql", root), "utf8"));
  await db.exec(`insert into auth.users values
    ('${student}','student@example.test','{}'), ('${peer}','peer@example.test','{}'), ('${history}','history@example.test','{}');
    insert into public.activity_progress(user_id,topic_id,activity_version_id,state,completed_at)
    values ('${history}','${topic}','${caseRelease}','completed',now()-interval '1 day');`);
  await db.exec(await readFile(new URL(overviewMigration, migrations), "utf8"));

  await db.exec("set role anon;");
  await assert.rejects(() => overview(), /permission denied/);
  await login(peer);
  const fresh = await overview();
  assert.equal(fresh.streak_days, 0);
  assert.equal(fresh.studied_today, false);
  assert.equal(fresh.task.kind, "practice");
  assert.equal(fresh.task.topic_id, otherTopic);
  assert.equal(fresh.study_week.length, 7);
  assert.equal(fresh.study_week[6].date, fresh.study_date);
  assert.ok(fresh.study_week.every(day => !day.studied));
  assert.deepEqual((await overview()).task, fresh.task);
  assert.equal((await overview("Not/AZone")).study_date, fresh.study_date);
  await assert.rejects(() => query("select * from private.case_study_first_reads"), /permission denied/);

  await login(history);
  const backfilled = await overview();
  assert.equal(backfilled.streak_days, 1);
  assert.equal(backfilled.studied_today, false);
  assert.equal(backfilled.study_week[5].studied, true);

  await login(student);
  const [started, sameAttempt] = await Promise.all([value(startSql), value(startSql)]);
  assert.equal(started.id, sameAttempt.id);
  assert.equal((await overview()).task.path, `/topics/${topic}/quiz/run/${started.id}`);
  await submit(started.id);
  assert.equal((await overview()).studied_today, false, "A blank submission earns no study credit");

  await db.exec("reset role;");
  await db.exec(`update public.review_items set due_at=now()-interval '1 minute' where user_id='${student}' and question_id='${question}';`);
  await login(student);
  const dueItem = await value(`select id as value from public.review_items where question_id='${question}'`);
  assert.equal((await overview()).task.path, `/review/${dueItem}`);
  await value(`select public.act_on_review_item('${dueItem}','mark_reviewed') as value`);
  assert.equal((await overview()).studied_today, false, "Rescheduling without an answer earns no credit");
  await value(`select public.submit_review_retry('${dueItem}','0'::jsonb) as value`);
  assert.equal((await overview()).studied_today, true, "A wrong but active retry earns credit");

  const saved = await value(startSql);
  await answer(saved.id);
  await submit(saved.id);
  assert.equal((await overview()).streak_days, 1, "Multiple activities on the same day count once");
  await db.exec("reset role;");
  await db.exec(`update public.quiz_attempts set submitted_at = now()-interval '1 day' where activity_version_id='${quizRelease}';`);
  await login(student);
  const savedDraft = await value(`select public.save_debug_draft('${challenge}','saved work') as value`);
  assert.equal(savedDraft.saved, true);
  const resumeDebug = (await overview()).task;
  assert.equal(resumeDebug.kind, "resume_debug");
  assert.match(resumeDebug.path, new RegExp(`challenge=${challenge}$`));
  assert.equal((await overview()).studied_today, false, "A saved draft earns no study credit");
  await db.exec("reset role;");
  await db.exec(`delete from public.code_drafts where user_id='${student}';
    delete from public.review_items where user_id='${student}';`);
  await login(student);
  assert.match((await overview()).task.reason, /missed [2-9] answers/);

  await db.exec("reset role;");
  await insertDebug("run", "completed", "null");
  await insertDebug("submit", "failed", "'error'");
  await insertDebug("submit", "failed", "'timeout'");
  await db.exec(`insert into public.review_items(user_id,source_type,source_version_id,challenge_id,reason)
    values ('${student}','debug','${debugRelease}','${challenge}','hint_used')`);
  await login(student);
  assert.equal((await overview()).studied_today, false, "Runs and runner failures earn no credit");
  assert.equal((await overview()).task.kind, "review");
  assert.match((await overview()).task.path, new RegExp(`challenge=${challenge}$`));
  await db.exec("reset role;");
  await insertDebug("submit", "completed", "'failed'");
  await login(student);
  assert.equal((await overview()).streak_days, 2, "A graded debugging attempt counts even when tests fail");
  assert.equal((await markCase(true)).read, true);
  await db.exec("reset role;");
  await db.exec(`delete from public.code_submissions where user_id='${student}';`);
  await login(student);
  assert.equal((await markCase(false)).read, false);
  assert.equal((await overview()).streak_days, 2, "Marking the case unread does not erase a study day");
  assert.equal((await markCase(true)).read, true);
  await db.exec("reset role;");
  assert.equal(await value(`select count(*)::int as value from private.case_study_first_reads where user_id='${student}'`), 1);
  await db.exec(`update private.case_study_first_reads
    set read_at = (current_date - 4)::timestamp at time zone 'UTC' where user_id='${student}';
    update public.quiz_attempts set submitted_at=now()-interval '2 days' where user_id='${student}';`);
  await login(student);
  assert.equal((await overview()).streak_days, 0, "A full missed day resets the streak");
  const utc = await overview();
  const eastern = await overview("America/New_York");
  assert.equal(utc.study_week[2].studied, true);
  assert.equal(eastern.study_week.find(day => day.date === utc.study_week[1].date)?.studied, true,
    "An event at midnight UTC belongs to the previous date in New York");
  assert.equal(new Date(eastern.next_midnight).toLocaleTimeString("en-GB", {
    timeZone: "America/New_York", hour: "2-digit", minute: "2-digit",
  }), "00:00");

  const archivalAttempt = await value(startSql);
  await db.exec("reset role;");
  await db.exec(`update public.activity_versions set state='archived' where id='${quizRelease}';`);
  await login(student);
  assert.ok(!(await overview()).task?.path?.includes(archivalAttempt.id));
  assert.equal((await overview()).study_week.some(day => day.studied), true, "Archived releases retain historical credit");
  await assert.rejects(() => value(startSql), /Published quiz unavailable/);
  await db.exec("reset role;");
  await db.exec(`
    insert into public.activity_versions (id,topic_id,type,version_no,state,published_at)
    values ('${replacementRelease}','${topic}','quiz',2,'published',now());
    insert into public.mcq_questions (activity_version_id,external_id,question,options,concept_tag,difficulty,question_type)
    select '${replacementRelease}',external_id,question,options,concept_tag,difficulty,question_type
    from public.mcq_questions where id='${question}';
    insert into public.mcq_keys (question_id,correct_option,explanation,misconception)
    select replacement.id,k.correct_option,k.explanation,k.misconception
    from public.mcq_keys k join public.mcq_questions replacement on replacement.activity_version_id='${replacementRelease}'
    where k.question_id='${question}';
  `);
  await login(student);
  const replacement = await value(startSql);
  assert.notEqual(replacement.id, archivalAttempt.id);
  assert.equal(await value(`select activity_version_id as value from public.quiz_attempts where id='${replacement.id}'`), replacementRelease);
  assert.equal((await value(`select public.start_practice_session('${topic}',5,'${archivalAttempt.id}') as value`)).id,
    archivalAttempt.id, "Explicit resume still loads a saved historical attempt");

  await db.exec("reset role;");
  await db.exec("update public.courses set status='archived';");
  await login(student);
  assert.equal((await overview()).task, null);
  await login(peer);
  assert.ok((await overview()).study_week.every(day => !day.studied), "Other learner activity stays private");

  console.log("Student Overview checks passed.");
} finally {
  await db.close();
}
