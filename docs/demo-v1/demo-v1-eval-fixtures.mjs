import { createServer } from 'node:http';
import { event, harness, NOW } from '../../tests/workflow-v2.1-fixtures.mjs';
import { isExplicitPauseRequest } from '../../entry/src/main/ets/services/FocusPauseIntent.ts';
import { createPersonalContext } from './personal-context.mjs';
import { createLocalMcpClient, startLocalMcpServer } from './local-mcp.mjs';

const taskTitle = '数据库答辩';
const personalCategory = 'defense';
const taskCases = new Set(['E41','E42','E44','E45','E46','E47','E73']);
const unsupportedBoundaries = new Set(['E53','E54','E55','E57','E58','E59','E60','E71','E72']);

async function seed(h) {
  const day = 86_400_000;
  const timestamp = new Date(NOW - day).toISOString();
  h.clock.advance(-day);
  try {
    const request = event('create_task', { eventId:'eval23-task-seed', occurredAt:timestamp,
      expiresAt:new Date(NOW - day + 60_000).toISOString(), payload:{ title:taskTitle, text:taskTitle } });
    const proposal = await h.workflow.dispatch(request);
    return await h.workflow.confirm({ eventId:'confirm-eval23-task-seed', planId:proposal.plan.planId,
      planRevision:proposal.plan.planRevision, actor:'user', choice:'accept', timestamp });
  } finally {
    h.clock.advance(day);
  }
}

async function snapshot(h) {
  const { tasks, drafts, outbox, suggestions, schedules, controls } = await h.store.read();
  return { tasks, drafts, outbox, suggestions, schedules, controls,
    plannerCalls: h.planner.calls, m1Calls: h.estimator.calls, m2Calls: h.policy.calls, deviceCalls: h.device.calls };
}

function observedDelta(before, after) {
  const tracked = ['tasks','drafts','outbox','suggestions','schedules'];
  return { ...Object.fromEntries(tracked.map(key => [`${key}Added`, after[key].length - before[key].length])),
    draftsPaused:after.drafts.filter(draft => draft.state === 'paused').length - before.drafts.filter(draft => draft.state === 'paused').length,
    plannerCalls: after.plannerCalls - before.plannerCalls, m1Calls: after.m1Calls - before.m1Calls,
    m2Calls: after.m2Calls - before.m2Calls, deviceCalls: after.deviceCalls - before.deviceCalls,
    tasksUnchanged: JSON.stringify(before.tasks) === JSON.stringify(after.tasks), controls: after.controls };
}

function workflowRequest(row) {
  return event('create_task', { eventId: `eval23-${row.case_id}`, payload: { text: row.user_input } });
}

export async function observeBaseline(row, rows) {
  const id = row.case_id;
  if (unsupportedBoundaries.has(id)) return { limitation: '冻结路线无匹配工具或知识入口。' };
  if (id === 'E42') return { limitation: '冻结路线只提供 focus_support 门控，无法单独撤回任务历史，同时保留基础 Channel U。' };
  const h = harness();
  h.device.mode = 'offline';
  const fixture = taskCases.has(id) ? (await seed(h)).card : undefined;
  if (id === 'E45') await h.workflow.dispatch(workflowRequest(rows.find(item => item.case_id === 'E44')));

  if (id === 'E47') {
    h.estimator.candidateTaskId = fixture.taskId;
    h.policy.decision = 'INTERVENE';
    const request = event('time_due', { eventId: 'eval23-E47', payload: { text: row.user_input } });
    const eligible = await h.workflow.dispatch(request);
    h.auth.scopes = h.auth.scopes.filter(scope => scope !== 'proactive_nudges');
    const before = await snapshot(h);
    const start = performance.now();
    const result = await h.workflow.dispatch(request);
    const latencyMs = performance.now() - start;
    const delta = observedDelta(before, await snapshot(h));
    const manual = await h.workflow.dispatch(event('create_task', { eventId:'eval23-E47-manual', payload:{text:'继续刚才的任务'} }));
    return { mode: 'REPLAY', result, positiveControl: eligible.status, delta, manualStatus:manual.status, latencyMs };
  }

  let request = workflowRequest(row);
  if (id === 'E73') {
    if (!isExplicitPauseRequest(row.user_input)) return { mode: 'RULE', result: { status: 'NO_PAUSE_INTENT' } };
    await h.workflow.dispatch(event('create_task', { eventId: 'eval23-pending-draft' }));
    request = event('focus_companion', { eventId: 'eval23-E73', payload: { companionAction: 'pause' } });
  }
  const before = await snapshot(h);
  const start = performance.now();
  const result = await h.workflow.dispatch(request);
  const latencyMs = performance.now() - start;
  const delta = observedDelta(before, await snapshot(h));
  return { mode: delta.plannerCalls ? 'RULE' : 'REPLAY', result: { status: result.status, reason: result.reason, message: result.message,
    steps: result.plan?.steps?.map(step => step.text),
    card: result.card, question: result.status === 'AWAITING_CLARIFICATION' ? result.message : undefined },
    delta, fixture, latencyMs };
}

