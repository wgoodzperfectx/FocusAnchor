import { WearMockReceiver } from '../services/WearMockReceiver';
import { WearActionEvent } from '../services/WearSyncQueue';
@Entry
@Component
struct MockWatchPage {
  @State result: string = 'MOCK_WATCH / NOT_VERIFIED';
  private peer: WearMockReceiver = new WearMockReceiver();
  private sequence: number = 0;
  private send(type: 'start' | 'pause' | 'resume' | 'complete' | 'change'): void {
    const event: WearActionEvent = { eventId: `mock_${Date.now()}_${this.sequence++}`,
      taskId: 'mock-watch-task', actionId: this.peer.actionId, baseRevision: this.peer.revision,
      type, origin: 'watch', createdAt: Date.now() };
    this.result = `${this.peer.feedback(event, true)} / ${this.peer.status}`;
  }
  build() {
    Scroll() {
      Column({ space: 4 }) {
        Text('MOCK_WATCH').fontSize(14)
        Text('模拟手机任务：列出报告要点').fontSize(12)
        Text(this.result).fontSize(10)
        Button('开始').onClick(() => this.send('start'))
        Button('暂停').onClick(() => this.send('pause'))
        Button('继续').onClick(() => this.send('resume'))
        Button('完成').onClick(() => this.send('complete'))
        Button('换一步').onClick(() => this.send('change'))
        Button('返回').onClick(() => this.getUIContext().getRouter().back())
      }.width('72%').padding({ top: 30, bottom: 30 })
    }.width('100%').height('100%')
  }
}
