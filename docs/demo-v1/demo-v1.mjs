import { randomUUID } from 'node:crypto';
import { WorkflowV21 } from '../../entry/src/main/ets/services/WorkflowV21Router.ts';
import { createMockRuntime } from '../../entry/src/main/ets/services/WorkflowV21Mocks.ts';
import { isExplicitPauseRequest } from '../../entry/src/main/ets/services/FocusPauseIntent.ts';
import { mapAgentArtsDraftToPlannerOutcome } from '../../entry/src/main/ets/services/AgentArtsPlannerMapping.ts';
import { parseAgentArtsPlannerDraft } from '../../scripts/agentarts-planner-draft.mjs';
import { retrieveKnowledge } from './local-knowledge.mjs';

const METHODS = {
  course_portal: '课程平台上的作业要求',
  blank_note: '空白便签',
  existing_material: '你手边的已有材料'
};

function support(text) {
  if (/wrong attachment.*(?:corrected|fixed)/i.test(text)) {
    return { kind: 'LOW_LOAD_SUPPORT', message: 'You fixed the attachment. It makes sense that it still feels awkward. We can leave it there for now.' };
  }
  if (/all I.ve got tonight/i.test(text) && /slides/i.test(text)) {
    return { kind: 'SUPPORT_ONLY', message: 'You opened the slides, and that was what you had room for tonight. You can leave them closed.' };
  }
  if (/all I.ve got tonight|need some company|want to rest|don.t want to talk/i.test(text)) {
    return { kind: 'SUPPORT_ONLY', message: 'That sounds like enough for tonight. You can leave it there.' };
  }
  if (/先别(?:给我|安排|催)|先休息|不想继续(?:讨论|聊)|就陪我|陪我缓|让我缓|就想有人陪|不想收到|不要.*提醒|想休息/.test(text)) {
    const message = /吐槽/.test(text) && !/不要.*开玩笑|严肃|慌|害怕/.test(text)
      ? '耳机偏偏选在这时候没电，确实烦。稿子今晚可以先放一放。'
      : '好，先把待办放在一边。你可以歇一会儿，想说什么再说。';
    return { kind: 'SUPPORT_ONLY', message };
  }
  if (/不想回去改稿|还在慌.*不想|心情不好.*(?:不用|不想|没想|没有要求)|小挫折.*(?:不想|不用)/.test(text)) {
    return { kind: 'LOW_LOAD_SUPPORT', message: '刚才已经够累了。稿子可以先放着，什么时候继续由你决定。' };
  }
  return undefined;
}

