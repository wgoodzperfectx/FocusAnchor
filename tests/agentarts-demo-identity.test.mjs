import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDemoLocalIdentity } from '../scripts/agentarts-demo-identity.mjs';

test('new task identity matches Workflow V2.1 taskId expectation', () => {
  const event = { eventId: 'event-1', correlationId: 'corr-1', payload: { title: '测试报告' } };
  const identity = makeDemoLocalIdentity('offline')({ steps: ['第一步'] }, {
    event, providerId: 'agentarts-apikey-runtime', providerVersion: '2.1.0'
  });
  assert.equal(identity.taskId, event.payload.taskId);
  assert.equal(identity.planRevision, 1);
  assert.deepEqual(identity.stepIds, ['step_offline_0']);
});

test('existing task identity remains stable', () => {
  const event = { eventId: 'event-2', correlationId: 'corr-2', payload: { taskId: 'task-1' } };
  const identity = makeDemoLocalIdentity('offline')({ steps: ['继续第一步'] }, {
    event, existing: { id: 'task-1' }, previous: { planId: 'plan-1', planRevision: 1 },
    providerId: 'agentarts-apikey-runtime', providerVersion: '2.1.0'
  });
  assert.equal(identity.taskId, 'task-1');
  assert.equal(identity.planId, 'plan-1');
  assert.equal(identity.planRevision, 2);
});
