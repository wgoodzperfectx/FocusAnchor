import { WearActionEvent, WearSyncQueue } from './WearSyncQueue';

/** Isolated mock phone peer. No distributed KV or canonical task writes. */
export class WearMockReceiver {
  actionId: string = 'mock-watch-action';
  revision: number = 1;
  status: string = 'ready';
  paused: boolean = false;
  queue: WearSyncQueue = new WearSyncQueue();
  private applied: string[] = [];
  feedback(event: WearActionEvent, online: boolean): string {
    this.queue.enqueue(event);
    if (!online) return 'MOCK_PENDING_RETRY';
    if (this.applied.includes(event.eventId)) { this.queue.ack(event.eventId); return 'MOCK_DUPLICATE_ACK'; }
    if (event.taskId !== 'mock-watch-task' || event.actionId !== this.actionId || event.baseRevision !== this.revision) {
      this.queue.ack(event.eventId); return 'MOCK_CONFLICT_ACK';
    }
    if (event.type === 'change') { this.queue.ack(event.eventId); return 'MOCK_NEEDS_STEP_ACK'; }
    this.status = event.type === 'complete' ? 'completed' : 'in_progress';
    this.paused = event.type === 'pause';
    this.revision++;
    this.applied.push(event.eventId);
    this.queue.ack(event.eventId);
    return 'MOCK_APPLIED_ACK';
  }
}
