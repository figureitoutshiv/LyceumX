// Step 03 lesson checks for docs/learner-experience.
// Runs real migrations and seed against in-memory Postgres (PGlite).
// Covers published visibility, draft protection, faculty authoring,
// authorization, and the seeded example lesson path.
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
const admin = "f0000000-0000-4000-8000-000000000003";
const topic = "30000000-0000-4000-8000-000000000001";
const liveVersion = "40000000-0000-4000-8000-000000000001";
const login = async (id) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub','${id}',false); set role authenticated;`);
};
const lesson = (problem) => JSON.stringify({
  problem,
  explanation: "Smoothed likelihoods stay finite.",
  example: { title: "Example", body: "P = (3 + 1) / (20 + 10) = 4/30", takeaway: "Smooth first." },
  quick_check: { question: "Which is smoothed?", options: ["4/30", "3/20"], correct: 0, explanation: "Alpha is added." },
});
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
    ('${admin}','admin@example.test','{}');
    update public.profiles set role='admin' where id='${admin}';`);

  // Example content path: the seeded lesson is complete and internally valid.
  const seeded = await value(`select lesson as value from public.topic_versions where id='${liveVersion}'`);
  for (const key of ["problem", "explanation", "example", "quick_check"]) assert.ok(seeded[key], `seed lesson missing ${key}`);
  assert.ok(seeded.quick_check.correct >= 0 && seeded.quick_check.correct < seeded.quick_check.options.length);

  // Published visibility for guests, and no draft lesson exposure.
  await db.exec("set role anon");
  assert.equal(await value(`select lesson->>'problem' as value from public.topic_versions where id='${liveVersion}'`), seeded.problem);
  assert.equal(await value(`select count(*)::int as value from public.topic_versions where status='draft'`), 0);
  await assert.rejects(() => query(`select public.admin_save_lesson('${topic}','{}'::jsonb)`), /permission denied/);
  await db.exec("reset role");

  await login(student);
  await assert.rejects(() => query(`select public.admin_save_lesson('${topic}','{}'::jsonb)`), /Faculty access required/);

  await login(admin);
  // Invalid lessons are rejected before anything is written.
  await assert.rejects(() => query(`select public.admin_save_lesson('${topic}','{"problem":"x"}'::jsonb)`), /Lesson needs/);
  const invalid = JSON.parse(lesson("Bad answer index"));
  invalid.quick_check.correct = 5;
  await assert.rejects(() => query(`select public.admin_save_lesson('${topic}','${JSON.stringify(invalid)}'::jsonb)`), /Lesson needs/);

  // A lesson edit creates a draft copy of the live metadata.
  const saved = await value(`select public.admin_save_lesson('${topic}','${lesson("Draft problem")}'::jsonb) as value`);
  assert.equal(saved.lesson.problem, "Draft problem");
  const draft = await value(`select lesson as value from public.topic_versions where topic_id='${topic}' and status='draft'`);
  assert.equal(draft.problem, "Draft problem");
  const structure = await value("select public.admin_get_catalog_structure() as value");
  const facultyTopic = structure.topics.find(t => t.id === topic);
  assert.equal(facultyTopic.metadata.lesson.problem, "Draft problem");

  // Guests still read the live lesson until the release is published.
  await db.exec("set role anon");
  assert.equal(await value(`select lesson->>'problem' as value from public.topic_versions where id='${liveVersion}'`), seeded.problem);
  await db.exec("reset role");

  // Publishing the unchanged-subject draft releases the lesson without acknowledgement.
  await login(admin);
  const alignment = await value(`select public.admin_release_alignment('${topic}') as value`);
  assert.equal(alignment.requires_acknowledgement, false);
  await value(`select public.admin_publish_topic_atomic('${topic}',gen_random_uuid(),null) as value`);
  await db.exec("set role anon");
  assert.equal(await value(`select lesson->>'problem' as value from public.topic_versions where topic_id='${topic}' and status='published'`), "Draft problem");

  console.log("Step 03 lesson checks passed.");
} catch (error) {
  console.error(error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
