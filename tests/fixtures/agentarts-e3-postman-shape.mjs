// Reconstructed from the 2026-11-24 Postman E3 screenshots and user report.
// This is sanitized shape evidence, not a byte-for-byte production capture.
// The terminal status value was not visible; the successful value below is a
// test assumption that must be checked against the original Postman response.
export const E3_SOURCE_EVENT_ID = 'postman_direct_20261124_001';
export const E3_CORRELATION_ID = 'postman_direct_20261124_001';

export function e3PostmanShapeSse({ outputKey = 'responseContent', status =
  { code: 1, desc: 'succeeded' }, draft = {}, outputText } = {}) {
  const result = {
    resultType: 'STEP', sourceEventId: E3_SOURCE_EVENT_ID,
    correlationId: E3_CORRELATION_ID,
    title: '两段测试报告', userGoal: '写一份两段的测试报告',
    steps: ['列出两段报告的要点', '写出第一段并核对内容'],
    question: '', errorCode: '', ...draft
  };
  const events = [
    { event: 'workflow_started', data: { start_time: 1795530561959 } },
    { event: 'message', data: { text: JSON.stringify(result) } },
    { event: 'workflow_finished', data: {
      status, execution_id: 'sanitized-e3-execution',
      outputs: { [outputKey]: outputText ?? JSON.stringify(result) }
    } },
    { event: 'end' }
  ];
  return events.map(value => `data: ${JSON.stringify(value)}\n\n`).join('');
}
