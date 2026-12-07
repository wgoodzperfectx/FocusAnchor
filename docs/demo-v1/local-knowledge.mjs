import { readFileSync } from 'node:fs';

const overlay = JSON.parse(readFileSync(new URL('./knowledge-approval-overlay.json', import.meta.url), 'utf8'));
const approvedTopics = new Map([
  ['fa09', { name: 'FA09', domain: '09' }],
  ['fa10', { name: 'FA10', domain: '10' }],
  ['profile tone', { name: 'Profile Tone', domain: '05' }],
]);
const domains = new Map([...approvedTopics.values()].map(({ name, domain }) => [name, domain]));

const demoEntries = new Map(
  overlay.entries
    .filter((entry) =>
      overlay.approval.status === 'approved_local_demo_v1' &&
      entry.archiveActiveIndex === true &&
      domains.has(entry.demoTopic) &&
      entry.path.startsWith(`runtime-kb/${domains.get(entry.demoTopic)}-`),
    )
    .map((entry) => [entry.id.toLowerCase(), entry]),
);

const knownIds = new Set(overlay.entries.map((entry) => entry.id.toLowerCase()));

const missingHistory = /(?:没有|无|找不到|查不到|无法读取|无法验证|未授权|不允许读取|不可访问|过期).{0,5}(?:历史|快照|进度|上下文)|(?:历史|快照).{0,5}(?:缺失|不可用|未授权|过期)|history unavailable|history missing|no history/u;
const recoveryRequest = /恢复|续接|接着做|找回|resume|reconstruct/u;
const recallQuestion = /忘了(?:刚才|要做什么|做到哪)|我刚才在(?:做什么|干什么)/u;
const stopRecovery = /(?:不要|别|不用|不想|不再|拒绝|停止|取消|放弃)(?:再|继续|帮我)*(?:回答|恢复|续接|澄清|追问)|(?:结束对话|想结束|到此为止|别再问|别问了|结束)(?:[.!。！\s]|$)|\b(?:do not|don't|stop|cancel)\s+(?:resume|resuming|asking|clarifying|recovery)\b/u;

// Narrower matches come first. A general request to resume cannot imply that history is available.
const routes = [
  ['FA10-S01', /中断前|暂停(?:前|时)|离开(?:前|时)|回来后第一步|恢复计划|resume plan|before (?:a )?break/u],
  ['FA10-S04', /分心后|中断后|任务续接|继续原步骤|恢复(?:刚才的)?任务|找回刚才的任务|接着(?:刚才|做)|恢复上下文|resume task|reconstruct context/u],
  ['profile_emotional_support_preference_004', /支持方式|(?:我想要|我需要|我只要|希望得到)(?:一个)?(?:安慰|澄清|行动建议|暂不提示)|support style/u],
  ['profile_adhd_cognitive_diversity_preference_005', /信息密度|颗粒度|输入方式|提醒方式|认知辅助|information density|shorter steps/u],
  ['profile_personality_tone_recovery_003', /语气|措辞偏好|(?:请|以后|希望|更)(?:用)?(?:简洁|详细|直接|温和)|tone preference|gentler tone|be concise/u],
  ['FA09-S04', /五分钟|[5５]\s*分钟|five[- ]minute|5\s*min/u],
  ['FA09-S05', /分级|难度排序|先易后难|从容易到困难|graded task/u],
  ['FA09-S06', /如果.{1,35}(?:那么|就)|if[- ]then|实施意图|启动线索/u],
  ['FA09-S07', /(?:减少|去掉|关闭|消除).{0,10}(?:干扰|通知)|环境调整|通知干扰|minimi[sz]e distractions/u],
  ['FA09-S02', /拆(?:成|分|解)|分成.{0,10}步骤|可观察.{0,3}步骤|decompos|break.{0,20}(?:down|steps)/u],
  ['FA09-S03', /微步|最小.{0,3}(?:步|动作)|(?:两|二|2)分钟|现在能做|first tiny step|micro[- ]?start/u],
  ['FA09-S01', /不知道.{0,10}(?:开始|先做)|没思路.{0,5}(?:开始|下手)|目标澄清|定义完成|明确.{0,5}(?:产物|目标)|怎么(?:开始|下手)|goal clarification|where to start/u],
];

function normalize(value) {
  return value.normalize('NFKC').trim().toLowerCase();
}

function toHit(entry) {
  return {
    id: entry.id,
    topic: entry.demoTopic,
    title: entry.title,
    guidance: entry.guidance,
    fallback: entry.fallback,
    prohibitedBehavior: entry.prohibitedBehavior,
    provenance: {
      archive: overlay.archive,
      archiveRoot: overlay.archiveRoot,
      archiveSha256: overlay.archiveSha256,
      path: entry.path,
      entrySha256: entry.entrySha256,
      originalReviewStatus: entry.originalReviewStatus,
      originalEvidenceStatus: entry.originalEvidenceStatus,
      originalVersion: entry.originalVersion,
      localApproval: overlay.approval.status,
      sourceTitle: entry.sourceTitle,
      sourceUrl: entry.sourceUrl,
      evidenceLimitations: entry.evidenceLimitations,
    },
  };
}

export function retrieveKnowledge({ query, topic, authorized } = {}) {
  if (authorized !== true) {
    return { status: 'not_authorized', hits: [] };
  }

  const text = typeof query === 'string' ? normalize(query) : '';
  const name = typeof topic === 'string' && normalize(topic).replace(/[\s_-]+/gu, ' ');
  const selectedTopic = approvedTopics.get(name)?.name;
  if (!text || (topic !== undefined && !selectedTopic)) {
    return { status: 'no_match', hits: [] };
  }

  const allowRecovery = !stopRecovery.test(text);
  const inScope = (entry) => entry &&
    (selectedTopic === undefined || selectedTopic === entry.demoTopic) &&
    (allowRecovery || entry.demoTopic !== 'FA10');

  const ids = new Set((text.match(/[a-z][a-z0-9_-]*[a-z0-9]/gu) ?? [])
    .filter((token) => knownIds.has(token) || /^(?:fa\d{2}-s\d+|[pc]\d{2}_\d+)$/u.test(token)));
  if (ids.size > 0) {
    const hits = [...ids].map((id) => demoEntries.get(id)).filter(inScope).map(toHit);
    return { status: hits.length > 0 ? 'matched' : 'no_match', hits };
  }

  const noHistoryEntry = demoEntries.get('fa10-s05');
  const wantsRecall = recallQuestion.test(text) || (recoveryRequest.test(text) && missingHistory.test(text));
  if (wantsRecall && inScope(noHistoryEntry)) {
    return { status: 'matched', hits: [toHit(noHistoryEntry)] };
  }

  for (const [id, pattern] of routes) {
    const entry = demoEntries.get(id.toLowerCase());
    if (inScope(entry) && pattern.test(text)) {
      return { status: 'matched', hits: [toHit(entry)] };
    }
  }
  return { status: 'no_match', hits: [] };
}
