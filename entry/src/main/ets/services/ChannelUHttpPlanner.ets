import { http } from '@kit.NetworkKit';
import { TaskPlannerProvider, ProviderInfo, WorkflowEvent, WorkflowTask, TaskPlan, PlannerOutcome } from './WorkflowV21Contracts';

interface PlannerEnvelope { mode: string; outcome: PlannerOutcome; }
interface PlannerInput { event: WorkflowEvent; existing?: WorkflowTask; previous?: TaskPlan; edit?: string; }
interface PlannerRequest { mode: string; event: WorkflowEvent; }

/** Only a local pairing credential crosses this boundary. Runtime Key stays on server. */
export class ChannelUHttpPlanner implements TaskPlannerProvider {
  info: ProviderInfo = { id: 'channel-u-http', kind: 'real', version: '2.1.0',
    capability: 'available', prerequisites: [] };
  private origin: string;
  private token: string;
  private mode: string;
  constructor(origin: string, token: string, mode: string) {
    this.origin = origin; this.token = token; this.mode = mode;
    this.info.id = mode === 'replay' ? 'agentarts-e3-structure-replay' : 'agentarts-apikey-runtime';
    if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(origin) ||
      !/^[A-Za-z0-9_-]{24,128}$/.test(token) || !['replay', 'live'].includes(mode)) {
      throw new Error('INVALID_PLANNER_CONFIG');
    }
  }
  async plan(input: PlannerInput): Promise<PlannerOutcome> {
    if (input.edit || input.event.channel !== 'USER') throw new Error('UNSUPPORTED_PLANNER_REQUEST');
    const request = http.createHttp();
    try {
      const body: PlannerRequest = { mode: this.mode, event: input.event };
      const response = await request.request(`${this.origin}/v1/planner`, {
        method: http.RequestMethod.POST,
        header: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${this.token}` },
        extraData: JSON.stringify(body),
        connectTimeout: 5000, readTimeout: 60000
      });
      if (response.responseCode !== 200 || typeof response.result !== 'string' || response.result.length > 32768) {
        throw new Error('PLANNER_HTTP_FAILED');
      }
      const result = JSON.parse(response.result) as PlannerEnvelope;
      if (result.mode !== this.mode || !result.outcome ||
          result.outcome.sourceEventId !== input.event.eventId ||
          result.outcome.correlationId !== input.event.correlationId) throw new Error('PLANNER_ID_MISMATCH');
      // Workflow performs strict outcome/plan validation before storing the draft.
      return result.outcome;
    } finally { request.destroy(); }
  }
}
