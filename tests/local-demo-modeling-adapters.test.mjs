import test from 'node:test';
import assert from 'node:assert/strict';
import { ReplayContextEstimator, ReplayAbstainPolicy, replayHealth } from '../scripts/local-demo-modeling-adapters.mjs';
import { validateContextFeatures, validateInterventionDecision } from '../entry/src/main/ets/services/WorkflowV21Validation.ts';

const baseUrl = 'http://127.0.0.1:8765/';
const timestamp = Date.parse('2026-10-28T02:00:00.000Z');
const event = { eventId: 'e1', occurredAt: new Date(timestamp).toISOString() };
const response = data => async () => ({ ok: true, text: async () => JSON.stringify(data),
  json: async () => data });

test('replay M1 keeps uncalibrated physiology absent and preserves traceable task candidate', async () => {
  const estimator = new ReplayContextEstimator({ baseUrl, m1Fixture: {}, candidateTaskId: 'task-1',
    fetchImpl: response({ schema_version: '0.1-replay', source: 'replay',
      timestamp_ms: timestamp, executable: false, physio_state: 'unknown',
      calibration_status: 'uncalibrated', reason_codes: ['REPLAY_UNCALIBRATED'], model_version: 'm1-test' }) });
  const context = await estimator.estimate(event);
  assert.equal(validateContextFeatures(context), true);
  assert.equal(context.optionalPhysiologicalFeatures, undefined);
  assert.ok(context.missingFields.includes('optionalPhysiologicalFeatures'));
  assert.deepEqual(context.taskContext.candidateEvidenceIds, ['task:task-1']);
});

test('replay M2 can only map non-executable abstain, never a proactive suggestion', async () => {
  const context = { schemaVersion: '2.1.0', contextId: 'c1', timestamp: new Date(timestamp).toISOString(),
    taskContext: { candidateEvidenceIds: [] }, temporalContext: { localTime: new Date(timestamp).toISOString(), quietHours: false },
    dataQuality: 'partial', evidenceSources: [],
    missingFields: ['optionalLocationContext','optionalBehaviorFeatures','optionalPhysiologicalFeatures'] };
  const native = { schema_version: '0.1-replay', source: 'replay', timestamp_ms: timestamp,
    executable: false, gated: false, requires_consent: true,
    action: 'abstain', reason_codes: ['NEED_UNOBSERVED'], policy_version: 'm2-test' };
  const policy = new ReplayAbstainPolicy({ baseUrl, m2Fixture: {}, fetchImpl: response(native) });
  const decision = await policy.decide(context);
  assert.equal(validateInterventionDecision(decision, context), true);
  assert.equal(decision.decision, 'ABSTAIN');
  const unsafe = new ReplayAbstainPolicy({ baseUrl, m2Fixture: {}, fetchImpl: response({ ...native, action: 'suggest' }) });
  await assert.rejects(unsafe.decide(context), /REPLAY_INVALID_M2/);
});

test('replay adapter rejects non-local endpoint and unhealthy service', async () => {
  await assert.rejects(replayHealth('https://example.com/', response({})), /REPLAY_INVALID_ENDPOINT/);
  await assert.rejects(replayHealth(baseUrl, response({ status: 'replay_only', schema_version: '0.1-replay',
    m1_artifact_available: false, m2_artifact_available: true, agent_connected: false })), /REPLAY_UNAVAILABLE/);
});
