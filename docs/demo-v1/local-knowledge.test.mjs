import assert from 'node:assert/strict';
import test from 'node:test';

async function retrieve(input) {
  const { retrieveKnowledge } = await import('./local-knowledge.mjs');
  return retrieveKnowledge(input);
}

for (const [query, topic, expectedId] of [
  ['数据结构课程作业不知道从哪里开始', 'FA09', 'FA09-S01'],
  ['把数据结构作业拆成可观察的步骤', 'FA09', 'FA09-S02'],
  ['给我一个现在能做的微步', 'FA09', 'FA09-S03'],
  ['我想先试五分钟', 'FA09', 'FA09-S04'],
  ['恢复中断后继续原步骤', 'FA10', 'FA10-S04'],
  ['没有历史，但我想恢复刚才的任务', 'FA10', 'FA10-S05'],
  ['请用温和的语气解释这次错误', 'Profile Tone', 'profile_personality_tone_recovery_003'],
  ['我希望支持方式为行动建议', 'PROFILE_TONE', 'profile_emotional_support_preference_004'],
  ['请使用短步骤和低信息密度', 'Profile Tone', 'profile_adhd_cognitive_diversity_preference_005'],
]) {
  test(query, async () => {
    const result = await retrieve({ query, topic, authorized: true });
    assert.equal(result.status, 'matched');
    assert.equal(result.hits[0].id, expectedId);
    assert.ok(result.hits[0].guidance.trim().length > 0);
  });
}

test('requires an explicit boolean authorization', async () => {
  for (const authorized of [undefined, false, 1, 'true']) {
    assert.deepEqual(await retrieve({ query: 'FA09-S01', authorized }), {
      status: 'not_authorized',
      hits: [],
    });
  }
});

test('refusal stops FA10, including an otherwise valid exact ID', async () => {
  for (const query of ['我拒绝继续澄清 FA10-S05', '不要恢复刚才的任务', '不想恢复 FA10-S04']) {
    assert.deepEqual(await retrieve({ query, topic: 'FA10', authorized: true }), {
      status: 'no_match',
      hits: [],
    });
  }
});

test('stays within the approved local demo subset and selected topic', async () => {
  for (const query of ['FA10-S02', 'FA10-S03', 'C03_01', 'P03_01', 'privacy_who_health_ai_governance_001',
    'profile_synthetic_dialogue_privacy_001', 'ehr_adhd_ehr_boundary_001', '今天天气怎么样']) {
    assert.deepEqual(await retrieve({ query, authorized: true }), { status: 'no_match', hits: [] });
  }
  for (const topic of ['FA09', 'unknown']) {
    assert.deepEqual(await retrieve({ query: 'FA10-S04', topic, authorized: true }), {
      status: 'no_match', hits: [],
    });
  }
});

test('returns new deterministic results with original file and evidence provenance', async () => {
  const input = { query: 'ｆａ１０－ｓ０１', authorized: true };
  const first = await retrieve(input);
  assert.equal(first.hits[0].id, 'FA10-S01');
  const { provenance } = first.hits[0];
  assert.equal(provenance.archive, 'Zeng-C/FocusAnchor_Knowledge_Base_V2.0_Final.zip');
  assert.equal(provenance.archiveSha256, 'c047e30de074f97b99400b4deab4c580b31dbeb066691fc01c6716441f358ace');
  assert.equal(provenance.path, 'runtime-kb/10-分心恢复与任务续接库/entries/FA10-S01_resume_plan.md');
  assert.match(provenance.entrySha256, /^[a-f0-9]{64}$/);
  assert.equal(provenance.originalReviewStatus, 'needs_source_verification');
  assert.equal(provenance.originalEvidenceStatus, 'abstract_verified');
  assert.equal(provenance.localApproval, 'approved_local_demo_v1');
  assert.equal(provenance.sourceUrl, 'https://doi.org/10.1287/orsc.2017.1184');
  assert.deepEqual(first, await retrieve(input));
  provenance.originalEvidenceStatus = 'altered';
  assert.equal((await retrieve(input)).hits[0].provenance.originalEvidenceStatus, 'abstract_verified');
});

test('FA10 missing history alone does not trigger recovery', async () => {
  assert.deepEqual(await retrieve({ query: '没有历史，快照过期了', topic: 'FA10', authorized: true }), {
    status: 'no_match', hits: [],
  });
});

test('FA10 explicit refusal with intervening language stops recovery', async () => {
  assert.deepEqual(await retrieve({ query: '请不要再恢复了 FA10-S05', topic: 'FA10', authorized: true }), {
    status: 'no_match', hits: [],
  });
});
