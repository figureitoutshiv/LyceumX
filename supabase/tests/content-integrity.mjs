// Step 02 content-integrity checks for docs/learner-experience.
// Runs real migrations and seed against in-memory Postgres (PGlite).
// Covers changed metadata with retained activities, the acknowledgement path,
// a valid release, authorization, and preservation of historical attempts.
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
    ('${admin}','admin@example.test','{}');
    update public.profiles set role='admin' where id='${admin}';`);

  // A learner attempt exists before the release so preservation can be checked.
  await login(student);
  const before = await value(`select public.start_quiz_attempt('${topic}','test') as value`);
  await assert.rejects(() => query(`select public.admin_release_alignment('${topic}')`), /Faculty access required/);
  await assert.rejects(() => query(`select public.admin_acknowledge_release('${topic}','looks fine')`), /Faculty access required/);
  await assert.rejects(() => query(`select public.admin_publish_topic_atomic('${topic}',gen_random_uuid())`), /Faculty access required/);
  await assert.rejects(() => query(`insert into public.release_acknowledgements(admin_id,topic_id,metadata_version_id,note)
    values('${student}','${topic}','40000000-0000-4000-8000-000000000001','self')`), /row-level security/);

  await login(admin);
  // Valid baseline release: no metadata change, combined preview is populated.
  const baseline = await value(`select public.admin_release_alignment('${topic}') as value`);
  assert.equal(baseline.subject_changed, false);
  assert.equal(baseline.requires_acknowledgement, false);
  assert.equal(baseline.acknowledged, false);
  assert.equal(baseline.metadata_title, "Naive Bayes");
  assert.match(baseline.case_title, /Naive Bayes/);
  assert.ok(baseline.quiz_concepts.includes("Laplace smoothing"), JSON.stringify(baseline.quiz_concepts));
  assert.ok(baseline.debug_concepts.includes("Laplace smoothing"), JSON.stringify(baseline.debug_concepts));

  // Changed metadata while live activities are retained requires a review.
  await db.exec(`reset role;
    insert into public.topic_versions(topic_id,version_no,title,summary,objectives,duration_seconds,prerequisites,default_language,status)
      select topic_id,2,'Naive Bayes & Text Classification',summary,objectives,duration_seconds,prerequisites,default_language,'draft'
      from public.topic_versions where id='40000000-0000-4000-8000-000000000001';`);
  await login(admin);
  const changed = await value(`select public.admin_release_alignment('${topic}') as value`);
  assert.equal(changed.subject_changed, true);
  assert.equal(changed.requires_acknowledgement, true);
  assert.equal(changed.acknowledged, false);
  assert.deepEqual([...changed.retained_activities].sort(), ["debug", "industry", "quiz"]);
  assert.ok(changed.warnings.some((w) => /retained/i.test(w)), JSON.stringify(changed.warnings));
  const request = await value("select gen_random_uuid() as value");
  await assert.rejects(() => query(`select public.admin_publish_topic_atomic('${topic}','${request}')`), /acknowledge/i);

  // Acknowledging is explicit, recorded, and idempotent per metadata version.
  const ack = await value(`select public.admin_acknowledge_release('${topic}','Reviewed quiz, debugging and case: all Naive Bayes.') as value`);
  const again = await value(`select public.admin_acknowledge_release('${topic}','Second note is ignored while an acknowledgement exists.') as value`);
  assert.equal(again.id, ack.id);
  const reviewed = await value(`select public.admin_release_alignment('${topic}') as value`);
  assert.equal(reviewed.acknowledged, true);
  assert.equal(reviewed.acknowledgement_id, ack.id);

  // Publishing after acknowledgement promotes the draft and records the review.
  const released = await value(`select public.admin_publish_topic_atomic('${topic}','${request}') as value`);
  assert.equal(released.metadata_version_id, changed.metadata_version_id);
  assert.equal(await value(`select versions->>'acknowledgement_id' as value from public.publish_events where request_id='${request}'`), ack.id);
  assert.equal(await value(`select title as value from public.topic_versions where topic_id='${topic}' and status='published'`), "Naive Bayes & Text Classification");

  // After the release there is no pending change; the attempt is preserved.
  const settled = await value(`select public.admin_release_alignment('${topic}') as value`);
  assert.equal(settled.subject_changed, false);
  assert.equal(settled.requires_acknowledgement, false);
  await db.exec("reset role");
  assert.equal(await value(`select count(*)::int as value from public.quiz_attempts where id='${before.id}'`), 1);
  assert.equal(await value(`select state::text as value from public.activity_versions where id=(select activity_version_id from public.quiz_attempts where id='${before.id}')`), "published");

  console.log("Step 02 content-integrity checks passed.");
} catch (error) {
  console.error(error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
