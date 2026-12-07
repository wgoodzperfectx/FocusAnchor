import test from 'node:test';
import assert from 'node:assert/strict';
import { runDemo } from './demo-v1.mjs';
import { startLocalMcpServer, createLocalMcpClient } from './local-mcp.mjs';

test('confirmed and unconfirmed proposals go through the production contract and memory store', async () => {
  const text = '我想开始整理数据库实验报告。';
  const first = await runDemo({ text });
  assert.equal(first.outcome.schemaVersion, '2.1.0');
  assert.equal(first.outcome.resultType, 'STEP');
  assert.equal(first.workflowStatus, 'AWAITING_CONFIRMATION');
  assert.deepEqual(first.beforeConfirmation, { tasks: 0, actions: 0, outbox: 0 });
  assert.deepEqual(first.afterConfirmation, first.beforeConfirmation);
  const accepted = await runDemo({ text, confirmed: true });
  assert.equal(accepted.card.stepId, accepted.outcome.plan.firstStepId);
  assert.equal(accepted.afterConfirmation.actions, 1);
  assert.equal(accepted.persistentWrites, 0);
});

test('support and explicit restrictions do not touch personal history or tools', async () => {
  let calls = 0;
  const personal = { authorized: true, adapter: { query() { calls++; } } };
  const tool = { authorized: true, confirmed: true, courseId: 'demo-data-structures', client: { lookup() { calls++; } } };
  const stopped = await runDemo({ text: '先别给我安排任务，陪我缓一下。', personal, tool, confirmed: true });
  assert.equal(stopped.kind, 'SUPPORT_ONLY');
  assert.equal(stopped.outcome, undefined);
  const declined = await runDemo({ text: '请帮我开始课程作业，但不要读取电脑资料。', personal, tool, facts: { needsResource: true } });
  assert.equal(declined.tool.status, 'permission_denied');
  assert.equal(calls, 0);
});

test('one real loopback tool call occurs only after scoped confirmation', async () => {
  const server = await startLocalMcpServer();
  try {
    const text = '帮我找数据结构课程作业要求。';
    const tool = { client: createLocalMcpClient(server), courseId: 'demo-data-structures', authorized: true };
    const offer = await runDemo({ text, tool });
    assert.equal(offer.kind, 'TOOL_CONFIRMATION');
    assert.equal(server.audit().toolCallsExecuted, 0);
    const answer = await runDemo({ text, tool: { ...tool, confirmed: true } });
    assert.equal(answer.kind, 'READ_AUTHORIZED_SOURCE');
    assert.equal(answer.tool.resources[0].id, 'data-structures-assignment');
    assert.equal(server.audit().toolCallsExecuted, 1);
    assert.equal(answer.beforeConfirmation.actions, 0);
    assert.equal(answer.raw.includes('data-structures-assignment'), false);
  } finally { await server.close(); }
});
