/** Backend-only AgentArts invocation boundary. Never bundle this module into HarmonyOS. */
import { performance } from 'node:perf_hooks';
import { parseAgentArtsWorkflowSse } from '../entry/src/main/ets/services/AgentArtsSse.ts';

export class AgentArtsInvocationError extends Error {
  constructor(code, diagnostic = {}) {
    super(code);
    this.code = code;
    this.diagnostic = diagnostic;
  }
}

const validId = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value);
const plainRecord = value => value !== null && typeof value === 'object' &&
  !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const MAX_RESPONSE_BYTES = 1024 * 1024;

async function readBoundedText(response, onText, signal) {
  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const cancelOnAbort = () => { void reader.cancel().catch(() => {}); };
    signal.addEventListener('abort', cancelOnAbort, { once: true });
    if (signal.aborted) cancelOnAbort();
    const decoder = new TextDecoder();
    let length = 0;
    let text = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!(value instanceof Uint8Array)) throw new AgentArtsInvocationError('AGENTARTS_INVALID_RESPONSE');
        length += value.byteLength;
        if (length > MAX_RESPONSE_BYTES) throw new AgentArtsInvocationError('AGENTARTS_RESPONSE_TOO_LARGE');
        const piece = decoder.decode(value, { stream: true });
        text += piece;
        if (piece) onText(piece, true);
      }
      const tail = decoder.decode();
      if (tail) onText(tail, true);
      return text + tail;
    } finally {
      signal.removeEventListener('abort', cancelOnAbort);
      await reader.cancel().catch(() => {});
    }
  }
  if (typeof response.text !== 'function') throw new AgentArtsInvocationError('AGENTARTS_INVALID_RESPONSE');
  const text = await response.text();
  if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) {
    throw new AgentArtsInvocationError('AGENTARTS_RESPONSE_TOO_LARGE');
  }
  if (text) onText(text, false);
  return text;
}

const SAFE_EVENTS = new Set(['workflow_started', 'node_started', 'node_finished',
  'workflow_finished', 'end', 'error', 'exception', 'node_wait']);

function sseEventName(block) {
  const data = block.split('\n').filter(line => line.startsWith('data:'))
    .map(line => line.slice(5).trimStart()).join('\n');
  try {
    const event = JSON.parse(data)?.event;
    return SAFE_EVENTS.has(event) ? event : 'other';
  } catch { return 'other'; }
}

