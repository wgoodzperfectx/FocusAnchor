import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseAgentArtsPlannerDraft } from '../scripts/agentarts-planner-draft.mjs';
import { mapAgentArtsDraftToPlannerOutcome } from '../entry/src/main/ets/services/AgentArtsPlannerMapping.ts';
import { makeDemoLocalIdentity } from '../scripts/agentarts-demo-identity.mjs';
import { createMockRuntime } from '../entry/src/main/ets/services/WorkflowV21Mocks.ts';
import { WorkflowV21 } from '../entry/src/main/ets/services/WorkflowV21Router.ts';

// Exact terminal outputs of the approved synthetic Live call; no invented raw SSE envelope.
const capture = JSON.parse(readFileSync(new URL('../docs/local-demo/p0-v222-phone-live-capture-2026-12-07.jsonl', import.meta.url), 'utf8').trim());
const raw = JSON.parse(capture.outputs.responseContent);
const ids = { sourceEventId: raw.sourceEventId, correlationId: raw.correlationId };

test('V2.2.2 Runtime captured STEP passes strict parser and Workflow confirmation before Action', async () => {
  const draft = parseAgentArtsPlannerDraft(capture.outputs.responseContent, ids);
  assert.equal(draft.resultType, 'STEP'); assert.equal(draft.steps.length, 4);
  const now = Date.now();
  const event = { schemaVersion: '2.1.0', eventId: ids.sourceEventId, correlationId: ids.correlationId,
    channel: 'USER', source: 'phone', type: 'create_task',
    occurredAt: new Date(now).toISOString(), expiresAt: new Date(now + 60000).toISOString(),
    payload: { title: draft.title, text: draft.userGoal },
    consent: { version: 1, scopeIds: ['focus_support'], grantIds: ['grant-1'], checkedAt: new Date(now).toISOString() },
    provenance: { adapterId: 'phone-local-v21', adapterVersion: '2.1.0' } };
  const info = { id: 'agentarts-v222-runtime-capture-replay', version: '2.1.0', kind: 'mock', capability: 'available', prerequisites: [] };
  const local = makeDemoLocalIdentity('capture-regression')(draft, { event, providerId: info.id, providerVersion: info.version });
  const outcome = mapAgentArtsDraftToPlannerOutcome(draft, local);
  const phone = createMockRuntime(now); phone.deps.now = () => Date.now();
  phone.deps.planner = { info, plan: async () => outcome };
  phone.deps.estimator.estimate = async () => { throw new Error('Channel U must not call M1'); };
  phone.deps.policy.decide = async () => { throw new Error('Channel U must not call M2'); };
  phone.device.mode = 'offline';
  const workflow = new WorkflowV21(phone.deps);
  const proposal = await workflow.dispatch(event);
  assert.equal(proposal.status, 'AWAITING_CONFIRMATION');
  assert.equal((await phone.store.read()).tasks.length, 0);
  const accepted = await workflow.confirm({ eventId: 'capture-accept', planId: proposal.plan.planId,
    planRevision: 1, actor: 'user', choice: 'accept', timestamp: new Date().toISOString() });
  assert.equal(accepted.card.action, draft.steps[0]);
  assert.equal((await phone.store.read()).tasks.length, 1);
});

test('V2.2.2 capture with forged ID, unknown fields or changed step type is rejected', () => {
  for (const change of [{ sourceEventId: 'forged' }, { extra: true }, { steps: [{ text: raw.steps[0] }] }]) {
    assert.throws(() => parseAgentArtsPlannerDraft(JSON.stringify({ ...raw, ...change }), ids), /AGENTARTS_DRAFT_INVALID_SCHEMA/);
  }
});
