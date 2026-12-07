import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateCapturedAgentArtsSse } from '../scripts/agentarts-validate-capture.mjs';
import { e3PostmanShapeSse, E3_SOURCE_EVENT_ID, E3_CORRELATION_ID } from './fixtures/agentarts-e3-postman-shape.mjs';

const ids = {
  sourceEventId: 'synthetic-event',
  correlationId: 'synthetic-correlation',
  providerVersion: 'v20261117202755'
};
const draft = resultType => ({
  sourceEventId: ids.sourceEventId,
  correlationId: ids.correlationId,
  resultType,
  title: resultType === 'STEP' ? '课堂汇报' : '',
  userGoal: resultType === 'STEP' ? '准备课堂汇报' : '',
  steps: resultType === 'STEP' ? ['列出三点提纲', '收集一条资料'] : [],
  question: resultType === 'CLARIFY' ? '汇报主题是什么？' : '',
  errorCode: resultType === 'ERROR' ? 'INVALID_INPUT' : ''
});
const sse = value => `data: ${JSON.stringify({ event: 'workflow_finished', data: {
  status: { code: 1, desc: 'succeeded' }, execution_id: 'synthetic-execution',
  outputs: { result: JSON.stringify(value) }
} })}\n\ndata: ${JSON.stringify({ event: 'end' })}\n\n`;

test('captured SSE passes existing STEP, CLARIFY and ERROR provider mapping without network', () => {
  for (const resultType of ['STEP', 'CLARIFY', 'ERROR']) {
    const result = validateCapturedAgentArtsSse({ raw: sse(draft(resultType)), ...ids });
    assert.equal(result.executionId, 'synthetic-execution');
    assert.equal(result.resultType, resultType);
    assert.equal(result.planSteps, resultType === 'STEP' ? 2 : 0);
  }
});

test('E3 Postman shape parses responseContent only after a successful terminal event', () => {
  const input = { sourceEventId: E3_SOURCE_EVENT_ID,
    correlationId: E3_CORRELATION_ID, providerVersion: 'e3-shape-test' };
  assert.deepEqual(validateCapturedAgentArtsSse({ raw: e3PostmanShapeSse(), ...input }),
    { executionId: 'sanitized-e3-execution', resultType: 'STEP', planSteps: 2 });
  assert.throws(() => validateCapturedAgentArtsSse({ raw: e3PostmanShapeSse({
    status: { code: 0, desc: 'failed' } }), ...input }));
  assert.throws(() => validateCapturedAgentArtsSse({ raw: e3PostmanShapeSse({
    draft: { correlationId: 'forged' } }), ...input }));
  assert.throws(() => validateCapturedAgentArtsSse({ raw: e3PostmanShapeSse({
    outputKey: 'arbitrary' }), ...input }));
  assert.throws(() => validateCapturedAgentArtsSse({ raw: e3PostmanShapeSse().replace(
    '"responseContent":', '"result":"{}","responseContent":'), ...input }));
  assert.throws(() => validateCapturedAgentArtsSse({ raw: e3PostmanShapeSse({
    outputText: "{'resultType':'STEP'}" }), ...input }));
  assert.throws(() => validateCapturedAgentArtsSse({ raw: e3PostmanShapeSse().replace(
    /data: {"event":"end"}\n\n$/, ''), ...input }));
});

test('captured SSE rejects forged correlation, missing terminal event and undeclared output', () => {
  assert.throws(() => validateCapturedAgentArtsSse({ raw: sse({ ...draft('STEP'),
    correlationId: 'forged' }), ...ids }));
  assert.throws(() => validateCapturedAgentArtsSse({ raw: sse(draft('STEP')).replace(/data: {"event":"end"}\n\n/, ''), ...ids }));
  assert.throws(() => validateCapturedAgentArtsSse({ raw: sse({ ...draft('STEP'), delivered: true }), ...ids }));
});

test('capture CLI reports only a bounded summary from a saved SSE file', () => {
  const folder = mkdtempSync(join(tmpdir(), 'fa-capture-'));
  const file = join(folder, 'synthetic.sse');
  try {
    writeFileSync(file, sse(draft('STEP')));
    const run = spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/agentarts-validate-capture.mjs', import.meta.url)),
      file, ids.sourceEventId, ids.correlationId, ids.providerVersion], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const summary = JSON.parse(run.stdout.trim());
    assert.deepEqual(summary, { status: 'PASS', executionId: 'synthetic-execution',
      resultType: 'STEP', planSteps: 2 });
    assert.equal(run.stdout.includes('课堂汇报'), false);
  } finally {
    rmSync(file, { force: true });
    rmdirSync(folder);
  }
});
