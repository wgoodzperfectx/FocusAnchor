import test from 'node:test';
import assert from 'node:assert/strict';
import { event, harness } from './workflow-v2.1-fixtures.mjs';

function outcome(h, input, resultType, extra = {}) {
  return { schemaVersion: '2.1.0', resultType, sourceEventId: input.event.eventId,
    correlationId: input.event.correlationId, providerId: h.planner.info.id,
    providerVersion: h.planner.info.version, ...extra };
}

test('versioned STEP outcome preserves confirmation and never writes a task early', async () => {
  const h = harness(); const base = h.planner.plan.bind(h.planner);
  h.planner.plan = async input => outcome(h, input, 'STEP', { plan: await base(input) });
  const r = await h.workflow.dispatch(event());
  assert.equal(r.status, 'AWAITING_CONFIRMATION');
  assert.equal((await h.store.read()).tasks.length, 0);
  assert.equal((await h.store.read()).drafts.length, 1);
});

test('CLARIFY yields one question without a draft, action, or device send', async () => {
  const h = harness(); h.planner.plan = async input => outcome(h, input, 'CLARIFY', { question: '需要先完成哪一部分？' });
  const r = await h.workflow.dispatch(event());
  assert.equal(r.status, 'AWAITING_CLARIFICATION');
  assert.equal(r.message, '需要先完成哪一部分？');
  const data = await h.store.read();
  assert.equal(data.drafts.length, 0); assert.equal(data.tasks.length, 0); assert.equal(h.device.calls, 0);
});

test('ERROR and malformed outcomes fail safely with traceable codes', async () => {
  const h = harness(); h.planner.plan = async input => outcome(h, input, 'ERROR', { errorCode: 'UPSTREAM_UNAVAILABLE' });
  const r = await h.workflow.dispatch(event());
  assert.equal(r.status, 'FAILED_SAFE'); assert.equal(r.reason, 'PLANNER_ERROR');
  assert.equal((await h.store.read()).tasks.length, 0);
  const h2 = harness(); h2.planner.plan = async input => outcome(h2, input, 'CLARIFY', { question: '哪一步？', plan: {} });
  const bad = await h2.workflow.dispatch(event());
  assert.equal(bad.reason, 'INVALID_PLAN'); assert.equal((await h2.store.read()).drafts.length, 0);
});

test('outcome correlation and provider provenance must match the request', async () => {
  for (const field of ['sourceEventId', 'correlationId', 'providerId', 'providerVersion']) {
    const h = harness(); h.planner.plan = async input => outcome(h, input, 'CLARIFY', { question: '哪一步？', [field]: 'spoofed' });
    assert.equal((await h.workflow.dispatch(event())).reason, 'INVALID_PLAN', field);
  }
});
