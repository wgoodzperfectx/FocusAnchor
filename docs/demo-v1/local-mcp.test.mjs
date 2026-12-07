import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createLocalMcpClient, startLocalMcpServer } from './local-mcp.mjs';

async function openDemo(t) {
  const demo = await startLocalMcpServer();
  t.after(demo.close);
  return { ...demo, client: createLocalMcpClient(demo) };
}

function rpc(demo, payload, extraHeaders = {}) {
  return fetch(demo.endpoint, {
    method: 'POST',
    headers: {
      accept: 'application/json, text/event-stream',
      'content-type': 'application/json',
      authorization: 'Bearer ' + demo.authorizationToken,
      ...extraHeaders,
    },
    body: JSON.stringify({ jsonrpc: '2.0', ...payload }),
  });
}

test('MCP initialization and discovery expose just the read-only course lookup', async t => {
  const demo = await openDemo(t);
  const initialize = await rpc(demo, {
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } },
  });
  assert.equal((await initialize.json()).result.protocolVersion, '2025-06-18');
  const ready = await rpc(demo, { method: 'notifications/initialized' });
  assert.equal(ready.status, 202);
  const list = await rpc(demo, { id: 2, method: 'tools/list' });
  const { result } = await list.json();
  assert.equal(result.tools.length, 1);
  assert.equal(result.tools[0].name, 'lookup_course_resources');
  assert.equal(result.tools[0].annotations.readOnlyHint, true);
  assert.deepEqual(result.tools[0].inputSchema.required, ['courseId']);
  assert.equal((await fetch(demo.endpoint, {
    headers: { authorization: 'Bearer ' + demo.authorizationToken, accept: 'text/event-stream' },
  })).status, 405);
  assert.equal(demo.audit().requestsReceived, 3);
  assert.equal(demo.audit().toolCallsExecuted, 0);
});

test('explicit local consent reaches the tool once and returns synthetic course resources', async t => {
  const demo = await openDemo(t);
  const result = await demo.client.lookup({ courseId: 'demo-calculus', authorized: true });
  assert.equal(result.status, 'success');
  assert.equal(result.source, 'LOCAL_MCP_SYNTHETIC');
  assert.ok(result.resources.some(resource => resource.id === 'calculus-limit-review'));
  assert.equal(demo.client.audit().toolCallsDispatched, 1);
  assert.equal(demo.audit().toolCallsReceived, 1);
  assert.equal(demo.audit().toolCallsExecuted, 1);
});

test('denial and missing or nonboolean consent dispatch zero MCP requests', async t => {
  const demo = await openDemo(t);
  for (const authorized of [false, undefined, 'true']) {
    const result = await demo.client.lookup({ courseId: 'demo-calculus', authorized });
    assert.equal(result.status, 'permission_denied');
    assert.deepEqual(result.resources, []);
  }
  assert.equal(demo.client.audit().permissionDenied, 3);
  assert.equal(demo.client.audit().toolCallsDispatched, 0);
  assert.equal(demo.audit().requestsReceived, 0);
  assert.equal(demo.audit().toolCallsExecuted, 0);
});

test('HTTP rejects missing authorization and untrusted origins before MCP dispatch', async t => {
  const demo = await openDemo(t);
  const request = {
    id: 1, method: 'tools/call',
    params: { name: 'lookup_course_resources', arguments: { courseId: 'demo-calculus' } },
  };
  assert.equal((await rpc(demo, request, { authorization: '' })).status, 401);
  assert.equal((await rpc(demo, request, { origin: 'https://example.invalid' })).status, 403);
  assert.equal(demo.audit().authorizationRejected, 1);
  assert.equal(demo.audit().originRejected, 1);
  assert.equal(demo.audit().toolCallsReceived, 0);
  assert.equal(demo.audit().toolCallsExecuted, 0);
});

