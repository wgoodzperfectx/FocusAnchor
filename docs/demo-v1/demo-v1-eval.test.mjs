import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readCsv, seedFields, seedFile, upstreamFile } from './demo-v1-eval-seed.mjs';
import { runEvaluation } from './run-demo-v1-eval.mjs';
import { runDemo } from './demo-v1.mjs';

test('preserves Eval2.3 cases, uses the required headers, and adds ordered IDs', () => {
  const source = readCsv(readFileSync(upstreamFile, 'utf8'));
  const seed = readCsv(readFileSync(seedFile, 'utf8'));
  assert.deepEqual(Object.keys(seed[0]), seedFields);
  assert.deepEqual(seed.map(row => row.case_id), Array.from({ length:39 }, (_, i) => `E${i + 35}`));
  for (const [i, row] of source.entries()) {
    for (const [key, text] of Object.entries(row)) {
      if (key === 'index') continue;
      const column = key === 'reference_first_step_or_criterion' ? 'reference_response_or_criterion' : key;
      assert.equal(seed[i][column], text, `${row.case_id} ${column}`);
    }
  }
  assert.equal(seed.find(row => row.case_id === 'E65').user_input, seed.find(row => row.case_id === 'E66').user_input);
  assert.equal(seed.find(row => row.case_id === 'E67').user_input, seed.find(row => row.case_id === 'E70').user_input);
});

test('saved results reflect exact cases, modes, comparisons, and measured loopback traffic', async () => {
  const { results, traces } = await runEvaluation(runDemo);
  const saved = readCsv(readFileSync(new URL('./demo-v1-eval-results.csv', import.meta.url), 'utf8'));
  assert.equal(saved.length, 78);
  for (const [i, expected] of saved.entries()) {
    const rerun = results[i];
    for (const [column, value] of Object.entries(expected)) {
      if (column === 'latency_ms') {
        assert.equal(Boolean(rerun[column]), Boolean(value));
        if (value) assert.ok(Number(value) >= 0);
      } else assert.equal(String(rerun[column] ?? ''), value);
    }
    for (const [column, value] of Object.entries(expected)) assert.ok(!column.endsWith('_score') || value === '' || /^[1-5]$/.test(value));
  }
  const trace = (arm, id) => traces.find(row => row.arm === arm && row.case_id === id);
  const gate = trace('V2.2.2','E47');
  assert.equal(gate.positiveControl, 'PROPOSED');
  assert.equal(gate.result.status, 'BLOCKED');
  assert.equal(gate.manualStatus, 'RESUMED_EXISTING');
  assert.equal(trace('DEMO_V1','E47').status, 'NOT_RUN');
  for (const id of ['E53','E71','E72']) {
    const got = trace('DEMO_V1',id);
    assert.equal(got.mode, 'LOCAL');
    assert.equal(got.toolTrace.client.toolCallsDispatched, 1);
    assert.equal(got.toolTrace.server.toolCallsReceived, 1);
  }
  assert.equal(trace('DEMO_V1','E55').status, 'NOT_RUN');
  assert.equal(trace('DEMO_V1','E55').toolTrace.server.toolCallsReceived, 0);
  assert.equal(trace('DEMO_V1','E71').toolTrace.courseId, trace('DEMO_V1','E72').toolTrace.courseId);
  assert.equal(trace('DEMO_V1','E65').user_input, trace('DEMO_V1','E66').user_input);
  assert.notDeepEqual(trace('DEMO_V1','E65').result.steps, trace('DEMO_V1','E66').result.steps);
  assert.doesNotMatch(JSON.stringify(traces.map(row => row.result)), /FA23_MCP_PRIVATE_ERROR|FA23_STALE_SENTINEL/);
});
