import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createFocusAnchorDemoServer } from '../scripts/focusanchor-demo-server.mjs';
import { e3PostmanShapeSse } from './fixtures/agentarts-e3-postman-shape.mjs';
import { safeRuntimeDiagnostic } from '../scripts/channel-u-diagnostics.mjs';

test('Live HTTP Planner accepts a response after 26 seconds, consumes budget once, never writes Task', async () => {
  let calls = 0;
  const app = createFocusAnchorDemoServer({ token: 'synthetic-local-pairing-token-1234',
    allowLiveOnce: true, liveKeySource: () => 'offline-test-key', fetchImpl: async (_url, options) => {
      calls++;
      await new Promise(ok => setTimeout(ok, 26100));
      const query = JSON.parse(JSON.parse(options.body).inputs.query);
      return { ok: true, status: 200, text: async () => e3PostmanShapeSse({ draft: {
        sourceEventId: query.sourceEventId, correlationId: query.correlationId, userGoal: query.userGoal } }) };
    } });
  app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening');
  const now = Date.now();
  const event = { schemaVersion: '2.1.0', eventId: 'live-prep-1', correlationId: 'live-prep-1',
    channel: 'USER', source: 'phone', type: 'create_task',
    occurredAt: new Date(now).toISOString(), expiresAt: new Date(now + 120000).toISOString(),
    payload: { title: '合成报告', text: '写两段测试报告' },
    consent: { version: 1, scopeIds: ['focus_support'] }, provenance: { adapterId: 'phone-local-v21' } };
  const post = () => fetch(`http://127.0.0.1:${app.server.address().port}/v1/planner`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${app.token}` },
    body: JSON.stringify({ mode: 'live', event }) });
  try {
    const response = await post(); assert.equal(response.status, 200);
    assert.equal((await response.json()).outcome.resultType, 'STEP');
    assert.equal((await post()).status, 403); assert.equal(calls, 1);
    assert.equal((await app.snapshot()).tasks.length, 0);
  } finally { app.server.closeAllConnections(); await new Promise(ok => app.server.close(ok)); }
});

test('diagnostic allowlist excludes keys, request content and arbitrary event fields', () => {
  const item = safeRuntimeDiagnostic({ event: 'http_headers', httpStatus: 200, elapsedMs: 26000,
    Authorization: 'secret', body: 'private goal', response: 'secret', requestId: 'secret' });
  assert.deepEqual(item, { event: 'http_headers', httpStatus: 200, elapsedMs: 26000 });
  assert.equal(safeRuntimeDiagnostic({ event: 'secret' }), undefined);
});
