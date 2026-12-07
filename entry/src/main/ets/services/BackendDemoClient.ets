import { http } from '@kit.NetworkKit';
import { FirstStepCard, TaskPlan } from './WorkflowV21Contracts';

export type BackendPlannerMode = 'mock' | 'replay' | 'live';
export interface BackendProposal {
  mode: BackendPlannerMode;
  status: string;
  reason?: string;
  plan?: TaskPlan;
}
export interface BackendConfirmation {
  status: string;
  reason?: string;
  card?: FirstStepCard;
  device?: string;
}
export interface BackendConsent {
  status: string;
  consentVersion: number;
}
interface ConsentRequest { granted: boolean; version: number; }
interface ProposalRequest { mode: BackendPlannerMode; title: string; text: string;
  requestId: string; consentVersion: number; }
interface ConfirmationRequest { planId: string; planRevision: number;
  choice: 'accept' | 'reject'; consentVersion: number; }

/** The pairing token authenticates this local bridge; it is never the AgentArts Key. */
export class BackendDemoClient {
  private origin: string;
  private token: string;

  constructor(origin: string, token: string) {
    const normalized = origin.trim().replace(/\/$/, '');
    if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(normalized) ||
      !/^[A-Za-z0-9_-]{24,128}$/.test(token)) {
      throw new Error('BACKEND_INVALID_CONFIG');
    }
    this.origin = normalized;
    this.token = token;
  }

  private async post(path: string,
    body: ConsentRequest | ProposalRequest | ConfirmationRequest): Promise<string> {
    const request = http.createHttp();
    try {
      const response = await request.request(`${this.origin}${path}`, {
        method: http.RequestMethod.POST,
        header: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${this.token}` },
        extraData: JSON.stringify(body), connectTimeout: 5000, readTimeout: 25000
      });
      if (response.responseCode !== 200 || typeof response.result !== 'string' ||
        response.result.length > 32768) {
        throw new Error('BACKEND_REQUEST_FAILED');
      }
      return response.result;
    } catch (_) {
      throw new Error('BACKEND_REQUEST_FAILED');
    } finally {
      request.destroy();
    }
  }

  async setConsent(granted: boolean, version: number): Promise<BackendConsent> {
    const body: ConsentRequest = { granted, version };
    const result = JSON.parse(await this.post('/v1/consent', body)) as BackendConsent;
    if (result.status !== (granted ? 'CONSENT_GRANTED' : 'CONSENT_REVOKED') ||
      result.consentVersion !== version) throw new Error('BACKEND_INVALID_RESPONSE');
    return result;
  }

  async propose(mode: BackendPlannerMode, title: string, text: string,
    requestId: string, consentVersion: number): Promise<BackendProposal> {
    const body: ProposalRequest = { mode, title, text, requestId, consentVersion };
    const result = JSON.parse(await this.post('/v1/proposals', body)) as BackendProposal;
    if (result.mode !== mode || !['AWAITING_CONFIRMATION', 'AWAITING_CLARIFICATION',
      'FAILED_SAFE', 'BLOCKED'].includes(result.status) ||
      (result.status === 'AWAITING_CONFIRMATION' &&
        (!result.plan || result.plan.schemaVersion !== '2.1.0' || !result.plan.steps?.length))) {
      throw new Error('BACKEND_INVALID_RESPONSE');
    }
    return result;
  }

  async confirm(planId: string, planRevision: number, choice: 'accept' | 'reject',
    consentVersion: number): Promise<BackendConfirmation> {
    const body: ConfirmationRequest = { planId, planRevision, choice, consentVersion };
    const result = JSON.parse(await this.post('/v1/confirmations', body)) as BackendConfirmation;
    if (!['SYNC_RETRYABLE', 'DELIVERED', 'DECLINED', 'FAILED_SAFE', 'BLOCKED'].includes(result.status) ||
      (choice === 'accept' && ['SYNC_RETRYABLE', 'DELIVERED'].includes(result.status) &&
        (!result.card || result.card.schemaVersion !== '2.1.0' || !result.card.actionId))) {
      throw new Error('BACKEND_INVALID_RESPONSE');
    }
    return result;
  }
}
