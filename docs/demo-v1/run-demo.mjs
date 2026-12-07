import { runDemo } from './demo-v1.mjs';
import { createPersonalContext } from './personal-context.mjs';
import { startLocalMcpServer, createLocalMcpClient } from './local-mcp.mjs';

const [scene, ...flags] = process.argv.slice(2);
const confirmed = flags.includes('--confirm-step');
const allowedFlags = new Set(['--confirm-step', '--permit-tool']);
if (!['A','B','C'].includes(scene) || flags.some(flag => !allowedFlags.has(flag))) {
  console.error('用法：node run-demo.mjs A|B|C [--permit-tool] [--confirm-step]');
  process.exitCode = 1;
} else if (scene === 'A') {
  console.log(JSON.stringify(await runDemo({ text: '我想开始整理数据库实验报告。', facts: { goal: '整理数据库实验报告' }, confirmed }), null, 2));
} else if (scene === 'C') {
  console.log(JSON.stringify(await runDemo({ text: '先别给我安排任务，陪我缓一下。' }), null, 2));
} else {
  const permitted = flags.includes('--permit-tool');
  const category = 'data-structures';
  const records = ['01','03','05'].map(day => ({
    id: 'synthetic-' + day, category, source: 'SYNTHETIC_CONTEXT', state: 'started',
    method: 'course_portal', occurredAt: '2026-12-' + day + 'T12:00:00Z'
  }));
  const adapter = createPersonalContext({ isAuthorized: () => true, readObservations: async () => records,
    now: () => new Date('2026-12-06T12:00:00Z') });
  adapter.setEnabled(true);
  const server = permitted ? await startLocalMcpServer() : undefined;
  try {
    const result = await runDemo({ text: '我今天要写数据结构作业，但一直不想开始，帮我找课程作业要求。',
      facts: { needsResource: true }, personal: { adapter, category, authorized: true },
      tool: { client: server && createLocalMcpClient(server), courseId: 'demo-data-structures',
        authorized: true, confirmed: permitted }, confirmed });
    console.log(JSON.stringify({ ...result, toolAudit: server?.audit() ?? { toolCallsExecuted: 0 } }, null, 2));
  } finally {
    await server?.close();
  }
}