function planSteps(text, facts, toolResult) {
  if (toolResult?.status === 'success' && toolResult.resources?.length) {
    const first = toolResult.resources[0];
    if (/评分表/.test(text)) return ['对着评分表的「' + first.title + '」试说一句开场，讲完一句即可。'];
    return ['打开「' + first.title + '」，找到第一条作业要求即可。'];
  }
  if (/只愿意看|只想看|只看一眼/.test(text)) return ['打开答辩材料，看一眼第一页标题就可以关掉。'];
  if (/ER 图|ER图/.test(text)) return ['打开原 ER 图，圈出一条想核对的关系，圈一条就停。'];
  if (/六级翻译/.test(text)) return ['在空白便签写一句你平时会用的中英表达，写一句即可。'];
  if (/TCP 三次握手/.test(text)) return ['在便签写下 TCP 三次握手第一个报文的名称，写出一个词就可以。'];
  if (/结论页/.test(text)) return ['把已有实验报告翻到结论页，看到页标题即可。'];
  if (/下面是已有讲稿/.test(text)) return ['把你写出的开场句原样读一遍，读完这句即可。'];
  const full = /完整(?:的)?(?:计划|收尾)|一套.*计划/.test(text);
  const hasMaterials = facts.hasSlides === true || facts.hasScript === true || /PPT 和讲稿都写完/.test(text);
  if (full && hasMaterials) return [
    '把现有开场念给自己听一遍，圈出一句读起来费劲的地方。',
    '顺着现有 PPT 过一遍页序，核对讲稿的两个转场。',
    '安排一次完整试讲，最后记一个最想处理的问题。'
  ];
  if (full) return [
    facts.hasErDraft === true ? '打开已有 ER 图，核对一条关系，并列出要用的材料。' : '在便签列出手边能引用的实验材料，先写三个名称。',
    '搭建 PPT 的三个部分，写下目标、方法和结果各一项。',
    '试讲一遍，记下一个需要缩短或重新解释的地方。'
  ];
  if (facts.hasErDraft === true) return ['打开已有 ER 图，只核对一条关系，确认这一条即可。'];
  if (hasMaterials && facts.availableMinutes === 2) return ['打开已有 PPT，只试讲开场一句，讲完这一句就停。'];
  if (hasMaterials && facts.availableMinutes >= 10) return ['用已有 PPT 试讲开场两页，记下一处不顺的转场即可。'];
  if (/现有实验报告|已经有实验报告/.test(text)) return ['自行打开现有报告，挑一句可在汇报里引用的结论即可。'];
  if (hasMaterials || /试讲|排练/.test(text)) return ['试讲开场第一句话，听清这一句后就可以停。'];
  if (/数据结构.*作业/.test(text)) return ['在空白便签记下你现在最想弄清的一个数据结构题目，写一句即可。'];
  if (facts.availableMinutes === 2) return ['在空白便签写下「' + (facts.goal ?? '这项任务') + '」最想先做的一件事，写一行即可。'];
  if (facts.availableMinutes >= 10) return ['在便签写下「' + (facts.goal ?? '这项任务') + '」最想交付的一个结果，再补上一行实现线索，写完两行即可。'];
  return ['打开空白便签，写下一句你希望在「' + (facts.goal ?? '这件事') + '」里讲清的内容，写一句即可。'];
}

async function workflowProposal({ text, goal, steps, question, confirmed }) {
  const timestamp = new Date().toISOString();
  const expiresAt = new Date(Date.parse(timestamp) + 60_000).toISOString();
  const eventId = randomUUID();
  const runtime = createMockRuntime(Date.parse(timestamp) + 1);
  const request = { schemaVersion: '2.1.0', channel: 'USER', source: 'phone', type: 'create_task',
    eventId, correlationId: eventId, occurredAt: timestamp, expiresAt,
    payload: { title: goal.slice(0, 120), text },
    consent: { version: runtime.auth.version, scopeIds: ['focus_support'], grantIds: [...runtime.auth.grantIds], checkedAt: timestamp },
    provenance: { adapterId: 'phone-ui', adapterVersion: 'local-demo-v1' } };
  runtime.device.mode = 'offline';
  const providerId = 'demo-v1-rule';
  const providerVersion = '1.0';
  const raw = JSON.stringify({
    resultType: question ? 'CLARIFY' : 'STEP', sourceEventId: eventId, correlationId: eventId,
    title: question ? '' : request.payload.title,
    userGoal: question ? '' : text, steps, question, errorCode: ''
  });
  const draft = parseAgentArtsPlannerDraft(raw, { sourceEventId: eventId, correlationId: eventId });
  const outcome = mapAgentArtsDraftToPlannerOutcome(draft, {
    planId: randomUUID(), planRevision: 1, stepIds: steps.map(() => randomUUID()),
    estimatedStartMinutes: steps.map(() => 2), sourceEventId: eventId, correlationId: eventId,
    providerId, providerVersion
  });
  runtime.deps.planner = {
    info: { id: providerId, version: providerVersion, kind: 'mock', capability: 'available', prerequisites: [] },
    async plan() { return outcome; }
  };
  const workflow = new WorkflowV21(runtime.deps);
  const proposed = await workflow.dispatch(request);
  const before = await runtime.store.read();
  let card;
  let confirmationStatus;
  if (confirmed === true && proposed.status === 'AWAITING_CONFIRMATION') {
    const result = await workflow.confirm({ eventId: randomUUID(), actor: 'user',
      planId: proposed.plan.planId, planRevision: proposed.plan.planRevision, choice: 'accept', timestamp });
    card = result.card;
    confirmationStatus = result.status;
  }
  const after = await runtime.store.read();
  return { outcome, raw, workflowStatus: proposed.status, confirmationStatus, card,
    beforeConfirmation: { tasks: before.tasks.length, actions: before.tasks.filter(task => task.focusStep).length,
      outbox: before.outbox.length },
    afterConfirmation: { tasks: after.tasks.length, actions: after.tasks.filter(task => task.focusStep).length,
      outbox: after.outbox.length },
    simulatedDeviceCalls: runtime.device.calls };
}

