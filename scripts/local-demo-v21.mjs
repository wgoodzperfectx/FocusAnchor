/** Reproducible local demo. No cloud requests; all device receipts are Mock. */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createMockRuntime } from '../entry/src/main/ets/services/WorkflowV21Mocks.ts';
import { WorkflowV21 } from '../entry/src/main/ets/services/WorkflowV21Router.ts';
import { ReplayContextEstimator, ReplayAbstainPolicy, replayHealth } from './local-demo-modeling-adapters.mjs';

const now = Date.parse('2026-10-28T10:00:00+08:00');
const stamp = new Date(now).toISOString();
const self = fileURLToPath(import.meta.url);
const modelingRoot = resolve(process.env.FA_MODELING_ROOT ?? resolve(self, '../../../..',
  '10_Codex/worktrees/FocusAnchor-Modeling'));

async function freePort() {
  const server = createServer();
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  const port = server.address().port;
  await new Promise(ok => server.close(ok));
  return port;
}

function workflowEvent(type, id) {
  const context = type === 'time_due';
  return { schemaVersion: '2.1.0', eventId: id, correlationId: `corr_${id}`,
    channel: context ? 'CONTEXT' : 'USER', type,
    source: context ? 'app_scheduler' : 'phone',
    occurredAt: stamp, expiresAt: new Date(now + 60000).toISOString(),
    payload: context ? {} : { title: '整理竞赛报告', text: '整理竞赛报告' },
    consent: { scopeIds: ['focus_support', 'proactive_nudges'], grantIds: ['grant-1'],
      checkedAt: stamp, version: 1 },
    provenance: { adapterId: context ? 'scheduler' : 'phone-ui', adapterVersion: '1.0' } };
}

function setup(baseUrl, fixture, policyKind) {
  const h = createMockRuntime(now);
  h.deps.timeoutMs = 12000;
  h.deps.estimator = new ReplayContextEstimator({ baseUrl, m1Fixture: fixture[0].request });
  if (policyKind === 'REPLAY') h.deps.policy = new ReplayAbstainPolicy({ baseUrl, m2Fixture: fixture[2].request });
  else h.policy.decision = 'INTERVENE';
  // Explicitly exercise PlannerOutcome rather than the legacy bare TaskPlan path.
  const plan = h.planner.plan.bind(h.planner);
  h.planner.plan = async input => ({ schemaVersion: '2.1.0', resultType: 'STEP',
    sourceEventId: input.event.eventId, correlationId: input.event.correlationId,
    providerId: h.planner.info.id, providerVersion: h.planner.info.version,
    plan: await plan(input) });
  return { ...h, workflow: new WorkflowV21(h.deps) };
}

function confirmation(plan, id) {
  return { eventId: id, planId: plan.planId, planRevision: plan.planRevision,
    actor: 'user', choice: 'accept', timestamp: stamp };
}

async function caseU(baseUrl, fixture) {
  const h = setup(baseUrl, fixture, 'MOCK');
  const e = workflowEvent('create_task', 'demo_u_create');
  const proposal = await h.workflow.dispatch(e);
  assert.equal(proposal.status, 'AWAITING_CONFIRMATION');
  assert.equal((await h.store.read()).tasks.length, 0);
  const accepted = await h.workflow.confirm(confirmation(proposal.plan, 'demo_u_confirm'));
  assert.ok(accepted.card);
  assert.equal(accepted.card.action, proposal.plan.steps[0].text);
  const op = { eventId: 'demo_u_start', taskId: accepted.card.taskId,
    actionId: accepted.card.actionId, baseRevision: 1, type: 'start', origin: 'phone', createdAt: now };
  assert.equal((await h.workflow.action(op)).status, 'applied');
  const data = await h.store.read();
  assert.equal(data.tasks.length, 1);
  assert.equal(data.tasks[0].focusStep.actionId, accepted.card.actionId);
  assert.ok(data.audit.some(a => a.eventId === e.eventId && a.correlationId === e.correlationId));
  return { status: 'PASS', planner: 'MOCK', estimator: 'NOT_CALLED', policy: 'NOT_CALLED',
    device: 'MOCK', proposal: proposal.status, confirmation: accepted.status,
    feedback: 'applied', steps: proposal.plan.steps.length, schemaVersion: proposal.plan.schemaVersion,
    eventId: e.eventId, correlationId: e.correlationId, actionId: accepted.card.actionId };
}

async function caseC(baseUrl, fixture) {
  const h = setup(baseUrl, fixture, 'MOCK');
  const seed = await h.workflow.dispatch(workflowEvent('create_task', 'demo_c_seed'));
  await h.workflow.confirm(confirmation(seed.plan, 'demo_c_seed_confirm'));
  const before = (await h.store.read()).tasks[0];
  h.deps.estimator.candidateTaskId = before.id;
  const e = workflowEvent('time_due', 'demo_c_time');
  const plannerBefore = h.planner.calls;
  const suggested = await h.workflow.dispatch(e);
  assert.equal(suggested.status, 'PROPOSED');
  assert.equal(h.deps.estimator.calls, 1);
  assert.equal(h.policy.calls, 1);
  assert.equal(h.planner.calls, plannerBefore + 1);
  const accepted = await h.workflow.respondToSuggestion(suggested.suggestionId, 'accept', 'demo_c_accept');
  assert.equal(accepted.status, 'AWAITING_CONFIRMATION');
  const confirmed = await h.workflow.confirm(confirmation(accepted.plan, 'demo_c_confirm'));
  assert.ok(confirmed.card);
  assert.equal(confirmed.card.actionId, before.focusStep.actionId);
  const data = await h.store.read();
  assert.equal(data.tasks.length, 1);
  assert.ok(data.audit.some(a => a.eventId === e.eventId && a.correlationId === e.correlationId));
  return { status: 'PASS', estimator: 'REAL_REPLAY', policy: 'MOCK_INTERVENE',
    planner: 'MOCK', device: 'MOCK', m1: h.deps.estimator.lastNative,
    suggestion: suggested.status, acceptance: accepted.status,
    confirmation: confirmed.status, eventId: e.eventId, correlationId: e.correlationId,
    actionId: confirmed.card.actionId };
}

