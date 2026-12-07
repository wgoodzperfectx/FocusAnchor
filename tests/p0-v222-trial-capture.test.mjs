/** Offline replay of verbatim final text from the independent V2.2.2 Trial. Never calls cloud. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseAgentArtsPlannerDraft} from '../scripts/agentarts-planner-draft.mjs';
import {mapAgentArtsDraftToPlannerOutcome} from '../entry/src/main/ets/services/AgentArtsPlannerMapping.ts';
import {harness,event,NOW} from './workflow-v2.1-fixtures.mjs';
const rows=readFileSync(new URL('../docs/local-demo/p0-v222-trial-raw-2026-12-06.jsonl',import.meta.url),'utf8').trim().split('\n').map(JSON.parse);
for(const row of rows) test(`${row.caseId}: verbatim LIVE Trial text → strict parser → local replay Workflow → confirmation → card`,async()=>{
  assert.equal(row.platformStatus,'Success');
  const input=JSON.parse(row.inputQuery);
  const draft=parseAgentArtsPlannerDraft(row.rawOutput,input);
  assert.equal(draft.resultType,'STEP');
  assert.equal(draft.userGoal,input.userGoal, 'quotes, code fences and newlines round-trip exactly');
  if(row.caseId==='E21') assert.ok(draft.steps.length>=2&&draft.steps.length<=5);
  const h=harness(); h.device.mode='offline';
  h.deps.planner={info:{id:'agentarts-v222-trial-replay',kind:'mock',version:'2.2.2-capture',capability:'available',prerequisites:[]},
    async plan({event:e}){
      assert.equal(e.eventId,input.sourceEventId); assert.equal(e.correlationId,input.correlationId);
      return mapAgentArtsDraftToPlannerOutcome(draft,{planId:`trial-${row.caseId}`,planRevision:1,
        stepIds:draft.steps.map((_,i)=>`trial-${row.caseId}-${i}`),estimatedStartMinutes:draft.steps.map(()=>1),
        sourceEventId:e.eventId,correlationId:e.correlationId,providerId:this.info.id,providerVersion:this.info.version});
    }};
  const request=event('create_task',{eventId:input.sourceEventId,correlationId:input.correlationId,
    payload:{title:input.userGoal.slice(0,120),text:input.userGoal}});
  const result=await h.workflow.dispatch(request);
  assert.equal(result.status,'AWAITING_CONFIRMATION');
  assert.deepEqual(result.plan.steps.map(s=>s.text),draft.steps);
  assert.equal((await h.store.read()).tasks.length,0);
  const accepted=await h.workflow.confirm({eventId:`confirm-${row.caseId}`,planId:result.plan.planId,
    planRevision:1,choice:'accept',actor:'user',timestamp:new Date(NOW).toISOString()});
  assert.ok(['SYNC_RETRYABLE','DELIVERED'].includes(accepted.status));
  assert.equal(accepted.card.action,draft.steps[0]);
  assert.equal((await h.store.read()).tasks.length,1);
  assert.equal(accepted.card.taskId,(await h.store.read()).tasks[0].id);
});
test('Trial capture strict parser still rejects fences, wrong event IDs and additional fields',()=>{
  const row=rows[0],input=JSON.parse(row.inputQuery);
  assert.throws(()=>parseAgentArtsPlannerDraft('```json\n'+row.rawOutput+'\n```',input),/INVALID_JSON/);
  assert.throws(()=>parseAgentArtsPlannerDraft(row.rawOutput,{...input,sourceEventId:'wrong'}),/INVALID_SCHEMA/);
  assert.throws(()=>parseAgentArtsPlannerDraft(JSON.stringify({...JSON.parse(row.rawOutput),extra:'not allowed'}),input),/INVALID_SCHEMA/);
});
