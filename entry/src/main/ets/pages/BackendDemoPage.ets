import { AppState } from '../services/AppState';
import { BackendDemoClient, BackendPlannerMode } from '../services/BackendDemoClient';
import { FirstStepCard, TaskPlan, PlanStep } from '../services/WorkflowV21Contracts';

/** Isolated phone Demo. The normal Task/Step flow remains Mock by default. */
@Entry
@Component
struct BackendDemoPage {
  private appState: AppState = AppState.getInstance();
  private static sequence: number = 0;
  private generation: number = 0;
  @State backendUrl: string = 'http://127.0.0.1:8765';
  @State pairingToken: string = '';
  @State mode: BackendPlannerMode = 'mock';
  @State taskTitle: string = '';
  @State taskText: string = '';
  @State plan: TaskPlan | undefined = undefined;
  @State card: FirstStepCard | undefined = undefined;
  @State status: string = 'IDLE';
  @State errorText: string = '';
  @State busy: boolean = false;
  @State revoked: boolean = false;
  @State consentVersion: number = 1;

  aboutToAppear(): void {
    this.consentVersion = this.appState.settings.privacy.workflowConsentVersion ?? 1;
  }

  private client(): BackendDemoClient {
    return new BackendDemoClient(this.backendUrl, this.pairingToken.trim());
  }

  private async submit(): Promise<void> {
    if (this.busy || this.revoked) return;
    if (this.appState.settings.privacy.consentFocusSupport !== true) {
      this.errorText = '请先在设置中保存专注支持授权。'; return;
    }
    if (!this.taskTitle.trim() || !this.taskText.trim()) {
      this.errorText = '请输入任务名称和目标。'; return;
    }
    const run = ++this.generation;
    this.busy = true; this.plan = undefined; this.card = undefined;
    this.status = 'LOADING'; this.errorText = '';
    try {
      const bridge = this.client();
      await bridge.setConsent(true, this.consentVersion);
      const requestId = `phone_demo_${Date.now()}_${++BackendDemoPage.sequence}`;
      const result = await bridge.propose(this.mode, this.taskTitle.trim(),
        this.taskText.trim(), requestId, this.consentVersion);
      if (run !== this.generation || this.revoked) return;
      this.status = result.status;
      this.plan = result.plan;
      if (result.status === 'AWAITING_CLARIFICATION') this.errorText = '请补充目标后重新提交。';
      if (result.status === 'FAILED_SAFE' || result.status === 'BLOCKED') {
        this.errorText = '规划未完成；未创建行动。';
      }
    } catch (_) {
      if (run === this.generation) {
        this.status = 'FAILED_SAFE'; this.errorText = '后端不可达或响应无效；未切换到 Mock。';
      }
    } finally {
      if (run === this.generation) this.busy = false;
    }
  }

  private async decide(choice: 'accept' | 'reject'): Promise<void> {
    if (this.busy || !this.plan || this.revoked) return;
    const run = ++this.generation;
    this.busy = true; this.errorText = '';
    try {
      const result = await this.client().confirm(this.plan.planId,
        this.plan.planRevision, choice, this.consentVersion);
      if (run !== this.generation || this.revoked) return;
      this.status = result.status;
      this.card = result.card;
      this.plan = undefined;
      if (choice === 'accept' && result.card && result.status === 'SYNC_RETRYABLE') {
        this.errorText = '行动已由后端确认；手表仍离线，卡片仅在此页展示。';
      }
    } catch (_) {
      if (run === this.generation) {
        this.status = 'FAILED_SAFE'; this.errorText = '确认请求失败。请检查后端状态，避免重复提交。';
      }
    } finally {
      if (run === this.generation) this.busy = false;
    }
  }

  private async revoke(): Promise<void> {
    if (this.busy) return;
    this.generation++;
    this.busy = true;
    try {
      const nextVersion = this.consentVersion + 1;
      await this.client().setConsent(false, nextVersion);
      this.consentVersion = nextVersion;
      this.revoked = true; this.plan = undefined; this.card = undefined;
      this.status = 'CONSENT_REVOKED'; this.errorText = '此 Demo 连接已停止；重新运行后端可重新配对。';
    } catch (_) {
      this.errorText = '无法确认后端撤销结果；请停止后端服务。';
    } finally {
      this.busy = false;
    }
  }

