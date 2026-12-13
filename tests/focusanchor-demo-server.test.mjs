import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createFocusAnchorDemoServer } from '../scripts/focusanchor-demo-server.mjs';
import { e3PostmanShapeSse } from './fixtures/agentarts-e3-postman-shape.mjs';

const token = 'synthetic-local-pairing-token-123456';
async function withServer(run, options = {}) {
  const app = createFocusAnchorDemoServer({ token, ...options });
  app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening');
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const post = async (path, body, bearer = token) => {
    const response = await fetch(`${base}${path}`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
      body: JSON.stringify(body) });
    return { http: response.status, body: await response.json() };
  };
  try { await run({ app, base, post }); }
  finally { app.server.closeAllConnections(); await new Promise(ok => app.server.close(ok)); }
}

test('HTTP Replay crosses backend Workflow and creates Action only after confirmation', async () => {
  await withServer(async ({ app, base, post }) => {
    const health = await (await fetch(`${base}/health`)).json();
    assert.deepEqual(health.modes, ['mock', 'replay']);
    assert.equal((await post('/v1/consent', { granted: true, version: 1 })).body.status, 'CONSENT_GRANTED');
    const proposal = await post('/v1/proposals', { mode: 'replay', requestId: 'http-replay-001',
      title: '测试报告', text: '写一份两段的测试报告', consentVersion: 1 });
    assert.equal(proposal.http, 200);
    assert.equal(proposal.body.status, 'AWAITING_CONFIRMATION');
    assert.equal(proposal.body.plan.plannerProvider, 'agentarts-apikey-runtime');
    assert.equal((await app.snapshot()).tasks.length, 0);
    const confirm = await post('/v1/confirmations', { planId: proposal.body.plan.planId,
      planRevision: proposal.body.plan.planRevision, choice: 'accept', consentVersion: 1 });
    assert.equal(confirm.http, 200);
    assert.equal(confirm.body.status, 'SYNC_RETRYABLE');
    assert.equal(confirm.body.device, 'MOCK_OFFLINE');
    assert.equal(confirm.body.card.action, '列出两段报告的要点');
    assert.equal((await app.snapshot()).tasks.length, 1);
  });
});

test('HTTP bridge rejects missing identity, rejection, revocation and unapproved Live', async () => {
  await withServer(async ({ app, post }) => {
    assert.equal((await post('/v1/consent', { granted: true, version: 1 }, 'wrong-token')).http, 401);
    assert.equal((await post('/v1/proposals', { mode: 'replay', requestId: 'blocked-001',
      title: '报告', text: '写报告', consentVersion: 1 })).http, 403);
    await post('/v1/consent', { granted: true, version: 1 });
    assert.equal((await post('/v1/proposals', { mode: 'live', requestId: 'live-blocked-001',
      title: '报告', text: '写报告', consentVersion: 1 })).body.code, 'LIVE_NOT_ENABLED');
    const proposal = (await post('/v1/proposals', { mode: 'replay', requestId: 'reject-001',
      title: '报告', text: '写报告', consentVersion: 1 })).body;
    const rejected = await post('/v1/confirmations', { planId: proposal.plan.planId,
      planRevision: 1, choice: 'reject', consentVersion: 1 });
    assert.equal(rejected.body.status, 'DECLINED');
    assert.equal((await app.snapshot()).tasks.length, 0);
    const pending = (await post('/v1/proposals', { mode: 'replay', requestId: 'revoke-001',
      title: '报告', text: '写报告', consentVersion: 1 })).body;
    await post('/v1/consent', { granted: false, version: 2 });
    const after = await post('/v1/confirmations', { planId: pending.plan.planId,
      planRevision: 1, choice: 'accept', consentVersion: 1 });
    assert.equal(after.http, 403);
    assert.equal((await app.snapshot()).tasks.length, 0);
  });
});

test('HTTP Mock remains available and malformed requests never create state', async () => {
  await withServer(async ({ app, post }) => {
    await post('/v1/consent', { granted: true, version: 1 });
    const invalid = await post('/v1/proposals', { mode: 'replay', requestId: 'x',
      title: '报告', text: '写报告', consentVersion: 1, extra: 'forged' });
    assert.equal(invalid.http, 400);
    const mock = await post('/v1/proposals', { mode: 'mock', requestId: 'mock-001',
      title: '报告', text: '写报告', consentVersion: 1 });
    assert.equal(mock.body.status, 'AWAITING_CONFIRMATION');
    assert.equal(mock.body.plan.plannerProvider, 'mock-task-planner');
    assert.equal((await app.snapshot()).tasks.length, 0);
  });
});

