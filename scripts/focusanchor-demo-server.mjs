/** Paired, loopback-only Demo bridge. Workflow V2.1 owns all proposal/Action state. */
import { createServer } from 'node:http';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createMockRuntime } from '../entry/src/main/ets/services/WorkflowV21Mocks.ts';
import { WorkflowV21 } from '../entry/src/main/ets/services/WorkflowV21Router.ts';
import { createAgentArtsApiKeyTaskPlanner } from './agentarts-apikey-task-planner.mjs';
import { makeDemoLocalIdentity } from './agentarts-demo-identity.mjs';
import { e3PostmanShapeSse } from '../tests/fixtures/agentarts-e3-postman-shape.mjs';
import { safeRuntimeDiagnostic } from './channel-u-diagnostics.mjs';
import { appendFileSync } from 'node:fs';

const safeId = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value);
const exactKeys = (value, keys) => value !== null && typeof value === 'object' &&
  !Array.isArray(value) && Object.keys(value).sort().join('|') === keys.slice().sort().join('|');
const respond = (res, status, payload) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(payload));
};
const failure = (res, status, code) => respond(res, status, { status: 'FAILED_SAFE', code });
async function jsonBody(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') throw new Error('BAD_CONTENT_TYPE');
  let bytes = 0; const chunks = [];
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 16384) throw new Error('BODY_TOO_LARGE');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new Error('INVALID_JSON'); }
}
function paired(header, token) {
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return false;
  const supplied = Buffer.from(header.slice(7)); const expected = Buffer.from(token);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

/** The pairing token is independent of the AgentArts Runtime Key. No cloud call in Replay. */
export function createFocusAnchorDemoServer({ token = randomBytes(32).toString('hex'),
  liveBudget = 0, allowLiveOnce = false, liveKeySource, fetchImpl, replayResponse,
  workflowTimeoutMs = 95000, liveDiagnostic, liveCapture, runtimeProfile = 'legacy' } = {}) {
  if (typeof token !== 'string' || token.length < 24 || token.length > 128 || /\s/.test(token)) {
    throw new Error('INVALID_PAIRING_TOKEN');
  }
  // liveBudget is an explicit per-process ceiling. allowLiveOnce is the legacy 1-request alias.
  if (allowLiveOnce && liveBudget !== 0) throw new Error('CONFLICTING_LIVE_BUDGET');
  const resolvedLiveBudget = allowLiveOnce ? 1 : liveBudget;
  if (!Number.isInteger(resolvedLiveBudget) || resolvedLiveBudget < 0 || resolvedLiveBudget > 10) {
    throw new Error('INVALID_LIVE_BUDGET');
  }
  const runtime = createMockRuntime(Date.now());
  runtime.deps.now = () => Date.now();
  runtime.deps.timeoutMs = workflowTimeoutMs;
  runtime.device.mode = 'offline'; // A backend response is not a watch delivery receipt.
  const consent = { granted: false, version: 0 };
  runtime.deps.authorize = async event => ({
    allowed: consent.granted && event.consent.version === consent.version &&
      event.consent.grantIds.length === 1 && event.consent.grantIds[0] === `demo-grant-${consent.version}`,
    version: consent.version,
    validSource: event.source === 'phone' && event.provenance.adapterId === 'phone-demo-http-v21',
    quietHours: false, frequencyAllowed: true, allowAsk: false, sandboxAllowed: false,
    scopes: consent.granted ? ['focus_support'] : []
  });
  const workflow = new WorkflowV21(runtime.deps);
  let liveRemaining = resolvedLiveBudget;
  let queue = Promise.resolve();
  const serial = work => {
    const next = queue.then(work, work);
    queue = next.then(() => {}, () => {});
    return next;
  };
  const identity = (draft, context) => makeDemoLocalIdentity(context.event.eventId)(draft, context);
  const replayPlanner = createAgentArtsApiKeyTaskPlanner({
    makeLocalIdentity: identity, keySource: () => 'synthetic-offline-key',
    fetchImpl: async (_url, options) => {
      const query = JSON.parse(JSON.parse(options.body).inputs.query);
      return { ok: true, status: 200, text: async () => replayResponse ? replayResponse(query) :
        e3PostmanShapeSse({ draft: {
          sourceEventId: query.sourceEventId, correlationId: query.correlationId,
          userGoal: query.userGoal, title: query.userGoal.slice(0, 120)
        } }) };
    }
  });
  const livePlanner = createAgentArtsApiKeyTaskPlanner({
    runtimeProfile,
    makeLocalIdentity: identity,
    timeoutMs: 85000,
    ...(liveDiagnostic ? { onDiagnostic: liveDiagnostic } : {}),
    ...(liveCapture ? { onWorkflowResponse: liveCapture } : {}),
    ...(liveKeySource ? { keySource: liveKeySource } : {}),
    ...(fetchImpl ? { fetchImpl } : {})
  });
  const server = createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      respond(res, 200, { status: 'READY', schemaVersion: '2.1.0', liveRemaining,
        modes: ['mock', 'replay', ...(liveRemaining > 0 ? ['live'] : [])] });
      return;
    }
    if (req.method !== 'POST' || !['/v1/consent', '/v1/planner', '/v1/proposals', '/v1/confirmations'].includes(req.url)) {
      failure(res, 404, 'NOT_FOUND'); return;
    }
    if (!paired(req.headers.authorization, token)) { failure(res, 401, 'UNAUTHORIZED'); return; }
    let body;
    try { body = await jsonBody(req); }
    catch { failure(res, 400, 'INVALID_REQUEST'); return; }
    try {
      const result = await serial(async () => {
        // Planner-only bridge: phone Workflow remains the authoritative state owner.
        if (req.url === '/v1/planner') {
          const event = body?.event;
          if (!exactKeys(body, ['mode', 'event']) || !['replay', 'live'].includes(body.mode) ||
              !event || event.schemaVersion !== '2.1.0' || event.channel !== 'USER' ||
              event.source !== 'phone' || !safeId(event.eventId) || !safeId(event.correlationId) ||
              event.provenance?.adapterId !== 'phone-local-v21' ||
              !event.consent?.scopeIds?.includes('focus_support') ||
              !Number.isInteger(event.consent.version) || event.consent.version < 1 ||
              !Number.isFinite(Date.parse(event.expiresAt)) || Date.parse(event.expiresAt) <= Date.now() ||
              typeof event.payload?.text !== 'string' || !event.payload.text.trim() ||
              event.payload.text.length > 500) {
            return { http: 400, payload: { status: 'FAILED_SAFE', code: 'INVALID_PLANNER_REQUEST' } };
          }
          if (body.mode === 'live' && liveRemaining < 1) {
            return { http: 403, payload: { status: 'BLOCKED', code: 'LIVE_NOT_ENABLED' } };
          }
          if (body.mode === 'live') liveRemaining -= 1;
          const outcome = structuredClone(await (body.mode === 'live' ? livePlanner : replayPlanner).plan({ event }));
          if (body.mode === 'replay') {
            outcome.providerId = 'agentarts-e3-structure-replay';
            if (outcome.resultType === 'STEP') outcome.plan.plannerProvider = outcome.providerId;
          }
          return { http: 200, payload: { mode: body.mode, outcome } };
        }
        if (req.url === '/v1/consent') {
          if (!exactKeys(body, ['granted', 'version']) || typeof body.granted !== 'boolean' ||
              !Number.isInteger(body.version) || body.version < 1 || body.version > 2147483647 ||
              body.version < consent.version ||
              (body.granted !== consent.granted && body.version <= consent.version)) {
            return { http: 400, payload: { status: 'FAILED_SAFE', code: 'INVALID_CONSENT_VERSION' } };
          }
          consent.granted = body.granted; consent.version = body.version;
          return { http: 200, payload: { status: consent.granted ? 'CONSENT_GRANTED' : 'CONSENT_REVOKED',
            consentVersion: consent.version } };
        }
        if (req.url === '/v1/proposals') {
          if (!exactKeys(body, ['mode', 'title', 'text', 'requestId', 'consentVersion']) ||
              !['mock', 'replay', 'live'].includes(body.mode) || !safeId(body.requestId) ||
              typeof body.title !== 'string' || !body.title.trim() || body.title.length > 120 ||
              typeof body.text !== 'string' || !body.text.trim() || body.text.length > 500 ||
              !Number.isInteger(body.consentVersion)) {
            return { http: 400, payload: { status: 'FAILED_SAFE', code: 'INVALID_REQUEST' } };
          }
          if (!consent.granted || body.consentVersion !== consent.version) {
            return { http: 403, payload: { status: 'BLOCKED', code: 'CONSENT_REQUIRED_OR_REVOKED' } };
          }
          if (body.mode === 'live' && liveRemaining < 1) {
            return { http: 403, payload: { status: 'BLOCKED', code: 'LIVE_NOT_ENABLED' } };
          }
          if (body.mode === 'live') liveRemaining -= 1; // Consumed before transport; never retry.
          runtime.deps.planner = body.mode === 'mock' ? runtime.planner :
            body.mode === 'replay' ? replayPlanner : livePlanner;
          const now = Date.now();
          const event = { schemaVersion: '2.1.0', eventId: body.requestId,
            correlationId: body.requestId, channel: 'USER', type: 'create_task', source: 'phone',
            occurredAt: new Date(now).toISOString(), expiresAt: new Date(now + 600000).toISOString(),
            payload: { title: body.title.trim(), text: body.text.trim() },
            consent: { scopeIds: ['focus_support'], grantIds: [`demo-grant-${consent.version}`],
              checkedAt: new Date(now).toISOString(), version: consent.version },
            provenance: { adapterId: 'phone-demo-http-v21', adapterVersion: '2.1.0' } };
          const proposal = await workflow.dispatch(event);
          return { http: 200, payload: { mode: body.mode, status: proposal.status,
            reason: proposal.reason, plan: proposal.plan } };
        }
        if (!exactKeys(body, ['planId', 'planRevision', 'choice', 'consentVersion']) ||
            !safeId(body.planId) || !Number.isInteger(body.planRevision) || body.planRevision < 1 ||
            !['accept', 'reject'].includes(body.choice) || !Number.isInteger(body.consentVersion)) {
          return { http: 400, payload: { status: 'FAILED_SAFE', code: 'INVALID_REQUEST' } };
        }
        if (!consent.granted || body.consentVersion !== consent.version) {
          return { http: 403, payload: { status: 'BLOCKED', code: 'CONSENT_REQUIRED_OR_REVOKED' } };
        }
        const draft = (await runtime.store.read()).drafts.find(item =>
          item.plan.planId === body.planId && item.plan.planRevision === body.planRevision);
        if (!draft || draft.event.consent.version !== consent.version) {
          return { http: 409, payload: { status: 'FAILED_SAFE', code: 'DRAFT_UNAVAILABLE' } };
        }
        const confirmed = await workflow.confirm({ eventId: `confirm_${body.planId}_${body.planRevision}_${body.choice}`,
          planId: body.planId, planRevision: body.planRevision, actor: 'user',
          choice: body.choice, timestamp: new Date().toISOString() });
        return { http: 200, payload: { status: confirmed.status, reason: confirmed.reason,
          card: confirmed.card, device: 'MOCK_OFFLINE' } };
      });
      respond(res, result.http, result.payload);
    } catch (error) {
      const safeCodes = new Set(['AGENTARTS_TIMEOUT', 'AGENTARTS_HTTP_ERROR', 'AGENTARTS_NOT_COMPLETED',
        'AGENTARTS_INVALID_OUTPUT', 'AGENTARTS_DRAFT_INVALID_JSON', 'AGENTARTS_DRAFT_INVALID_SCHEMA']);
      const code = safeCodes.has(error?.code) ? error.code :
        safeCodes.has(error?.message) ? error.message : 'BACKEND_FAILED_SAFE';
      try { liveDiagnostic?.({ event: 'planner_failed', code }); } catch { /* Diagnostics do not change failure semantics. */ }
      failure(res, 502, code);
    }
  });
  server.requestTimeout = 120000;
  server.headersTimeout = 10000;
  return { server, token, get liveRemaining() { return liveRemaining; },
    snapshot: () => runtime.store.read() };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const allowLiveOnce = process.argv.includes('--allow-live-once');
  const budgetArg = process.argv.find(item => item.startsWith('--live-budget='));
  const budgetIndex = process.argv.indexOf('--live-budget');
  const rawBudget = budgetArg ? budgetArg.slice('--live-budget='.length)
    : budgetIndex >= 0 ? process.argv[budgetIndex + 1] : undefined;
  if (allowLiveOnce && rawBudget !== undefined) throw new Error('CONFLICTING_LIVE_BUDGET');
  const liveBudget = allowLiveOnce ? 1 : Number(rawBudget ?? 0);
  const port = Number(process.env.FOCUSANCHOR_DEMO_PORT ?? 8765);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('INVALID_PORT');
  const capturePath = process.env.FOCUSANCHOR_LIVE_CAPTURE_FILE;
  const app = createFocusAnchorDemoServer({ liveBudget,
    ...(process.env.FOCUSANCHOR_LOCAL_PAIRING_TOKEN ? { token: process.env.FOCUSANCHOR_LOCAL_PAIRING_TOKEN } : {}),
    runtimeProfile: process.env.FOCUSANCHOR_RUNTIME_PROFILE ?? 'legacy',
    ...(capturePath ? { liveCapture: response => appendFileSync(capturePath,
      JSON.stringify(response) + '\n', { encoding: 'utf8', mode: 0o600 }) } : {}),
    liveDiagnostic: item => {
    const safe = safeRuntimeDiagnostic(item);
    if (safe) process.stderr.write(`Runtime diagnostic: ${JSON.stringify(safe)}\n`);
  } });
  app.server.listen(port, '127.0.0.1', () => {
    // This one-use local pairing token is separate from the Runtime API Key.
    process.stdout.write(`FocusAnchor Demo: http://127.0.0.1:${port}\n`);
    process.stdout.write(`Pairing token: ${app.token}\n`);
    process.stdout.write(`Live budget: ${liveBudget === 0 ? 'disabled' : `${liveBudget} request(s), remaining ${app.liveRemaining}`}\n`);
  });
}
