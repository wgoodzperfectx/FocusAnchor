import test from 'node:test';
import assert from 'node:assert/strict';
import { WearSyncQueue } from '../wear/src/main/ets/services/WearSyncQueue.ts';
import { pendingActionEvents } from '../entry/src/main/ets/services/SyncProtocol.ts';
import { applyActionEventToTasks } from '../entry/src/main/ets/services/ActionLogic.ts';

test('watch queue and canonical phone reducer agree on ACK, lost ACK retry, stale events and pause semantics', () => {
  let tasks = [{ id: 'task-replay', completed: false, createdAt: 1, focusStep: {
    taskId: 'task-replay', actionId: 'action-replay', text: '写报告要点', status: 'ready',
    order: 0, updatedAt: 1, revision: 1, generationSource: 'rule' } }];
  let watch = new WearSyncQueue();
  const event = { eventId: 'watch-start-1', taskId: 'task-replay', actionId: 'action-replay',
    baseRevision: 1, type: 'start', origin: 'watch', createdAt: 2 };
  watch.enqueue(event); watch = new WearSyncQueue(watch.pending()); // Offline restart.
  let applied = applyActionEventToTasks(tasks, pendingActionEvents(watch.pending(), [])[0]);
  assert.equal(applied.status, 'applied'); tasks = applied.tasks;
  // Phone committed but ACK was lost. Retry cannot advance a second time.
  applied = applyActionEventToTasks(tasks, watch.pending()[0]);
  assert.equal(applied.status, 'duplicate'); assert.equal(applied.currentRevision, 2);
  watch.ack(event.eventId); assert.equal(watch.pending().length, 0);
  for (const type of ['pause', 'resume']) {
    const feedback = { ...event, eventId: `watch-${type}`, type, baseRevision: 2 };
    assert.equal(applyActionEventToTasks(tasks, feedback).status, 'session_only');
    assert.equal(tasks[0].focusStep.status, 'in_progress');
  }
  assert.equal(applyActionEventToTasks(tasks, { ...event, eventId: 'stale' }).status, 'conflict');
  applied = applyActionEventToTasks(tasks, { ...event, eventId: 'done', type: 'complete', baseRevision: 2 });
  assert.equal(applied.status, 'applied'); assert.equal(applied.tasks[0].focusStep.status, 'completed');
});