test('HTTP Replay CLARIFY, ERROR and malformed final output create no Action', async () => {
  for (const [kind, expected] of [['CLARIFY', 'AWAITING_CLARIFICATION'],
    ['ERROR', 'FAILED_SAFE'], ['MALFORMED', 'FAILED_SAFE']]) {
    await withServer(async ({ app, post }) => {
      await post('/v1/consent', { granted: true, version: 1 });
      const result = await post('/v1/proposals', { mode: 'replay', requestId: `branch-${kind}`,
        title: '报告', text: '写报告', consentVersion: 1 });
      assert.equal(result.body.status, expected);
      assert.equal((await app.snapshot()).tasks.length, 0);
      assert.equal(result.body.plan, undefined);
    }, { replayResponse: query => kind === 'MALFORMED' ? e3PostmanShapeSse({
      outputText: "{'resultType':'STEP'}" }) : e3PostmanShapeSse({ draft: {
      resultType: kind, sourceEventId: query.sourceEventId, correlationId: query.correlationId,
      title: '', userGoal: '', steps: [], question: kind === 'CLARIFY' ? '先写哪一段？' : '',
      errorCode: kind === 'ERROR' ? 'OUT_OF_SCOPE' : ''
    } }) });
  }
});

test('Live is opt-in, makes one injected transport call and never falls back to Mock', async () => {
  let calls = 0;
  await withServer(async ({ app, post }) => {
    await post('/v1/consent', { granted: true, version: 1 });
    const first = await post('/v1/proposals', { mode: 'live', requestId: 'live-synthetic-001',
      title: '报告', text: '写报告', consentVersion: 1 });
    assert.equal(first.body.status, 'AWAITING_CONFIRMATION');
    assert.equal(first.body.plan.plannerProvider, 'agentarts-apikey-runtime');
    assert.equal(calls, 1);
    const second = await post('/v1/proposals', { mode: 'live', requestId: 'live-synthetic-002',
      title: '报告', text: '写报告', consentVersion: 1 });
    assert.equal(second.body.code, 'LIVE_NOT_ENABLED');
    assert.equal(calls, 1);
    assert.equal((await app.snapshot()).tasks.length, 0);
  }, { allowLiveOnce: true, liveKeySource: () => 'synthetic-offline-key',
    fetchImpl: async (_url, options) => {
      calls++;
      const query = JSON.parse(JSON.parse(options.body).inputs.query);
      return { ok: true, status: 200, text: async () => e3PostmanShapeSse({ draft: {
        sourceEventId: query.sourceEventId, correlationId: query.correlationId,
        userGoal: query.userGoal, title: query.userGoal
      } }) };
    } });
});

test('Live budget allows an explicit number of calls and then blocks without retry', async () => {
  let calls = 0;
  await withServer(async ({ app, base, post }) => {
    const health = await (await fetch(`${base}/health`)).json();
    assert.equal(health.liveRemaining, 3);
    assert.ok(health.modes.includes('live'));
    await post('/v1/consent', { granted: true, version: 1 });
    for (let index = 1; index <= 3; index += 1) {
      const result = await post('/v1/proposals', { mode: 'live', requestId: `live-budget-00${index}`,
        title: '报告', text: '写报告', consentVersion: 1 });
      assert.equal(result.http, 200);
      assert.equal(result.body.status, 'AWAITING_CONFIRMATION');
      assert.equal(app.liveRemaining, 3 - index);
    }
    assert.equal(calls, 3);
    const fourth = await post('/v1/proposals', { mode: 'live', requestId: 'live-budget-004',
      title: '报告', text: '写报告', consentVersion: 1 });
    assert.equal(fourth.http, 403);
    assert.equal(fourth.body.code, 'LIVE_NOT_ENABLED');
    assert.equal(calls, 3);
    assert.equal((await app.snapshot()).tasks.length, 0);
  }, { liveBudget: 3, liveKeySource: () => 'synthetic-offline-key',
    fetchImpl: async (_url, options) => {
      calls++;
      const query = JSON.parse(JSON.parse(options.body).inputs.query);
      return { ok: true, status: 200, text: async () => e3PostmanShapeSse({ draft: {
        sourceEventId: query.sourceEventId, correlationId: query.correlationId,
        userGoal: query.userGoal, title: query.userGoal
      } }) };
    } });
});

test('Live budget rejects invalid or conflicting configuration', () => {
  assert.throws(() => createFocusAnchorDemoServer({ token, liveBudget: 11 }), /INVALID_LIVE_BUDGET/);
  assert.throws(() => createFocusAnchorDemoServer({ token, liveBudget: -1 }), /INVALID_LIVE_BUDGET/);
  assert.throws(() => createFocusAnchorDemoServer({ token, liveBudget: 2, allowLiveOnce: true }),
    /CONFLICTING_LIVE_BUDGET/);
});

test('HTTP proposal timeout fails safely without an Action or implicit retry', async () => {
  let calls = 0;
  await withServer(async ({ app, post }) => {
    await post('/v1/consent', { granted: true, version: 1 });
    const result = await post('/v1/proposals', { mode: 'live', requestId: 'live-timeout-001',
      title: '报告', text: '写报告', consentVersion: 1 });
    assert.equal(result.body.status, 'FAILED_SAFE');
    assert.equal(result.body.reason, 'PROVIDER_TIMEOUT');
    assert.equal(calls, 1);
    assert.equal(app.liveRemaining, 0);
    assert.equal((await app.snapshot()).tasks.length, 0);
  }, { allowLiveOnce: true, workflowTimeoutMs: 20,
    liveKeySource: () => 'synthetic-offline-key',
    fetchImpl: async () => { calls++; return new Promise(() => {}); } });
});
