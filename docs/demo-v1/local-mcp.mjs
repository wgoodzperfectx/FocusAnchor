import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

const HOST = '127.0.0.1';
const PATH = '/mcp';
const PROTOCOL_VERSION = '2025-06-18';
const MAX_BODY_BYTES = 8192;
const COURSE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const SOURCE = 'LOCAL_MCP_SYNTHETIC';
const RESOURCE_SCHEMA = {
  type: 'object',
  properties: { id: { type: 'string' }, title: { type: 'string' }, summary: { type: 'string' } },
  required: ['id', 'title', 'summary'],
  additionalProperties: false,
};
const TOOL = {
  name: 'lookup_course_resources',
  description: '查询演示白名单课程的合成学习资源。',
  inputSchema: {
    type: 'object',
    properties: { courseId: { type: 'string', pattern: COURSE_ID.source } },
    required: ['courseId'],
    additionalProperties: false,
  },
  outputSchema: {
    type: 'object',
    properties: { resources: { type: 'array', items: RESOURCE_SCHEMA } },
    required: ['resources'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};
const COURSE_RESOURCES = new Map([
  ['demo-calculus', [
    { id: 'calculus-limit-review', title: '极限概念复习', summary: '对照左右极限，判断给定函数的极限是否存在。' },
    { id: 'calculus-derivative-practice', title: '导数入门练习', summary: '用差商写出导数定义，再做一道多项式求导练习。' },
  ]],
  ['demo-data-structures', [
    { id: 'data-structures-assignment', title: '数据结构课程 · 作业要求', summary: '用栈判断括号是否匹配，列出一个能通过的例子和一个应被拒绝的例子。' },
  ]],
  ['eval23-rubric', [
    { id: 'eval23-problem-statement', title: '问题陈述', summary: '明确写出所讨论的问题和范围。' },
    { id: 'eval23-evidence-organization', title: '证据组织', summary: '按论点组织证据，并标明证据支持的判断。' },
  ]],
]);

function validCourseId(courseId) {
  return typeof courseId === 'string' && COURSE_ID.test(courseId);
}

function sendRpc(response, id, payload) {
  response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify({ jsonrpc: '2.0', id, ...payload }));
}

export async function startLocalMcpServer() {
  const authorizationToken = randomBytes(32).toString('hex');
  const expectedAuthorization = Buffer.from('Bearer ' + authorizationToken);
  const counts = {
    requestsReceived: 0, toolCallsReceived: 0, toolCallsExecuted: 0,
    authorizationRejected: 0, originRejected: 0, success: 0, empty: 0,
  };
  const server = createServer({ requestTimeout: 5000, headersTimeout: 5000, connectionsCheckingInterval: 1000 },
    async (request, response) => {
      const authority = `${HOST}:${server.address().port}`;
      if (request.headers.host !== authority ||
          (request.headers.origin !== undefined && request.headers.origin !== `http://${authority}`)) {
        counts.originRejected += 1;
        response.writeHead(403).end();
        return;
      }
      if (request.url !== PATH) {
        response.writeHead(404).end();
        return;
      }
      const suppliedAuthorization = Buffer.from(request.headers.authorization ?? '');
      if (suppliedAuthorization.length !== expectedAuthorization.length ||
          !timingSafeEqual(suppliedAuthorization, expectedAuthorization)) {
        counts.authorizationRejected += 1;
        response.writeHead(401, { 'www-authenticate': 'Bearer' }).end();
        return;
      }
      if (request.method !== 'POST') {
        response.writeHead(405, { allow: 'POST' }).end();
        return;
      }
      if (request.headers['mcp-protocol-version'] !== undefined &&
          request.headers['mcp-protocol-version'] !== PROTOCOL_VERSION) {
        response.writeHead(400).end();
        return;
      }
      if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        response.writeHead(415).end();
        return;
      }

      counts.requestsReceived += 1;
      const chunks = [];
      let size = 0;
      let message;
      try {
        for await (const chunk of request.iterator({ destroyOnReturn: false })) {
          size += chunk.length;
          if (size > MAX_BODY_BYTES) {
            response.writeHead(413, { connection: 'close' }).end();
            return;
          }
          chunks.push(chunk);
        }
        message = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        if (!response.destroyed) sendRpc(response, null, { error: { code: -32700, message: 'Parse error' } });
        return;
      }

      const id = message?.id;
      const hasId = typeof id === 'string' || Number.isFinite(id);
      if (message?.jsonrpc !== '2.0' || typeof message.method !== 'string' || (id !== undefined && !hasId)) {
        sendRpc(response, hasId ? id : null, { error: { code: -32600, message: 'Invalid request' } });
        return;
      }
      if (!hasId) {
        response.writeHead(202).end();
        return;
      }

      switch (message.method) {
        case 'initialize':
          sendRpc(response, id, { result: {
            protocolVersion: PROTOCOL_VERSION,
            capabilities: { tools: {} },
            serverInfo: { name: 'focusanchor-demo-course-resources', version: '1.0.0' },
          } });
          return;
        case 'ping':
          sendRpc(response, id, { result: {} });
          return;
        case 'tools/list':
          sendRpc(response, id, { result: { tools: [TOOL] } });
          return;
        case 'tools/call': {
          counts.toolCallsReceived += 1;
          const args = message.params?.arguments;
          if (message.params?.name !== TOOL.name || !validCourseId(args?.courseId) ||
              typeof args !== 'object' || Object.keys(args).length !== 1) {
            sendRpc(response, id, { error: { code: -32602, message: 'Invalid tool or arguments' } });
            return;
          }
          counts.toolCallsExecuted += 1;
          const resources = COURSE_RESOURCES.get(args.courseId) ?? [];
          counts[resources.length ? 'success' : 'empty'] += 1;
          const result = { resources };
          sendRpc(response, id, { result: {
            content: [{ type: 'text', text: JSON.stringify(result) }],
            structuredContent: result,
          } });
          return;
        }
        default:
          sendRpc(response, id, { error: { code: -32601, message: 'Method not found' } });
      }
    });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, HOST, () => {
      server.off('error', reject);
      resolve();
    });
  });
  return {
    endpoint: `http://${HOST}:${server.address().port}${PATH}`,
    authorizationToken,
    audit: () => ({ ...counts }),
    close: () => new Promise((resolve, reject) => {
      server.close(error => error && error.code !== 'ERR_SERVER_NOT_RUNNING' ? reject(error) : resolve());
      server.closeAllConnections();
    }),
  };
}

