import test from 'node:test';
import assert from 'node:assert/strict';
import { invokeAgentArtsWorkflow } from '../scripts/agentarts-runtime-client.mjs';

const event = value => `data: ${JSON.stringify(value)}\n\n`;
const success = event({ event: 'workflow_finished', data: {
  status: { code: 1, desc: 'succeeded' }, execution_id: 'exec-1',
  outputs: { result: 'synthetic' }
} }) + event({ event: 'end' });
const input = { baseUrl: 'https://agentarts.example.test', runtimeName: 'FA_TaskPlanner_v0_1',
  authorization: 'Bearer synthetic-secret', requestId: 'req-1', sessionId: 'session-1',
  inputs: { task: '整理一份合成材料' } };

test('explicit capture hook receives terminal outputs without request credentials and cannot break success', async () => {
  let captured;
  const result = await invokeAgentArtsWorkflow({ ...input,
    onWorkflowResponse: response => { captured = response; throw new Error('capture unavailable'); },
    fetchImpl: async () => ({ ok: true, status: 200, text: async () => success }) });
  assert.deepEqual(captured.outputs, { result: 'synthetic' });
  assert.equal(result.executionId, 'exec-1');
  assert.ok(!JSON.stringify(captured).includes('synthetic-secret'));
  assert.ok(!('headers' in captured));
  assert.ok(!('inputs' in captured));
});

test('backend adapter sends one bounded invocation and returns only terminal outputs', async () => {
  let calls = 0;
  const fetchImpl = async (url, options) => {
    calls++;
    assert.equal(url, 'https://agentarts.example.test/runtimes/FA_TaskPlanner_v0_1/invocations');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, input.authorization);
    assert.equal(options.headers['X-Request-Id'], input.requestId);
    assert.equal(options.headers['x-hw-agentarts-session-id'], input.sessionId);
    assert.deepEqual(JSON.parse(options.body), { inputs: input.inputs });
    return { ok: true, status: 200, text: async () => success };
  };
  const result = await invokeAgentArtsWorkflow({ ...input, fetchImpl });
  assert.equal(calls, 1);
  assert.deepEqual(result.outputs, { result: 'synthetic' });
  assert.equal(result.executionId, 'exec-1');
  assert.equal(result.requestId, 'req-1');
  assert.equal(result.sessionId, 'session-1');
  assert.equal(JSON.stringify(result).includes('synthetic-secret'), false);
});

test('backend IAM signer receives the final request and adds signature headers without exposing credentials', async () => {
  let calls = 0; let signCalls = 0;
  const result = await invokeAgentArtsWorkflow({
    ...input, authorization: undefined,
    signRequest: async request => {
      signCalls++;
      assert.equal(request.method, 'POST');
      assert.equal(request.url, 'https://agentarts.example.test/runtimes/FA_TaskPlanner_v0_1/invocations');
      assert.deepEqual(JSON.parse(request.body), { inputs: input.inputs });
      assert.equal(request.headers['x-hw-agentarts-session-id'], input.sessionId);
      return { Authorization: 'V11-HMAC-SHA256 synthetic-signature',
        'X-Sdk-Date': '20261119T000000Z', 'X-Sdk-Content-Sha256': 'UNSIGNED-PAYLOAD' };
    },
    fetchImpl: async (_, options) => {
      calls++;
      assert.equal(options.headers['X-Sdk-Date'], '20261119T000000Z');
      assert.equal(options.headers['X-Sdk-Content-Sha256'], 'UNSIGNED-PAYLOAD');
      assert.equal(options.headers.Authorization, 'V11-HMAC-SHA256 synthetic-signature');
      return { ok: true, text: async () => success };
    }
  });
  assert.equal(signCalls, 1); assert.equal(calls, 1);
  assert.equal(result.executionId, 'exec-1');
  assert.equal(JSON.stringify(result).includes('synthetic-signature'), false);
});

test('late IAM signing cannot send after timeout', async () => {
  let release; let calls = 0;
  const signing = new Promise(resolve => { release = resolve; });
  await assert.rejects(invokeAgentArtsWorkflow({ ...input, authorization: undefined,
    signRequest: async () => { await signing; return { Authorization: 'V11-HMAC-SHA256 synthetic-signature' }; },
    fetchImpl: async () => { calls++; return { ok: true, text: async () => success }; },
    timeoutMs: 5
  }), { code: 'AGENTARTS_TIMEOUT' });
  release();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(calls, 0);
});

test('invalid endpoint or runtime rejects before network access', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; throw Error('unexpected'); };
  await assert.rejects(invokeAgentArtsWorkflow({ ...input, baseUrl: 'http://agentarts.example.test', fetchImpl }), { code: 'AGENTARTS_INVALID_CONFIG' });
  await assert.rejects(invokeAgentArtsWorkflow({ ...input, runtimeName: '../other', fetchImpl }), { code: 'AGENTARTS_INVALID_CONFIG' });
  assert.equal(calls, 0);
});

