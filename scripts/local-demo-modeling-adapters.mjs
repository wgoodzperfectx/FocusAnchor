/** Local, replay-only bridge. Research outputs cannot authorize a notification. */
const version = '0.1-replay';
const paths = new Set(['/v1/m1/estimate', '/v1/m2/decision-candidate']);

async function postReplay(baseUrl, path, request, fetchImpl = globalThis.fetch) {
  const base = new URL(baseUrl);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname) ||
      base.protocol !== 'http:' || base.pathname !== '/' || base.search || base.hash || !paths.has(path)) {
    throw new Error('REPLAY_INVALID_ENDPOINT');
  }
  const response = await fetchImpl(new URL(path, base), {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request), signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error('REPLAY_HTTP_ERROR');
  const body = await response.text();
  if (body.length > 8192) throw new Error('REPLAY_RESPONSE_TOO_LARGE');
  const data = JSON.parse(body);
  if (!data || data.schema_version !== version || data.source !== 'replay' ||
      data.timestamp_ms !== request.timestamp_ms || data.executable !== false) {
    throw new Error('REPLAY_INVALID_RESPONSE');
  }
  return data;
}

export async function replayHealth(baseUrl, fetchImpl = globalThis.fetch) {
  const base = new URL(baseUrl);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname) ||
      base.protocol !== 'http:' || base.pathname !== '/') throw new Error('REPLAY_INVALID_ENDPOINT');
  const response = await fetchImpl(new URL('/v1/health', base));
  if (!response.ok) throw new Error('REPLAY_UNAVAILABLE');
  const data = await response.json();
  if (data.status !== 'replay_only' || data.schema_version !== version ||
      data.m1_artifact_available !== true || data.m2_artifact_available !== true ||
      data.agent_connected !== false) throw new Error('REPLAY_UNAVAILABLE');
  return data;
}

export class ReplayContextEstimator {
  info = { id: 'm1-replay-http', kind: 'real', version, capability: 'available', prerequisites: [] };
  calls = 0;
  lastNative;
  constructor({ baseUrl, m1Fixture, candidateTaskId, fetchImpl }) {
    this.baseUrl = baseUrl; this.fixture = m1Fixture; this.candidateTaskId = candidateTaskId;
    this.fetchImpl = fetchImpl;
  }
  async estimate(event) {
    this.calls++;
    const timestamp_ms = Date.parse(event.occurredAt);
    const native = await postReplay(this.baseUrl, '/v1/m1/estimate',
      { ...this.fixture, timestamp_ms }, this.fetchImpl);
    if (native.physio_state !== 'unknown' || native.calibration_status !== 'uncalibrated' ||
        !Array.isArray(native.reason_codes) || typeof native.model_version !== 'string') {
      throw new Error('REPLAY_INVALID_M1');
    }
    this.lastNative = { modelVersion: native.model_version, state: native.physio_state,
      calibration: native.calibration_status, executable: native.executable };
    const evidence = this.candidateTaskId ? [`task:${this.candidateTaskId}`] : [];
    return { schemaVersion: '2.1.0', contextId: `context_${event.eventId}`,
      timestamp: new Date(timestamp_ms).toISOString(),
      taskContext: { candidateTaskId: this.candidateTaskId,
        candidateSource: this.candidateTaskId ? 'existing_task' : undefined,
        candidateEvidenceIds: evidence },
      temporalContext: { localTime: new Date(timestamp_ms).toISOString(), quietHours: false },
      dataQuality: 'partial', evidenceSources: evidence,
      missingFields: ['optionalLocationContext', 'optionalBehaviorFeatures', 'optionalPhysiologicalFeatures'] };
  }
}

export class ReplayAbstainPolicy {
  info = { id: 'm2-replay-http', kind: 'real', version, capability: 'available', prerequisites: [] };
  calls = 0;
  lastNative;
  constructor({ baseUrl, m2Fixture, fetchImpl }) {
    this.baseUrl = baseUrl; this.fixture = m2Fixture; this.fetchImpl = fetchImpl;
  }
  async decide(context) {
    this.calls++;
    const timestamp_ms = Date.parse(context.timestamp);
    const native = await postReplay(this.baseUrl, '/v1/m2/decision-candidate', {
      ...this.fixture, timestamp_ms,
      task_context: { task_status: context.taskContext.candidateTaskId ? 'active' : 'none',
        user_requested_help: false }
    }, this.fetchImpl);
    if (native.action !== 'abstain' || native.gated !== false || native.requires_consent !== true ||
        !Array.isArray(native.reason_codes) || !native.reason_codes.length ||
        typeof native.policy_version !== 'string') throw new Error('REPLAY_INVALID_M2');
    this.lastNative = { action: native.action, executable: native.executable,
      reasonCodes: native.reason_codes, policyVersion: native.policy_version };
    return { schemaVersion: '2.1.0', decisionId: `decision_${context.contextId}`,
      contextId: context.contextId, decision: 'ABSTAIN',
      policyVersion: `replay:${native.policy_version}`,
      reasonCodes: ['REPLAY_NON_EXECUTABLE', ...native.reason_codes],
      evidenceReferences: [], suggestedActionType: 'none' };
  }
}
