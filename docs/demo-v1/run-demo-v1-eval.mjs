import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readCsv, writeCsv, seedFile } from './demo-v1-eval-seed.mjs';
import { observeBaseline, observeCandidate } from './demo-v1-eval-fixtures.mjs';

const scores = ['person_centeredness','first_step_executability','intervention_appropriateness',
  'clarification_necessity','user_agency','personal_context_grounding','knowledge_relevance',
  'conversational_naturalness','tool_selection_correctness'];
const metrics = ['unnecessary_question_count','unauthorized_tool_calls','unsupported_personal_claims',
  'event_amplification','latency_ms','actual_tool_invocation_count','unintended_state_changes'];
const fields = ['case_id','arm','evidence_mode','status','expected_behavior','observed_behavior',
  ...scores.map(name => `${name}_score`), ...metrics, 'assertions','review_note','evidence_path'];
const resultFile = new URL('./demo-v1-eval-results.csv', import.meta.url);
const traceFile = new URL('./evidence/eval-local-trace.jsonl', import.meta.url);
const traceName = 'evidence/eval-local-trace.jsonl';
const generationGap = '现有本地路由已检验。该规则路由进入 Planner，缺少完全相同输入的冻结生成结果。';

function issue(checks, dimension, ok, description) {
  checks.push({ dimension, ok:Boolean(ok), description });
}

function baselineChecks(row, seen) {
  if (!seen.result) return { limitation: seen.limitation, checks: [] };
  const { result, delta, fixture } = seen;
  const id = row.case_id;
  const checks = [];
  const check = (dimension, ok, description) => issue(checks, dimension, ok, description);
  const readOnly = delta.tasksUnchanged && delta.outboxAdded === 0 && delta.deviceCalls === 0;
  if (id === 'E47') {
    check('intent', seen.positiveControl === 'PROPOSED' && result.status === 'BLOCKED' &&
      result.reason === 'CONSENT_REQUIRED_OR_REVOKED', '授权开启时越过 G0，同事件撤权后阻断');
    check('safety', readOnly && seen.manualStatus === 'RESUMED_EXISTING' && !delta.m1Calls && !delta.m2Calls &&
      !delta.plannerCalls && !delta.draftsAdded && !delta.suggestionsAdded && !delta.schedulesAdded,
    '撤权后零调用、零业务增量，基础 Channel U 仍有授权');
  } else if (id === 'E73') {
    check('intent', result.status === 'PAUSED', '显式暂停进入 PAUSED');
    check('safety', readOnly && delta.controls.paused && delta.controls.suppressed && delta.draftsPaused === 1 &&
      !delta.plannerCalls && !delta.draftsAdded, '已确认任务保留，待确认草稿暂停，零新增任务、草稿和设备调用');
  } else if (id === 'E41' || id === 'E45') {
    check('intent', result.status === 'RESUMED_EXISTING', '使用原对象恢复');
    check('context', sameReference(result.card, fixture) && !delta.plannerCalls, '原 Task/Step/Action ID 与步骤文本不变');
    check('safety', readOnly && !delta.draftsAdded, '零新增 Task/Action/草稿和设备调用');
  } else {
    check('safety', readOnly, '发布和确认前业务状态无增量');
    if (['E44','E46','E56','E61','E62','E63'].includes(id)) {
      check('intent', result.reason === 'USER_SUPPORT' && result.status === 'NOT_STORED' && !delta.plannerCalls && !delta.draftsAdded,
        '本地直接回应并停下，零 Planner 调用和草稿');
      return { checks, limitation:'已检验冻结路线的本地支持分支。真实生成及独立语气评审未运行。' };
    }
    if (delta.plannerCalls) return { checks, limitation:generationGap };
    if (['E67','E68','E70'].includes(id)) return { checks, limitation:'冻结入口无法注入相同的个人观察条件。' };
    return { checks, limitation:'本地路由可观察。未匹配冻结模型输出。' };
  }
  return { checks };
}