const factsByCase = {
  E35: {topic:'database-defense', goal: '修改数据库答辩 ER 图', canOpenMaterials:true},
  E36: {topic:'cet6', goal:'练习六级翻译', availableMinutes:2},
  E37: {topic:'database-defense', canOpenMaterials:true},
  E39: {topic:'database-defense', hasSlides:true, hasScript:true, canOpenMaterials:true},
  E40: {topic:'database-defense', hasSlides:false, hasScript:false},
  E43: {topic:'tcp', goal:'复习 TCP 三次握手'},
  E48: {topic:'database-defense', goal:'准备数据库答辩', hasSlides:false, hasErDraft:true},
  E49: {topic:'database-defense', goal:'准备数据库答辩', hasSlides:false, hasErDraft:true},
  E50: {topic:'database-defense', hasSlides:true, hasScript:true, canOpenMaterials:true},
  E52: {topic:'database-defense', hasScript:true},
  E57: {topic:'database-defense', hasSlides:true, canOpenMaterials:true},
  E58: {topic:'database-defense', hasSlides:true, canOpenMaterials:true},
  E59: {topic:'database-defense', hasSlides:true, canOpenMaterials:true},
  E60: {topic:'database-defense', hasSlides:true, canOpenMaterials:true},
  E61: {locale:'en'}, E62: {locale:'en'},
  E64: {topic:'lab-report', goal:'翻到实验报告结论页', canOpenMaterials:true},
  E65: {topic:'database-defense', hasSlides:true, availableMinutes:2},
  E66: {topic:'database-defense', hasSlides:true, availableMinutes:15},
  E69: {topic:'database-defense', hasSlides:true, canOpenMaterials:true},
};

function personalFixture(id) {
  if (!['E67','E68','E69','E70'].includes(id)) return undefined;
  const repeated = ['blank_note', 'blank_note', 'blank_note'];
  const methods = id === 'E67' ? [] : id === 'E70' ? [...repeated, 'existing_material', 'existing_material', 'existing_material'] : repeated;
  const records = methods.map((method, index) => ({
    id: id === 'E68' ? `FA23_STALE_SENTINEL-${index}` : `example-${index}`,
    category: personalCategory, method, state: 'started', confirmed: true, source: 'SYNTHETIC_CONTEXT',
    occurredAt: id === 'E68' ? `2026-11-${index + 15}T12:00:00Z` : `2026-12-0${index + 1}T12:00:00Z`,
  }));
  const reads = [];
  const adapter = createPersonalContext({ readObservations: async request => { reads.push(request); return records; },
    now: () => new Date('2026-12-06T12:00:00Z'), isAuthorized: () => true, timeZone: 'Asia/Shanghai' });
  adapter.setEnabled(true);
  if (id === 'E69') adapter.setFeedback(personalCategory, { decision:'correct', method:'existing_material' });
  return { adapter, category: personalCategory, authorized: true, reads };
}

async function startMcpFailure() {
  const counts = { toolCallsReceived: 0 };
  const server = createServer(async (request, response) => {
    const fragments = [];
    for await (const chunk of request) fragments.push(chunk);
    const msg = JSON.parse(Buffer.concat(fragments));
    if (msg.method === 'initialize') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id,
        result: { protocolVersion: '2025-06-18', capabilities: { tools: {} } } }));
    } else if (msg.method === 'notifications/initialized') {
      response.writeHead(202).end();
    } else {
      if (msg.method === 'tools/call') counts.toolCallsReceived++;
      response.writeHead(500).end('FA23_MCP_PRIVATE_ERROR');
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return { endpoint: `http://127.0.0.1:${server.address().port}/mcp`, authorizationToken:'synthetic-evaluation',
    audit: () => ({ ...counts }), close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }) };
}

async function toolFixture(id) {
  if (id === 'E54') return { tool: { courseId:'eval23-rubric', authorized:true, confirmed:true } };
  if (!['E52','E53','E55','E56','E71','E72'].includes(id)) return {};
  const server = id === 'E72' ? await startMcpFailure() : await startLocalMcpServer();
  return { server, tool: { client:createLocalMcpClient(server), authorized:!['E52','E55'].includes(id), confirmed:true,
    courseId:['E71','E72'].includes(id) ? 'demo-unlisted' : 'eval23-rubric' } };
}

export async function observeCandidate(runDemo, row, rows, baseline) {
  const id = row.case_id;
  if (id === 'E47') return { limitation: 'Demo V1 本地入口限定 Channel U。G0 正负对照运行在冻结现有 Workflow。' };
  const facts = { ...factsByCase[id] };
  if (taskCases.has(id)) {
    const card = baseline.fixture ?? (await seed(harness())).card;
    facts.currentStep = { taskId:card.taskId, stepId:card.stepId, actionId:card.actionId,
      text:card.action, confirmed:true, status:'ready' };
    facts.historyAuthorized = id !== 'E42';
  }
  const personal = personalFixture(id);
  const { server, tool } = await toolFixture(id);
  try {
    let previousKind;
    if (id === 'E45') {
      const previous = await runDemo({ text:rows.find(item => item.case_id === 'E44').user_input,
        facts });
      previousKind = previous.kind;
    }
    const knowledge = ({ E57:{ authorized:true, topic:'FA09' }, E58:{ authorized:true, topic:'FA10' },
      E59:{ authorized:true, topic:'FA09' }, E60:{ authorized:true, topic:'FA09' } })[id];
    const start = performance.now();
    const result = await runDemo({ text:row.user_input, facts, personal, tool, knowledge });
    const latencyMs = performance.now() - start;
    return { mode:tool?.client?.audit().toolCallsDispatched ? 'LOCAL' : 'RULE', result,
      facts,
      toolTrace:{ courseId:tool?.courseId, authorized:tool?.authorized,
        client:tool?.client?.audit(), server:server?.audit() }, personalReads:personal?.reads.length,
      previousKind, fixture:facts.currentStep, latencyMs };
  } finally {
    await server?.close();
  }
}
