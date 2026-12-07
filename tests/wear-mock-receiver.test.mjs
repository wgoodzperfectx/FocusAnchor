import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import { WearSyncQueue } from '../wear/src/main/ets/services/WearSyncQueue.ts';
const source = readFileSync(new URL('../wear/src/main/ets/services/WearMockReceiver.ts', import.meta.url), 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace('export class', 'class');
const WearMockReceiver = vm.runInNewContext(stripTypeScriptTypes(source) + '\nWearMockReceiver', { WearSyncQueue });
test('Mock watch feedback: offline retry, ACK deduplication and stale revision rejection', () => {
  const peer = new WearMockReceiver();
  const event = { eventId: 'watch-1', taskId: 'mock-watch-task', actionId: peer.actionId,
    baseRevision: 1, type: 'start', origin: 'watch', createdAt: 1 };
  assert.equal(peer.feedback(event, false), 'MOCK_PENDING_RETRY');
  assert.equal(peer.queue.pending().length, 1);
  assert.equal(peer.feedback(event, true), 'MOCK_APPLIED_ACK');
  assert.equal(peer.status, 'in_progress');
  assert.equal(peer.queue.pending().length, 0);
  assert.equal(peer.feedback(event, true), 'MOCK_DUPLICATE_ACK');
  assert.equal(peer.feedback({ ...event, eventId: 'old' }, true), 'MOCK_CONFLICT_ACK');
  assert.equal(peer.feedback({ ...event, eventId: 'pause', type: 'pause', baseRevision: 2 }, true), 'MOCK_APPLIED_ACK');
  assert.equal(peer.paused, true);
  assert.equal(peer.feedback({ ...event, eventId: 'complete', type: 'complete', baseRevision: 3 }, true), 'MOCK_APPLIED_ACK');
  assert.equal(peer.status, 'completed');
});
