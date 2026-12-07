/** Backend-only bridge. The caller must complete G0 and supply local business IDs. */
import { invokeAgentArtsPlannerDraft } from './agentarts-planner-provider.mjs';
import { mapAgentArtsDraftToPlannerOutcome } from '../entry/src/main/ets/services/AgentArtsPlannerMapping.ts';

export async function invokeAgentArtsPlannerOutcome({ approvedQuery, sourceEventId,
  correlationId, makeLocalIdentity, ...transport }) {
  if (typeof makeLocalIdentity !== 'function') throw new Error('AGENTARTS_IDENTITY_FACTORY_REQUIRED');
  const response = await invokeAgentArtsPlannerDraft({
    approvedQuery, sourceEventId, correlationId,
    ...transport
  });
  const localIdentity = makeLocalIdentity(response.draft);
  return {
    requestId: response.requestId,
    sessionId: response.sessionId,
    executionId: response.executionId,
    durationMs: response.durationMs,
    outcome: mapAgentArtsDraftToPlannerOutcome(response.draft, localIdentity)
  };
}