test('a valid but unlisted course returns an audited empty result', async t => {
  const demo = await openDemo(t);
  const result = await demo.client.lookup({ courseId: 'demo-unlisted', authorized: true });
  assert.equal(result.status, 'empty');
  assert.deepEqual(result.resources, []);
  assert.equal(demo.audit().toolCallsExecuted, 1);
  assert.equal(demo.audit().empty, 1);
});

test('the synthetic rubric fixture is ordered and authorization applies per lookup', async t => {
  const demo = await openDemo(t);
  const allowed = await demo.client.lookup({ courseId: 'eval23-rubric', authorized: true });
  assert.equal(allowed.status, 'success');
  assert.deepEqual(allowed.resources.map(resource => resource.title), ['问题陈述', '证据组织']);
  const denied = await demo.client.lookup({ courseId: 'eval23-rubric', authorized: false });
  assert.equal(denied.status, 'permission_denied');
  assert.equal(demo.client.audit().toolCallsDispatched, 1);
  assert.equal(demo.audit().requestsReceived, 3);
  assert.equal(demo.audit().toolCallsExecuted, 1);
});

test('Demo B can look up the synthetic data structures assignment requirements', async t => {
  const demo = await openDemo(t);
  const result = await demo.client.lookup({ courseId: 'demo-data-structures', authorized: true });
  assert.equal(result.status, 'success');
  assert.deepEqual(result.resources.map(resource => resource.title), ['数据结构课程 · 作业要求']);
});

test('malformed arguments and attempts to invoke another tool never execute a lookup', async t => {
  const demo = await openDemo(t);
  const result = await demo.client.lookup({ courseId: 'https://example.invalid/a', authorized: true });
  assert.equal(result.status, 'failure');
  assert.equal(demo.audit().requestsReceived, 0);

  for (const params of [
    { name: 'unlisted_tool', arguments: { courseId: 'demo-calculus' } },
    { name: 'lookup_course_resources', arguments: { courseId: 'demo-calculus', file: 'notes' } },
  ]) {
    const call = await rpc(demo, { id: 3, method: 'tools/call', params });
    assert.equal((await call.json()).error.code, -32602);
  }
  assert.equal(demo.audit().toolCallsReceived, 2);
  assert.equal(demo.audit().toolCallsExecuted, 0);
});

test('a closed endpoint is unavailable and an external endpoint is rejected', async t => {
  const demo = await startLocalMcpServer();
  await demo.close();
  const client = createLocalMcpClient(demo);
  assert.equal((await client.lookup({ courseId: 'demo-calculus', authorized: true })).status, 'unavailable');
  assert.equal(client.audit().toolCallsDispatched, 0);
  assert.throws(() => createLocalMcpClient({ ...demo, endpoint: 'https://example.invalid/mcp' }), /loopback/);
});

async function openStub(t, answer) {
  const server = createServer((request, response) => {
    request.on('data', () => {});
    request.on('end', () => answer(response));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    const closed = new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    server.closeAllConnections();
    return closed;
  });
  return `http://127.0.0.1:${server.address().port}/mcp`;
}

test('a real HTTP timeout finishes within the lookup deadline without retrying', async t => {
  let requests = 0;
  const endpoint = await openStub(t, () => { requests += 1; });
  const client = createLocalMcpClient({ endpoint, authorizationToken: 'test-only', timeoutMs: 100 });
  const result = await client.lookup({ courseId: 'demo-calculus', authorized: true });
  assert.equal(result.status, 'timeout');
  assert.deepEqual(result.resources, []);
  assert.equal(requests, 1);
});

test('an HTTP 500 remains a failure without leaking upstream response text', async t => {
  const endpoint = await openStub(t, response => response.writeHead(500).end('internal upstream text'));
  const client = createLocalMcpClient({ endpoint, authorizationToken: 'test-only' });
  const result = await client.lookup({ courseId: 'demo-calculus', authorized: true });
  assert.equal(result.status, 'failure');
  assert.deepEqual(result.resources, []);
  assert.doesNotMatch(JSON.stringify(result), /internal upstream text/);
});
