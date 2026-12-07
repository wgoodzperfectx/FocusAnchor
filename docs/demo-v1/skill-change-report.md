# Skill 行为审计与修改

审计了 Wang-B-Agent 的实际 Skill 主文件、runtime-contract 引用、Intent Framework 的四个入口、Workflow 2.1.0 校验器和 AgentArts Provider 输入白名单。10_Codex 找到的是相关历史交接与集成工作树的维护技能，实际 FocusAnchor 行为规范位于 Wang-B-Agent。方案沿用现有 Intent 文件。它没有独立的个人历史和通用知识透传字段。

仅修订 Skill 的行为段落和运行契约说明。新增个人上下文、语气及 MCP 章节。将原先的默认偏好问询改为必要时才问，并区分单一微步与用户明确要求的完整计划。结束会话遵从当轮停下或提醒意愿。保留 G0、Channel C、M1/M2、危机升级和原有分支职责。更新引用以记录 12 月 1 日既有 Live E2E 和本轮独立 Demo 的不同证据。

控制台打开的旧 FA_TaskPlanner_v0_1 有 Start、Foundation Model 和 End，模型面板列出了 Prompt、输入输出、记忆和异常处理。编辑器系统 Prompt 仍以禁止模型主动调用工具为边界。贵阳一区 My Assets → Skill 显示一项已导入的 `focusanchor-agent-workflow`，标为 Available，导入时间为 2026-11-13 11:53:10。该条目与本轮本地 Skill 的版本一致性和对现役 Workflow 的生效绑定尚未验证。 [平台 Skill 目录](https://console.huaweicloud.com/agentarts/?region=cn-southwest-2&locale=en-us#/home/agent-center/library-home?tabId=skill)
