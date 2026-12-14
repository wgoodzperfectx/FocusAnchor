/** Explicit allowlist: never serialize transport options, headers, bodies or error objects. */
export function safeRuntimeDiagnostic(item) {
  if (item?.event === 'planner_failed') {
    return { event: 'planner_failed', code: [
      'AGENTARTS_TIMEOUT','AGENTARTS_HTTP_ERROR','AGENTARTS_NOT_COMPLETED','AGENTARTS_INVALID_OUTPUT',
      'AGENTARTS_DRAFT_INVALID_JSON','AGENTARTS_DRAFT_INVALID_SCHEMA'].includes(item.code) ? item.code : 'BACKEND_FAILED_SAFE' };
  }
  if (!['fetch_started','http_headers','first_byte','sse_event','body_complete','terminal_validated','timeout'].includes(item?.event)) return undefined;
  const safe = { event: item.event };
  if (typeof item.requestId === 'string' && /^[0-9a-f-]{36}$/.test(item.requestId)) safe.requestId = item.requestId;
  if (Number.isInteger(item.elapsedMs) && item.elapsedMs >= 0 && item.elapsedMs <= 150000) safe.elapsedMs = item.elapsedMs;
  if (Number.isInteger(item.httpStatus) && item.httpStatus >= 100 && item.httpStatus <= 599) safe.httpStatus = item.httpStatus;
  if (['workflow_started','node_started','node_finished','workflow_finished','end','error','exception','node_wait','other'].includes(item.sseEvent)) safe.sseEvent = item.sseEvent;
  if (['before_headers','response_body','sse_parse'].includes(item.phase)) safe.phase = item.phase;
  return safe;
}
