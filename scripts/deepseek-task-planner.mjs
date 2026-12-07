/** Server-only candidate TaskPlannerProvider. Do not import into HarmonyOS. */
import { parseAgentArtsPlannerDraft } from './agentarts-planner-draft.mjs';
import { mapAgentArtsDraftToPlannerOutcome } from '../entry/src/main/ets/services/AgentArtsPlannerMapping.ts';

const endpoint = 'https://api.deepseek.com/chat/completions';
const prompt = `You are FocusAnchor's task planner. Return one JSON object with exactly these keys:
resultType, sourceEventId, correlationId, title, userGoal, steps, question, errorCode.
resultType is STEP, CLARIFY, or ERROR. STEP has 1-5 concrete steps, empty question/errorCode.
CLARIFY has one short question and empty title/userGoal/steps/errorCode.
ERROR has empty title/userGoal/steps/question and errorCode INVALID_INPUT, OUT_OF_SCOPE, or SAFETY_HANDOFF_REQUIRED.
Copy sourceEventId and correlationId exactly. Never claim an action was executed or delivered.`;

export class DeepSeekPlannerError extends Error {
  constructor(code) { super(code); this.code = code; }
}

export class DeepSeekTaskPlanner {
  constructor({ apiKey, fetchImpl = globalThis.fetch, verified = false,
    model = 'deepseek-flash', timeoutMs = 15000 }) {
    this.apiKey = apiKey; this.fetchImpl = fetchImpl; this.model = model;
    this.timeoutMs = timeoutMs;
    this.info = { id: 'deepseek-task-planner', kind: 'real', version: model,
      capability: verified && apiKey ? 'available' : 'blocked',
      prerequisites: verified && apiKey ? [] : ['AUTHENTICATED_API_NOT_VERIFIED'] };
    this.calls = 0;
  }

  async plan({ event, existing, previous, edit }) {
    this.calls++;
    if (!this.apiKey || typeof this.apiKey !== 'string' || !this.apiKey.trim())
      throw new DeepSeekPlannerError('DEEPSEEK_CREDENTIAL_UNAVAILABLE');
    if (!['USER', 'CONTEXT'].includes(event?.channel) || !event.eventId || !event.correlationId ||
        (edit !== undefined && (typeof edit !== 'string' || edit.length > 500)))
      throw new DeepSeekPlannerError('DEEPSEEK_INVALID_INPUT');
    const userGoal = existing?.content ?? event.payload?.text ?? event.payload?.title;
    if (typeof userGoal !== 'string' || !userGoal.trim() || userGoal.length > 500)
      throw new DeepSeekPlannerError('DEEPSEEK_INVALID_INPUT');
    const input = { schemaVersion: '2.1.0', channel: event.channel === 'USER' ?
      'USER_REQUEST' : 'AUTHORIZED_CONTEXT_EVENT', sourceEventId: event.eventId,
      correlationId: event.correlationId, userGoal,
      ...(existing ? { existingStepSummary: existing.focusStep.text } : {}),
      ...(edit ? { edit } : {}) };
    const body = JSON.stringify({ model: this.model,
      messages: [{ role: 'system', content: prompt },
        { role: 'user', content: `Return JSON for this authorized task input: ${JSON.stringify(input)}` }],
      response_format: { type: 'json_object' }, thinking: { type: 'disabled' },
      max_tokens: 512, stream: false });
    let response;
    try {
      response = await this.fetchImpl(endpoint, { method: 'POST', redirect: 'error',
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
        body, signal: AbortSignal.timeout(this.timeoutMs) });
    } catch { throw new DeepSeekPlannerError('DEEPSEEK_NETWORK_ERROR'); }
    if (!response?.ok) throw new DeepSeekPlannerError('DEEPSEEK_HTTP_ERROR');
    const raw = await response.text();
    if (raw.length > 32768) throw new DeepSeekPlannerError('DEEPSEEK_RESPONSE_TOO_LARGE');
    let result;
    try { result = JSON.parse(raw); }
    catch { throw new DeepSeekPlannerError('DEEPSEEK_INVALID_RESPONSE'); }
    const choice = result?.choices?.[0];
    if (choice?.finish_reason !== 'stop' || typeof choice.message?.content !== 'string' ||
        !choice.message.content.trim()) throw new DeepSeekPlannerError('DEEPSEEK_INVALID_RESPONSE');
    const draft = parseAgentArtsPlannerDraft(choice.message.content,
      { sourceEventId: event.eventId, correlationId: event.correlationId });
    const planId = previous?.planId ?? `plan_${event.eventId}`;
    const local = { planId, planRevision: (previous?.planRevision ?? 0) + 1,
      taskId: existing?.id ?? event.payload?.taskId,
      stepIds: draft.steps.map((_, i) => `${planId}_${i}`),
      estimatedStartMinutes: draft.steps.map(() => 2),
      sourceEventId: event.eventId, correlationId: event.correlationId,
      providerId: this.info.id, providerVersion: this.info.version };
    return mapAgentArtsDraftToPlannerOutcome(draft, local);
  }
}
