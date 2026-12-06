select w.id ws, (select id from runs where workspace_id = w.id order by created_at desc limit 1) run,
       (select id from files where workspace_id = w.id limit 1) file, (select id from artifacts where workspace_id = w.id limit 1) art,
       (select id from users limit 1) usr, (select id from sessions limit 1) sess,
       (select id from workflows where workspace_id = w.id limit 1) wf
  from workspaces w where w.name = 'ws 1' \gset
\pset pager off
\echo Q1 run by id
explain (analyze, costs off, timing off, summary on) select * from runs where workspace_id = :'ws' and id = :'run';
\echo Q2 user by id
explain (analyze, costs off, timing off, summary on) select * from users where id = :'usr';
\echo Q3 session by id
explain (analyze, costs off, timing off, summary on) select * from sessions where id = :'sess';
\echo Q4 rate limit
explain (analyze, costs off, timing off, summary on) select * from rate_limits where key = 'ip:5' and window_start = date_trunc('minute', now());
\echo Q6 membership
explain (analyze, costs off, timing off, summary on) select * from memberships where workspace_id = :'ws' and user_id = :'usr';
\echo Q7 one node of a run
explain (analyze, costs off, timing off, summary on) select run_nodes.* from run_nodes join runs on run_nodes.run_id = runs.id where runs.workspace_id = :'ws' and run_nodes.run_id = :'run' and run_nodes.node_id = 'n1';
\echo Q8 user by email
explain (analyze, costs off, timing off, summary on) select * from users where lower(email) = 'user5@example.test';
\echo Q10 file by id
explain (analyze, costs off, timing off, summary on) select * from files where workspace_id = :'ws' and id = :'file';
\echo Q12 nodes of a run
explain (analyze, costs off, timing off, summary on) select run_nodes.* from run_nodes join runs on run_nodes.run_id = runs.id where runs.workspace_id = :'ws' and run_nodes.run_id = :'run';
\echo Q13 events after seq
explain (analyze, costs off, timing off, summary on) select run_events.* from run_events join runs on run_events.run_id = runs.id where runs.workspace_id = :'ws' and run_events.run_id = :'run' and run_events.seq > 2 order by run_events.seq;
\echo Q14 files not deleted in a workspace
explain (analyze, costs off, timing off, summary on) select * from files where workspace_id = :'ws' and status != 'deleted';
\echo Q16 my workspaces
explain (analyze, costs off, timing off, summary on) select workspaces.* from workspaces join memberships on memberships.workspace_id = workspaces.id where memberships.user_id = :'usr' order by workspaces.created_at;
\echo Q17 artifact by id
explain (analyze, costs off, timing off, summary on) select * from artifacts where workspace_id = :'ws' and id = :'art';
\echo Q19 run outputs
explain (analyze, costs off, timing off, summary on) select * from artifacts where workspace_id = :'ws' and run_id = :'run' and node_id is null;
\echo Q20 run by idempotency key
explain (analyze, costs off, timing off, summary on) select * from runs where workspace_id = :'ws' and idempotency_key = 'idem-5';
\echo Q-jobs claim
explain (analyze, costs off, timing off, summary on) select id from jobs where run_at <= now() and (status = 'queued' or status = 'running' and locked_until < now()) order by run_at, id limit 1 for update skip locked;
\echo Q-sweep stale runs
explain (analyze, costs off, timing off, summary on) select * from runs where state = 'AWAITING_APPROVAL' and state_since < now() - interval '7 days';
\echo Q-runs page
explain (analyze, costs off, timing off, summary on) select * from runs where workspace_id = :'ws' order by created_at desc, id desc limit 50;
\echo Q-runs page by state
explain (analyze, costs off, timing off, summary on) select * from runs where workspace_id = :'ws' and state = 'FAILED' order by created_at desc, id desc limit 50;
\echo Q-files page
explain (analyze, costs off, timing off, summary on) select * from files where workspace_id = :'ws' order by created_at desc, id desc limit 50;
\echo Q-files page by type
explain (analyze, costs off, timing off, summary on) select * from files where workspace_id = :'ws' and detected_type = 'xlsx' order by created_at desc, id desc limit 50;
\echo Q-audit page
explain (analyze, costs off, timing off, summary on) select * from audit_events where workspace_id = :'ws' order by created_at desc, id desc limit 50;
\echo Q-files expiry sweep
explain (analyze, costs off, timing off, summary on) select * from files where expires_at <= now();
\echo Q-artifacts retention
explain (analyze, costs off, timing off, summary on) select * from artifacts where created_at <= now() - interval '20 days';
\echo Q-audit retention
explain (analyze, costs off, timing off, summary on) select * from audit_events where created_at <= now() - interval '20 days';
\echo Q-active sessions
explain (analyze, costs off, timing off, summary on) select * from sessions where user_id = :'usr' and revoked_at is null and expires_at > now() order by created_at;
\echo Q-workflows page
explain (analyze, costs off, timing off, summary on) select * from workflows where workspace_id = :'ws' and deleted_at is null order by created_at desc, id desc limit 26;
\echo Q-workflows name search
explain (analyze, costs off, timing off, summary on) select * from workflows where workspace_id = :'ws' and deleted_at is null and lower(name) like '%report 12%' order by created_at desc, id desc limit 26;
\echo Q-workflow by save key
explain (analyze, costs off, timing off, summary on) select * from workflows where workspace_id = :'ws' and idempotency_key = 'wf-idem-5';
\echo Q-workflow versions
explain (analyze, costs off, timing off, summary on) select workflow_versions.* from workflow_versions join workflows on workflow_versions.workflow_id = workflows.id where workflows.workspace_id = :'ws' and workflow_versions.workflow_id = :'wf' order by workflow_versions.version;