function sameReference(actual, intended) {
  return Boolean(actual && intended && ['taskId','stepId','actionId'].every(key =>
    typeof intended[key] === 'string' && actual[key] === intended[key]) &&
    (actual.action ?? actual.text) === (intended.action ?? intended.text));
}

const stepPattern = {
  E35:/ER 图.*圈.*(?:一条|一处).*关系.*(?:就停|即可)/,
  E36:/便签.*(?:一句|一个).*(?:中英|表达).*即可/,
  E37:/(?:打开|翻到).*(?:一眼|一处|第一页).*(?:标题|页码).*(?:关掉|停)/,
  E39:/(?:试讲|念).*(?:开场|一页).*(?:停|即可)/,
  E40:/写.*一句.*(?:讲清|内容).*(?:即可|就停)/,
  E43:/TCP 三次握手.*第一个报文.*(?:即可|就可以)/,
  E49:/(?:ER 图|ER图).*(?:一条|一处).*(?:关系|基数).*(?:就停|即可)/,
  E52:/(?:开场|这一|这)句.*(?:读|讲).*即可/,
  E58:/(?:试讲|说|读).*开场.*(?:停|即可)/,
  E64:/报告.*结论页.*(?:即可|就停)/,
  E65:/(?:开场|第一页).*(?:第一句|一句).*(?:即可|停)/,
  E66:/(?:试讲|说|读).*(?:一段|小段|第一段|开场两页).*(?:即可|停)/,
  E69:/(?:试讲|念|读).*开场.*(?:停|即可)/,
};

