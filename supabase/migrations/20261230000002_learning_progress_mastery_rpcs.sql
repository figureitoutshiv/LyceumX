-- Phase 2: Learning Progress Tracking scoring helpers & server-authoritative RPCs.
begin;

create or replace function private.mastery_difficulty_level(p_difficulty text)
returns public.mastery_level language sql immutable set search_path = public as $$
  select case lower(btrim(coalesce(p_difficulty, '')))
    when 'advanced' then 'X'::public.mastery_level
    when 'hard' then 'X'::public.mastery_level
    when 'x' then 'X'::public.mastery_level
    when 'intermediate' then '1'::public.mastery_level
    when 'medium' then '1'::public.mastery_level
    when '1' then '1'::public.mastery_level
    else '0'::public.mastery_level
  end
$$;

create or replace function private.mastery_zone_from_score(p_score numeric, p_thresholds jsonb)
returns public.progress_zone language sql immutable set search_path = public as $$
  select case
    when p_score < coalesce((p_thresholds->>'red_max_exclusive')::numeric, 40) then 'red'::public.progress_zone
    when p_score < coalesce((p_thresholds->>'yellow_max_exclusive')::numeric, 80) then 'yellow'::public.progress_zone
    else 'green'::public.progress_zone
  end
$$;

create or replace function private.mastery_config_map()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'weights', coalesce(
      (select value from public.progress_config where key = 'activity_weights'),
      '{"quiz": 0.20, "debug": 0.30, "industry": 0.20, "interview": 0.30}'::jsonb
    ),
    'thresholds', coalesce(
      (select value from public.progress_config where key = 'zone_thresholds'),
      '{"red_max_exclusive": 40, "yellow_max_exclusive": 80}'::jsonb
    ),
    'strategy', coalesce(
      (select value->>0 from public.progress_config where key = 'course_zone_strategy'),
      (select trim(both '"' from value::text) from public.progress_config where key = 'course_zone_strategy'),
      'average'
    ),
    'default_criteria', coalesce(
      (select value from public.progress_config where key = 'default_criteria'),
      '{}'::jsonb
    ),
    'card_options', coalesce(
      (select value from public.progress_config where key = 'topic_card_options'),
      '{"show_level_bars_for_case_study": false, "show_level_bars_for_interview": false}'::jsonb
    )
  )
$$;