test('HTTP failure, malformed SSE and timeout fail without exposing credentials', async () => {
  for (const fetchImpl of [
    async () => ({ ok: false, status: 503, text: async () => 'secret in server body' }),
    async () => ({ ok: true, status: 200, text: async () => event({ event: 'end' }) }),
    async () => { throw Error('Bearer synthetic-secret'); }
  ]) {
    await assert.rejects(invokeAgentArtsWorkflow({ ...input, fetchImpl }), error => {
      assert.equal(String(error).includes('synthetic-secret'), false);
      assert.equal(String(error).includes('secret in server body'), false);
      return true;
    });
  }
  await assert.rejects(invokeAgentArtsWorkflow({ ...input, timeoutMs: 5,
    fetchImpl: async () => new Promise(() => {}) }), { code: 'AGENTARTS_TIMEOUT' });
});

test('redirect response is not followed or retried', async () => {
  let calls = 0;
  await assert.rejects(invokeAgentArtsWorkflow({ ...input,
    fetchImpl: async (_, options) => {
      calls++;
      assert.equal(options.redirect, 'error');
      throw new TypeError('fetch failed on redirect');
    }
  }), { code: 'AGENTARTS_NETWORK_ERROR' });
  assert.equal(calls, 1);
});

test('streamed response is size bounded before SSE parsing', async () => {
  const bytes = new TextEncoder().encode(success);
  const fetchImpl = async () => ({ ok: true, body: new ReadableStream({
    start(controller) { controller.enqueue(bytes.slice(0, 17)); controller.enqueue(bytes.slice(17)); controller.close(); }
  }) });
  assert.equal((await invokeAgentArtsWorkflow({ ...input, fetchImpl })).executionId, 'exec-1');
  const oversized = async () => ({ ok: true, body: new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(1024 * 1024 + 1)); controller.close(); }
  }) });
  await assert.rejects(invokeAgentArtsWorkflow({ ...input, fetchImpl: oversized }), { code: 'AGENTARTS_RESPONSE_TOO_LARGE' });
});

test('diagnostics distinguish no HTTP headers from an open SSE body without leaking content', async () => {
  const beforeHeaders = [];
  await assert.rejects(invokeAgentArtsWorkflow({ ...input, timeoutMs: 5,
    onDiagnostic: item => beforeHeaders.push(item),
    fetchImpl: async () => new Promise(() => {})
  }), error => {
    assert.equal(error.code, 'AGENTARTS_TIMEOUT');
    assert.equal(error.diagnostic.phase, 'before_headers');
    assert.equal(error.diagnostic.firstByte, false);
    return true;
  });
  assert.equal(beforeHeaders.some(item => item.event === 'http_headers'), false);

  const afterHeaders = [];
  let streamCancelled = false;
  const partial = event({ event: 'workflow_started', data: { secret: 'do-not-log' } });
  await assert.rejects(invokeAgentArtsWorkflow({ ...input, timeoutMs: 10,
    onDiagnostic: item => afterHeaders.push(item),
    fetchImpl: async () => ({ ok: true, status: 200, body: new ReadableStream({
      start(controller) { controller.enqueue(new TextEncoder().encode(partial)); },
      cancel() { streamCancelled = true; }
    }) })
  }), error => {
    assert.equal(error.code, 'AGENTARTS_TIMEOUT');
    assert.equal(error.diagnostic.phase, 'response_body');
    assert.equal(error.diagnostic.httpStatus, 200);
    assert.equal(error.diagnostic.firstByte, true);
    return true;
  });
  assert.equal(afterHeaders.some(item => item.event === 'http_headers' && item.httpStatus === 200), true);
  assert.equal(afterHeaders.some(item => item.event === 'sse_event' && item.sseEvent === 'workflow_started'), true);
  assert.equal(streamCancelled, true);
  assert.equal(JSON.stringify(afterHeaders).includes('do-not-log'), false);
  assert.equal(JSON.stringify(afterHeaders).includes('synthetic-secret'), false);
});

test('HTTP status is classified without reading error response or retrying', async () => {
  let calls = 0;
  const diagnostics = [];
  await assert.rejects(invokeAgentArtsWorkflow({ ...input,
    onDiagnostic: item => diagnostics.push(item),
    fetchImpl: async () => {
      calls++;
      return { ok: false, status: 401, text: async () => { throw Error('must not read'); } };
    }
  }), error => {
    assert.equal(error.code, 'AGENTARTS_HTTP_ERROR');
    assert.equal(error.diagnostic.httpStatus, 401);
    return true;
  });
  assert.equal(calls, 1);
  assert.equal(diagnostics.some(item => item.event === 'http_headers' && item.httpStatus === 401), true);
});

test('late response after timeout cannot emit successful diagnostics', async () => {
  let resolveResponse;
  const pendingResponse = new Promise(resolve => { resolveResponse = resolve; });
  const diagnostics = [];
  await assert.rejects(invokeAgentArtsWorkflow({ ...input, timeoutMs: 5,
    onDiagnostic: item => diagnostics.push(item),
    fetchImpl: async () => pendingResponse
  }), { code: 'AGENTARTS_TIMEOUT' });
  resolveResponse({ ok: true, status: 200, text: async () => success });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(diagnostics.some(item => item.event === 'timeout'), true);
  assert.equal(diagnostics.some(item => item.event === 'http_headers' ||
    item.event === 'terminal_validated'), false);
});
