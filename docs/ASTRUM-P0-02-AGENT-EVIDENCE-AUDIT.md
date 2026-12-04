# ASTRUM P0-02 Agent 证据消费审计

## 1. 审计范围

- Muse：问题解析与意图识别
- 来源选择：`AgentCore.resolveTargets` / `AstroControl` 研究计划
- 执行：`agent-executor.js` 工具调用与证据持久化
- 汇总：`compose-adapter.js` 证据聚合
- Critic：`agents.js` criticReview + evidenceGate

## 2. 证据进入 Agent 的真实路径

```text
registry.searchResult()
  -> items[*].evidenceId
  -> agent-executor.evidenceIdsOf() / persistEvidence()
  -> state.evidence[evidenceId]
  -> compose-adapter.collectEvidence()（只接收带 evidenceId 的条目）
  -> AgentCore.compose()
  -> criticReview() / evidenceGate()
```

代码位置：

- `core/agent-executor.js:125-145`：提取并持久化 evidenceId。
- `core/compose-adapter.js:157-190`：按 evidenceId 去重并生成 `evidenceRefs`。
- `core/agents.js:900-916`：Critic 后执行独立 evidenceGate。

## 3. 已确认的能力

1. 工具返回的论文条目带 `evidenceId`，可被持久化。
2. compose 只接受带 `evidenceId` 的证据，未带 ID 的条目不会进入结论证据。
3. Critic 区分逻辑自洽与证据充分性，并输出 `meta.evidenceGate`。
4. 证据不足时输出 `EVIDENCE_INSUFFICIENT`，不会自动 PASS。

## 4. 真实运行观察

线上同一问题的执行记录显示：

```text
实际执行 Agent：未执行可执行 Agent
模型：未调用
执行步骤：2/2 完成（evidence.search）
```

说明：

- 当前路线实际执行的是**检索工具 + 确定性汇总**，多智能体（Vega/Kepler/...）没有被真实调用。
- 因此不能声称“多 Agent 已消费证据”；只能声称“compose 适配器消费了 evidenceId”。
- 这是真实状态，不应在报告中美化成“Agent 已执行”。

## 5. Agent 是否可能编造论文

- 当前路线不调用模型生成论文引用；论文来自真实检索结果。
- 本地知识引用固定 `origin=local_knowledge`、`UNVERIFIED`。
- 未发现把不存在的论文写入 evidence 集合的代码路径。
- 若未来启用模型 Agent，必须强制要求 evidenceId 白名单；当前 `compose` 已具备该约束基础。

## 6. 缺口

1. 没有逐 Agent 记录“输入 evidenceId 列表”和“输出引用 evidenceId 列表”的持久化字段。
2. UI 的“执行记录”显示 Agent 未执行，但报告仍展示 4 agents 的静态描述，容易误解；应明确区分“可用 Agent”和“本次实际执行 Agent”。
3. Critic 的证据充分性判断基于计数/覆盖率/引用完整性，未逐条阅读摘要；这属于确定性规则，不是模型评审。
4. 多轮追问时 evidenceId 是否跨轮复用，尚无专门审计记录。

## 7. 结论

**PARTIAL**

- 证据 ID 链路成立，Critic 门禁成立，未发现伪造论文路径。
- 但“Agent 实际消费”在当前路线仅指 compose/确定性汇总；多智能体未被调用，不能判定 PASS。
