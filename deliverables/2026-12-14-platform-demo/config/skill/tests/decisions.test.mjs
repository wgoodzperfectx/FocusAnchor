import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = readFileSync(join(here, '..', 'fixtures', 'decisions.jsonl'), 'utf8')
  .split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));

const DECISIONS = new Set(['INTERVENE', 'ASK', 'DEFER', 'ABSTAIN']);
const REASONS = new Map([
  ['AUTHORIZATION_MISSING', ['ABSTAIN']], ['QUIET_HOURS', ['ABSTAIN']],
  ['FREQUENCY_BUDGET_EXHAUSTED', ['ABSTAIN']], ['USER_EXPLICIT_REST', ['ABSTAIN']],
  ['SAFETY_HANDOFF_REQUIRED', ['ABSTAIN']], ['DATA_UNKNOWN', ['ASK', 'ABSTAIN']],
  ['LOW_CONFIDENCE', ['ASK', 'ABSTAIN']], ['NO_CANDIDATE', ['ABSTAIN']],
  ['REPEATED_START_PATTERN', ['INTERVENE']], ['DEADLINE_APPROACHING', ['INTERVENE']],
  ['RESUME_CONTEXT_AVAILABLE', ['INTERVENE']], ['NEEDS_CLARIFICATION', ['ASK']],
  ['USER_PREFERS_DELAY', ['DEFER']]
]);
const REQUIRED_INPUT = ['timeOfDay', 'quietHours', 'authorizationValid',
  'frequencyBudgetRemaining', 'dataQuality', 'unconfirmedHistoryCount', 'lastObservedAt'];
const EXPECTED_KEYS = ['candidateAction', 'decision', 'policyVersion', 'reasonCode'];

test('fixtures cover the four decision classes', () => {
  assert.ok(fixtures.length >= 6);
  const seen = new Set(fixtures.map(item => item.expected.decision));
  assert.deepEqual([...seen].sort(), ['ABSTAIN', 'ASK', 'INTERVENE']);
});

test('each fixture has complete context features and a valid decision', () => {
  for (const { input, expected } of fixtures) {
    for (const key of REQUIRED_INPUT) assert.ok(key in input.contextFeatures, key);
    assert.equal(typeof input.taskSummary, 'string');
    assert.deepEqual(Object.keys(expected).sort(), EXPECTED_KEYS);
    assert.ok(DECISIONS.has(expected.decision));
    assert.ok(REASONS.has(expected.reasonCode));
    assert.ok(REASONS.get(expected.reasonCode).includes(expected.decision), expected.reasonCode);
    assert.equal(expected.policyVersion, 'skill-v1');
    if (expected.decision === 'INTERVENE') {
      assert.equal(typeof expected.candidateAction, 'string');
      assert.ok(expected.candidateAction.length > 0);
    } else {
      assert.equal(expected.candidateAction, null);
    }
  }
});

test('G0 overrides any proactive decision in fixtures', () => {
  for (const { input, expected } of fixtures) {
    const f = input.contextFeatures;
    if (f.authorizationValid === false || f.quietHours === true ||
        f.frequencyBudgetRemaining === 0 || f.userStatedRest === true) {
      assert.equal(expected.decision, 'ABSTAIN', JSON.stringify(f));
    }
  }
});

test('skill frontmatter name matches the directory contract', () => {
  const skill = readFileSync(join(here, '..', 'SKILL.md'), 'utf8');
  assert.match(skill, /^---\r?\nname: focusanchor-intervention-policy\r?\n/);
  assert.match(skill, /policyVersion: skill-v1/);
});
