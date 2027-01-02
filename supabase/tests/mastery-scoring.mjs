import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { URL } from "node:url";
import process from "node:process";
import console from "node:console";
import {
  computeCourseMastery,
  computeModuleMastery,
  computeTopicMastery,
  deriveZoneFromScore,
} from "../../src/features/progress/masteryScoring.ts";
import { DEFAULT_MASTERY_CONFIG } from "../../src/features/progress/masteryConfig.ts";

// ---------------------------------------------------------------------------
// 1. Pure TypeScript unit tests
// ---------------------------------------------------------------------------
{
  const emptyTopic = computeTopicMastery({
    quiz: [
      { level: "0", completedCount: 0, minRequired: 20, totalAvailable: 40 },
      { level: "1", completedCount: 0, minRequired: 20, totalAvailable: 35 },
      { level: "X", completedCount: 0, minRequired: 10, totalAvailable: 25 },
    ],
    debug: [
      { level: "0", completedCount: 0, minRequired: null, totalAvailable: null },
      { level: "1", completedCount: 0, minRequired: null, totalAvailable: null },
      { level: "X", completedCount: 0, minRequired: null, totalAvailable: null },
    ],
    industry: [
      { level: "0", completedCount: 0, minRequired: 3, totalAvailable: 5 },
      { level: "1", completedCount: 0, minRequired: 1, totalAvailable: 3 },
      { level: "X", completedCount: 0, minRequired: 1, totalAvailable: 1 },
    ],
    interview: [
      { level: "0", completedCount: 0, minRequired: 12, totalAvailable: 18 },
      { level: "1", completedCount: 0, minRequired: 10, totalAvailable: 15 },
      { level: "X", completedCount: 0, minRequired: 5, totalAvailable: 10 },
    ],
  });
  assert.equal(emptyTopic.score, 0);
  assert.equal(emptyTopic.percentage, 0);
  assert.equal(emptyTopic.zone, "red");
  assert.equal(emptyTopic.is_done, false);
  assert.equal(emptyTopic.has_pending_config, true);
  assert.equal(emptyTopic.active_weight_sum, 0.7);

  // Over-achieving L0 MCQ must cap at 100% and NOT compensate for 0 LX MCQ.
  const capped = computeTopicMastery({
    quiz: [
      { level: "0", completedCount: 50, minRequired: 20, totalAvailable: 40 },
      { level: "1", completedCount: 0, minRequired: 20, totalAvailable: 35 },
      { level: "X", completedCount: 0, minRequired: 10, totalAvailable: 25 },
    ],
    debug: [
      { level: "0", completedCount: 0, minRequired: null, totalAvailable: null },
      { level: "1", completedCount: 0, minRequired: null, totalAvailable: null },
      { level: "X", completedCount: 0, minRequired: null, totalAvailable: null },
    ],
    industry: [
      { level: "0", completedCount: 3, minRequired: 3, totalAvailable: 5 },
      { level: "1", completedCount: 1, minRequired: 1, totalAvailable: 3 },
      { level: "X", completedCount: 1, minRequired: 1, totalAvailable: 1 },
    ],
    interview: [
      { level: "0", completedCount: 12, minRequired: 12, totalAvailable: 18 },
      { level: "1", completedCount: 10, minRequired: 10, totalAvailable: 15 },
      { level: "X", completedCount: 5, minRequired: 5, totalAvailable: 10 },
    ],
  });
  const quizAct = capped.activities.find((a) => a.activity_type === "quiz");
  assert.equal(quizAct.levels[0].percentage, 100);
  assert.equal(quizAct.percentage, 33);
  assert.equal(capped.is_done, false);
  // Weighted score is > 80% here, yet topic zone MUST stay yellow until all mins are met!
  assert.ok(capped.score >= 80);
  assert.equal(capped.zone, "yellow");

  // All configured minimums met with Debugging pending -> DONE (green) with pending flag.
  const doneWithPending = computeTopicMastery({
    quiz: [
      { level: "0", completedCount: 20, minRequired: 20, totalAvailable: 40 },
      { level: "1", completedCount: 20, minRequired: 20, totalAvailable: 35 },
      { level: "X", completedCount: 10, minRequired: 10, totalAvailable: 25 },
    ],
    debug: [
      { level: "0", completedCount: 0, minRequired: null, totalAvailable: null },
      { level: "1", completedCount: 0, minRequired: null, totalAvailable: null },
      { level: "X", completedCount: 0, minRequired: null, totalAvailable: null },
    ],
    industry: [
      { level: "0", completedCount: 3, minRequired: 3, totalAvailable: 5 },
      { level: "1", completedCount: 1, minRequired: 1, totalAvailable: 3 },
      { level: "X", completedCount: 1, minRequired: 1, totalAvailable: 1 },
    ],
    interview: [
      { level: "0", completedCount: 12, minRequired: 12, totalAvailable: 18 },
      { level: "1", completedCount: 10, minRequired: 10, totalAvailable: 15 },
      { level: "X", completedCount: 5, minRequired: 5, totalAvailable: 10 },
    ],
  });
  assert.equal(doneWithPending.is_done, true);
  assert.equal(doneWithPending.score, 100);
  assert.equal(doneWithPending.zone, "green");
  assert.equal(doneWithPending.has_pending_config, true);

  // Course strategies: average vs lowest vs weighted.
  const modules = [
    { score: 90, zone: "green", topicCount: 1, hasPendingConfig: false },
    { score: 30, zone: "red", topicCount: 3, hasPendingConfig: false },
  ];
  assert.equal(computeCourseMastery(modules, { ...DEFAULT_MASTERY_CONFIG, courseZoneStrategy: "average" }).score, 60);
  assert.equal(computeCourseMastery(modules, { ...DEFAULT_MASTERY_CONFIG, courseZoneStrategy: "average" }).zone, "yellow");
  assert.equal(computeCourseMastery(modules, { ...DEFAULT_MASTERY_CONFIG, courseZoneStrategy: "lowest" }).zone, "red");
  assert.equal(computeCourseMastery(modules, { ...DEFAULT_MASTERY_CONFIG, courseZoneStrategy: "weighted" }).score, 45);

  // Custom zone thresholds shift boundaries dynamically.
  assert.equal(deriveZoneFromScore(50, { red_max_exclusive: 55, yellow_max_exclusive: 90 }), "red");
  assert.equal(deriveZoneFromScore(85, { red_max_exclusive: 55, yellow_max_exclusive: 90 }), "yellow");
  assert.equal(deriveZoneFromScore(90, { red_max_exclusive: 55, yellow_max_exclusive: 90 }), "green");

  // Module aggregation computes level bars cleanly.
  const mod = computeModuleMastery([emptyTopic, doneWithPending]);
  assert.equal(mod.score, 50);
  assert.equal(mod.zone, "yellow");
  assert.equal(mod.level_bars.find((b) => b.level === "0").percentage, 50);
}

