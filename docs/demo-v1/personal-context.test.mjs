import test from 'node:test';
import assert from 'node:assert/strict';
import { createPersonalContext } from './personal-context.mjs';

const category = 'data-structures';
const record = (day, extra = {}) => ({ id: 'record-' + day, category, state: 'started',
  method: 'course_portal', occurredAt: '2026-' + day + 'T12:00:00Z', source: 'SYNTHETIC_CONTEXT', ...extra });
const fresh = [record('12-01'), record('12-02'), record('12-03')];
const request = { category, authorized: true };
function fixture(rows = fresh) {
  let reads = 0;
  let authorized = true;
  const adapter = createPersonalContext({ now: () => new Date('2026-12-06T12:00:00Z'),
    readObservations: async () => { reads++; return rows; }, isAuthorized: () => authorized });
  return { adapter, reads: () => reads, revoke: () => { authorized = false; } };
}

test('default-off and denied authorization never read the source', async () => {
  const {adapter, reads, revoke} = fixture();
  assert.equal((await adapter.query(request)).status, 'denied');
  adapter.setEnabled(true);
  assert.equal((await adapter.query({ ...request, authorized: false })).status, 'denied');
  revoke();
  assert.equal((await adapter.query(request)).status, 'denied');
  assert.equal(reads(), 0);
});

test('three distinct evening starts carry observation provenance and lifecycle counts', async () => {
  const {adapter} = fixture([...fresh, record('12-04', { state: 'completed' }), record('12-05', { state: 'paused' })]);
  adapter.setEnabled(true);
  const result = await adapter.query(request);
  assert.equal(result.status, 'matched');
  assert.equal(result.source, 'SYNTHETIC_CONTEXT');
  assert.equal(result.timeBucket, 'evening');
  assert.equal(result.observationCount, 3);
  assert.deepEqual(result.observationIds, fresh.map(row => row.id));
  assert.deepEqual(result.countsByState, { started: 3, paused: 1, completed: 1 });
});

test('one day, stale observations, and conflicting patterns do not become suggestions', async () => {
  const options = [
    [[fresh[0], {...fresh[0], id: 'another'}], 'insufficient'],
    [ ['11-17','11-19','11-21'].map(day => record(day)), 'stale' ],
    [[...fresh, ...['12-02','12-03','12-04'].map(day => record(day, { id: 'b-' + day, method: 'blank_note' }))], 'conflict']
  ];
  for (const [rows, status] of options) {
    const {adapter} = fixture(rows);
    adapter.setEnabled(true);
    assert.equal((await adapter.query(request)).status, status);
  }
});

test('reject and user correction override aggregation without reading history', async () => {
  const {adapter, reads} = fixture();
  adapter.setEnabled(true);
  adapter.setFeedback(category, { decision: 'reject' });
  assert.equal((await adapter.query(request)).status, 'suppressed');
  adapter.setFeedback(category, { decision: 'correct', method: 'blank_note' });
  const result = await adapter.query(request);
  assert.deepEqual([result.source, result.method, result.observationCount], ['USER_PROVIDED', 'blank_note', 0]);
  assert.equal(reads(), 0);
});

test('revocation during an asynchronous read prevents the result from leaving the adapter', async () => {
  let release;
  const adapter = createPersonalContext({ readObservations: () => new Promise(resolve => { release = resolve; }),
    isAuthorized: () => true, now: () => new Date('2026-12-06T12:00:00Z') });
  adapter.setEnabled(true);
  const processing = adapter.query(request);
  adapter.setEnabled(false);
  release(fresh);
  assert.deepEqual(await processing, { status:'denied', methodOrigin:'RULE' });
});

test('a hung local observation read times out without supplying personal claims', async () => {
  let signal;
  const adapter = createPersonalContext({ readObservations: request => {
    signal = request.signal;
    return new Promise(() => {});
  }, timeoutMs: 5, isAuthorized: () => true });
  adapter.setEnabled(true);
  assert.deepEqual(await adapter.query(request), { status: 'unavailable', methodOrigin: 'RULE' });
  assert.equal(signal.aborted, true);
});
