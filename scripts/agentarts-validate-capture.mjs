/** Offline validation of one saved AgentArts Runtime SSE capture. No network or state writes. */
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { parseAgentArtsWorkflowSse } from '../entry/src/main/ets/services/AgentArtsSse.ts';
import { parseAgentArtsPlannerDraft } from './agentarts-planner-draft.mjs';
import { mapAgentArtsDraftToPlannerOutcome } from '../entry/src/main/ets/services/AgentArtsPlannerMapping.ts';

const MAX_RESPONSE_BYTES = 1_048_576;

export function validateCapturedAgentArtsSse({ raw, sourceEventId, correlationId, providerVersion }) {
  if (typeof providerVersion !== 'string' || !providerVersion.trim() || providerVersion.length > 128) {
    throw new Error('CAPTURE_INVALID_VERSION');
  }
  const final = parseAgentArtsWorkflowSse(raw);
  const outputKeys = ['responseContent', 'result'].filter(key =>
    Object.prototype.hasOwnProperty.call(final.outputs, key));
  if (outputKeys.length !== 1 || typeof final.outputs[outputKeys[0]] !== 'string') {
    throw new Error('AGENTARTS_INVALID_OUTPUT');
  }
  const draft = parseAgentArtsPlannerDraft(final.outputs[outputKeys[0]], { sourceEventId, correlationId });
  // These IDs exist only to exercise the local mapping contract; no Task or Action is written.
  const local = {
    planId: 'capture-validation-plan', planRevision: 1,
    stepIds: draft.steps.map((_, index) => `capture-validation-step-${index + 1}`),
    estimatedStartMinutes: draft.steps.map(() => 1),
    sourceEventId, correlationId, providerId: 'AGENTARTS', providerVersion
  };
  const outcome = mapAgentArtsDraftToPlannerOutcome(draft, local);
  return {
    executionId: final.executionId,
    resultType: outcome.resultType,
    planSteps: outcome.resultType === 'STEP' ? outcome.plan.steps.length : 0
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 4 || args.some(value => !value)) {
    throw new Error('USAGE: node scripts/agentarts-validate-capture.mjs <sse-file> <sourceEventId> <correlationId> <providerVersion>');
  }
  const [file, sourceEventId, correlationId, providerVersion] = args;
  const info = await stat(file);
  if (!info.isFile() || info.size < 1 || info.size > MAX_RESPONSE_BYTES) throw new Error('CAPTURE_INVALID_SIZE');
  const raw = await readFile(file, 'utf8');
  if (Buffer.byteLength(raw, 'utf8') > MAX_RESPONSE_BYTES) throw new Error('CAPTURE_INVALID_SIZE');
  const summary = validateCapturedAgentArtsSse({ raw, sourceEventId, correlationId, providerVersion });
  console.log(JSON.stringify({ status: 'PASS', ...summary }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    // The file may contain user data. Emit only a bounded error code, never its raw content.
    const code = typeof error?.code === 'string' && /^AGENTARTS_[A-Z_]+$/.test(error.code)
      ? error.code : /^CAPTURE_[A-Z_]+$/.test(error?.message || '') ? error.message : 'CAPTURE_INVALID';
    console.error(JSON.stringify({ status: 'FAIL', code }));
    process.exitCode = 1;
  });
}
