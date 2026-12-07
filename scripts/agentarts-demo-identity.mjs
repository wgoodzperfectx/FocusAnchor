/** Allocate only local business IDs; a new task has no taskId until Workflow confirms it. */
export function makeDemoLocalIdentity(runId) {
  return (draft, { event: source, existing, previous, providerId, providerVersion }) => ({
    planId: previous?.planId ?? `plan_${runId}`,
    planRevision: (previous?.planRevision ?? 0) + 1,
    taskId: existing?.id ?? source.payload.taskId,
    stepIds: draft.steps.map((_, index) => `step_${runId}_${index}`),
    estimatedStartMinutes: draft.steps.map(() => 2),
    sourceEventId: source.eventId, correlationId: source.correlationId,
    providerId, providerVersion
  });
}