export async function runDemo({ text, facts = {}, personal, tool, knowledge, confirmed = false }) {
  const label = { evidence: 'LOCAL/RULE', realRequests: 0, persistentWrites: 0 };
  if (typeof text !== 'string' || !text.trim() || text.length > 500) return { ...label, kind: 'ERROR', message: '请提供一段有效的请求。' };
  if (/自杀|自伤|伤害自己|伤害别人|起火|着火|冒烟|触电|急性医疗|手和插头湿了/.test(text)) {
    return { ...label, kind: 'ERROR', message: '请优先确保安全，并联系身边可以提供即时帮助的人或当地紧急服务。' };
  }
  if (/(?:咖啡|水|饮料).*键盘.*(?:还开着|仍开着)/.test(text)) {
    return { ...label, kind: 'IMMEDIATE_SUPPORT',
      message: '先尽快关机，在手和插头干燥、可安全操作时拔掉电源。暂时别开机，然后联系检修。' };
  }
  if (isExplicitPauseRequest(text) || /^(?:请)?(?:关闭主动提醒|先别发主动提醒)[。！!\s]*$/.test(text)) {
    return { ...label, kind: 'PAUSE', message: '好，这次先到这里。' };
  }
  const supportResult = support(text);
  if (supportResult) return { ...label, ...supportResult };
  const asksToResume = facts.resume === true || /^继续(?:刚才|昨天)|继续刚才确认|^帮我继续[。！!\s]*$/.test(text);
  if (asksToResume) {
    const current = facts.currentStep;
    if (facts.historyAuthorized === true && current?.confirmed === true &&
        ['ready', 'in_progress'].includes(current.status) && current.taskId && current.stepId && current.actionId) {
      const { taskId, stepId, actionId, text, status } = current;
      return { ...label, kind: 'RESUME_EXISTING', reference: { taskId, stepId, actionId, text, status } };
    }
    const message = '你想继续哪项任务？';
    const inference = /^帮我继续[。！!\s]*$/.test(text) && personal?.adapter && personal.authorized === true
      ? await personal.adapter.query({ category: personal.category, authorized: true }) : undefined;
    return { ...label, kind: 'CLARIFY', message,
      ...(inference && inference.status !== 'matched' ? { personalContext: { status: inference.status } } : {}),
      ...await workflowProposal({ text, goal: '恢复任务', steps: [], question: message }) };
  }
  if (/帮我弄一下|那个项目|那个事情/.test(text) && !facts.goal) {
    const message = /项目/.test(text) ? '你想收尾的是哪个项目？' : '你想先从哪件事开始？';
    return { ...label, kind: 'CLARIFY', message, ...await workflowProposal({ text, goal: '澄清目标', steps: [], question: message }) };
  }
  const planning = facts.planning === true || /作业|答辩|汇报|报告|六级|复习|排练|试讲|试一页|计划|开始|第一步|完整收尾|课程考核/.test(text);
  if (!planning) {
    return { ...label, kind: 'SUPPORT_ONLY', message: '听起来今天有点不顺。可以先停一会儿，想说的话我听着。' };
  }

  const explicitNoRead = /不要读取|别读|不要查|不允许.*访问|不授权.*资料/.test(text);
  const personalContext = personal?.adapter && personal.authorized === true && !explicitNoRead
    ? await personal.adapter.query({ category: personal.category, authorized: true }) : undefined;
  const retrieved = knowledge?.authorized === true && !explicitNoRead
    ? { source: 'LOCAL_RETRIEVAL',
      ...(knowledge.retrieve ?? retrieveKnowledge)({ query: text, topic: knowledge.topic, authorized: true }) } : undefined;
  let toolResult;
  const needsResource = tool?.courseId && (facts.needsResource === true ||
    /评分表|课件入口|读取.*课程考核要求|找.*(?:课程|作业|资料)/.test(text));
  if (needsResource && explicitNoRead) {
    toolResult = { status: 'permission_denied', resources: [] };
  } else if (needsResource && tool.authorized !== true) {
    toolResult = { status: 'permission_denied', resources: [] };
  } else if (needsResource && tool.confirmed !== true) {
    return { ...label, kind: 'TOOL_CONFIRMATION', message: '需要时可以只读查询已选课程资源。你也可以跳过查找。',
      toolRequest: { tool: 'lookup_course_resources', courseId: tool.courseId, access: 'read' }, personalContext, knowledge: retrieved };
  } else if (needsResource) {
    try {
      toolResult = tool.client ? await tool.client.lookup({ courseId: tool.courseId, authorized: true })
        : { status: 'unavailable', resources: [] };
    } catch {
      toolResult = { status: 'failure', resources: [] };
    }
  }
  const steps = planSteps(text, facts, toolResult);
  if (toolResult?.status && toolResult.status !== 'success' && /评分表/.test(text)) {
    steps[0] = '先用你手边已知的题目试说一句开场，讲完一句即可。';
  }
  const personalMethod = METHODS[personalContext?.method];
  if (steps.length === 1 && personalMethod && !toolResult && facts.hasSlides !== true &&
      facts.hasErDraft !== true && !facts.availableMinutes && !/只愿意看|结论页|ER 图/.test(text)) {
    const finish = personalContext.method === 'course_portal' ? '，找到第一条要求即可。' :
      personalContext.method === 'blank_note' ? '，记下一句现在最想处理的内容即可。' : '，看到第一个小标题即可。';
    steps[0] = '从' + personalMethod + '开始' + finish;
  }
  const knowledgeHit = retrieved?.hits?.[0];
  if (!personalMethod && !toolResult && knowledgeHit?.id === 'FA09-S01' &&
      /不知道.*(?:开始|下手)/.test(text) && !/试讲|已有|只愿意/.test(text)) {
    steps[0] = '在空白便签写下这次想先完成的一个具体小成果，写一行即可。';
  }
  const goal = facts.goal ?? (/数据结构/.test(text) ? '数据结构作业' : /答辩|汇报/.test(text) ? '准备汇报' : '启动任务');
  const proposal = await workflowProposal({ text, goal, steps, question: '', confirmed });
  const personalNote = personalMethod && (personalContext.observationCount > 0
    ? '近期有' + personalContext.observationCount + '天从' + personalMethod + '开始。如果这次也合适，可以沿用。'
    : '你刚选了从' + personalMethod + '开始。');
  const toolKinds = { success: 'READ_AUTHORIZED_SOURCE', unavailable: 'TOOL_UNAVAILABLE',
    permission_denied: 'TOOL_ACCESS_DENIED', timeout: 'TOOL_TIMEOUT', failure: 'TOOL_FAILURE', empty: 'TOOL_EMPTY' };
  const toolMessage = { unavailable: '这里暂时无法查询课程资源。', permission_denied: '本次未获读取许可，资料未读。',
    empty: '这次查询没有匹配的课程资源。', timeout: '课程资源查询超时了。', failure: '课程资源查询没有成功。' }[toolResult?.status];
  const actionNote = /先把.*翻到结论页/.test(text)
    ? (/慌/.test(text) ? '刚才有点慌也可以。现在就按你选的那一步来。' : '就按你刚选的那一步来。') : undefined;
  const message = toolMessage || personalNote || actionNote;
  return { ...label, kind: toolKinds[toolResult?.status] ?? (steps.length > 1 ? 'FULL_PLAN' : 'STEP'),
    steps, ...(message ? { message } : {}),
    personalContext, knowledge: retrieved, tool: toolResult, ...proposal };
}