async function caseAbstain(baseUrl, fixture) {
  const h = setup(baseUrl, fixture, 'REPLAY');
  const seed = await h.workflow.dispatch(workflowEvent('create_task', 'demo_abstain_seed'));
  await h.workflow.confirm(confirmation(seed.plan, 'demo_abstain_seed_confirm'));
  h.deps.estimator.candidateTaskId = (await h.store.read()).tasks[0].id;
  const plannerBefore = h.planner.calls;
  const deviceBefore = h.device.calls;
  const e = workflowEvent('time_due', 'demo_c_abstain');
  const result = await h.workflow.dispatch(e);
  assert.equal(result.status, 'ABSTAINED');
  assert.equal(h.deps.estimator.calls, 1);
  assert.equal(h.deps.policy.calls, 1);
  assert.equal(h.planner.calls - plannerBefore, 0);
  assert.equal(h.device.calls - deviceBefore, 0);
  const data = await h.store.read();
  assert.equal(data.tasks.length, 1);
  assert.equal(data.suggestions.length, 0);
  return { status: 'PASS', estimator: 'REAL_REPLAY', policy: 'REAL_REPLAY_ABSTAIN',
    plannerCallsDuringEvent: h.planner.calls - plannerBefore,
    notificationCallsDuringEvent: h.device.calls - deviceBefore,
    m1: h.deps.estimator.lastNative, m2: h.deps.policy.lastNative,
    eventId: e.eventId, correlationId: e.correlationId };
}

async function caseSafetyBranches(baseUrl, fixture) {
  const rejected = setup(baseUrl, fixture, 'MOCK');
  const rejectEvent = workflowEvent('create_task', 'demo_u_reject');
  const draft = await rejected.workflow.dispatch(rejectEvent);
  const reject = await rejected.workflow.confirm({ ...confirmation(draft.plan, 'demo_u_reject_confirm'),
    choice: 'reject' });
  assert.equal(reject.status, 'DECLINED');
  assert.equal((await rejected.store.read()).tasks.length, 0);
  assert.equal(rejected.device.calls, 0);

  const clarify = setup(baseUrl, fixture, 'MOCK');
  clarify.planner.plan = async ({ event }) => ({ schemaVersion: '2.1.0', resultType: 'CLARIFY',
    sourceEventId: event.eventId, correlationId: event.correlationId,
    providerId: clarify.planner.info.id, providerVersion: clarify.planner.info.version,
    question: '先处理报告的哪一部分？' });
  const clarification = await clarify.workflow.dispatch(workflowEvent('create_task', 'demo_u_clarify'));
  assert.equal(clarification.status, 'AWAITING_CLARIFICATION');
  assert.equal((await clarify.store.read()).tasks.length, 0);

  const error = setup(baseUrl, fixture, 'MOCK');
  error.planner.plan = async ({ event }) => ({ schemaVersion: '2.1.0', resultType: 'ERROR',
    sourceEventId: event.eventId, correlationId: event.correlationId,
    providerId: error.planner.info.id, providerVersion: error.planner.info.version,
    errorCode: 'OUT_OF_SCOPE' });
  const failed = await error.workflow.dispatch(workflowEvent('create_task', 'demo_u_error'));
  assert.equal(failed.status, 'FAILED_SAFE');
  assert.equal((await error.store.read()).tasks.length, 0);

  const timeout = setup(baseUrl, fixture, 'MOCK');
  timeout.deps.timeoutMs = 20;
  timeout.planner.mode = 'timeout';
  const timed = await timeout.workflow.dispatch(workflowEvent('create_task', 'demo_u_timeout'));
  assert.equal(timed.status, 'FAILED_SAFE');
  assert.equal(timed.reason, 'PROVIDER_TIMEOUT');
  assert.equal((await timeout.store.read()).tasks.length, 0);
  return { status: 'PASS', provider: 'MOCK', rejected: reject.status,
    rejectedTaskWrites: 0, clarify: clarification.status, error: failed.status,
    timeout: timed.reason, deviceCallsOnReject: rejected.device.calls };
}

const port = await freePort();
const baseUrl = `http://127.0.0.1:${port}/`;
const python = resolve(modelingRoot, '.venv/Scripts/python.exe');
const fixture = JSON.parse(await readFile(resolve(modelingRoot, 'service/replay_fixtures.json'), 'utf8'));
const server = spawn(python, ['-m', 'uvicorn', 'service.app:app', '--host', '127.0.0.1', '--port', String(port)],
  { cwd: modelingRoot, windowsHide: true, stdio: 'ignore' });
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error('REPLAY_SERVER_EXITED');
    try { await replayHealth(baseUrl); ready = true; break; } catch { await delay(150); }
  }
  if (!ready) throw new Error('REPLAY_SERVER_UNAVAILABLE');
  const result = { schemaVersion: '2.1.0', mode: 'LOCAL_DEMO',
    modelService: 'REAL_REPLAY', ruleProviders: [],
    caseU: await caseU(baseUrl, fixture),
    caseC: await caseC(baseUrl, fixture),
    abstain: await caseAbstain(baseUrl, fixture),
    safetyBranches: await caseSafetyBranches(baseUrl, fixture) };
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
} finally {
  server.kill();
}