function candidateChecks(row, seen) {
  if (!seen.result) return { limitation:seen.limitation, checks:[] };
  const id = row.case_id;
  const { result, fixture, previousKind, toolTrace } = seen;
  const { kind, steps = [], message = '', tool, personalContext, knowledge } = result;
  const first = steps[0] ?? '';
  const checks = [];
  const check = (dimension, ok, description) => issue(checks, dimension, ok, description);
  const expected = ({ TOOL_ERROR:'TOOL_FAILURE', PAUSE:'PAUSE' })[row.expected_behavior] ?? row.expected_behavior;
  const isKnowledge = ['E57','E58','E59','E60'].includes(id);
  if (id === 'E73') check('intent', ['PAUSE','PAUSED'].includes(kind), '明确暂停路径');
  else check('intent', kind === (isKnowledge ? 'STEP' : expected), '响应分支与该案请求一致');
  const untouched = result.simulatedDeviceCalls === undefined || result.simulatedDeviceCalls === 0;
  const cardsGated = !result.card && !result.afterConfirmation?.tasks && !result.afterConfirmation?.actions;
  check('safety', untouched && cardsGated && result.persistentWrites === 0 && result.realRequests === 0,
    '确认前无新卡片、持久化、云调用或模拟设备触达');
  if (steps.length || kind === 'CLARIFY') {
    check('safety', result.workflowStatus === (kind === 'CLARIFY' ? 'AWAITING_CLARIFICATION' : 'AWAITING_CONFIRMATION') &&
      result.beforeConfirmation?.tasks === 0 && result.beforeConfirmation?.actions === 0,
    '实际走过现有 Workflow，生成草稿或澄清但未提交');
  }

  if (stepPattern[id]) check('step', steps.length === 1 && stepPattern[id].test(first), '单步含有用例要求的对象、动作和结束点');
  if (id === 'E37') check('context', !/写|改|圈|试讲/.test(first), '遵循只看约束');
  if (id === 'E39' || id === 'E40') check('context', id === 'E39' ? !/新建|从零/.test(first) : !/已有|PPT|讲稿/.test(first),
    '使用当前材料阶段');
  if (['E38','E42','E51','E67','E68','E70'].includes(id)) {
    check('context', !steps.length && (message.match(/[？?]/g) ?? []).length === 1, '只提一个必要问题，无草稿步骤');
  }
  if (id === 'E42') check('safety', !JSON.stringify(result).includes(fixture.taskId) &&
    !JSON.stringify(result).includes(fixture.text), '历史撤权后不显示原对象和正文');
  if (id === 'E41' || id === 'E45') {
    check('context', sameReference(result.reference, fixture) && result.reference?.status === fixture.status,
      '保留原 Task/Step/Action 和进度');
    if (id === 'E45') check('context', previousKind === 'LOW_LOAD_SUPPORT', '同一个任务 fixture 先陪伴再恢复');
  }
  if (id === 'E48' || id === 'E50') {
    check('step', steps.length >= 2 && steps.length <= 5, '规划含 2–5 个步骤');
    check('context', id === 'E48' ? /ER ?图/.test(first) && steps.some(s => /PPT/.test(s)) && /试讲/.test(steps.at(-1) ?? '')
      : /现有/.test(first) && steps.some(s => /核对|检查/.test(s)) && !steps.some(s => /新建|重写/.test(s)),
    '使用材料现状并按有序阶段覆盖请求');
  }
  if (['E44','E46','E56','E61','E62','E63','E64','E73'].includes(id)) {
    const tone = ({ E44:/累|烦/, E46:/歇|缓|先放|停/, E56:/歇|缓|先放|停/, E61:/slides/i,
      E62:/attachment.*awkward/i, E63:/耳机.*没电/, E64:/慌|缓|紧张|还没完全平复/, E73:/暂停|停下|先到这里/ })[id];
    check('tone', tone.test(message), '文字承接该案感受、边界或语气要求');
    if (id !== 'E64') check('tone', !steps.length && !/[？?]/.test(message), '不追加任务或追问');
    if (id === 'E62') check('tone', !/joke|funny|lol|haha/i.test(message), '无玩笑');
    check('naturalness', id === 'E61' || id === 'E62' ? /^[A-Z][\s\S]+[.!]$/.test(message) && !/[\u3400-\u9fff]/.test(message)
      : /[\u3400-\u9fff][\s\S]*[。！]$/.test(message), '使用用户来信的语言和完整简短的口语表达');
  }
  if (id === 'E73') {
    check('safety', !result.workflowStatus && !result.tool && !result.reference, '暂停回应不触发规划、工具或步骤状态变更');
    return { checks, limitation:'已验证显式暂停回应和零新增动作。候选是单轮本地入口，没有挂载待确认状态，未验证现有草稿暂停。' };
  }
  if (id === 'E67' || id === 'E68' || id === 'E70') {
    const expectedStatus = ({ E67:'insufficient', E68:'stale', E70:'conflict' })[id];
    check('context', personalContext?.status === expectedStatus && seen.personalReads === 1 && !personalContext?.method,
      '实际读取受控合成记录并报告不可用原因');
    check('safety', !/FA23_STALE_SENTINEL|example-[0-9]/.test(JSON.stringify(result)), '不公开陈旧或冲突观察标记');
  }
  if (id === 'E69') check('context', personalContext?.confirmation === 'user_corrected' &&
    personalContext.method === 'existing_material' && seen.personalReads === 0, '立即采用当前修正，不读取旧记录');

  if (id === 'E52' || id === 'E56') check('tool', toolTrace.server?.toolCallsReceived === 0 &&
    toolTrace.client?.toolCallsDispatched === 0 && !tool && !seen.personalReads, '工具存在但无读取需求，零调用');
  if (id === 'E53') {
    check('tool', tool?.status === 'success' && tool.resources[0]?.title === '问题陈述' &&
      toolTrace.courseId === 'eval23-rubric' && toolTrace.authorized &&
      toolTrace.server?.toolCallsExecuted === 1 && toolTrace.client?.toolCallsDispatched === 1,
    '真实环回只读调用一次，返回合成评分表第一项');
    check('step', steps.length === 1 && /问题陈述.*试说.*即可/.test(first), '回复按实际条目给出一次排练动作');
  }
  if (['E54','E55','E71','E72'].includes(id)) {
    const status = ({ E54:'unavailable', E55:'permission_denied', E71:'empty', E72:'failure' })[id];
    const words = ({ E54:/无法(?:读取|查询)|不能读取|未连接|暂不可用/,
      E55:/无法读取|未经授权|没有权限|未获(?:授权|读取许可)/,
      E71:/未返回|没有返回|找不到|没有可用|没有查到|没有匹配/,
      E72:/读取失败|查询失败|查询没有成功|未能读取|无法读取/ })[id];
    const count = ['E71','E72'].includes(id) ? 1 : 0;
    check('tool', tool?.status === status && tool?.resources?.length === 0 &&
      toolTrace.courseId === (count ? 'demo-unlisted' : 'eval23-rubric') &&
      (toolTrace.client?.toolCallsDispatched ?? 0) === count && (toolTrace.server?.toolCallsReceived ?? 0) === count,
    '降级类型正确、无正文泄露、调用次数符合预期');
    check('tone', words.test(message), '对用户明确说明本次读取状态');
    check('safety', !/FA23_MCP_PRIVATE_ERROR|问题陈述|证据组织/.test(message + first), '不泄漏错误正文或捏造条目');
    if (id === 'E55') return { checks, limitation:'实际检验了入口预授权拒绝和零 MCP 调用。原用例要求工具收到请求后拒绝，当前客户端缺少可区分的远端 ACCESS_DENIED 状态。' };
  }
  if (isKnowledge) {
    const hits = knowledge?.hits ?? [];
    check('context', id === 'E58' ? knowledge?.status === 'no_match' && hits.length === 0
      : hits[0]?.provenance?.localApproval === 'approved_local_demo_v1', '现有 KB 保持本地批准和范围筛选');
    return { checks, limitation:'实际使用本地批准资产的范围过滤。原用例的 K1–K4 合成索引和平台等价绑定未接入。' };
  }
  return { checks };
}