  build() {
    Column({ space: 12 }) {
      Row() {
        Text('‹ 返回').fontSize(18).fontColor($r('app.color.primary'))
          .onClick(() => this.getUIContext().getRouter().back())
        Blank()
        Text('FocusAnchor 后端 Demo').fontSize(19).fontWeight(FontWeight.Bold)
        Blank()
      }.width('100%')
      Scroll() {
        Column({ space: 14 }) {
          Text('默认 Mock。Replay 走本机 HTTP 与 E3 结构回放；Live 仅在后端单次启用后可用。')
            .fontSize(13).fontColor($r('app.color.text_secondary')).width('100%')
          TextInput({ text: this.backendUrl, placeholder: 'http://127.0.0.1:8765' })
            .onChange((value: string) => this.backendUrl = value)
          TextInput({ text: this.pairingToken, placeholder: '后端启动时显示的配对令牌' })
            .type(InputType.Password).onChange((value: string) => this.pairingToken = value)
          Row({ space: 8 }) {
            Button('Mock').layoutWeight(1).onClick(() => this.mode = 'mock')
            Button('Replay').layoutWeight(1).onClick(() => this.mode = 'replay')
            Button('Live').layoutWeight(1).onClick(() => this.mode = 'live')
          }.width('100%')
          Text(`当前模式：${this.mode}`).fontSize(13).width('100%')
          if (this.mode === 'live') {
            Text('Live 会产生真实 AgentArts 调用与费用；后端默认禁止。')
              .fontSize(13).fontColor('#A13C32').width('100%')
          }
          TextInput({ text: this.taskTitle, placeholder: '任务名称' })
            .onChange((value: string) => this.taskTitle = value)
          TextArea({ text: this.taskText, placeholder: '你想完成什么？' })
            .height(100).onChange((value: string) => this.taskText = value)
          Button('提交任务').width('100%').enabled(!this.busy && !this.revoked)
            .onClick(async () => await this.submit())
          if (this.busy && this.status === 'LOADING') {
            Button('取消等待').width('100%').onClick(() => {
              this.generation++; this.busy = false; this.status = 'CANCELLED'; this.plan = undefined;
            })
          }
          Text(`状态：${this.status}`).fontSize(14).width('100%')
          if (this.plan && this.status === 'AWAITING_CONFIRMATION') {
            Column({ space: 8 }) {
              Text(this.plan.title).fontSize(18).fontWeight(FontWeight.Bold).width('100%')
              ForEach(this.plan.steps, (step: PlanStep) => {
                Text(`${step.order + 1}. ${step.text}`).fontSize(15).width('100%')
              }, (step: PlanStep) => step.stepId)
              Text('确认前不会创建 Action。').fontSize(12).width('100%')
              Button('确认第一步').width('100%').enabled(!this.busy)
                .onClick(async () => await this.decide('accept'))
              Button('拒绝').width('100%').enabled(!this.busy)
                .onClick(async () => await this.decide('reject'))
            }.padding(16).backgroundColor($r('app.color.surface')).borderRadius(14)
          }
          if (this.card) {
            Column({ space: 8 }) {
              Text('FirstStepCard').fontSize(16).fontWeight(FontWeight.Bold)
              Text(this.card.action).fontSize(18).width('100%')
              Text('来源：后端 Workflow；手表交付未验证。').fontSize(12).width('100%')
            }.padding(16).backgroundColor($r('app.color.surface')).borderRadius(14)
          }
          if (this.errorText.length > 0) {
            Text(this.errorText).fontSize(13).fontColor('#A13C32').width('100%')
          }
          Button('撤销此 Demo 授权').width('100%').enabled(!this.busy && !this.revoked)
            .onClick(async () => await this.revoke())
        }.width('100%').padding(18)
      }.layoutWeight(1)
    }.width('100%').height('100%').backgroundColor($r('app.color.page_background'))
  }
}
