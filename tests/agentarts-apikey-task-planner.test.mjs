import test from 'node:test';
import assert from 'node:assert/strict';
import { createAgentArtsApiKeyTaskPlanner, preflightAgentArtsApiKey, AGENTARTS_APIKEY_ENV,
  AGENTARTS_DEMO_RUNTIME } from '../scripts/agentarts-apikey-task-planner.mjs';
import { event, harness, NOW } from './workflow-v2.1-fixtures.mjs';
import { e3PostmanShapeSse } from './fixtures/agentarts-e3-postman-shape.mjs';

const syntheticKey = 'synthetic-offline-key';
const sessionId = 'offline_session-1';
const localIdentity = (draft, { event: source, existing, previous, providerId, providerVersion }) => ({
  planId: previous?.planId ?? 'plan-offline',
  planRevision: (previous?.planRevision ?? 0) + 1,
  taskId: existing?.id ?? source.payload.taskId,
  stepIds: draft.steps.map((_, i) => `step-${i}`),
  estimatedStartMinutes: draft.steps.map(() => 2),
  sourceEventId: source.eventId, correlationId: source.correlationId,
  providerId, providerVersion
});
const draft = (query, resultType = 'STEP') => ({
  resultType, sourceEventId: query.sourceEventId, correlationId: query.correlationId,
  title: resultType === 'STEP' ? '写报告' : '',
  userGoal: resultType === 'STEP' ? query.userGoal : '',
  steps: resultType === 'STEP' ? ['打开文档并写下一句标题'] : [],
  question: resultType === 'CLARIFY' ? '你想先写哪一部分？' : '',
  errorCode: resultType === 'ERROR' ? 'OUT_OF_SCOPE' : ''
});
const sse = output => `data: ${JSON.stringify({ event: 'workflow_finished', data: {
  status: { code: 1, desc: 'succeeded' }, execution_id: 'offline-execution',
  outputs: { result: JSON.stringify(output) }
} })}\n\ndata: ${JSON.stringify({ event: 'end' })}\n\n`;

test('zero-network preflight pins exact console endpoint and never returns the key', () => {
  let reads = 0;
  const result = preflightAgentArtsApiKey({ keySource: () => { reads++; return syntheticKey; }, sessionId });
  assert.equal(reads, 1);
  assert.deepEqual(result, {
    method: 'POST',
    url: `${AGENTARTS_DEMO_RUNTIME.baseUrl}/runtimes/focusacnhordemov1/invocations?endpoint=Latest`,
    inputKey: 'inputs.query', sessionHeader: 'x-hw-agentarts-session-id',
    authorizationScheme: 'Bearer', retryCount: 0, keyPresent: true
  });
  assert.equal(JSON.stringify(result).includes(syntheticKey), false);
  assert.throws(() => preflightAgentArtsApiKey({ keySource: () => undefined, sessionId }),
    { code: 'AGENTARTS_API_KEY_UNAVAILABLE' });
  assert.throws(() => preflightAgentArtsApiKey({ keySource: () => syntheticKey,
    sessionId: 'bad session' }), { code: 'AGENTARTS_INVALID_CONFIG' });
  assert.throws(() => preflightAgentArtsApiKey({ keySource: () => {
    throw new Error(`internal-${syntheticKey}`);
  }, sessionId }), error => {
    assert.equal(error.code, 'AGENTARTS_API_KEY_UNAVAILABLE');
    assert.equal(String(error).includes(syntheticKey), false);
    return true;
  });
});

test('default key source reads only the server process environment without network access', () => {
  const previous = process.env[AGENTARTS_APIKEY_ENV];
  try {
    process.env[AGENTARTS_APIKEY_ENV] = syntheticKey;
    assert.equal(preflightAgentArtsApiKey({ sessionId }).keyPresent, true);
  } finally {
    if (previous === undefined) delete process.env[AGENTARTS_APIKEY_ENV];
    else process.env[AGENTARTS_APIKEY_ENV] = previous;
  }
});

test('Bearer workflow STEP reaches PlannerOutcome and FirstStepCard after confirmation', async () => {
  const h = harness();
  let calls = 0;
  h.deps.planner = createAgentArtsApiKeyTaskPlanner({
    makeLocalIdentity: localIdentity, keySource: () => syntheticKey,
    sessionIdFactory: () => sessionId,
    fetchImpl: async (url, options) => {
      calls++;
      assert.equal(url, `${AGENTARTS_DEMO_RUNTIME.baseUrl}/runtimes/focusacnhordemov1/invocations?endpoint=Latest`);
      assert.equal(options.method, 'POST');
      assert.equal(options.redirect, 'error');
      assert.equal(options.headers.Authorization, `Bearer ${syntheticKey}`);
      assert.equal(options.headers['x-hw-agentarts-session-id'], sessionId);
      assert.equal(options.headers['Content-Type'], 'application/json');
      assert.equal(options.headers['X-Sdk-Content-Sha256'], undefined);
      const body = JSON.parse(options.body);
      assert.deepEqual(Object.keys(body), ['inputs']);
      assert.deepEqual(Object.keys(body.inputs), ['query']);
      const query = JSON.parse(body.inputs.query);
      assert.equal(query.schemaVersion, '2.1.0');
      assert.equal(query.channel, 'USER_REQUEST');
      return { ok: true, text: async () => sse(draft(query)) };
    }
  });
  const proposal = await h.workflow.dispatch(event());
  assert.equal(proposal.status, 'AWAITING_CONFIRMATION');
  assert.equal(proposal.plan.plannerProvider, 'agentarts-apikey-runtime');
  assert.equal((await h.store.read()).tasks.length, 0);
  const accepted = await h.workflow.confirm({ eventId: 'confirm-offline', actor: 'user',
    choice: 'accept', planId: proposal.plan.planId,
    planRevision: proposal.plan.planRevision, timestamp: new Date(NOW).toISOString() });
  assert.equal(accepted.card.action, '打开文档并写下一句标题');
  assert.equal(calls, 1);
});

