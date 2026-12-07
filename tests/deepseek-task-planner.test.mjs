import test from 'node:test';
import assert from 'node:assert/strict';
import { DeepSeekTaskPlanner } from '../scripts/deepseek-task-planner.mjs';
import { validatePlannerOutcome } from '../entry/src/main/ets/services/WorkflowV21Validation.ts';
import { event } from './workflow-v2.1-fixtures.mjs';
import { createMockRuntime } from '../entry/src/main/ets/services/WorkflowV21Mocks.ts';
import { WorkflowV21 } from '../entry/src/main/ets/services/WorkflowV21Router.ts';

const draft = (e, resultType, extra = {}) => ({ resultType,
  sourceEventId: e.eventId, correlationId: e.correlationId,
  title: resultType === 'STEP' ? '写报告' : '',
  userGoal: resultType === 'STEP' ? '写报告' : '',
  steps: resultType === 'STEP' ? ['打开报告文档', '列出三个要点'] : [],
  question: resultType === 'CLARIFY' ? '先完成哪一部分？' : '',
  errorCode: resultType === 'ERROR' ? 'OUT_OF_SCOPE' : '', ...extra });

function fakeFetch(e, body, inspect = () => {}) {
  return async (url, options) => {
    inspect(url, options);
    return { ok: true, text: async () => JSON.stringify({ choices: [{ finish_reason: 'stop',
      message: { content: JSON.stringify(body ?? draft(e, 'STEP')) } }] }) };
  };
}

test('candidate DeepSeek provider maps all three branches to exact PlannerOutcome 2.1.0', async () => {
  const e = event();
  for (const kind of ['STEP','CLARIFY','ERROR']) {
    const planner = new DeepSeekTaskPlanner({ apiKey: 'synthetic-test-value',
      fetchImpl: fakeFetch(e, draft(e, kind)) });
    assert.equal(planner.info.capability, 'blocked');
    const outcome = await planner.plan({ event: e });
    assert.equal(outcome.resultType, kind);
    assert.equal(validatePlannerOutcome(outcome, e, planner.info), true);
  }
});

test('candidate sends bounded JSON request to official endpoint without cloud credentials in payload', async () => {
  const e = event();
  const planner = new DeepSeekTaskPlanner({ apiKey: 'synthetic-test-value', fetchImpl: fakeFetch(e, undefined,
    (url, options) => {
      assert.equal(url, 'https://api.deepseek.com/chat/completions');
      const body = JSON.parse(options.body);
      assert.equal(body.max_tokens, 512);
      assert.equal(body.thinking.type, 'disabled');
      assert.equal(body.response_format.type, 'json_object');
      assert.equal(options.redirect, 'error');
      assert.equal(options.body.includes('synthetic-test-value'), false);
    }) });
  await planner.plan({ event: e });
});

test('candidate rejects missing credential, forged correlation, truncated and network failure', async () => {
  const e = event();
  await assert.rejects(new DeepSeekTaskPlanner({}).plan({ event: e }), /DEEPSEEK_CREDENTIAL_UNAVAILABLE/);
  await assert.rejects(new DeepSeekTaskPlanner({ apiKey: 'synthetic-test-value',
    fetchImpl: fakeFetch(e, draft(e, 'STEP', { correlationId: 'forged' })) }).plan({ event: e }),
    /AGENTARTS_DRAFT_INVALID_SCHEMA/);
  await assert.rejects(new DeepSeekTaskPlanner({ apiKey: 'synthetic-test-value',
    fetchImpl: async () => ({ ok: true, text: async () => JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: '{}' } }] }) })
  }).plan({ event: e }), /DEEPSEEK_INVALID_RESPONSE/);
  await assert.rejects(new DeepSeekTaskPlanner({ apiKey: 'synthetic-test-value',
    fetchImpl: async () => { throw new Error('network'); } }).plan({ event: e }), /DEEPSEEK_NETWORK_ERROR/);
});

test('candidate obeys Workflow confirmation and blocked-provider boundaries with fake transport', async () => {
  const e = event();
  const runtime = createMockRuntime(Date.parse(e.occurredAt));
  let requests = 0;
  const planner = new DeepSeekTaskPlanner({ apiKey: 'synthetic-test-value', verified: true,
    fetchImpl: async (...args) => { requests++; return fakeFetch(e)(...args); } });
  runtime.deps.planner = planner;
  const workflow = new WorkflowV21(runtime.deps);
  const proposed = await workflow.dispatch(e);
  assert.equal(proposed.status, 'AWAITING_CONFIRMATION');
  assert.equal(requests, 1);
  assert.equal((await runtime.store.read()).tasks.length, 0);
  assert.equal(proposed.plan.plannerProvider, planner.info.id);
  const rejected = await workflow.confirm({ eventId: 'synthetic-reject', actor: 'user',
    choice: 'reject', planId: proposed.plan.planId, planRevision: 1,
    timestamp: e.occurredAt });
  assert.equal(rejected.status, 'DECLINED');
  assert.equal((await runtime.store.read()).tasks.length, 0);
  assert.equal(runtime.device.calls, 0);

  const blockedRuntime = createMockRuntime(Date.parse(e.occurredAt));
  const blockedPlanner = new DeepSeekTaskPlanner({ apiKey: 'synthetic-test-value',
    fetchImpl: async () => { throw new Error('must not send'); } });
  blockedRuntime.deps.planner = blockedPlanner;
  const blocked = await new WorkflowV21(blockedRuntime.deps).dispatch(e);
  assert.equal(blocked.status, 'FAILED_SAFE');
  assert.equal(blocked.reason, 'PROVIDER_UNAVAILABLE');
  assert.equal(blockedPlanner.calls, 0);
});
