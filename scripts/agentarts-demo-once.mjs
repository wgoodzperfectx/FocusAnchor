/** One synthetic, explicitly invoked Runtime call through the existing Workflow. */
import { randomUUID } from 'node:crypto';
import { createMockRuntime } from '../entry/src/main/ets/services/WorkflowV21Mocks.ts';
import { WorkflowV21 } from '../entry/src/main/ets/services/WorkflowV21Router.ts';
import { createAgentArtsApiKeyTaskPlanner, preflightAgentArtsApiKey } from './agentarts-apikey-task-planner.mjs';
import { makeDemoLocalIdentity } from './agentarts-demo-identity.mjs';
import { e3PostmanShapeSse } from '../tests/fixtures/agentarts-e3-postman-shape.mjs';

const id = randomUUID().replaceAll('-', '');
const now = Date.now();
const stamp = new Date(now).toISOString();
const event = {
  schemaVersion: '2.1.0', eventId: `demo_${id}`, correlationId: `demo_${id}`,
  channel: 'USER', type: 'create_task', source: 'phone',
  occurredAt: stamp, expiresAt: new Date(now + 60000).toISOString(),
  payload: { title: '测试报告', text: '写一份两段的测试报告' },
  consent: { scopeIds: ['focus_support'], grantIds: ['grant-1'], checkedAt: stamp, version: 1 },
  provenance: { adapterId: 'phone-ui', adapterVersion: '2.1.0' }
};
const localIdentity = makeDemoLocalIdentity(id);
const diagnosticEvents = new Set(['fetch_started', 'http_headers', 'first_byte',
  'sse_event', 'body_complete', 'terminal_validated', 'timeout']);
const diagnosticPhases = new Set(['before_headers', 'response_body', 'sse_parse']);
const diagnosticSseEvents = new Set(['workflow_started', 'node_started',
  'node_finished', 'workflow_finished', 'end', 'error', 'exception', 'node_wait', 'other']);

function writeSafeDiagnostic(item) {
  if (!diagnosticEvents.has(item?.event)) return;
  const safe = { event: item.event };
  if (typeof item.requestId === 'string' && /^[0-9a-f-]{36}$/.test(item.requestId)) {
    safe.requestId = item.requestId;
  }
  if (Number.isInteger(item.elapsedMs) && item.elapsedMs >= 0 && item.elapsedMs <= 150000) {
    safe.elapsedMs = item.elapsedMs;
  }
  if (Number.isInteger(item.httpStatus) && item.httpStatus >= 100 && item.httpStatus <= 599) {
    safe.httpStatus = item.httpStatus;
  }
  if (diagnosticPhases.has(item.phase)) safe.phase = item.phase;
  if (typeof item.firstByte === 'boolean') safe.firstByte = item.firstByte;
  if (typeof item.streaming === 'boolean') safe.streaming = item.streaming;
  if (diagnosticSseEvents.has(item.sseEvent)) safe.sseEvent = item.sseEvent;
  process.stderr.write(`AgentArts trace: ${JSON.stringify(safe)}\n`);
}

async function main() {
  const replay = process.argv.includes('--replay-e3');
  if (replay && (process.argv.includes('--invoke-once') || process.argv.includes('--preflight'))) {
    throw new Error('CONFLICTING_DEMO_MODES');
  }
  const readiness = replay ? undefined : preflightAgentArtsApiKey();
  if (process.argv.includes('--preflight')) {
    process.stdout.write(JSON.stringify(readiness) + '\n');
    return;
  }
  if (!replay && !process.argv.includes('--invoke-once')) throw new Error('EXPLICIT_INVOKE_FLAG_REQUIRED');
  const runtime = createMockRuntime(now);
  runtime.deps.now = () => Date.now();
  runtime.deps.timeoutMs = 20000;
  const planner = createAgentArtsApiKeyTaskPlanner({ makeLocalIdentity: localIdentity,
    onDiagnostic: writeSafeDiagnostic,
    ...(replay ? { keySource: () => 'synthetic-offline-key',
      fetchImpl: async (_url, options) => {
        const query = JSON.parse(JSON.parse(options.body).inputs.query);
        return { ok: true, status: 200, text: async () => e3PostmanShapeSse({ draft: {
          sourceEventId: query.sourceEventId, correlationId: query.correlationId,
          userGoal: query.userGoal
        } }) };
      } } : {}) });
  let plannerOutcomeType = 'NONE';
  runtime.deps.planner = {
    info: planner.info,
    async plan(input) {
      try {
        const outcome = await planner.plan(input);
        plannerOutcomeType = outcome.resultType;
        return outcome;
      }
      catch (error) {
        const rawCode = error?.code ?? error?.message;
        const safeCodes = new Set(['AGENTARTS_INVALID_CONFIG', 'AGENTARTS_API_KEY_UNAVAILABLE',
          'AGENTARTS_HTTP_ERROR', 'AGENTARTS_NETWORK_ERROR', 'AGENTARTS_TIMEOUT',
          'AGENTARTS_INVALID_RESPONSE', 'AGENTARTS_RESPONSE_TOO_LARGE',
          'AGENTARTS_INVALID_STREAM', 'AGENTARTS_REMOTE_ERROR', 'AGENTARTS_NOT_COMPLETED',
          'AGENTARTS_INVALID_OUTPUT', 'AGENTARTS_DRAFT_INVALID_INPUT',
          'AGENTARTS_DRAFT_INVALID_JSON', 'AGENTARTS_DRAFT_INVALID_SCHEMA',
          'AGENTARTS_DRAFT_INVALID_PLAN']);
        process.stderr.write(`Planner diagnostic: ${safeCodes.has(rawCode) ? rawCode : 'SAFE_FAILURE'}\n`);
        throw error;
      }
    }
  };
  const workflow = new WorkflowV21(runtime.deps);
  const proposal = await workflow.dispatch(event);
  const output = { transport: replay ? 'E3_STRUCTURE_REPLAY' : 'REAL_AGENTARTS_CANDIDATE',
    device: 'MOCK', proposal: proposal.status,
    reason: proposal.reason, plannerOutcomeType,
    resultType: proposal.plan ? 'STEP' : proposal.status, provider: runtime.deps.planner.info.id };
  if (proposal.plan) {
    const accepted = await workflow.confirm({ eventId: `confirm_${id}`, actor: 'user', choice: 'accept',
      planId: proposal.plan.planId, planRevision: proposal.plan.planRevision, timestamp: new Date().toISOString() });
    output.confirmation = accepted.status;
    output.firstStepCard = accepted.card ? { action: accepted.card.action, taskId: accepted.card.taskId } : null;
  }
  process.stdout.write(JSON.stringify(output) + '\n');
}

main().catch(error => {
  const safeCodes = new Set(['AGENTARTS_INVALID_CONFIG', 'AGENTARTS_API_KEY_UNAVAILABLE']);
  process.stderr.write(`AgentArts demo stopped: ${safeCodes.has(error?.code) ? error.code : 'SAFE_FAILURE'}\n`);
  process.exitCode = 1;
});
