\timing off
set session_replication_role = replica;
create temp table w as select gen_random_uuid() id, g n from generate_series(1, 10000) g;
create temp table u as select gen_random_uuid() id, g n from generate_series(1, 10000) g;
insert into users (id, email, password_hash, locale, theme, timezone, display_name, created_at)
  select id, 'user' || n || '@example.test', 'x', 'en', 'system', 'UTC', 'User ' || n, now() - n * interval '1 hour' from u;
insert into workspaces (id, name, owner_id, personal, created_at)
  select w.id, 'ws ' || w.n, u.id, true, now() from w join u using (n);
insert into memberships (id, workspace_id, user_id, role, created_at)
  select gen_random_uuid(), w.id, u.id, 'owner', now() from w join u using (n);
insert into sessions (id, user_id, refresh_hash, expires_at, created_at)
  select gen_random_uuid(), u.id, md5(random()::text || g), now() + interval '7 days', now() - g * interval '1 minute'
  from u, generate_series(1, 2) g;
-- 200k runs: workspace 1 is busy (20k), the rest spread out
create temp table r as
  select gen_random_uuid() id, case when g <= 20000 then 1 else 1 + (g % 9999) + 1 end wn, g
  from generate_series(1, 200000) g;
insert into runs (id, workspace_id, state, state_since, plan_hash, issues, file_ids, idempotency_key, created_at, finished_at)
  select r.id, w.id,
    case when g % 100 = 0 then 'AWAITING_APPROVAL' when g % 50 = 0 then 'NEEDS_REVIEW' when g % 20 = 0 then 'FAILED' else 'SUCCEEDED' end,
    now() - g * interval '10 seconds', md5(g::text), '[]', '[]', 'idem-' || g, now() - g * interval '10 seconds', now()
  from r join w on w.n = r.wn;
insert into run_nodes (id, run_id, node_id, state, attempt, idempotency_key, outputs, warnings)
  select gen_random_uuid(), r.id, 'n' || k, 'SUCCEEDED', 1, r.id || '-n' || k, '{}', '[]' from r, generate_series(1, 5) k;
insert into run_events (id, run_id, seq, type, payload, created_at)
  select gen_random_uuid(), r.id, k, 'node_state', '{}', now() from r, generate_series(1, 5) k;
insert into files (id, workspace_id, storage_key, display_name, detected_type, size, sha256, status, expires_at, created_at)
  select gen_random_uuid(), w.id, 'k' || g, 'f' || g || '.csv', case when g % 3 = 0 then 'xlsx' else 'csv' end, 100, md5(g::text),
    case when g % 10 = 0 then 'deleted' else 'ready' end, now() + (g % 30) * interval '1 day', now() - g * interval '1 minute'
  from generate_series(1, 200000) g join w on w.n = case when g <= 20000 then 1 else 1 + (g % 9999) + 1 end;
insert into artifacts (id, workspace_id, run_id, node_id, type, format, sha256, storage_key, lineage, source, size, created_at)
  select gen_random_uuid(), runs.workspace_id, runs.id, case when k = 1 then null else 'n2' end, 'Table', 'csv', md5(runs.id::text || k), 'a', '[]', '{}', 1, runs.created_at
  from runs, generate_series(1, 2) k;
insert into audit_events (id, workspace_id, actor_id, action, created_at)
  select gen_random_uuid(), w.id, null, 'run.created', now() - g * interval '5 seconds'
  from generate_series(1, 500000) g join w on w.n = case when g <= 50000 then 1 else 1 + (g % 9999) + 1 end;
insert into jobs (id, kind, payload, run_at, attempts, status)
  select gen_random_uuid(), 'run_step', '{}', now() - g * interval '1 minute', 1, case when g % 500 = 0 then 'queued' else 'done' end
  from generate_series(1, 50000) g;
insert into rate_limits (key, window_start, count)
  select 'ip:' || g, date_trunc('minute', now()) - (g % 60) * interval '1 minute', 1 from generate_series(1, 100000) g;
-- 50k saved workflows (workspace 1 holds 5k), 3 versions each (Phase 13)
create temp table f as
  select gen_random_uuid() id, case when g <= 5000 then 1 else 1 + (g % 9999) + 1 end wn, g
  from generate_series(1, 50000) g;
insert into workflows (id, workspace_id, name, latest_version, deleted_at, idempotency_key, created_at)
  select f.id, w.id, 'report ' || g, 3, case when g % 20 = 0 then now() end, 'wf-idem-' || g, now() - g * interval '1 minute'
  from f join w on w.n = f.wn;
insert into workflow_versions (id, workflow_id, version, definition, plan_hash, created_at)
  select gen_random_uuid(), f.id, k, '{}', md5(f.id::text || k), now() from f, generate_series(1, 3) k;
set session_replication_role = origin;
analyze;
select relname, n_live_tup from pg_stat_user_tables where n_live_tup > 0 order by 2 desc;
