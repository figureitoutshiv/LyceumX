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
const admin = "f0000000-0000-4000-8000-000000000003";
const nbTopic = "30000000-0000-4000-8000-000000000001";
const lrTopic = "30000000-0000-4000-8000-000000000003";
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
    try {
      await db.exec(await readFile(new URL(`migrations/${file}`, root), "utf8"));
    } catch (error) {
      throw new Error(`Migration ${file}: ${error.message}`);
    }
  }

  // Seed idempotency check: running seed twice must succeed without duplicates.
  const seedSql = await readFile(new URL("seed.sql", root), "utf8");
  await db.exec(seedSql);
  await db.exec(seedSql);

  await db.exec(`insert into auth.users values
    ('${student}','student@example.test','{"display_name":"Student"}'),
    ('${peer}','peer@example.test','{"display_name":"Peer"}'),
    ('${admin}','admin@example.test','{"display_name":"Admin"}');
    update public.profiles set role='admin' where id='${admin}';`);

  // Default progress_config keys exist and match spec weights.
  const configRows = await query("select key, value from public.progress_config order by key");
  const config = Object.fromEntries(configRows.map((row) => [row.key, row.value]));
  assert.deepEqual(
    Object.keys(config).sort(),
    ["activity_weights", "course_zone_strategy", "default_criteria", "topic_card_options", "zone_thresholds"],
  );
  assert.equal(
    config.activity_weights.quiz +
      config.activity_weights.debug +
      config.activity_weights.industry +
      config.activity_weights.interview,
    1,
  );
  assert.equal(config.default_criteria.debug["0"].min_required, null);

  // Seeded topic_activity_criteria rows (12 per seeded topic).
  assert.equal(Number(await value("select count(*) as value from public.topic_activity_criteria")), 36);
  assert.equal(
    Number(await value(`select count(*) as value from public.topic_activity_criteria where topic_id='${lrTopic}'`)),
    12,
  );

  // Constraints: total_available < min_required rejected.
  await assert.rejects(
    () =>
      db.exec(`insert into public.topic_activity_criteria(topic_id,activity_type,level,min_required,total_available)
        values('${nbTopic}','quiz','0',25,20)`),
    /check|duplicate/,
  );
  await assert.rejects(
    () =>
      db.exec(`update public.topic_activity_criteria set min_required=50, total_available=10
        where topic_id='${nbTopic}' and activity_type='quiz' and level='0'`),
    /check constraint/,
  );
  // Constraints: negative min_required rejected.
  await assert.rejects(
    () =>
      db.exec(`update public.topic_activity_criteria set min_required=-1
        where topic_id='${nbTopic}' and activity_type='quiz' and level='0'`),
    /check constraint/,
  );
  // Constraints: correct_count > completed_count rejected.
  await assert.rejects(
    () =>
      db.exec(`insert into public.student_activity_progress(user_id,topic_id,activity_type,level,completed_count,correct_count)
        values('${student}','${nbTopic}','quiz','0',2,5)`),
    /check constraint/,
  );
  // Constraints: completed=true requires completed_at.
  await assert.rejects(
    () =>
      db.exec(`insert into public.student_checklist_items(user_id,topic_id,activity_type,level,item_key,completed,completed_at)
        values('${student}','${nbTopic}','industry','0','case-1',true,null)`),
    /check constraint/,
  );

  // Insert valid rows as database owner for both students.
  await db.exec(`
    insert into public.course_enrollments(user_id, course_id)
    values ('${student}', '10000000-0000-4000-8000-000000000001'),
           ('${peer}', '10000000-0000-4000-8000-000000000001');
    insert into public.student_activity_progress(user_id,topic_id,activity_type,level,completed_count,correct_count,source)
    values ('${student}','${nbTopic}','industry','0',2,0,'manual'),
           ('${peer}','${nbTopic}','industry','0',1,0,'manual');
    insert into public.student_checklist_items(user_id,topic_id,activity_type,level,item_key,completed,completed_at)
    values ('${student}','${nbTopic}','industry','0','case-1',true,now()),
           ('${peer}','${nbTopic}','industry','0','case-1',true,now());
  `);

  // RLS: student sees only own rows; direct client writes are blocked.
  await login(student);
  assert.equal((await query("select * from public.progress_config")).length, 5);
  assert.equal((await query(`select * from public.topic_activity_criteria where topic_id='${nbTopic}'`)).length, 12);
  assert.equal((await query("select * from public.student_activity_progress")).length, 1);
  assert.equal((await query(`select * from public.student_activity_progress where user_id='${peer}'`)).length, 0);
  assert.equal((await query("select * from public.student_checklist_items")).length, 1);
  assert.equal((await query(`select * from public.student_checklist_items where user_id='${peer}'`)).length, 0);
  await assert.rejects(
    () =>
      db.exec(`insert into public.student_activity_progress(user_id,topic_id,activity_type,level,completed_count,correct_count)
        values('${student}','${nbTopic}','quiz','1',10,10)`),
    /permission denied/,
  );
  await assert.rejects(
    () =>
      db.exec(`insert into public.student_checklist_items(user_id,topic_id,activity_type,level,item_key,completed,completed_at)
        values('${student}','${nbTopic}','interview','0','iq-1',true,now())`),
    /permission denied/,
  );

  // Admin can read all student rows & update progress_config.
  await login(admin);
  assert.equal((await query("select * from public.student_activity_progress")).length, 2);
  await db.exec(`update public.progress_config set value='"lowest"'::jsonb where key='course_zone_strategy'`);
  assert.equal(await value("select value as value from public.progress_config where key='course_zone_strategy'"), "lowest");

  // Unenroll with delete_data=true removes student's rows without affecting peer.
  await login(student);
  await value(`select public.unenroll_from_course('machine-learning', true) as value`);
  await db.exec("reset role");
  assert.equal(
    Number(await value(`select count(*) as value from public.student_activity_progress where user_id='${student}'`)),
    0,
  );
  assert.equal(
    Number(await value(`select count(*) as value from public.student_checklist_items where user_id='${student}'`)),
    0,
  );
  assert.equal(
    Number(await value(`select count(*) as value from public.student_activity_progress where user_id='${peer}'`)),
    1,
  );
  assert.equal(
    Number(await value(`select count(*) as value from public.student_checklist_items where user_id='${peer}'`)),
    1,
  );

  console.log("Phase 1 mastery schema, RLS, constraints, seed idempotency, and unenroll checks passed.");
} catch (error) {
  console.error(error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
