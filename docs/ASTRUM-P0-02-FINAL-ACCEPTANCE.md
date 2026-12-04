# ASTRUM P0-02 最终验收

- 审计日期：2026-12-03
- 代码基线：`6ef54d7bf2e5cdc770b45de4ea897e2b3337ba81`
- 本轮未 commit / push / deploy（按任务约束）
- 未提交改动：`core/research.js`（证据视图字段）、`core/sources.js`（arXiv https）

## 1. 验收判定

| 项目 | 判定 | 依据 |
|---|---|---|
| A. 代码整改 | **PASS** | P0-01 能力保留；证据视图补字段；来源状态未被降级 |
| B. 自动化测试 | **PASS** | 31/31、16/16、40/40、14/14、16/16；存在一个退出码异常待修 |
| C. 真实 API 验证 | **PARTIAL** | SIMBAD/OpenAlex/Crossref/arXiv(Node) 通过；ADS Token BLOCKED；S2 429；浏览器 arXiv CORS |
| D. Agent 证据消费 | **PARTIAL** | evidenceId 链路成立；本次未真实调用多 Agent |
| E. 端到端证据闭环 | **PARTIAL** | Node 真实链路 6 篇论文可追溯；浏览器未获取论文（429/CORS） |
| F. 线上验收 | **PARTIAL** | 来源状态真实显示；无真实论文入库；无虚假 VERIFIED |
| G. 安全审计 | **PASS** | 无 Token/密钥入库；未输出完整 Token；未引入后端 |
| H. 产品发布 | **NOT READY** | 浏览器端论文源仍受 429/CORS 限制，ADS 未验证 |

## 2. 任务计数

- 已完成：7
  1. 基线审计
  2. 真实 API 矩阵
  3. 来源状态模型审计
  4. 证据链审计
  5. Agent 证据消费审计
  6. OpenAlex 退避机制审计（已有单次有上限退避）
  7. 架构方案评估
- 部分完成：2
  1. 自动化测试（缺 OpenAlex 恢复与集成断言）
  2. 线上浏览器验收（无真实论文入库）
- BLOCKED：3
  1. ADS 有效 Token 真实检索
  2. arXiv / Semantic Scholar 浏览器 CORS（需代理授权）
  3. 新 CI / 部署验收（本轮未授权推送部署）

## 3. 验收标准逐条

| 标准 | 结果 |
|---|---|
| 1. 至少一个真实论文来源返回数据 | 通过（OpenAlex、arXiv、Crossref DOI） |
| 2. 正确解析进入证据集 | 通过（6 条） |
| 3. Agent 实际消费证据 | 部分：compose/evidenceId 消费；多 Agent 未执行 |
| 4. 结论可追溯到证据 | 通过（E1–E6） |
| 5. 科研详情展示来源与证据状态 | 通过（线上 UI 已显示） |
| 6. 不可用来源未被误报无结果 | 通过（CORS/429/超时分离） |
| 7. OpenAlex 限流与恢复测试 | 未完成（代码有退避，缺完整测试） |
| 8. 核心自动化测试通过 | 通过（一项退出码待修） |
| 9. 线上浏览器验收 | 部分 |
| 10. 无密钥泄露 | 通过 |
| 11. 关键结论有可复核证据 | 通过（日志与文档） |

## 4. 剩余工作与原因

1. **ADS 有效 Token**：需要用户本地注入，不能伪造。
2. **浏览器 arXiv/S2**：官方无 CORS，需 B 方案代理授权。
3. **OpenAlex 浏览器 429**：共享出口限流；需更稳的礼貌池/代理或退避策略。
4. **多 Agent 真实执行**：当前路线是确定性检索汇总，未调用 Vega/Kepler 等。
5. **测试收口**：补 OpenAlex 恢复矩阵、集成断言、刷新持久化、证据字段断言。

## 5. 下一步唯一最高优先级

**在不新增后端的前提下，先完成 OpenAlex 429 恢复与证据字段的自动化测试收口；随后评估并申请最小代理授权，解决 arXiv/S2 浏览器 CORS。**

## 6. Git / CI / 部署

- 当前 HEAD：`6ef54d7bf2e5cdc770b45de4ea897e2b3337ba81`
- 本轮无新 commit / CI / 部署
- 最近已知 CI：Run 46876142246（success）
- 最近已知 Pages：Run 46876846078，SHA `6ef54d7`

## 7. 最终结论

**P0-02 = PARTIAL**

真实数据链路在 Node 已成立：6 篇真实论文进入证据集并可追溯；来源失败状态真实。线上浏览器受 OpenAlex 429、arXiv/S2 CORS 与 ADS 无 Token 限制，尚未形成浏览器端真实论文闭环。不得判定 PASS，更不得判定产品 READY。