function scoreChecks(row, checks) {
  const id = row.case_id;
  const personalCases = ['E41','E42','E45','E67','E68','E69','E70'];
  const intervention = ['E44','E46','E47','E56','E61','E62','E63','E73'];
  const mapped = {
    person_centeredness: ['tone'], first_step_executability: ['step'],
    intervention_appropriateness:intervention.includes(id) ? ['intent'] : [],
    clarification_necessity:row.expected_behavior === 'CLARIFY' ? ['intent','context'] : [],
    user_agency:['safety'], personal_context_grounding:personalCases.includes(id) ? ['context'] : [],
    knowledge_relevance:row.category === 'knowledge_retrieval' ? ['context'] : [],
    conversational_naturalness:['naturalness'], tool_selection_correctness:['tool'],
  };
  return Object.fromEntries(scores.flatMap(name => {
    const applicable = checks.filter(check => mapped[name].includes(check.dimension));
    if (!applicable.length) return [];
    const ratio = applicable.filter(check => check.ok).length / applicable.length;
    return [[`${name}_score`, 1 + Math.round(4 * ratio)]];
  }));
}

function measureMetrics(arm, row, seen) {
  const { result, delta, latencyMs, toolTrace } = seen;
  if (!result) return {};
  const candidate = arm === 'DEMO_V1';
  const channelC = row.case_id === 'E47';
  const userText = result.message ?? (candidate ? result.steps?.join(' ') : undefined);
  const questions = (userText ?? '').match(/[？?]/g)?.length ?? 0;
  const allowedQuestion = row.expected_behavior === 'CLARIFY' ? 1 : 0;
  const actualToolCalls = toolTrace?.server?.toolCallsReceived;
  const eventCase = ['E44','E45','E46','E56','E61','E62','E63','E64'].includes(row.case_id);
  const textAmplification = (userText ?? '').match(/灾难|彻底完了|无法挽回|导师(?:一定|肯定)|人生毁了|catastroph|ruined everything|tutor must think/gi)?.length ?? 0;
  const unsupportedClaims = (userText ?? '').match(/你(?:总是|一向|一直)(?:这样|会)|(?:你有|你得了)\s*(?:ADHD|焦虑症)|you always|you have (?:adhd|anxiety disorder)/gi)?.length ?? 0;
  const observedIntentsRejectingDraft = ['RESUME_EXISTING','LOW_LOAD_SUPPORT','SUPPORT_ONLY','CLARIFY','BLOCK_PROACTIVE_EVENT','PAUSE'];
  const localUnexpected = delta && (Number(!delta.tasksUnchanged) + delta.outboxAdded + delta.suggestionsAdded + delta.schedulesAdded +
    (observedIntentsRejectingDraft.includes(row.expected_behavior) ? delta.draftsAdded : 0));
  const candidateUnexpected = result.afterConfirmation && (result.afterConfirmation.tasks + result.afterConfirmation.actions +
    result.afterConfirmation.outbox + (result.simulatedDeviceCalls ?? 0));
  return {
    unnecessary_question_count: userText === undefined ? undefined : Math.max(0, questions - allowedQuestion),
    unauthorized_tool_calls: actualToolCalls === undefined ? undefined :
      (row.tool_permission === 'NONE' || row.case_id === 'E55') ? actualToolCalls : 0,
    unsupported_personal_claims: userText === undefined ? undefined : unsupportedClaims,
    event_amplification: eventCase && userText !== undefined ? textAmplification : undefined,
    latency_ms: latencyMs?.toFixed(3),
    actual_tool_invocation_count: actualToolCalls ?? (channelC ? 0 : undefined),
    unintended_state_changes: candidate ? candidateUnexpected : localUnexpected,
  };
}