function endpoint(baseUrl, runtimeName, endpointName) {
  let url;
  try { url = new URL(baseUrl); }
  catch { throw new AgentArtsInvocationError('AGENTARTS_INVALID_CONFIG'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      url.pathname !== '/' || !validId(runtimeName) ||
      (endpointName !== undefined &&
        (typeof endpointName !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(endpointName)))) {
    throw new AgentArtsInvocationError('AGENTARTS_INVALID_CONFIG');
  }
  url.pathname = `/runtimes/${encodeURIComponent(runtimeName)}/invocations`;
  if (endpointName !== undefined) url.searchParams.set('endpoint', endpointName);
  return url.toString();
}

/** Caller supplies actual Runtime Name, HTTPS origin, backend signer and approved inputs. */
export async function invokeAgentArtsWorkflow({ baseUrl, runtimeName, endpointName, authorization, signRequest,
  requestId, sessionId, inputs, fetchImpl = globalThis.fetch, timeoutMs = 15000,
  onDiagnostic, onWorkflowResponse }) {
  const url = endpoint(baseUrl, runtimeName, endpointName);
  if (!validId(requestId) || !validId(sessionId) || !plainRecord(inputs) ||
      ((typeof authorization !== 'string' || !authorization.trim()) && typeof signRequest !== 'function') ||
      (authorization !== undefined && signRequest !== undefined) ||
      typeof fetchImpl !== 'function' ||
      (onDiagnostic !== undefined && typeof onDiagnostic !== 'function') ||
      !Number.isInteger(timeoutMs) ||
      timeoutMs < 1 || timeoutMs > 120000) {
    throw new AgentArtsInvocationError('AGENTARTS_INVALID_CONFIG');
  }
  let body;
  try { body = JSON.stringify({ inputs }); }
  catch { throw new AgentArtsInvocationError('AGENTARTS_INVALID_CONFIG'); }
  if (body.length > 32768) throw new AgentArtsInvocationError('AGENTARTS_INVALID_CONFIG');

  const started = performance.now();
  const elapsedMs = () => Math.round(performance.now() - started);
  const emit = (event, details = {}) => {
    try { onDiagnostic?.({ event, requestId, elapsedMs: elapsedMs(), ...details }); }
    catch { /* Diagnostic collection cannot change the invocation result. */ }
  };
  const controller = new AbortController();
  let phase = 'before_headers';
  let httpStatus;
  let firstByte = false;
  let diagnosticCarry = '';
  const onText = (piece, streaming) => {
    if (controller.signal.aborted) return;
    if (!firstByte) {
      firstByte = true;
      phase = 'response_body';
      emit('first_byte', { streaming });
    }
    diagnosticCarry += piece;
    const normalized = diagnosticCarry.replace(/\r\n/g, '\n');
    const blocks = normalized.split('\n\n');
    diagnosticCarry = blocks.pop();
    for (const block of blocks) {
      if (block.trim()) emit('sse_event', { sseEvent: sseEventName(block) });
    }
  };
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      const diagnostic = { requestId, phase, elapsedMs: elapsedMs(),
        ...(httpStatus === undefined ? {} : { httpStatus }), firstByte };
      emit('timeout', { phase, ...(httpStatus === undefined ? {} : { httpStatus }), firstByte });
      reject(new AgentArtsInvocationError('AGENTARTS_TIMEOUT', diagnostic));
    }, timeoutMs);
  });
  try {
    const operation = (async () => {
      const headers = {
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream',
        'X-Request-Id': requestId,
        'x-hw-agentarts-session-id': sessionId
      };
      let signedHeaders;
      if (signRequest) {
        signedHeaders = await signRequest({ method: 'POST', url, headers: { ...headers }, body });
        if (!plainRecord(signedHeaders) ||
            Object.entries(signedHeaders).some(([key, value]) =>
              !/^[A-Za-z0-9-]+$/.test(key) || typeof value !== 'string' || !value.trim() || /[\r\n]/.test(value) ||
              Object.keys(headers).some(base => base.toLowerCase() === key.toLowerCase())) ||
            typeof signedHeaders.Authorization !== 'string' || !signedHeaders.Authorization.trim()) {
          throw new AgentArtsInvocationError('AGENTARTS_INVALID_SIGNATURE');
        }
      } else signedHeaders = { Authorization: authorization };
      if (controller.signal.aborted) throw new AgentArtsInvocationError('AGENTARTS_TIMEOUT');
      emit('fetch_started');
      const response = await fetchImpl(url, {
        method: 'POST',
        redirect: 'error',
        headers: { ...headers, ...signedHeaders },
        body,
        signal: controller.signal
      });
      if (controller.signal.aborted) throw new AgentArtsInvocationError('AGENTARTS_TIMEOUT');
      phase = 'response_body';
      httpStatus = Number.isInteger(response?.status) && response.status >= 100 &&
        response.status <= 599 ? response.status : undefined;
      emit('http_headers', httpStatus === undefined ? {} : { httpStatus });
      if (!response?.ok) {
        throw new AgentArtsInvocationError('AGENTARTS_HTTP_ERROR',
          { requestId, phase: 'http_headers', ...(httpStatus === undefined ? {} : { httpStatus }) });
      }
      const responseText = await readBoundedText(response, onText, controller.signal);
      if (controller.signal.aborted) throw new AgentArtsInvocationError('AGENTARTS_TIMEOUT');
      phase = 'sse_parse';
      emit('body_complete');
      const final = parseAgentArtsWorkflowSse(responseText);
      emit('terminal_validated');
      // Explicit server-side capture hook. No request, headers or credentials are passed.
      if (typeof onWorkflowResponse === 'function') {
        try { onWorkflowResponse({ requestId, durationMs: elapsedMs(), ...final }); }
        catch { /* Evidence capture cannot turn a valid response into a failed request. */ }
      }
      return { ...final, requestId, sessionId, durationMs: Math.round(performance.now() - started) };
    })();
    return await Promise.race([operation, deadline]);
  } catch (error) {
    if (error instanceof AgentArtsInvocationError || error?.code?.startsWith('AGENTARTS_')) throw error;
    throw new AgentArtsInvocationError('AGENTARTS_NETWORK_ERROR');
  } finally {
    clearTimeout(timer);
  }
}
