# ASTRUM P0-02 基线审计

- 审计时间：2026-12-03
- 仓库：`zhangmuchangqing/Astrum`
- 分支：`main`
- HEAD：`6ef54d7bf2e5cdc770b45de4ea897e2b3337ba81`
- origin/main：`6ef54d7bf2e5cdc770b45de4ea897e2b3337ba81`
- 工作区：干净（审计开始时）
- Node：v24.19.0

## 1. P0-01 实现是否仍在

| 能力 | 代码位置 | 状态 |
|---|---|---|
| Provider 统一状态 `AVAILABILITY` | `core/sources.js`（availabilityOf / AVAILABILITY） | 存在 |
| 401/403/429/超时/CORS 分类 | `core/sources.js` classifyError | 存在 |
| 未执行来源不记为 NO_RESULTS | `core/sources.js` attempted 过滤 | 存在 |
| 缓存只保存非空结果（v3） | `core/sources.js` CACHE_KEY / cachePut | 存在 |
| providerStats 合并保留更强状态 | `core/compose-adapter.js` collectProviders | 存在 |
| 报告与 UI 展示来源可用性 | `core/report.js`、`core/research-ui.js` | 存在 |
| 证据门禁与引用对账 | `core/agents.js` evidenceGate / reconcile | 存在 |

## 2. P0-01 测试复核（本地实际执行）

```text
p0-closure-test            RESULT 31/31
p0-relevance-test          RESULT 16/16
p0-source-connectivity-test RESULT 40/40（结果打印后进程退出码异常，见测试报告）
p0-source-health-test      RESULT 14/14
v1-5-cache-test            RESULT 16/16
```

## 3. 真实数据源调用链

```text
core/request.js  classify()
  -> AgentCore.resolveTargets() / detectIntent()
  -> AstroControl.run()（research 路线）
  -> registry.js  evidence.search / paper.search
  -> sources.js   searchMany()
       -> openAlex / crossrefSearch / semanticScholar / arxivSearch / wikiCore / simbad
  -> registry.searchResult()（items + providers + errors）
  -> agent-executor.persistEvidence()（按 evidenceId 去重）
  -> compose-adapter.collectEvidence()（只接收带 evidenceId 的条目）
  -> AgentCore.compose()
  -> AgentCore.criticReview() + evidenceGate()
  -> compose-adapter -> AstroReport.build()
  -> app.js / research-ui.js 渲染“来源可用性”“来源与核验”“证据验证”
```

关键位置：

- `core/compose-adapter.js:128` Provider 状态收集与优先级
- `core/compose-adapter.js:157` 证据聚合（要求 evidenceId）
- `core/agents.js:900` criticReview 后接入 evidenceGate
- `core/evidence.js:461` `fromSourceItem()` 证据记录构造
- `core/research.js:1437` `toViewItem()` 研究视图字段

## 4. 当前真实来源状态（审计时）

| 来源 | Node 真实状态 | 浏览器真实状态 |
|---|---|---|
| SIMBAD | AVAILABLE（HTTP 200，Harvard TAP） | AVAILABLE（HTTP 200） |
| OpenAlex | AVAILABLE（HTTP 200，41395 条） | RATE_LIMITED（HTTP 429） |
| Crossref | AVAILABLE（DOI 查询 200；检索命中受 venue 过滤） | NO_RESULTS |
| arXiv | AVAILABLE（HTTP 200，2 条 Atom） | NETWORK_ERROR（CORS） |
| Semantic Scholar | RATE_LIMITED（HTTP 429） | NETWORK_ERROR（CORS） |
| Wikipedia | TIMEOUT（Node） | AVAILABLE（HTTP 200） |
| NASA ADS | NOT_CONFIGURED（无 Token，401） | NOT_CONFIGURED（UI 已显示） |

## 5. 未解决问题与代码位置

1. **ADS 有效 Token 未验证**：`core/sources.js` adsSearch；无 Token 时只能验证 `NOT_CONFIGURED` 与 401。
2. **arXiv / Semantic Scholar 浏览器 CORS**：`core/sources.js` arxivSearch / semanticScholar；静态 Pages 无代理无法直连。
3. **OpenAlex 浏览器 429**：`core/sources.js` openAlex / fetchJSONBackoff 已有单次有上限退避；共享 IP 仍可能限流。
4. **证据视图缺少 arXiv ID / abstract 字段**：`core/research.js` toViewItem 已补（未提交）。
5. **直接 `Research.run` 路径的 verificationStatus 为 unverified**：该路径不经过 `evidence.search` 的 verification；生产控制链路才附加核验。需要区分“未核验”与“不可核验”。
6. **p0-source-connectivity-test 退出码异常**：打印 40/40 后出现 Windows 进程退出码，需要清理未完成的 fetch/定时器。

## 6. 基线结论

- P0-01 代码仍在，P0-01 测试仍通过。
- 真实论文来源在 Node 环境可用（OpenAlex、arXiv、Crossref DOI、SIMBAD）。
- 浏览器端仍受 OpenAlex 429、arXiv/S2 CORS 限制；ADS 无 Token。
- 本轮不进行推送与部署。