test('E3 responseContent replay reaches confirmation and FirstStepCard without network', async () => {
  const h = harness(); let calls = 0;
  h.deps.planner = createAgentArtsApiKeyTaskPlanner({
    makeLocalIdentity: localIdentity, keySource: () => syntheticKey,
    sessionIdFactory: () => sessionId,
    fetchImpl: async () => { calls++; return { ok: true, text: async () => e3PostmanShapeSse() }; }
  });
  const source = event('create_task', { eventId: 'postman_direct_20261124_001',
    correlationId: 'postman_direct_20261124_001',
    payload: { title: '写一份两段的测试报告', text: '写一份两段的测试报告' } });
  const proposal = await h.workflow.dispatch(source);
  assert.equal(proposal.status, 'AWAITING_CONFIRMATION');
  assert.equal((await h.store.read()).tasks.length, 0);
  const accepted = await h.workflow.confirm({ eventId: 'e3-replay-accept', actor: 'user',
    choice: 'accept', planId: proposal.plan.planId,
    planRevision: proposal.plan.planRevision, timestamp: new Date(NOW).toISOString() });
  assert.equal(accepted.status, 'DELIVERED');
  assert.equal(accepted.card.action, '列出两段报告的要点');
  assert.equal(calls, 1);
});

test('E3 replay rejection and revoked consent create no Task or Action', async () => {
  const makeHarness = () => {
    const h = harness(); let calls = 0;
    h.deps.planner = createAgentArtsApiKeyTaskPlanner({
      makeLocalIdentity: localIdentity, keySource: () => syntheticKey,
      sessionIdFactory: () => sessionId,
      fetchImpl: async () => { calls++; return { ok: true, text: async () => e3PostmanShapeSse() }; }
    });
    return { h, get calls() { return calls; } };
  };
  const source = event('create_task', { eventId: 'postman_direct_20261124_001',
    correlationId: 'postman_direct_20261124_001',
    payload: { title: '写一份两段的测试报告', text: '写一份两段的测试报告' } });
  const rejected = makeHarness();
  const proposal = await rejected.h.workflow.dispatch(source);
  const declined = await rejected.h.workflow.confirm({ eventId: 'e3-replay-reject', actor: 'user',
    choice: 'reject', planId: proposal.plan.planId,
    planRevision: proposal.plan.planRevision, timestamp: new Date(NOW).toISOString() });
  assert.equal(declined.status, 'DECLINED');
  assert.equal((await rejected.h.store.read()).tasks.length, 0);
  assert.equal(rejected.h.device.calls, 0);
  assert.equal(rejected.calls, 1);

  const revoked = makeHarness(); revoked.h.auth.granted = false;
  assert.equal((await revoked.h.workflow.dispatch(source)).status, 'BLOCKED');
  assert.equal(revoked.calls, 0);
  assert.equal((await revoked.h.store.read()).tasks.length, 0);
  assert.equal(revoked.h.device.calls, 0);
});

test('missing key and invalid session fail before transport; HTTP failure never retries or leaks key', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return { ok: false, status: 401 }; };
  const source = event();
  const missing = createAgentArtsApiKeyTaskPlanner({ makeLocalIdentity: localIdentity,
    keySource: () => undefined, fetchImpl, sessionIdFactory: () => sessionId });
  await assert.rejects(missing.plan({ event: source }), { code: 'AGENTARTS_API_KEY_UNAVAILABLE' });
  const invalid = createAgentArtsApiKeyTaskPlanner({ makeLocalIdentity: localIdentity,
    keySource: () => syntheticKey, fetchImpl, sessionIdFactory: () => 'bad session' });
  await assert.rejects(invalid.plan({ event: source }), { code: 'AGENTARTS_INVALID_CONFIG' });
  assert.equal(calls, 0);
  const failing = createAgentArtsApiKeyTaskPlanner({ makeLocalIdentity: localIdentity,
    keySource: () => syntheticKey, fetchImpl, sessionIdFactory: () => sessionId });
  await assert.rejects(failing.plan({ event: source }), error => {
    assert.equal(error.code, 'AGENTARTS_HTTP_ERROR');
    assert.equal(String(error).includes(syntheticKey), false);
    return true;
  });
  assert.equal(calls, 1);
});

test('CLARIFY and ERROR remain PlannerOutcome 2.1.0 without a card', async () => {
  for (const resultType of ['CLARIFY', 'ERROR']) {
    const planner = createAgentArtsApiKeyTaskPlanner({ makeLocalIdentity: localIdentity,
      keySource: () => syntheticKey, sessionIdFactory: () => sessionId,
      fetchImpl: async (_, options) => ({ ok: true, text: async () =>
        sse(draft(JSON.parse(JSON.parse(options.body).inputs.query), resultType)) }) });
    const outcome = await planner.plan({ event: event() });
    assert.equal(outcome.schemaVersion, '2.1.0');
    assert.equal(outcome.resultType, resultType);
    assert.equal('plan' in outcome, false);
  }
});