// ---------------------------------------------------------------------------
// 2. PGlite SQL RPC integration, security, and TS <-> SQL parity tests
// ---------------------------------------------------------------------------
const db = new PGlite();
const root = new URL("../", import.meta.url);
const query = async (sql) => (await db.query(sql)).rows;
const value = async (sql) => (await query(sql))[0].value;
const student = "f0000000-0000-4000-8000-000000000001";
const peer = "f0000000-0000-4000-8000-000000000002";
const courseId = "10000000-0000-4000-8000-000000000001";
const classMod = "20000000-0000-4000-8000-000000000001";
const nbTopic = "30000000-0000-4000-8000-000000000001";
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
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon,authenticated,service_role;
  `);

  for (const file of (await readdir(new URL("migrations/", root))).sort()) {
    if (!file.endsWith(".sql")) continue;
    await db.exec(await readFile(new URL(`migrations/${file}`, root), "utf8"));
  }
  await db.exec(await readFile(new URL("seed.sql", root), "utf8"));
  await db.exec(`insert into auth.users values
    ('${student}','student@example.test','{"display_name":"Student"}'),
    ('${peer}','peer@example.test','{"display_name":"Peer"}');`);

  // Non-enrolled student cannot access mastery RPCs.
  await login(student);
  await assert.rejects(() => query(`select public.get_topic_mastery_progress('${nbTopic}')`), /Enrolled topic unavailable/);
  await assert.rejects(() => query(`select public.get_course_mastery_progress('${courseId}')`), /Enrolled course unavailable/);

  // Enroll student & peer.
  await value(`select public.enroll_in_course('machine-learning') as value`);
  await login(peer);
  await value(`select public.enroll_in_course('machine-learning') as value`);

  // Fresh student sees 0% / red.
  await login(student);
  const initialTopic = await value(`select public.get_topic_mastery_progress('${nbTopic}') as value`);
  assert.equal(initialTopic.score, 0);
  assert.equal(initialTopic.zone, "red");
  assert.equal(initialTopic.is_done, false);
  assert.equal(initialTopic.has_pending_config, true);

  // Spoofing guard: manual checklist RPC MUST reject quiz & debug.
  await assert.rejects(
    () => query(`select public.set_activity_checklist_item('${nbTopic}','quiz','0','q-1',true)`),
    /derived from graded attempts/,
  );
  await assert.rejects(
    () => query(`select public.set_activity_checklist_item('${nbTopic}','debug','0','d-1',true)`),
    /derived from graded attempts/,
  );

  // Real quiz answers increment MCQ count (NB-Q001 Easy -> L0, NB-Q002 Intermediate -> L1).
  await db.exec(`reset role;
    insert into public.quiz_attempts(id,user_id,activity_version_id,mode,status,question_order,started_at,submitted_at,score)
    values('b0000000-0000-4000-8000-000000000001','${student}','50000000-0000-4000-8000-000000000001','practice','submitted',
      '["60000000-0000-4000-8000-000000000001","60000000-0000-4000-8000-000000000002"]'::jsonb,now(),now(),1);
    insert into public.quiz_answers(attempt_id,question_id,selected_option,confidence,flagged,correct,committed_at)
    values
      ('b0000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','1'::jsonb,'high',false,true,now()),
      ('b0000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000002','0'::jsonb,'medium',false,false,now());`);

  // Real passing debug submission increments Debug L1 count (NB-D001 is Intermediate -> L1).
  await db.exec(`reset role;
    insert into public.code_submissions(user_id,challenge_id,request_id,code,run_kind,state,outcome)
    values('${student}','70000000-0000-4000-8000-000000000001',gen_random_uuid(),'ok','submit','completed','independent_pass');`);

  // Toggle Case Study & Interview checklist items.
  await login(student);
  await value(`select public.set_activity_checklist_item('${nbTopic}','industry','0','case-0-1',true) as value`);
  await value(`select public.set_activity_checklist_item('${nbTopic}','industry','0','case-0-2',true) as value`);
  await value(`select public.set_activity_checklist_item('${nbTopic}','interview','0','iq-0-1',true) as value`);
  const afterTopic = await value(`select public.get_topic_mastery_progress('${nbTopic}') as value`);

  // Parity check: feed the exact same raw counts into TS computeTopicMastery.
  const tsInput = Object.fromEntries(
    afterTopic.activities.map((a) => [
      a.activity_type,
      a.levels.map((l) => ({
        level: l.level,
        completedCount: l.completed_count,
        correctCount: l.correct_count,
        independentCount: l.independent_count,
        assistedCount: l.assisted_count,
        minRequired: l.min_required,
        totalAvailable: l.total_available,
      })),
    ]),
  );
  const tsResult = computeTopicMastery(tsInput, DEFAULT_MASTERY_CONFIG);
  assert.equal(afterTopic.score, tsResult.score);
  assert.equal(afterTopic.percentage, tsResult.percentage);
  assert.equal(afterTopic.zone, tsResult.zone);
  assert.equal(afterTopic.is_done, tsResult.is_done);

  // Confirm live counts were recorded accurately.
  const debugAct = afterTopic.activities.find((a) => a.activity_type === "debug");
  assert.equal(debugAct.independent_total, 1);
  const quizAct = afterTopic.activities.find((a) => a.activity_type === "quiz");
  assert.equal(quizAct.completed_total, 2);

  // Module, Course & Summary RPCs return valid shapes.
  const mod = await value(`select public.get_module_mastery_progress('${courseId}','${classMod}') as value`);
  assert.equal(mod.topics.length, 2);
  assert.equal(mod.level_bars.length, 3);

  const course = await value(`select public.get_course_mastery_progress('${courseId}') as value`);
  assert.equal(course.modules.length, 2);
  assert.equal(course.strategy, "average");

  const summary = await value("select public.get_student_mastery_summary() as value");
  assert.equal(summary.courses.length, 1);
  assert.equal(summary.topics.length, 3);

  // Isolation check: peer must still see 0%.
  await login(peer);
  const peerTopic = await value(`select public.get_topic_mastery_progress('${nbTopic}') as value`);
  assert.equal(peerTopic.score, 0);

  // Anon cannot execute mastery RPCs.
  await db.exec("reset role; set role anon;");
  await assert.rejects(() => query(`select public.get_topic_mastery_progress('${nbTopic}')`), /permission denied/);

  console.log("Phase 2 mastery scoring unit tests, RPC integration, spoofing guards, RLS, and TS-SQL parity checks passed.");
} catch (error) {
  console.error(error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