create or replace function private.compute_topic_mastery_json(p_learner uuid, p_topic_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  cfg jsonb := private.mastery_config_map();
  weights jsonb := cfg->'weights';
  thresholds jsonb := cfg->'thresholds';
  default_criteria jsonb := cfg->'default_criteria';
  card_options jsonb := cfg->'card_options';
  t_meta record;
  act_type text;
  act_label text;
  lvl text;
  lvl_label text;
  v_min integer;
  v_pool integer;
  v_completed integer;
  v_correct integer;
  v_indep integer;
  v_assist integer;
  v_ratio numeric;
  v_pct integer;
  v_met boolean;
  v_status text;
  v_checklist jsonb;
  v_prefix text;
  v_check_count integer;
  v_case_done boolean;
  v_levels jsonb;
  v_req_count integer;
  v_req_sum numeric;
  v_act_met boolean;
  v_act_ratio numeric;
  v_act_pct integer;
  v_act_configured boolean;
  v_has_pending_lvl boolean;
  v_completed_tot integer;
  v_min_tot integer;
  v_pool_tot integer;
  v_has_pool boolean;
  v_correct_tot integer;
  v_indep_tot integer;
  v_assist_tot integer;
  v_prelim jsonb := '[]'::jsonb;
  v_activities jsonb := '[]'::jsonb;
  v_active_weight_sum numeric := 0;
  v_raw_score numeric := 0;
  v_score numeric;
  v_percentage integer;
  v_configured_count integer := 0;
  v_all_met boolean := true;
  v_has_pending_cfg boolean := false;
  v_raw_zone public.progress_zone;
  v_zone public.progress_zone;
  v_item jsonb;
  v_w numeric;
  v_eff_w numeric;
  v_contrib numeric;
  i integer;
  v_item_key text;
  v_item_row record;
begin
  select t.id, t.slug, tv.title, m.id as module_id, m.title as module_title,
         c.id as course_id, c.slug as course_slug, c.title as course_title
  into t_meta
  from public.topics t
  join public.topic_versions tv on tv.id = t.live_metadata_version_id
  join public.modules m on m.id = t.module_id
  join public.courses c on c.id = m.course_id
  where t.id = p_topic_id;

  if not found then
    raise exception 'Topic unavailable' using errcode = '42501';
  end if;

  select exists (
    select 1 from public.activity_progress ap
    join public.activity_versions av on av.id = ap.activity_version_id
    where ap.user_id = p_learner and av.topic_id = p_topic_id
      and av.type = 'industry' and av.state = 'published' and ap.state = 'completed'
  ) into v_case_done;

  foreach act_type in array array['quiz', 'debug', 'industry', 'interview'] loop
    act_label := case act_type
      when 'quiz' then 'MCQ'
      when 'debug' then 'Debugging'
      when 'industry' then 'Case Study'
      else 'Interview Questions'
    end;
    v_levels := '[]'::jsonb;
    v_req_count := 0;
    v_req_sum := 0;
    v_act_met := true;
    v_has_pending_lvl := false;
    v_completed_tot := 0;
    v_min_tot := 0;
    v_pool_tot := 0;
    v_has_pool := false;
    v_correct_tot := 0;
    v_indep_tot := 0;
    v_assist_tot := 0;

    foreach lvl in array array['0', '1', 'X'] loop
      lvl_label := case lvl when '0' then 'Level 0' when '1' then 'Level 1' else 'Level X' end;

      -- Load criteria (per-topic override, else progress_config default_criteria).
      select tac.min_required, tac.total_available
      into v_min, v_pool
      from public.topic_activity_criteria tac
      where tac.topic_id = p_topic_id
        and tac.activity_type = act_type::public.mastery_activity_type
        and tac.level = lvl::public.mastery_level;

      if not found then
        v_min := nullif(default_criteria->act_type->lvl->>'min_required', '')::integer;
        v_pool := nullif(default_criteria->act_type->lvl->>'total_available', '')::integer;
      end if;

      v_completed := 0;
      v_correct := 0;
      v_indep := 0;
      v_assist := 0;
      v_checklist := '[]'::jsonb;

      if act_type = 'quiz' then
        select count(distinct q.id)::integer,
               count(distinct q.id) filter (where qa.correct = true)::integer
        into v_completed, v_correct
        from public.quiz_answers qa
        join public.quiz_attempts a on a.id = qa.attempt_id
        join public.mcq_questions q on q.id = qa.question_id
        join public.activity_versions av on av.id = q.activity_version_id
        where a.user_id = p_learner
          and av.topic_id = p_topic_id
          and av.type = 'quiz'
          and av.state = 'published'
          and private.mastery_difficulty_level(q.difficulty) = lvl::public.mastery_level
          and (qa.selected_option is not null or qa.correct is not null);
      elsif act_type = 'debug' then
        with solved as (
          select ch.id,
                 bool_or(s.outcome = 'independent_pass') as is_indep,
                 bool_or(s.outcome = 'assisted_pass') as is_assist
          from public.code_submissions s
          join public.code_challenges ch on ch.id = s.challenge_id
          join public.activity_versions av on av.id = ch.activity_version_id
          where s.user_id = p_learner
            and av.topic_id = p_topic_id
            and av.type = 'debug'
            and av.state = 'published'
            and s.run_kind = 'submit'
            and s.state = 'completed'
            and s.outcome in ('independent_pass', 'assisted_pass')
            and private.mastery_difficulty_level(ch.difficulty) = lvl::public.mastery_level
          group by ch.id
        )
        select count(*)::integer,
               count(*) filter (where is_indep)::integer,
               count(*) filter (where is_assist and not coalesce(is_indep, false))::integer
        into v_completed, v_indep, v_assist
        from solved;
        v_correct := v_completed;
      else
        v_prefix := case when act_type = 'industry' then 'case' else 'iq' end;
        v_check_count := greatest(0, least(200, coalesce(v_pool, v_min, 0)));

        for i in 1..v_check_count loop
          v_item_key := v_prefix || '-' || lvl || '-' || i;
          select sci.completed, sci.completed_at into v_item_row
          from public.student_checklist_items sci
          where sci.user_id = p_learner
            and sci.topic_id = p_topic_id
            and sci.activity_type = act_type::public.mastery_activity_type
            and sci.level = lvl::public.mastery_level
            and sci.item_key = v_item_key;

          if not found then
            v_item_row.completed := false;
            v_item_row.completed_at := null;
          end if;

          if act_type = 'industry' and lvl = '0' and i = 1 and v_case_done and not exists (
            select 1 from public.student_checklist_items sci2
            where sci2.user_id = p_learner and sci2.topic_id = p_topic_id
              and sci2.activity_type = 'industry' and sci2.level = '0' and sci2.completed = true
          ) then
            v_item_row.completed := true;
          end if;

          v_checklist := v_checklist || jsonb_build_array(jsonb_build_object(
            'item_key', v_item_key,
            'completed', coalesce(v_item_row.completed, false),
            'completed_at', v_item_row.completed_at
          ));
        end loop;

        select count(*)::integer into v_completed
        from jsonb_array_elements(v_checklist) elem
        where (elem->>'completed')::boolean = true;
        v_correct := v_completed;
      end if;

      if v_min is null then
        v_ratio := null;
        v_pct := null;
        v_met := null;
        v_status := 'pending_config';
        v_has_pending_lvl := true;
      elsif v_min = 0 then
        v_ratio := 1;
        v_pct := 100;
        v_met := true;
        v_status := 'optional';
      else
        v_ratio := greatest(0, least(1, v_completed::numeric / v_min::numeric));
        v_pct := round(v_ratio * 100)::integer;
        v_met := v_completed >= v_min;
        v_status := case when v_met then 'met' when v_completed > 0 then 'in_progress' else 'not_started' end;
        v_req_count := v_req_count + 1;
        v_req_sum := v_req_sum + v_ratio;
        v_min_tot := v_min_tot + v_min;
        if not v_met then v_act_met := false; end if;
      end if;

      if v_pool is not null then
        v_has_pool := true;
        v_pool_tot := v_pool_tot + v_pool;
      end if;

      v_completed_tot := v_completed_tot + v_completed;
      v_correct_tot := v_correct_tot + least(v_correct, v_completed);
      v_indep_tot := v_indep_tot + v_indep;
      v_assist_tot := v_assist_tot + v_assist;

      v_levels := v_levels || jsonb_build_array(jsonb_build_object(
        'level', lvl,
        'label', lvl_label,
        'completed_count', v_completed,
        'correct_count', least(v_correct, v_completed),
        'independent_count', v_indep,
        'assisted_count', v_assist,
        'min_required', v_min,
        'total_available', v_pool,
        'ratio', v_ratio,
        'percentage', v_pct,
        'met', v_met,
        'status', v_status,
        'checklist_items', v_checklist
      ));
    end loop;

    v_act_configured := v_req_count > 0;
    if v_act_configured then
      v_act_ratio := v_req_sum / v_req_count::numeric;
      v_act_pct := round(v_act_ratio * 100)::integer;
      v_w := coalesce((weights->>act_type)::numeric, 0);
      v_active_weight_sum := v_active_weight_sum + v_w;
      v_configured_count := v_configured_count + 1;
      if not v_act_met then v_all_met := false; end if;
    else
      v_act_ratio := null;
      v_act_pct := null;
      v_act_met := null;
      v_w := coalesce((weights->>act_type)::numeric, 0);
    end if;

    if not v_act_configured or v_has_pending_lvl then
      v_has_pending_cfg := true;
    end if;

    v_prelim := v_prelim || jsonb_build_array(jsonb_build_object(
      'activity_type', act_type,
      'label', act_label,
      'weight', v_w,
      'is_configured', v_act_configured,
      'ratio', v_act_ratio,
      'percentage', v_act_pct,
      'met', v_act_met,
      'completed_total', v_completed_tot,
      'min_required_total', case when v_act_configured then v_min_tot else null end,
      'pool_total', case when v_has_pool then v_pool_tot else null end,
      'correct_total', v_correct_tot,
      'independent_total', v_indep_tot,
      'assisted_total', v_assist_tot,
      'levels', v_levels
    ));
  end loop;

  for v_item in select value from jsonb_array_elements(v_prelim) loop
    v_w := (v_item->>'weight')::numeric;
    if (v_item->>'is_configured')::boolean and v_active_weight_sum > 0 then
      v_eff_w := v_w / v_active_weight_sum;
      v_contrib := round((v_item->>'ratio')::numeric * 100 * v_eff_w, 1);
      v_raw_score := v_raw_score + (v_item->>'ratio')::numeric * 100 * v_eff_w;
    else
      v_eff_w := 0;
      v_contrib := 0;
    end if;

    v_activities := v_activities || jsonb_build_array(
      (v_item - 'ratio') || jsonb_build_object(
        'effective_weight', round(v_eff_w, 4),
        'score_contribution', v_contrib
      )
    );
  end loop;

  v_score := round(v_raw_score, 1);
  v_percentage := round(v_score)::integer;
  v_all_met := v_configured_count > 0 and v_all_met;
  v_raw_zone := private.mastery_zone_from_score(v_score, thresholds);
  -- Topic-level Green strictly requires all configured minimums to be met.
  v_zone := case
    when v_all_met then 'green'::public.progress_zone
    when v_raw_zone = 'green'::public.progress_zone then 'yellow'::public.progress_zone
    else v_raw_zone
  end;

  return jsonb_build_object(
    'topic_id', t_meta.id,
    'course_id', t_meta.course_id,
    'course_slug', t_meta.course_slug,
    'course_title', t_meta.course_title,
    'module_id', t_meta.module_id,
    'module_title', t_meta.module_title,
    'title', t_meta.title,
    'slug', t_meta.slug,
    'is_done', v_all_met,
    'has_pending_config', v_has_pending_cfg,
    'score', v_score,
    'percentage', v_percentage,
    'zone', v_zone,
    'weights', weights,
    'active_weight_sum', round(v_active_weight_sum, 4),
    'thresholds', thresholds,
    'card_options', card_options,
    'activities', v_activities
  );
end $$;

create or replace function private.get_topic_mastery_progress(p_topic_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare learner uuid := private.step9_require_student();
begin
  if not exists (select 1 from private.step9_topics() t where t.topic_id = p_topic_id) then
    raise exception 'Enrolled topic unavailable' using errcode = '42501';
  end if;
  return private.compute_topic_mastery_json(learner, p_topic_id);
end $$;

create or replace function private.compute_module_mastery_json(p_learner uuid, p_course_id uuid, p_module_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  cfg jsonb := private.mastery_config_map();
  weights jsonb := cfg->'weights';
  thresholds jsonb := cfg->'thresholds';
  mod_meta record;
  topic_rec record;
  topic_payload jsonb;
  topic_list jsonb := '[]'::jsonb;
  raw_topics jsonb[] := '{}';
  act_type text;
  act_label text;
  act_sum numeric;
  act_cnt integer;
  act_prelim jsonb := '[]'::jsonb;
  act_scores jsonb := '[]'::jsonb;
  active_weight_sum numeric := 0;
  raw_score numeric := 0;
  v_score numeric;
  v_percentage integer;
  v_zone public.progress_zone;
  has_pending boolean := false;
  v_item jsonb;
  v_w numeric;
  v_eff_w numeric;
  v_lvl text;
  v_completed integer;
  v_min integer;
  v_lvl_pct integer;
  mod_level_bars jsonb := '[]'::jsonb;
  t_level_bars jsonb;
  t_completed integer;
  t_min integer;
  t_pct integer;
  t_configured integer;
  t_met integer;
  a_obj jsonb;
  l_obj jsonb;
  tp jsonb;
begin
  select m.id, m.title, c.id as course_id, c.slug as course_slug, c.title as course_title
  into mod_meta
  from public.modules m join public.courses c on c.id = m.course_id
  where m.id = p_module_id and m.course_id = p_course_id;

  if not found then
    raise exception 'Module unavailable' using errcode = '42501';
  end if;

  for topic_rec in
    select t.id, t.slug, tv.title, t.position
    from public.topics t
    join public.topic_versions tv on tv.id = t.live_metadata_version_id
    where t.module_id = p_module_id and t.status = 'published' and tv.status = 'published'
      and private.is_public_topic(t.id)
    order by t.position, tv.title
  loop
    topic_payload := private.compute_topic_mastery_json(p_learner, topic_rec.id);
    raw_topics := array_append(raw_topics, topic_payload);
    if (topic_payload->>'has_pending_config')::boolean then has_pending := true; end if;

    t_level_bars := '[]'::jsonb;
    foreach v_lvl in array array['0', '1', 'X'] loop
      t_completed := 0;
      t_min := 0;
      for a_obj in select value from jsonb_array_elements(topic_payload->'activities') loop
        for l_obj in select value from jsonb_array_elements(a_obj->'levels') loop
          if l_obj->>'level' = v_lvl and l_obj->>'min_required' is not null and (l_obj->>'min_required')::integer > 0 then
            t_completed := t_completed + least((l_obj->>'completed_count')::integer, (l_obj->>'min_required')::integer);
            t_min := t_min + (l_obj->>'min_required')::integer;
          end if;
        end loop;
      end loop;
      t_pct := case when t_min > 0 then round((t_completed::numeric / t_min::numeric) * 100)::integer else 0 end;
      t_level_bars := t_level_bars || jsonb_build_array(jsonb_build_object(
        'level', v_lvl, 'completed', t_completed, 'min_required', t_min,
        'percentage', t_pct, 'zone', private.mastery_zone_from_score(t_pct, thresholds)
      ));
    end loop;

    select count(*)::integer, count(*) filter (where (value->>'met')::boolean = true)::integer
    into t_configured, t_met
    from jsonb_array_elements(topic_payload->'activities')
    where (value->>'is_configured')::boolean = true;

    topic_list := topic_list || jsonb_build_array(jsonb_build_object(
      'topic_id', topic_payload->>'topic_id',
      'slug', topic_payload->>'slug',
      'title', topic_payload->>'title',
      'is_done', (topic_payload->>'is_done')::boolean,
      'has_pending_config', (topic_payload->>'has_pending_config')::boolean,
      'score', (topic_payload->>'score')::numeric,
      'percentage', (topic_payload->>'percentage')::integer,
      'zone', topic_payload->>'zone',
      'level_bars', t_level_bars,
      'completed_activities', t_met,
      'total_activities', t_configured
    ));
  end loop;

  if coalesce(array_length(raw_topics, 1), 0) > 0 then
    foreach act_type in array array['quiz', 'debug', 'industry', 'interview'] loop
      act_label := case act_type
        when 'quiz' then 'MCQ'
        when 'debug' then 'Debugging'
        when 'industry' then 'Case Study'
        else 'Interview Questions'
      end;
      act_sum := 0;
      act_cnt := 0;
      foreach tp in array raw_topics loop
        for a_obj in select value from jsonb_array_elements(tp->'activities') loop
          if a_obj->>'activity_type' = act_type and (a_obj->>'is_configured')::boolean = true then
            act_sum := act_sum + coalesce((a_obj->>'percentage')::numeric, 0) / 100.0;
            act_cnt := act_cnt + 1;
          end if;
        end loop;
      end loop;
      v_w := coalesce((weights->>act_type)::numeric, 0);
      if act_cnt > 0 then
        active_weight_sum := active_weight_sum + v_w;
        act_prelim := act_prelim || jsonb_build_array(jsonb_build_object(
          'activity_type', act_type, 'label', act_label, 'weight', v_w,
          'is_configured', true, 'ratio', act_sum / act_cnt::numeric,
          'percentage', round((act_sum / act_cnt::numeric) * 100)::integer
        ));
      else
        act_prelim := act_prelim || jsonb_build_array(jsonb_build_object(
          'activity_type', act_type, 'label', act_label, 'weight', v_w,
          'is_configured', false, 'ratio', null, 'percentage', null
        ));
      end if;
    end loop;

    for v_item in select value from jsonb_array_elements(act_prelim) loop
      v_w := (v_item->>'weight')::numeric;
      if (v_item->>'is_configured')::boolean and active_weight_sum > 0 then
        v_eff_w := v_w / active_weight_sum;
        raw_score := raw_score + (v_item->>'ratio')::numeric * 100 * v_eff_w;
        act_scores := act_scores || jsonb_build_array(jsonb_build_object(
          'activity_type', v_item->>'activity_type', 'label', v_item->>'label',
          'weight', v_w, 'effective_weight', round(v_eff_w, 4),
          'is_configured', true, 'percentage', (v_item->>'percentage')::integer,
          'score_contribution', round((v_item->>'ratio')::numeric * 100 * v_eff_w, 1)
        ));
      else
        act_scores := act_scores || jsonb_build_array(jsonb_build_object(
          'activity_type', v_item->>'activity_type', 'label', v_item->>'label',
          'weight', v_w, 'effective_weight', 0,
          'is_configured', false, 'percentage', null, 'score_contribution', 0
        ));
      end if;
    end loop;
  end if;

  foreach v_lvl in array array['0', '1', 'X'] loop
    v_completed := 0;
    v_min := 0;
    if coalesce(array_length(raw_topics, 1), 0) > 0 then
      foreach tp in array raw_topics loop
        for a_obj in select value from jsonb_array_elements(tp->'activities') loop
          for l_obj in select value from jsonb_array_elements(a_obj->'levels') loop
            if l_obj->>'level' = v_lvl and l_obj->>'min_required' is not null and (l_obj->>'min_required')::integer > 0 then
              v_completed := v_completed + least((l_obj->>'completed_count')::integer, (l_obj->>'min_required')::integer);
              v_min := v_min + (l_obj->>'min_required')::integer;
            end if;
          end loop;
        end loop;
      end loop;
    end if;
    v_lvl_pct := case when v_min > 0 then round((v_completed::numeric / v_min::numeric) * 100)::integer else 0 end;
    mod_level_bars := mod_level_bars || jsonb_build_array(jsonb_build_object(
      'level', v_lvl, 'completed', v_completed, 'min_required', v_min,
      'percentage', v_lvl_pct, 'zone', private.mastery_zone_from_score(v_lvl_pct, thresholds)
    ));
  end loop;

  v_score := round(raw_score, 1);
  v_percentage := round(v_score)::integer;
  v_zone := private.mastery_zone_from_score(v_score, thresholds);

  return jsonb_build_object(
    'module_id', mod_meta.id,
    'title', mod_meta.title,
    'course_id', mod_meta.course_id,
    'course_slug', mod_meta.course_slug,
    'course_title', mod_meta.course_title,
    'score', v_score,
    'percentage', v_percentage,
    'zone', v_zone,
    'has_pending_config', has_pending,
    'weights', weights,
    'active_weight_sum', round(active_weight_sum, 4),
    'level_bars', mod_level_bars,
    'activity_scores', act_scores,
    'topics', topic_list
  );
end $$;

create or replace function private.get_module_mastery_progress(p_course_id uuid, p_module_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare learner uuid := private.step9_require_student();
begin
  if not exists (select 1 from private.step9_topics() t where t.course_id = p_course_id) then
    raise exception 'Enrolled course unavailable' using errcode = '42501';
  end if;
  return private.compute_module_mastery_json(learner, p_course_id, p_module_id);
end $$;

create or replace function private.compute_course_mastery_json(p_learner uuid, p_course_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  cfg jsonb := private.mastery_config_map();
  thresholds jsonb := cfg->'thresholds';
  strategy text := coalesce(cfg->>'strategy', 'average');
  c_meta record;
  mod_rec record;
  mod_json jsonb;
  modules_out jsonb := '[]'::jsonb;
  score_sum numeric := 0;
  weighted_sum numeric := 0;
  mod_count integer := 0;
  topics_total integer := 0;
  topics_done integer := 0;
  has_pending boolean := false;
  has_red boolean := false;
  has_yellow boolean := false;
  v_score numeric := 0;
  v_percentage integer := 0;
  v_zone public.progress_zone := 'red';
  m_topic_count integer;
  m_topics_done integer;
begin
  select c.id, c.slug, c.title into c_meta from public.courses c where c.id = p_course_id;
  if not found then
    raise exception 'Course unavailable' using errcode = '42501';
  end if;

  for mod_rec in
    select m.id, m.title, m.position
    from public.modules m
    where m.course_id = p_course_id and m.status = 'published' and private.is_public_module(m.id)
    order by m.position, m.title
  loop
    mod_json := private.compute_module_mastery_json(p_learner, p_course_id, mod_rec.id);
    m_topic_count := jsonb_array_length(mod_json->'topics');
    if m_topic_count = 0 then continue; end if;
    select count(*)::integer into m_topics_done
    from jsonb_array_elements(mod_json->'topics') where (value->>'is_done')::boolean = true;

    mod_count := mod_count + 1;
    topics_total := topics_total + m_topic_count;
    topics_done := topics_done + m_topics_done;
    score_sum := score_sum + (mod_json->>'score')::numeric;
    weighted_sum := weighted_sum + (mod_json->>'score')::numeric * m_topic_count;
    if (mod_json->>'has_pending_config')::boolean then has_pending := true; end if;
    if mod_json->>'zone' = 'red' then has_red := true; end if;
    if mod_json->>'zone' = 'yellow' then has_yellow := true; end if;

    modules_out := modules_out || jsonb_build_array(jsonb_build_object(
      'module_id', mod_json->>'module_id',
      'title', mod_json->>'title',
      'topic_count', m_topic_count,
      'topics_done', m_topics_done,
      'score', (mod_json->>'score')::numeric,
      'percentage', (mod_json->>'percentage')::integer,
      'zone', mod_json->>'zone',
      'has_pending_config', (mod_json->>'has_pending_config')::boolean,
      'level_bars', mod_json->'level_bars'
    ));
  end loop;

  if mod_count > 0 then
    if strategy = 'weighted' and topics_total > 0 then
      v_score := round(weighted_sum / topics_total::numeric, 1);
    else
      v_score := round(score_sum / mod_count::numeric, 1);
    end if;
    v_percentage := round(v_score)::integer;
    if strategy = 'lowest' then
      v_zone := case when has_red then 'red' when has_yellow then 'yellow' else 'green' end;
    else
      v_zone := private.mastery_zone_from_score(v_score, thresholds);
    end if;
  end if;

  return jsonb_build_object(
    'course_id', c_meta.id,
    'course_slug', c_meta.slug,
    'title', c_meta.title,
    'score', v_score,
    'percentage', v_percentage,
    'zone', v_zone,
    'strategy', strategy,
    'has_pending_config', has_pending,
    'topics_done', topics_done,
    'topics_total', topics_total,
    'modules', modules_out
  );
end $$;

create or replace function private.get_course_mastery_progress(p_course_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare learner uuid := private.step9_require_student();
begin
  if not exists (select 1 from private.step9_topics() t where t.course_id = p_course_id) then
    raise exception 'Enrolled course unavailable' using errcode = '42501';
  end if;
  return private.compute_course_mastery_json(learner, p_course_id);
end $$;

create or replace function private.get_student_mastery_summary()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  learner uuid := private.step9_require_student();
  cfg jsonb := private.mastery_config_map();
  courses_out jsonb := '[]'::jsonb;
  topics_out jsonb := '[]'::jsonb;
  c_rec record;
  t_rec record;
  c_json jsonb;
  t_json jsonb;
begin
  for c_rec in
    select distinct course_id, course_title from private.step9_topics() order by course_title
  loop
    c_json := private.compute_course_mastery_json(learner, c_rec.course_id);
    courses_out := courses_out || jsonb_build_array(jsonb_build_object(
      'course_id', c_json->>'course_id',
      'course_slug', c_json->>'course_slug',
      'title', c_json->>'title',
      'score', (c_json->>'score')::numeric,
      'percentage', (c_json->>'percentage')::integer,
      'zone', c_json->>'zone',
      'topics_done', (c_json->>'topics_done')::integer,
      'topics_total', (c_json->>'topics_total')::integer,
      'has_pending_config', (c_json->>'has_pending_config')::boolean
    ));
  end loop;

  for t_rec in select topic_id, title from private.step9_topics() order by title loop
    t_json := private.compute_topic_mastery_json(learner, t_rec.topic_id);
    topics_out := topics_out || jsonb_build_array(jsonb_build_object(
      'topic_id', t_json->>'topic_id',
      'module_id', t_json->>'module_id',
      'course_id', t_json->>'course_id',
      'course_slug', t_json->>'course_slug',
      'title', t_json->>'title',
      'percentage', (t_json->>'percentage')::integer,
      'score', (t_json->>'score')::numeric,
      'zone', t_json->>'zone',
      'is_done', (t_json->>'is_done')::boolean,
      'has_pending_config', (t_json->>'has_pending_config')::boolean
    ));
  end loop;

  return jsonb_build_object(
    'strategy', coalesce(cfg->>'strategy', 'average'),
    'courses', courses_out,
    'topics', topics_out
  );
end $$;

create or replace function private.set_activity_checklist_item(
  p_topic_id uuid,
  p_activity_type text,
  p_level text,
  p_item_key text,
  p_completed boolean
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  learner uuid := private.step9_require_student();
  v_count integer;
begin
  if not exists (select 1 from private.step9_topics() t where t.topic_id = p_topic_id) then
    raise exception 'Enrolled topic unavailable' using errcode = '42501';
  end if;
  if p_activity_type in ('quiz', 'debug') then
    raise exception 'Quiz and debugging progress are derived from graded attempts' using errcode = '42501';
  end if;
  if p_activity_type not in ('industry', 'interview') then
    raise exception 'Invalid activity type' using errcode = '22023';
  end if;
  if p_level not in ('0', '1', 'X') then
    raise exception 'Invalid level' using errcode = '22023';
  end if;
  if btrim(coalesce(p_item_key, '')) = '' or char_length(p_item_key) > 100 then
    raise exception 'Invalid item key' using errcode = '22023';
  end if;

  insert into public.student_checklist_items(
    user_id, topic_id, activity_type, level, item_key, completed, completed_at
  )
  values (
    learner, p_topic_id, p_activity_type::public.mastery_activity_type,
    p_level::public.mastery_level, btrim(p_item_key), coalesce(p_completed, false),
    case when coalesce(p_completed, false) then now() else null end
  )
  on conflict (user_id, topic_id, activity_type, level, item_key)
  do update set
    completed = excluded.completed,
    completed_at = excluded.completed_at,
    updated_at = now();

  select count(*)::integer into v_count
  from public.student_checklist_items sci
  where sci.user_id = learner
    and sci.topic_id = p_topic_id
    and sci.activity_type = p_activity_type::public.mastery_activity_type
    and sci.level = p_level::public.mastery_level
    and sci.completed = true;

  insert into public.student_activity_progress(
    user_id, topic_id, activity_type, level, completed_count, correct_count, source
  )
  values (
    learner, p_topic_id, p_activity_type::public.mastery_activity_type,
    p_level::public.mastery_level, v_count, v_count, 'manual'
  )
  on conflict (user_id, topic_id, activity_type, level)
  do update set
    completed_count = excluded.completed_count,
    correct_count = excluded.correct_count,
    source = 'manual',
    updated_at = now();

  return private.compute_topic_mastery_json(learner, p_topic_id);
end $$;

-- Lock down private helpers.
revoke all on function
  private.mastery_difficulty_level(text),
  private.mastery_zone_from_score(numeric, jsonb),
  private.mastery_config_map(),
  private.compute_topic_mastery_json(uuid, uuid),
  private.compute_module_mastery_json(uuid, uuid, uuid),
  private.compute_course_mastery_json(uuid, uuid),
  private.get_topic_mastery_progress(uuid),
  private.get_module_mastery_progress(uuid, uuid),
  private.get_course_mastery_progress(uuid),
  private.get_student_mastery_summary(),
  private.set_activity_checklist_item(uuid, text, text, text, boolean)
from public, anon, authenticated, service_role;

grant execute on function
  private.get_topic_mastery_progress(uuid),
  private.get_module_mastery_progress(uuid, uuid),
  private.get_course_mastery_progress(uuid),
  private.get_student_mastery_summary(),
  private.set_activity_checklist_item(uuid, text, text, text, boolean)
to authenticated;

-- Public security-invoker RPC wrappers.
create or replace function public.get_topic_mastery_progress(p_topic_id uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select private.get_topic_mastery_progress(p_topic_id)
$$;
create or replace function public.get_module_mastery_progress(p_course_id uuid, p_module_id uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select private.get_module_mastery_progress(p_course_id, p_module_id)
$$;
create or replace function public.get_course_mastery_progress(p_course_id uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select private.get_course_mastery_progress(p_course_id)
$$;
create or replace function public.get_student_mastery_summary()
returns jsonb language sql stable security invoker set search_path = public as $$
  select private.get_student_mastery_summary()
$$;
create or replace function public.set_activity_checklist_item(
  p_topic_id uuid,
  p_activity_type text,
  p_level text,
  p_item_key text,
  p_completed boolean
) returns jsonb language sql security invoker set search_path = public as $$
  select private.set_activity_checklist_item(p_topic_id, p_activity_type, p_level, p_item_key, p_completed)
$$;

revoke all on function
  public.get_topic_mastery_progress(uuid),
  public.get_module_mastery_progress(uuid, uuid),
  public.get_course_mastery_progress(uuid),
  public.get_student_mastery_summary(),
  public.set_activity_checklist_item(uuid, text, text, text, boolean)
from public, anon, service_role;

grant execute on function
  public.get_topic_mastery_progress(uuid),
  public.get_module_mastery_progress(uuid, uuid),
  public.get_course_mastery_progress(uuid),
  public.get_student_mastery_summary(),
  public.set_activity_checklist_item(uuid, text, text, text, boolean)
to authenticated;

commit;
notify pgrst, 'reload schema';
