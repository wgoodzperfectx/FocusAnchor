import test from 'node:test';
import assert from 'node:assert/strict';
import {preflightAgentArtsApiKey, createAgentArtsApiKeyTaskPlanner} from '../scripts/agentarts-apikey-task-planner.mjs';

test('explicit v222 profile pins the deployed gateway and runtime, legacy remains default', () => {
  const keySource=()=> 'synthetic-profile-key';
  assert.match(preflightAgentArtsApiKey({keySource}).url,/runtimes\/focusacnhordemov1\//);
  assert.equal(preflightAgentArtsApiKey({keySource,runtimeProfile:'v222'}).url,
    'https://defaultgw-g4zdcobwgv.cn-southwest-2.huaweicloud-agentarts.com/runtimes/focusanchorv222demo/invocations?endpoint=Latest');
  assert.throws(()=>preflightAgentArtsApiKey({keySource,runtimeProfile:'https://untrusted.example'}),{code:'AGENTARTS_INVALID_CONFIG'});
});

test('v222 request uses its pinned URL and fails once without retry or legacy fallback', async () => {
  let calls=0;
  const planner=createAgentArtsApiKeyTaskPlanner({runtimeProfile:'v222',
    makeLocalIdentity:()=>({}),keySource:()=> 'synthetic-profile-key',
    fetchImpl:async(url, options)=>{
      calls++;
      assert.match(url,/\/focusanchorv222demo\/invocations\?endpoint=Latest$/);
      assert.equal(options.headers.Authorization,'Bearer synthetic-profile-key');
      assert.equal(JSON.parse(JSON.parse(options.body).inputs.query).sourceEventId,'profile-1');
      return {ok:false,status:503};
    }});
  await assert.rejects(planner.plan({event:{eventId:'profile-1',correlationId:'profile-1',channel:'USER',payload:{text:'合成任务'}}}),{code:'AGENTARTS_HTTP_ERROR'});
  assert.equal(calls,1);
});
