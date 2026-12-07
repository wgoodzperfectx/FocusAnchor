import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createFocusAnchorDemoServer } from '../scripts/focusanchor-demo-server.mjs';
import { createMockRuntime } from '../entry/src/main/ets/services/WorkflowV21Mocks.ts';
import { WorkflowV21 } from '../entry/src/main/ets/services/WorkflowV21Router.ts';

test('Channel U HTTP Planner keeps Action on phone Workflow until confirmation', async () => {
  const token = 'synthetic-pairing-token-123456';
  const backend = createFocusAnchorDemoServer({ token });
  backend.server.listen(0, '127.0.0.1'); await once(backend.server, 'listening');
  const post = async (body) => {
    const r = await fetch(`http://127.0.0.1:${backend.server.address().port}/v1/planner`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  try {
    const phone = createMockRuntime(Date.now());
    phone.deps.now = () => Date.now();
    phone.deps.timeoutMs = 2000;
    phone.device.mode = 'offline';
    phone.deps.planner = { info: { id: 'agentarts-e3-structure-replay', version: '2.1.0',
      kind: 'real', capability: 'available', prerequisites: [] },
      plan: async ({ event }) => { const r = await post({ mode: 'replay', event }); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.outcome; } };
    const workflow = new WorkflowV21(phone.deps);
    const now = Date.now();
    const event = { schemaVersion: '2.1.0', eventId: 'channel-u-http-1', correlationId: 'channel-u-http-1',
      channel: 'USER', type: 'create_task', source: 'phone', occurredAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 60000).toISOString(), payload: { title: '报告', text: '写两段报告' },
      consent: { scopeIds: ['focus_support'], grantIds: ['grant-1'], checkedAt: new Date(now).toISOString(), version: 1 },
      provenance: { adapterId: 'phone-local-v21', adapterVersion: '2.1.0' } };
    const result = await workflow.dispatch(event);
    assert.equal(result.status, 'AWAITING_CONFIRMATION', JSON.stringify(result));
    assert.equal((await phone.store.read()).tasks.length, 0);
    const accepted = await workflow.confirm({ eventId: 'accept-http-1', planId: result.plan.planId,
      planRevision: 1, actor: 'user', choice: 'accept', timestamp: new Date().toISOString() });
    assert.equal(accepted.status, 'SYNC_RETRYABLE');
    assert.ok(accepted.card.actionId);
    assert.equal((await phone.store.read()).tasks.length, 1);
    assert.equal((await backend.snapshot()).tasks.length, 0);
    assert.equal((await post({ mode: 'live', event })).status, 403);
    assert.equal((await post({ mode: 'replay', event: { ...event, channel: 'CONTEXT' } })).status, 400);
    assert.equal((await post({ mode: 'replay', event: { ...event, expiresAt: new Date(0).toISOString() } })).status, 400);
  } finally { backend.server.closeAllConnections(); await new Promise(ok => backend.server.close(ok)); }
});