export function createLocalMcpClient({ endpoint, authorizationToken, timeoutMs = 1000 }) {
  const url = new URL(endpoint);
  if (url.protocol !== 'http:' || url.hostname !== HOST || url.pathname !== PATH || !url.port ||
      url.username || url.password || url.search || url.hash) {
    throw new TypeError('Expected an HTTP /mcp endpoint on loopback');
  }
  if (typeof authorizationToken !== 'string' || !authorizationToken) {
    throw new TypeError('Expected a local MCP authorization token');
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 5000) {
    throw new RangeError('Expected a timeout from 1 to 5000 ms');
  }
  const counts = {
    toolCallsDispatched: 0, permissionDenied: 0, success: 0, empty: 0, unavailable: 0, timeout: 0, failure: 0,
  };
  const headers = {
    accept: 'application/json, text/event-stream',
    'content-type': 'application/json',
    authorization: 'Bearer ' + authorizationToken,
  };
  let nextId = 1;

  function outcome(status, resources = []) {
    counts[status === 'permission_denied' ? 'permissionDenied' : status] += 1;
    return { status, resources, source: ['success', 'empty'].includes(status) ? SOURCE : null };
  }

  async function send(method, params, signal) {
    const id = method === 'notifications/initialized' ? undefined : nextId++;
    const response = await fetch(url, {
      method: 'POST',
      headers: method === 'initialize' ? headers : { ...headers, 'mcp-protocol-version': PROTOCOL_VERSION },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      redirect: 'manual',
      signal,
    });
    if (id === undefined && response.status === 202) return;
    if (!response.ok || !response.headers.get('content-type')?.startsWith('application/json') || !response.body) {
      await response.body?.cancel();
      throw new Error('Unexpected MCP HTTP response');
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) throw new Error('MCP response too large');
      chunks.push(chunk);
    }
    const message = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (message?.jsonrpc !== '2.0' || message.id !== id || message.error || !message.result) {
      throw new Error('Invalid MCP response');
    }
    return message.result;
  }

  return {
    audit: () => ({ ...counts }),
    async lookup({ courseId, authorized } = {}) {
      // The local orchestrator supplies the trusted consent result before any network dispatch.
      if (authorized !== true) return outcome('permission_denied');
      if (!validCourseId(courseId)) return outcome('failure');

      const signal = AbortSignal.timeout(timeoutMs);
      try {
        const initialized = await send('initialize', {
          protocolVersion: PROTOCOL_VERSION, capabilities: {},
          clientInfo: { name: 'focusanchor-demo-v1', version: '1.0.0' },
        }, signal);
        if (initialized.protocolVersion !== PROTOCOL_VERSION || !initialized.capabilities?.tools) {
          return outcome('failure');
        }
        await send('notifications/initialized', undefined, signal);
        signal.throwIfAborted();
        counts.toolCallsDispatched += 1;
        const result = await send('tools/call', { name: TOOL.name, arguments: { courseId } }, signal);
        const resources = result.structuredContent?.resources;
        if (result.isError || !Array.isArray(resources) ||
            !resources.every(resource => typeof resource?.id === 'string' &&
              typeof resource.title === 'string' && typeof resource.summary === 'string')) {
          return outcome('failure');
        }
        return outcome(resources.length ? 'success' : 'empty',
          resources.map(({ id, title, summary }) => ({ id, title, summary })));
      } catch (error) {
        if (signal.aborted) return outcome('timeout');
        if (error.cause?.code === 'ECONNREFUSED') return outcome('unavailable');
        return outcome('failure');
      }
    },
  };
}
