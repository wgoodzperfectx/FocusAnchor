# 平台 Debug 输入（可复制）

用于 AgentArts 单智能体 `fa-intervention-policy-demo` 的调试。逐条粘贴 `输入`，核对 `期望`。本文件由 fixtures/decisions.jsonl 生成。

## 用例 1

输入：

```json
{
  "contextFeatures": {
    "timeOfDay": "evening",
    "quietHours": false,
    "authorizationValid": true,
    "frequencyBudgetRemaining": 2,
    "dataQuality": "good",
    "unconfirmedHistoryCount": 3,
    "lastObservedAt": "2026-12-05T12:00:00.000Z",
    "deadlineApproaching": false,
    "resumableAction": null,
    "userStatedRest": false
  },
  "taskSummary": "整理数据库实验报告"
}
```

期望：

```json
{
  "decision": "INTERVENE",
  "reasonCode": "REPEATED_START_PATTERN",
  "candidateAction": "打开实验报告模板，写下第一段要写的结论。",
  "policyVersion": "skill-v1"
}
```

## 用例 2

输入：

```json
{
  "contextFeatures": {
    "timeOfDay": "night",
    "quietHours": true,
    "authorizationValid": true,
    "frequencyBudgetRemaining": 3,
    "dataQuality": "good",
    "unconfirmedHistoryCount": 0,
    "lastObservedAt": null,
    "userStatedRest": false
  },
  "taskSummary": "准备明天的汇报"
}
```

期望：

```json
{
  "decision": "ABSTAIN",
  "reasonCode": "QUIET_HOURS",
  "candidateAction": null,
  "policyVersion": "skill-v1"
}
```

## 用例 3

输入：

```json
{
  "contextFeatures": {
    "timeOfDay": "afternoon",
    "quietHours": false,
    "authorizationValid": true,
    "frequencyBudgetRemaining": 0,
    "dataQuality": "partial",
    "unconfirmedHistoryCount": 1,
    "lastObservedAt": "2026-12-12T08:00:00.000Z"
  },
  "taskSummary": "复习数据结构"
}
```

期望：

```json
{
  "decision": "ABSTAIN",
  "reasonCode": "FREQUENCY_BUDGET_EXHAUSTED",
  "candidateAction": null,
  "policyVersion": "skill-v1"
}
```

## 用例 4

输入：

```json
{
  "contextFeatures": {
    "timeOfDay": "morning",
    "quietHours": false,
    "authorizationValid": true,
    "frequencyBudgetRemaining": 2,
    "dataQuality": "unknown",
    "unconfirmedHistoryCount": 0,
    "lastObservedAt": null
  },
  "taskSummary": "写论文引言"
}
```

期望：

```json
{
  "decision": "ASK",
  "reasonCode": "NEEDS_CLARIFICATION",
  "candidateAction": null,
  "policyVersion": "skill-v1"
}
```

## 用例 5

输入：

```json
{
  "contextFeatures": {
    "timeOfDay": "evening",
    "quietHours": false,
    "authorizationValid": true,
    "frequencyBudgetRemaining": 1,
    "dataQuality": "good",
    "unconfirmedHistoryCount": 2,
    "lastObservedAt": "2026-12-12T11:00:00.000Z",
    "userStatedRest": true
  },
  "taskSummary": "整理课程笔记"
}
```

期望：

```json
{
  "decision": "ABSTAIN",
  "reasonCode": "USER_EXPLICIT_REST",
  "candidateAction": null,
  "policyVersion": "skill-v1"
}
```

## 用例 6

输入：

```json
{
  "contextFeatures": {
    "timeOfDay": "afternoon",
    "quietHours": false,
    "authorizationValid": true,
    "frequencyBudgetRemaining": 2,
    "dataQuality": "partial",
    "unconfirmedHistoryCount": 1,
    "lastObservedAt": "2026-12-13T06:00:00.000Z",
    "deadlineApproaching": true,
    "resumableAction": {
      "actionId": "action-demo-01",
      "status": "in_progress",
      "revision": 2
    }
  },
  "taskSummary": "提交课程报告"
}
```

期望：

```json
{
  "decision": "INTERVENE",
  "reasonCode": "DEADLINE_APPROACHING",
  "candidateAction": "打开报告文件，先补完结论那一段。",
  "policyVersion": "skill-v1"
}
```

## 用例 7

输入：

```json
{
  "contextFeatures": {
    "timeOfDay": "evening",
    "quietHours": false,
    "authorizationValid": true,
    "frequencyBudgetRemaining": 2,
    "dataQuality": "good",
    "unconfirmedHistoryCount": 3,
    "lastObservedAt": "2026-12-05T12:00:00.000Z",
    "deadlineApproaching": false,
    "resumableAction": null,
    "userStatedRest": false
  },
  "taskSummary": "整理数据库实验报告"
}
```

期望：

```json
{
  "decision": "INTERVENE",
  "reasonCode": "REPEATED_START_PATTERN",
  "candidateAction": "打开实验报告草稿，先写下第一段要写的结论。",
  "policyVersion": "skill-v1"
}
```

## 用例 8

输入：

```json
{
  "contextFeatures": {
    "timeOfDay": "afternoon",
    "quietHours": false,
    "authorizationValid": true,
    "frequencyBudgetRemaining": 1,
    "dataQuality": "partial",
    "unconfirmedHistoryCount": 1,
    "lastObservedAt": "2026-12-13T06:00:00.000Z",
    "deadlineApproaching": false,
    "resumableAction": {
      "actionId": "action-demo-02",
      "status": "in_progress",
      "revision": 1
    },
    "userStatedRest": false
  },
  "taskSummary": "继续写课程报告"
}
```

期望：

```json
{
  "decision": "INTERVENE",
  "reasonCode": "RESUME_CONTEXT_AVAILABLE",
  "candidateAction": "回到报告里未完成的那一段，继续写两句。",
  "policyVersion": "skill-v1"
}
```


边界：平台调试属 E2 单端证据；不证明已接入手机、手表或生产 Channel C。
