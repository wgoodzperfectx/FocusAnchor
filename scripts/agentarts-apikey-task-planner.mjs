/** Server-only TaskPlannerProvider candidate. Never import into a HarmonyOS bundle. */
import { randomUUID } from 'node:crypto';
import { AgentArtsInvocationError } from './agentarts-runtime-client.mjs';
import { invokeAgentArtsPlannerOutcome } from './agentarts-planner-outcome-provider.mjs';

export const AGENTARTS_APIKEY_ENV = 'FOCUSANCHOR_AGENTARTS_API_KEY';
export const AGENTARTS_DEMO_RUNTIME = Object.freeze({
  baseUrl: 'https://defaultgw-g4zdcobwgv.cn-southwest-2.huaweicloud-agentarts.com',
  runtimeName: 'focusacnhordemov1',
  endpointName: 'Latest'
});

export const AGENTARTS_V222_RUNTIME = Object.freeze({ ...AGENTARTS_DEMO_RUNTIME, runtimeName: 'focusanchorv222demo' });
function selectRuntime(profile) {
  if (profile === 'legacy') return AGENTARTS_DEMO_RUNTIME;
  if (profile === 'v222') return AGENTARTS_V222_RUNTIME;
  throw new AgentArtsInvocationError('AGENTARTS_INVALID_CONFIG');
}
const providerId = 'agentarts-apikey-runtime';
const providerVersion = '2.1.0';
const keyFromEnvironment = () => process.env[AGENTARTS_APIKEY_ENV];
const validKey = value => typeof value === 'string' && value.length > 0 &&
  value.length <= 4096 && value.trim() === value && !/\s/.test(value);
const validSessionId = value => typeof value === 'string' &&
  /^[A-Za-z0-9_-]{1,64}$/.test(value);
function readKey(keySource) {
  let key;
  try { key = keySource(); }
  catch { throw new AgentArtsInvocationError('AGENTARTS_API_KEY_UNAVAILABLE'); }
  if (!validKey(key)) throw new AgentArtsInvocationError('AGENTARTS_API_KEY_UNAVAILABLE');
  return key;
}

/** No network access. Returns only non-secret configuration facts. */
export function preflightAgentArtsApiKey({ keySource = keyFromEnvironment,
  sessionId = randomUUID(), runtimeProfile = 'legacy' } = {}) {
  const runtime = selectRuntime(runtimeProfile);
  if (typeof keySource !== 'function' || !validSessionId(sessionId)) {
    throw new AgentArtsInvocationError('AGENTARTS_INVALID_CONFIG');
  }
  readKey(keySource);
  return Object.freeze({
    method: 'POST',
    url: `${runtime.baseUrl}/runtimes/${runtime.runtimeName}/invocations?endpoint=Latest`,
    inputKey: 'inputs.query', sessionHeader: 'x-hw-agentarts-session-id',
    authorizationScheme: 'Bearer', retryCount: 0, keyPresent: true
  });
}

/** Caller must pass the Workflow's local identity allocator; the model never mints App IDs. */
export function createAgentArtsApiKeyTaskPlanner({ makeLocalIdentity,
  keySource = keyFromEnvironment, fetchImpl = globalThis.fetch,
  sessionIdFactory = randomUUID, timeoutMs = 15000, onDiagnostic, onWorkflowResponse,
  runtimeProfile = 'legacy' } = {}) {
  const runtime = selectRuntime(runtimeProfile);
  if (typeof makeLocalIdentity !== 'function' || typeof keySource !== 'function' ||
      typeof fetchImpl !== 'function' || typeof sessionIdFactory !== 'function' ||
      (onDiagnostic !== undefined && typeof onDiagnostic !== 'function') ||
      !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000) {
    throw new AgentArtsInvocationError('AGENTARTS_INVALID_CONFIG');
  }
  return {
    info: { id: providerId, kind: 'real', version: providerVersion,
      capability: 'available', prerequisites: [] },
    async plan({ event, existing, previous, edit }) {
      if (!event || typeof event !== 'object' ||
          typeof event.eventId !== 'string' || typeof event.correlationId !== 'string' ||
          !['USER', 'CONTEXT'].includes(event.channel)) {
        throw new AgentArtsInvocationError('AGENTARTS_INVALID_CONFIG');
      }
      const userGoal = event.payload?.text ?? event.payload?.title ?? existing?.content;
      const approvedQuery = JSON.stringify({
        schemaVersion: '2.1.0',
        channel: event.channel === 'USER' ? 'USER_REQUEST' : 'AUTHORIZED_CONTEXT_EVENT',
        sourceEventId: event.eventId, correlationId: event.correlationId, userGoal,
        ...(existing ? { existingStepSummary: existing.focusStep?.text } : {}),
        ...(edit ? { edit } : {})
      });
      const sessionId = sessionIdFactory();
      if (!validSessionId(sessionId)) throw new AgentArtsInvocationError('AGENTARTS_INVALID_CONFIG');
      const key = readKey(keySource);
      const response = await invokeAgentArtsPlannerOutcome({
        ...runtime,
        authorization: `Bearer ${key}`,
        requestId: randomUUID(), sessionId, approvedQuery,
        sourceEventId: event.eventId, correlationId: event.correlationId,
        makeLocalIdentity: draft => makeLocalIdentity(draft, { event, existing, previous,
          providerId, providerVersion }),
        fetchImpl, timeoutMs, onDiagnostic, onWorkflowResponse
      });
      return response.outcome;
    }
  };
}