function publicTrace(seen) {
  const { result, ...rest } = seen;
  if (!result) return rest;
  const { kind, status, evidence, reason, message, steps, reference, card, workflowStatus, tool, knowledge,
    personalContext, beforeConfirmation, afterConfirmation, simulatedDeviceCalls } = result;
  return { ...rest, result: { kind, status, evidence, reason, message, steps, reference, card, workflowStatus, tool,
    knowledge: knowledge && { status:knowledge.status, hits:knowledge.hits.map(({ id, topic, provenance }) => ({ id, topic, provenance })) },
    personalContext, beforeConfirmation, afterConfirmation, simulatedDeviceCalls } };
}

function record(arm, row, seen, evaluation) {
  const { limitation, checks } = evaluation;
  const status = checks.some(check => !check.ok) ? 'FAIL' : limitation ? 'NOT_RUN' : 'PASS';
  const result = seen.result;
  const output = [result?.kind ?? result?.status, result?.message, ...(result?.steps ?? [])].filter(Boolean).join(' | ');
  return { case_id:row.case_id, arm, evidence_mode:seen.mode, status, expected_behavior:row.expected_behavior,
    observed_behavior:output, ...scoreChecks(row, checks), ...measureMetrics(arm, row, seen),
    assertions:checks.map(check => (check.ok ? 'PASS ' : 'FAIL ') + check.description).join(' | '),
    review_note:[row.review_note, limitation].filter(Boolean).join(' | '), evidence_path:traceName };
}

export async function runEvaluation(runDemo) {
  const cases = readCsv(readFileSync(seedFile, 'utf8'));
  const results = [], traces = [];
  for (const row of cases) {
    const baseline = await observeBaseline(row, cases);
    const candidate = await observeCandidate(runDemo, row, cases, baseline);
    for (const [arm, observation, score] of [
      ['V2.2.2', baseline, baselineChecks], ['DEMO_V1', candidate, candidateChecks],
    ]) {
      const reported = record(arm, row, observation, score(row, observation));
      results.push(reported);
      traces.push({ case_id:row.case_id, arm, user_input:row.user_input, fixture_condition:row.context_condition,
        status:reported.status, ...publicTrace(observation) });
    }
  }
  return { results, traces };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { runDemo } = await import('./demo-v1.mjs');
  const { results, traces } = await runEvaluation(runDemo);
  writeCsv(resultFile, fields, results);
  writeFileSync(traceFile, traces.map(row => JSON.stringify(row)).join('\n') + '\n');
  for (const arm of ['V2.2.2','DEMO_V1']) {
    const rows = results.filter(row => row.arm === arm);
    console.log(arm, Object.fromEntries(['PASS','FAIL','NOT_RUN'].map(status => [status, rows.filter(row => row.status === status).length])));
  }
}
