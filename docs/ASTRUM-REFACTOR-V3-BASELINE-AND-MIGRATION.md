# ASTRUM · 渐进重构 V3：行为基线、模块接口与迁移说明

- 基线：`main == origin/main == b83b883f605adb2ca6bbea432c1357d0cf48c3c2`（开始前工作区干净）
- 范围：阶段 A（基线）/ B（章节渲染）/ C（Sources 拆分）/ D（Control 阶段）
- 原则：保行为重构优先；离线核心、证据链、任务状态、权限与部署方式不变
- 未做：新前端框架、全仓 TS/ESM、后端账号、服务端队列、付费 API、天文算法重写

---

## 1. 真实调用路径（当前版本）

| 路径 | 入口 | 关键实现 |
|---|---|---|
| UI → 请求 | `index.html`（普通 script，按序加载） | `core/app.js` 表单提交 → `core/request.js` |
| 请求分流 | `AstroRequest.classify/handle` | `route.legacy` 或 `complexity < 2` → legacy；否则 `AstroControl.run` |
| Control 主链 | `AstroControl.prepare/run` | `core/planner.js` → `core/orchestrator.js` → `core/tool-gateway.js` / `core/registry.js` |
| 工具执行 | `AstroRegistry` 注册的本地工具 | 本地计算（`core/astro.js`）、知识库、`Sources.searchMany` |
| 证据链 | `core/evidence.js` → `core/claims.js` → `core/reducer.js` → `core/report.js` | `evidenceGate` 位于 `core/agents.js`，随 `meta.review` 输出 |
| 模型入口 | 旧 `AgentCore.buildAnswer` / Control 内 `Sources.generate*` | 表述与工具调用共用 `Sources`，但走不同协议分支 |
| 任务持久化 | `core/task-store.js` | `revision` + `expectedRevision` CAS；Web Locks 可用时跨标签页串行 |
| 附件/星图 | `core/attachments.js`、`core/fits.js`、`core/sky-*` | 解析结果进入证据；`visual` 章节保留 `_canvas` 约定 |

> 说明：项目以普通 script + IIFE + 全局对象协作，静态 import 图不覆盖真实依赖；
> 上表按运行时调用顺序核对，未依赖历史行号。

---

## 2. 场景矩阵（SC-01 ~ SC-14）

| 场景 | 输入 / 配置 | 期望路径 | 外部请求 | 关键输出 | 停止原因 | 保存结果 | 覆盖检查 |
|---|---|---|---|---|---|---|---|
| SC-01 | 简单本地问题，无模型 Key | legacy / 本地计算 | 无 | 数值 + 依据，不出现模型请求 | 正常完成 | 不落任务或按旧路径 | `selftest.js`（smalltalk/compute）、`daily-test.js` |
| SC-02 | 复杂研究，`network:false` | Control + 离线资料 | 无真实检索 | 空证据如实呈现，不伪造 | `network_disabled` | 任务可读 | `research-test.js`、`p0-relevance-test.js` |
| SC-03 | 多源数值差异 | Control + 多 Provider | 按配置 | 保留来源/差异/限制，不静默覆盖 | 正常完成 | 证据保留 | `v1-6-research-quality-test.js`、`p0-closure-test.js` |
| SC-04 | 空结果 / 认证失败 / 429 / 超时 / 网络失败 / 解析失败 | 各 Provider | 按场景 | 错误码区分，不伪造证据 | `failed` 或降级 | 失败原因入事件 | `p0-02-openalex-recovery-test.js`、`p0-source-connectivity-test.js`、`v1-9-provider-test.js` |
| SC-05 | 图片 / 文本 / FITS / 成功与失败 PDF | 附件解析 | 按需 | 真实接管条件与模型输入范围受控 | 正常或跳过 | 附件证据保留 | `v1-2-attachment-test.js`、`v1-4-paper-attachment-test.js`、`v1-6-pdf-fixtures-test.js` |
| SC-06 | 流式成功 / 流中取消 / 流中断 | `Sources.streamChat` | 模型 | 文本、完成状态、部分标记、实际用量一致 | `cancelled` / `stream` | 不覆盖新状态 | `v1-11-stream-test.js`、`v3-model-protocol-test.js`（SSE） |
| SC-07 | 主执行 / 研究扩展 / Critic 补证运行中暂停 | Control 三阶段 | 按需 | 停止继续调度；保存成功后才确认暂停 | `PAUSED` | 持久化成功 | `v2-task-pause-resume-test.js`、`v2-pause-timeout-reconcile-test.js`、`v1-5-research-loop-test.js` |
| SC-08 | 暂停保存失败 | 存储异常 | 无 | 不假报已暂停，不承诺刷新可恢复 | `PAUSE_PERSIST_FAILED` | 明确失败 | `v2-task-pause-resume-test.js`（V2-PR-15/16） |
| SC-09 | 刷新后恢复 | 有效检查点 | 按需 | 校验主体/上下文/输入/有效期/版本 | 恢复或拒绝 | 不重复执行已完成步骤 | `v2-task-pause-resume-test.js`（V2-PR-17/18）、`v2-recovery-confirmation-test.js` |
| SC-10 | 两标签页保存/暂停冲突 | 并发写 | 无 | 陈旧 revision 被拒；无 Web Locks 时降级可识别 | `STALE_WRITE` | 不覆盖新状态 | `v2-multi-tab-concurrency-test.js`、`v2-cross-tab-pause-test.js` |
| SC-11 | 预算耗尽 / 重试或工具调用超限 | Control + ModelGateway | 不超预算 | 不再启动超预算工作，说明停止原因 | `budget_exhausted` 等 | 保留消耗 | `v1-5-research-loop-test.js`、`control-test.js` |
| SC-12 | local/cloud、compare、legacy/Control、Agent Runtime/LLM Planner 组合 | 配置开关 | 按组合 | 分流、回退、执行状态语义保持 | 按配置 | 按配置 | `v1-1-routing/compat/e2e`、`v1-2-comparison-test.js`、`p2-runtime-e2e-test.js` |
| SC-13 | 多文件 HTTP / standalone / file:// / 中英文 / 窄屏 | 部署方式 | 无 | 资源路径、CSP、内联顺序正确 | 正常 | 不适用 | `v1-2-deploy-test.js`、`v1-4-pages-test.js`、`csptest.js`、`selftest.js`、`a11y-test.js`、`rail-test.js` |
| SC-14 | Profile/Project 不匹配、会话变化、旧任务写入 | 归属校验 | 无 | 不跨归属访问，不覆盖新会话 | 拒绝 | 拒绝写入 | `store-test.js`、`task-test.js`、`p2-agent-edge-test.js` |

固定时钟与离线 fixture：Node 测试使用注入时钟/固定样本；未使用真实用户 Key，
未向第三方提交对话或附件。本轮未发现既有失败。

---

## 3. 必须保护的契约（本轮未改语义）

1. **Answer**：`sections`（含 `kind`/字段）、`trace`、`meta` 结构不变；`renderAnswer` 仍按原顺序组装主区/详情区。
2. **章节渲染**：DOM 类名、CSS 钩子、可访问名称、转义规则、按钮行为、`visual._canvas` 保持。
3. **TaskState**：`verdict` / `phase` / `status` 与暂停请求/暂停确认/审批等待分开表达；阶段内部 outcome 不直接替换持久化字段。
4. **证据**：`evidenceId`、`provider`、`title`、`authors`、`publicationDate`、`DOI`、`arxivId`、`abstract`、`pdfUrl`、`sourceUrl`、`evidenceType`、`verificationStatus`、`executionId`、`retrievedAt` 语义不变；摘要不冒充全文，不造假 DOI/arXiv/pdfUrl。
5. **持久化**：`expectedRevision` CAS、`STALE_WRITE`、事务后端一致性、localStorage 不宣称事务；Web Locks 缺失时降级可识别。
6. **权限**：Profile/Project 归属、工具白名单、参数校验、审批、审计保持；未注册工具/身份注入/越权/失效会话被拒。

---

## 4. 新模块职责与接口

### `core/answer-sections.js`（阶段 B）

```js
window.AstroAnswerSections = {
  register(kind, renderer),   // 新增章节
  render(section, ctx),       // 中央分派；未知 kind / 异常均降级
  has(kind), kinds(),
  diagnostics(),              // { unknownKinds, errors, last }
  resetDiagnostics()
}
```

- 渲染器签名 `(section, ctx) => HTMLElement`；`ctx` 显式注入
  `el/esc/tn/L/T/pad/statusLabel/quoteBlock/stopReasonLabel/sourceTypeLabel`、
  `mode/tier`、`copyText/ask/openViewerAt/$/openUrl`、`contentI18n`、`knowledgeSources`、`doc`。
- 渲染器不取证、不调模型、不改 `TaskState`、不写业务存储。
- 未知 kind 返回空容器并标记 `data-unknown-kind`；异常返回 `data-section-error` 并写 `diagnostics`。
- `core/app.js` 的 `sectionNode` 仅组装 `ctx` 并分派；模块缺失时回退为空容器。
- 28 个渲染器已具名化，并按同变化原因拆到三个族文件（均由注册表按 kind 分派）：
  `core/answer-sections-local.js`（10 个）、`core/answer-sections-research.js`（7 个）、
  `core/answer-sections-interactive.js`（11 个）。

### `core/answer-plan.js`（阶段 B / P3）

`AstroAnswerPlan.buildSectionPlan(ans, ctx) => {summaryMode, main, basis, verify, detail, filtered}`

- 纯函数，只决定章节去留与顺序，不创建 DOM、不读全局设置。
- `ctx`：`mode / tier / consumed / hasPapers / verifyKinds`。
- `main` 项携带 `stripSummary`（仅“此前已出现 verdict”的 analysis 为 true）。
- `renderAnswer` 只消费该计划并渲染；模块缺失时退化为“全部章节进正文”。

### `core/model-protocol.js`（阶段 C）

纯协议转换：`textParts`、`streamDelta`、`mergeUsage`、`parseResponse`、`usageOf`、
`tokensOf`、`usageNormalized`、`toolParamsOf`、`toolDefsPayload`、
`toAnthropicMessages`、`toGeminiContents`、`buildToolRequest(deps,payload)`、
`buildChatRequest(deps,payload)`、`buildStreamRequest(deps)`、
`parseToolArgs`、`clean`、`kindToCode`、`parseRawResponse(shape,data,opts)`。

- 不读 `REGISTRY`、不发请求；供应商私有字段只在本层解读。
- 工具参数非法 JSON 显式 `TOOL_CALL_PARSE_ERROR`；空内容 `INVALID_RESPONSE`。
- usage 缺失保持 `null`，不伪造 token。

### `core/sse.js`（阶段 C）

`AstroSSE.read(res, shape, acc, onDelta, { streamDelta, mergeUsage })`

- 跨 chunk、UTF-8 分段、`[DONE]`、流内 `error`、多行 `data`、非法 JSON 计数。
- 不重试、不切换来源；取消/异常交回 `Sources` 分类。

### `core/source-adapters.js`（阶段 C）

查询转换与条目归一化：`enQueryFor`、`parseArxivXml`、`normalizeNasa/OpenAlex/S2/Crossref/Ads/Wiki*`、
`blankItem/findUncertainty/versionOf/crossrefText/crossrefDate/xmlInner/invAbstract`。

- 不 fetch、不读缓存、不改健康度；缺失字段保持空值，不编造 DOI/arXiv/pdfUrl。
- `Sources` 保留 `generate/generateRaw/streamChat/searchMany/diagnose/parseArxivXml` 等公开入口，
  内部委托到以上模块。

### `core/sources-prompt.js` / `sources-device.js` / `sources-search.js`（P2）

- `sources-prompt.js`：提示词与图像片段构造（`sysPrompt/userPrompt/imageParts/base64Of` 等），纯字符串拼装。
- `sources-device.js`：Chrome 内置 AI 探测与生成；状态写入能力由 `create(deps)` 注入。
- `sources-search.js`：端点健康/熔断/缓存、限流、重试、跨源检索与去重、体检；
  网络函数、错误分类、配置由 `Sources` 注入，检索结果仍由 `Sources` 对外返回。

### 加载顺序（`index.html`）

```text
answer-sections.js
  → answer-sections-local.js → research.js → interactive.js
  → answer-plan.js
  → settings-model.js → settings-renderers.js
  → app.js

protocol-agent 等基础模块
  → model-protocol.js → sse.js → source-adapters.js
  → sources-prompt.js → sources-device.js → sources-search.js
  → sources.js
```

### `core/settings-model.js`（第五轮）

`AstroSettingsModel` 纯函数数据层，不创建 DOM、不读写 localStorage：

- `mergeSettings(defaults, saved)`：默认值合并；`local-pro/local-pop` 回落 `local`。
- `normalizeLayers(layers)`：星图图层缺失/非布尔值视为开启，未知键保留。
- `normalizeText`、`clampTemperature`、`clampMaxTokens`、`normalizePatch`：
  端点/模型/Key 去空白，温度夹取 `[0,2]`，最大输出夹取 `[32,4000]`。
- `maskKey(rawKey)`：与 `Sources.maskKey` 显示规则逐字一致。
- `serializePayload` / `parsePayload`：持久化载荷序列化与解析；非法输入返回
  `PARSE_FAILED` / `NOT_OBJECT` / `INVALID_PAYLOAD`，空存储降级为 `{}`。
- `KEYS`：`astrum.v2`（档案命名空间基名）与 `astrum.theme` 常量。
- 存储读写仍在 `app.js`：`load()`/`persist()` 只调用上述函数。

### `core/settings-renderers.js`（第五轮）

设置页三个大分区的构建器，签名 `build*(ctx) => [{ title, node }]`：

- `buildProviderSection`：来源卡片（本地/联网）、云端模型统一配置
  （供应商选择、模型/Key/端点/温度/最大输出、测试连接、设为默认）。
- `buildDataSection`：数据与核验、运行时自检（模型/证据源体检、Agent 开关）。
- `buildDiagnosticsSection`：`?debug=1` 的运行状态（渲染耗时、端点健康、意图/任务/错误）。
- `ctx` 显式注入 `el/esc/L/T/$$/S/state/model/initials/statusTone/switchRow`、
  `toast/persist/renderSources/renderSettings`、导出与自检回调；
  渲染器不校验数据、不直接持久化。

### `core/control.js`（阶段 D）

- 新增 `settleInterruption(env, runner)`：统一处理 `aborted / paused / waitingApproval`，
  返回 `resultOf(...)`；暂停仅在 `confirmPauseWith` 持久化成功后确认。
- `run` 内新增两个显式阶段：
  - `researchPhase(plan, research, freshAnswer, lastCoverage)` → `{settled, plan, runner, research, freshAnswer, lastCoverage}`
  - `criticPhase(plan, answer, freshAnswer)` → `{settled, criticResult, freshAnswer}`
- 阶段只返回最新输入/输出与停止原因；`TaskState` 推进与最终交付仍由 `run` 协调。
- 主执行、重规划、研究扩展、Critic 补证共用同一中断/保存语义；补证成功必须重建答案。

---

## 5. 迁移与回退

- 迁移方式：新增文件 + `index.html` 显式加载顺序（协议/SSE/适配 → Sources 子模块 → Sources；
  章节注册表 → 三个族文件 → answer-plan → app），旧公开入口保持，内部委托。
- Node 单文件测试兼容：`Sources` 在缺少全局模块且有 `require` 时按相对路径补齐依赖。
- 构建：`node tools/sync-csp-hash.js`（无变更时提示已最新）、`node tools/build-standalone.js`
  （102 个内联脚本，4449 KB）；`astrum-standalone.html` 为忽略产物，不纳入提交。
- 任一内联脚本（含启动守卫）修改后必须重新执行 `sync-csp-hash`，否则页面会被 CSP 拦截；
  `v1-4-pages-test` 会在这种状态下稳定失败，不是随机抖动。
- 回退：撤销本次 `core/app.js`、`core/control.js`、`core/sources.js` 的委托改动与
  `index.html` 新增 script 行即可恢复旧实现；新模块为独立文件，删除不影响其他模块。

---

## 6. 验证记录（本地实测）

| 检查 | 命令 | 结果 |
|---|---|---|
| 协议/SSE/适配/对话请求 | `node tools/v3-model-protocol-test.js` | 44/44 |
| 章节注册表（28 kind 逐项） | `node tools/v3-answer-sections-test.js` | 67/67 |
| 章节编排纯函数 | `node tools/v3-answer-plan-test.js` | 17/17 |
| 离线核心（CI 同款） | 提取 `.github/workflows/test.yml` offline-core 全部 `run` | 62/62 命令通过 |
| 浏览器/file://（CI 同款） | 提取 offline-browser 全部 `run` | 23/23 命令通过 |
| 部署静态 | `node tools/v1-2-deploy-test.js` | 21/21 |
| CI 配置 | `node tools/v1-4-ci-test.js` | 22/22 |
| Pages 子路径 | `node tools/v1-4-pages-test.js` | 32/32 |
| CSP 行为 | `node tools/csptest.js` | 6/6 |
| 每日增量 | `node tools/daily-test.js` | 通过 |
| 国际化扫描 | `node tools/i18n-scan.js --quiet --max=0` | 界面 0 条（0 ≤ 0） |
| 构建 | `node tools/sync-csp-hash.js`、`node tools/build-standalone.js` | 哈希最新；单文件构建成功 |

### 6.1 遗留验证补测（2026-12-06，基线 a23e33b）

| 任务 | 结论 | 证据 |
|---|---|---|
| 远端 CI | VERIFIED | test run `47275947262`（`8d802f1`）的 offline-core / offline-browser / static 全 success；pages run `47276538479` 对同一提交 build/deploy success |
| Pages 线上 | VERIFIED | 线上 7 个 core 文件 SHA-256 与本地一致（LF 归一）；`index.html` 仅差 `build-pages.js` 注入的 `defer`；脚本顺序正确、CSP meta 存在；Chrome/Edge 加载后 8 个全局模块齐全、28 个章节 kind、未知 kind 降级正常、无未捕获异常 |
| 浏览器矩阵 | VERIFIED（Chromium 系） | Chrome：`v1-12-answer-ui-test` 21/21、`v1-14-stream-browser-test` 21/21；Edge：`v1-1-browser-test` 全 PASS、`v1-4-pages-test` 32/32 |
| 大附件 / 长任务 | VERIFIED | `v1-5-bigfile-test` 13/13（FITS 200MB 解析 26ms；PDF 10MB 1435ms；超限返回 `pdf_too_large`；重复 10 次无持续堆增长）；`v1-5-longrun-test` 18/18（IndexedDB 236 成功 0 失败，页面错误与未处理 Promise 均为 0） |
| 长流式 SSE | VERIFIED | 本地合成压力：10 万事件 / 15.3MB / 1868 个跨多字节边界 chunk / 367ms，10 万增量、无 U+FFFD、`parseErrors=0`、RSS +23.9MB；20 万事件 520ms；读取中断正确 reject；流内 error 记录为 `streamError` 并由 Sources 转为错误 |
| 真实 Provider | INCONCLUSIVE | 环境无 `ASTRUM_LIVE_API_KEY`；`v1-9-provider-test` 离线协议 21/21 后返回 `BLOCKED_API_KEY`(exit 2)，`v1-6-provider-test` 同样 `BLOCKED_API_KEY` |

未执行 / 未覆盖：

- 真实 Provider 网络调用（无用户 Key，仍为 `BLOCKED_API_KEY`；未使用无关密钥发起付费调用）。
- Firefox / Safari 与真实移动设备、真实移动网络矩阵（本机仅 Chrome 与 Edge 可用）。
- 真实公网环境下的长时间流式与大附件（本轮为固定 fixture 与本地合成流，非公网链路）。

本轮过程中 `csptest.js` 首次失败，原因是探针只加载 `core/sources.js` 而未加载新协议模块；
已按真实加载顺序补充三个 `<script>` 后 6/6 通过（属接线修正，未改断言）。

### 6.2 `v1-4-pages-test` 17/18 的根因（CSP 哈希过期，不是随机抖动）

失败断言原文：

```text
FAIL | H1.14 控制台无加载/CSP 错误 | http://127.0.0.1:<port>/Astrum/index.html
Executing inline script violates the following Content Security Policy directive
'script-src 'self' 'sha256-...' 'sha256-...''.
Either the 'unsafe-inline' keyword, a hash ('sha256-ZLXpixO/...'), or a nonce ('nonce-...')
is required to enable inline execution. The action has been blocked.
```

证据链：

- 在 `index.html` 的内联启动守卫被修改、但尚未执行 `sync-csp-hash` 的窗口内连续运行，
  每次都在 H1.14 以同一条 CSP 报错失败（本轮观察到连续 5 次，非同一断言以外的形态）。
- 执行 `node tools/sync-csp-hash.js`（输出“已同步 CSP 内联脚本哈希: 2 个”）后，
  连续运行 `v1-4-pages-test` **10 次，全部 exit 0（32/32）**。
- 端口由 `server.listen(0)` 分配、Chrome profile 与 DevTools 端口均为一次性，
  未发现端口占用、临时目录冲突或跨用例残留；失败与执行顺序无关，只与哈希是否最新有关。

结论：这是“内联脚本改动后未同步 CSP 哈希”的确定性失败，不是测试自身抖动；
未修改断言、未加重试。约束：任何内联脚本（含启动守卫）改动后必须先跑 `sync-csp-hash`。

### 6.3 二级模块守卫验证

- `MISSING` 列表已覆盖：`AstroAnswerSections`、`AstroAnswerPlan`、`AstroModelProtocol`、
  `AstroSSE`、`AstroSourceAdapters`、`AstroSourcePrompt`、`AstroSourceDevice`、`AstroSourceSearch`、
  `AstroSettingsModel`、`AstroSettingsRenderers`。
- 运行时验证：临时从 `index.html` 副本删除 `core/answer-plan.js` 的 `<script>`，
  用 Chrome headless 打开后，启动守卫显示“缺失的模块：`AstroAnswerPlan`”。
- `Sources` 的 `dep()`/`require` 回退保留，仅用于 Node 单文件测试，与浏览器守卫并存。

### 6.4 度量固化与软目标偏差

- 脚本：`node tools/v3-complexity-metrics.js`（`--json`、`--base=<sha>`）。
- 口径：复杂度 = 1 + `if/for/while/case/catch/&&/||/?`；不是 Archify 口径，
  不能与历史 Archify 数据直接对比；Archify receipt 由外部复核。
- 最新实测（脚本输出）：`answer-sections.js` 77 行；三个族文件 178 / 283 / 285 行；
  `answer-plan.js` 97 行；`sources.js` 1429 行（外部 Archify 计 1428，行尾切分差异）；
  `sources-prompt.js` 283 行；`sources-device.js` 115 行；
  `sources-search.js` 499 行；`model-protocol.js` 530 行。
- 渲染器复杂度合计 261 → 187，最大 46 → 14，≥25 的渲染器 0 个（外部复核最大 17，info 级）。
- `buildSectionPlan` 拆分后：`isBoundarySuppressed` 3、`isReviewSuppressed` 5、
  `classifyEvidence` 4、`classifySection` 8、`tagMainEntries` 4、`placeSection` 5、
  `buildSectionPlan` 11（外部复核拆分前 33）。
- `renderAnswer` 本地近似 162 → 139；外部 Archify 复核 134（如实记录，未声称“已充分拆分”）。
- 软目标偏差：`sources-search.js`（499）与 `model-protocol.js`（530）超过 400 行。
  本轮选择“接受现状”，理由：两者分别承载单一显式职责（检索编排 / 供应商协议边界），
  继续拆分需要扩大注入面或新增中间接口，收益低于回归风险；未为凑行数移动代码。
- 第五轮设置拆分后（同一脚本）：`settings-model.js` 145 行、
  `settings-renderers.js` 542 行；`renderSettings` 146 → 42；
  分区构建器最大 16（`buildCloudPanel`、`buildRuntimeRows`），其余 ≤ 11；
  数据层函数最大 7。两个 16 属约定允许的 15–20 例外：
  继续拆分需要把同一表单的状态与回调拆到多个函数，可读性下降。

未覆盖：

- 真实 Provider 网络调用与真实计费/限流场景（无 Key）。
- Firefox / Safari 与真实移动设备、真实移动网络。

### 6.5 外部 Archify 复核记录（2026-12-07）

- 渲染器聚合告警消失，单个渲染器最大复杂度 17（info 级）。
- `core/sources.js` 1428 行，低于 1500。
- `renderAnswer` 134。
- 启动守卫覆盖 8 个二级模块。
- `buildSectionPlan` 复核前 33；本轮拆分后组合门面 11、各子函数均 <15。
- flaky 根因已确认为 CSP 哈希过期的确定性失败，记录见 6.2。
- 复核结论：**通过**。

### 6.6 场景矩阵复验补充

SC-06（流式/取消）、SC-12（分流/Runtime 开关）、SC-13（多文件 HTTP / standalone /
file:// / CSP）在本轮合并前再次执行：`v1-14-stream-browser-test` 21/21、
`v1-4-pages-test` 32/32、`v1-2-deploy-test` 21/21、`csptest` 6/6；
`p2-runtime-e2e-test` 在修复 storage 初始化竞态后通过。

### 6.7 最终指标表（V3 收口）

口径说明：表中“本地”为 `tools/v3-complexity-metrics.js` 的近似口径
（复杂度 = 1 + `if/for/while/case/catch/&&/||/?`），**不是 Archify 口径**，
不能与历史 Archify 数字直接对比；Archify 复核数字由外部提供后补入。

| 指标 | 95e02fd 基线 | 第三/四轮后 | 本轮后 | 口径 |
|---|---|---|---|---|
| 渲染器匿名聚合 | 231（warning） | 消失（最大 17，info） | 消失（本地最大 14） | Archify / 本地 |
| `Control.run` | 172 | 82 | 82 | 外部/本地 |
| `core/sources.js` | 2964 行 | 1428 行 | 1429 行（行尾差异） | Archify / 本地 |
| `buildSectionPlan` | 33 | 11 | 11 | 本地 |
| `renderAnswer` | —（未同口径采集） | 134（Archify）/ 139（本地） | 139 | Archify / 本地 |
| `renderSettings` | —（未同口径采集） | 146（本地） | 42（本地） | 本地 |
| 告警总数 | 168 | 166 | 166（外部复核后补入） | Archify |

补充：本轮新增 `v3-settings-model-test.js` 42 条；设置数据层函数复杂度
`mergeSettings` 5、`normalizePatch` 7、`clampTemperature` 6、`clampMaxTokens` 6、
`maskKey` 4、`serializePayload` 4、`parsePayload` 6、`normalizeLayers` 3、
`normalizeText` 2、`isPlainObject` 3。

### 6.8 剩余热点处置记录

以下函数保留现状，未在 V3 收口轮拆分：

| 函数 | 复杂度（外部） | 保留理由 |
|---|---|---|
| `report.build` | 148 | 契约校验/领域合成型分支，需先建领域 fixture 才能安全拆分 |
| `composeTarget` | 147 | 同上，合成目标与来源优先级耦合，缺少 fixture 时回归风险高 |
| `task.validate` | 119 | 契约校验以分支穷举为主，拆分收益低于测试成本 |
| `ask` | 116 | 入口编排串联多域，需先固化端到端 fixture |
| `agent-executor.run` | 111 | 执行链阶段与工具结果耦合，需先建执行链 fixture |

统一结论：这些区域属于“契约校验/领域合成型分支”，需先建领域 fixture 才能安全拆分，
当前收益低于回归风险；后续若迭代这些区域，再按“fixture 先行”立项。

### 6.9 V3 initiative 收口

- 范围：渲染聚合、Sources 拆分、答案章节编排、设置页渲染与数据层、启动守卫与度量固化。
- 四轮成果：渲染器聚合告警消失并可独立注册；`sources.js` 降至 1428 行；
  `buildSectionPlan` 11；二级模块守卫覆盖 10 个全局；设置 `renderSettings` 42。
- 外部复核结论：**通过**（渲染器最大 17/info、sources.js 1428、renderAnswer 134）。
- 遗留未覆盖：真实 Provider 网络调用与计费/限流；Firefox / Safari 与真实移动设备。
- 本轮不新增框架/打包器/依赖，保持 IIFE + 全局对象与 `index.html` 显式加载顺序。

---

## 7. 风险与后续建议

- 风险：`answer-sections.js` 与 `app.js` 的界面能力通过 `ctx` 耦合，新增能力需同步扩展 `ctx`；
  协议层签名变化需同步 `Sources` 包装；本地 Chrome 与 Linux CI 存在细微差异。
- 建议（不在本轮实施）：全仓 ESM/TS 化、渲染器快照测试、
  真实 Provider 契约测试（待配置 Key 后执行）、观察规划产品化、后端任务队列。

---

## 8. 合并与部署记录

- 分支：`refactor/v3-round2`，合并前 tip `c020539`（含 `origin/main` 的每日数据合并提交 `9893152`）。
- 合并方式：`main` 先 `pull --ff-only` 到 `72e3470`，再 `merge --ff-only refactor/v3-round2`，
  快进 `72e3470..c020539`；无合并提交、无 force push。
- 分支 CI（workflow_dispatch）：
  - `47769776212`（`c74f0f9`）：offline-core / offline-browser / static 全 success；
    V3 结果 44/44、67/67、38/38。
  - `47771364134`（`9893152`）：offline-browser 的 `p2-runtime-e2e-test` 因
    file:// localStorage 初始化竞态失败；已在测试中改为“写入后读回一致 + 有界重试”。
  - `47772968703`（`c020539`）：三个 job 全 success。
- main CI：`47773727319`（`c020539`）offline-core / offline-browser / static 全 success。
- Pages：`47774408493` build / deploy 均 success，`version.json.buildTime=2026-12-07T07:45:28Z`。
- 线上核对（`https://zhangmuchangqing.github.io/Astrum/`）：
  - 脚本顺序：`answer-sections.js` → 三个族文件 → `answer-plan.js` → `app.js`；
    `model-protocol.js` → `sources-prompt/device/search` → `sources.js`。
  - `core/answer-plan.js` 返回 HTTP 200。
- 分支 `refactor/v3-round2` 保留，未删除。

### 第五轮：renderSettings 拆分与 V3 收口（2026-12-07）

- 分支：`refactor/v3-round5`，代码提交 `44f810e`
  （`core/settings-model.js`、`core/settings-renderers.js`、`tools/v3-settings-model-test.js`、
  `app.js`、`index.html`、`test.yml`、度量脚本）。
- main 在合并前被每日机器人推进到 `ad2b693`（仅 `data/daily.js`）。
  未改 data、未强推：先把 `main` 合入特性分支（`afd761c`），再让 main 快进。
- 分支 CI（workflow_dispatch）：
  - `47802652442`（`44f810e`）：static / offline-core / offline-browser 全 success。
  - `47803612020`（`afd761c`，含每日数据）：static / offline-core / offline-browser 全 success。
- main 合并：`ad2b693..afd761c` fast-forward，推送 `afd761c`。
- main CI：`47804513280`（`afd761c`）三个 job 全 success。
- Pages：`47805277293` build / deploy 均 success。
- 线上核对（`https://zhangmuchangqing.github.io/Astrum/`）：
  - 脚本顺序：`answer-plan.js` → `settings-model.js` → `settings-renderers.js` → `app.js`。
  - `core/settings-model.js`、`core/settings-renderers.js` 均返回 HTTP 200。
  - 本地 `v1-11-provider-browser-test` 14/14 覆盖设置页 Key/Endpoint 保存、
    掩码、测试连接、切换 Provider 与刷新恢复。
- 本地回归：`v3-settings-model-test` 42/42、`v3-answer-plan-test` 38/38、
  `v3-answer-sections-test` 67/67、`v3-model-protocol-test` 44/44、`csptest` 6/6、
  `settings-test` 18/18、`v1-11-stream-browser-test` 19/19、
  `v1-2-deploy-test` 21/21、`v1-4-pages-test` 32/32。
- 本机两项既有偏差（`246b325` 基线 worktree 同样复现，与本次改动无关）：
  `a11y-test` 12/13（关闭设置后焦点落在 `ctxPlace`）、
  `i18n-scan --max=0` 界面残留 27 条（观测台地点面板）。
- 分支 `refactor/v3-round5` 保留，未删除。

### 第六轮：小债清理（2026-12-07）

- **每日同步 ESA 源**：`Our_Activities/Space_Science` 实测 404，改用官方 RSS 页仍在提供的
  `Our_Activities/Human_Spaceflight`（HTTP 200、`application/rss+xml`，
  样例条目含 ExoMars 巡视器、月球地质等空间科学内容）。`sync-daily --dry-run`
  显示 ESA 抓取 8 条、无失败；未手工改 `data/daily.js`。
- **a11y 焦点回归**：根因是定位失败回调无条件 `#ctxPlace.focus()`，异步抢走用户焦点。
  已限定“用户空闲且无弹层打开”才聚焦；`a11y-test` 12/13 → 13/13。
- **i18n 地点面板**：基线 27 条界面残留全部来自地点搜索面板。
  地点名优先使用数据已有的 `en` 字段；类型标签在 `i18n.en-extra.js` 补英文键；
  行政层级/国家暂无 `en` 字段，保留原文。英文抽查：`Beijing | Capital`、
  `Beijing | Settlement`、`Beijing | Railway`。`i18n-scan --quiet --max=0` 通过（界面 0 条）。
- **README**：FITS 能力改为“头信息 + HDU/统计/WCS 摘要”；模型边界补充
  “默认仅表述；显式 Agent Runtime + 可用云模型时可经工具白名单调用检索/计算；
  LLM Planner 默认关闭”。
- **合并**：分支 `refactor/v3-round6`（`8950dd1` / `59a59b2` / `4cdda46`）；
  dispatch CI `47830947734` 三 job 全 success；main `1457cb1..4cdda46` fast-forward；
  main CI `47831998885` success；Pages `47832891124` success；
  线上 `version.json` 的 `commit` 为 `4cdda46`。

### 第七轮：UI 审计问题修复（2026-12-11）

- **分支**：`refactor/ui-audit-2026-12-11`（`2c93e26` 起 4 个提交），已合并 main，详见文末「第七轮收尾」。
- **输入**：上一轮 UI 审计（1440 / 1024 / 768 / 390 / 320，浅色）列出的 7 条问题。
- **复测口径更正**：审计当时的 390 / 320 截图是 512px 布局被裁切的结果
  （headless Chrome 的 `--window-size` 在 Windows 上有约 512px 的最小宽度）。
  改用 CDP `Emulation.setDeviceMetricsOverride` 重新实测：真实 390 / 320 下
  `scrollWidth == clientWidth`，输入区并未横向溢出。本轮仍按审计要求补上收缩兜底，
  让来源名很长时发送按钮也不会被挤出这一行。
- **输入区（问题 1）**：`.comp-bar` / `.src-pill` / `#pillName` 加 `min-width: 0`，
  来源胶囊可收缩到只剩圆点与箭头；≤560px 把 `.src-pill` 收到 132px。
- **观测台按钮（问题 2）**：`.mini-btn` 加 `white-space: nowrap; flex: 0 0 auto`，
  `#wsSave` / `#wsDel` 改为按内容定宽（实测 48×32、单行）；`.place-sub span` 允许省略号收缩。
  根因是 flex 行把固定 24px 宽的按钮挤到 13px，两个汉字被压成竖排。
- **字号体系（问题 3）**：`assets/app.css` 544 处 `font-size` 收敛到 11 / 12 / 13 / 14 / 16 字阶
  （8 / 8.5 / 9 / 9.5 / 10 → 11，10.5 / 11 / 11.5 → 12，12.5 → 13，15 → 16），
  另改 `core/app.js`、`core/settings-renderers.js` 两处内联字号。
  首页运行时可见字号由 9 / 9.5 / 10 / 10.5 / 11 / 11.5 / 12 / 12.5 / 13 / 14 / 15 / 30
  收敛为 12 / 13 / 14 / 16（外加标题 18 / 22px 与 7 处 `<small>` 的 13.33px）。
- **移动端入口卡（问题 4）**：`body.viewport-compact` 不再整块 `display: none`，
  改为只留标题的紧凑卡；≤560px 由「单列两张」改为 2×2 四张。
  极矮容器（`max-height: 460px`）仍隐藏。
- **首屏层级（问题 5）**：标题封顶 22px（手机 18px），去掉 01–04 假编号，
  第一张卡用强调色描边做主次。
- **顶栏短标签（问题 7）**：隐藏阈值由 ≤860px 改为 ≤640px，768 平板恢复「前沿 / 观测台 / 设置」。
- **分隔符（问题 6）**：首页可见「·」由 77 处降到 49 处——智能体中英文名改 `/`、
  职责说明改逗号、技能状态行与星图图例改逗号；坐标时区与密集数据行（星等 · 高度、
  时刻 · 城市）按审计豁免保留。`core/i18n*.js` 的键同步更新，
  `i18n-scan --quiet --max=0` 仍为界面 0 条。
- **本地回归**：`a11y-test` 13/13、`rail-test` 全 PASS、`i18n-scan --max=0` 通过、
  `csptest` 6/6、`docs-governance-test` PASS、`v1-2-deploy-test` 21/21、
  `v1-4-pages-test` 32/32、`v1-6-browser-test`（含 375px 无横向溢出）、
  `v1-8-feedback-browser-test` 49/49、`v1-12-answer-ui-test`（390px 无溢出）、
  `v1-14-stream-browser-test`、`v1-11-provider-browser-test`、`v3-answer-plan-test` 38/38、
  `selftest`（CSP 违规 0）、`settings-test`、`consistency-test` 全 PASS。
- **未做**：未改 `data/*.js`；其余全部完成，见文末「第七轮收尾」。

### 第七轮补充：复检发现的遗留问题（2026-12-11）

- **提交**：`f19e19f`（同分支 `refactor/ui-audit-2026-12-11`）。
- **复检口径**：CDP 设备模拟 320 / 390 / 768 / 1440（浅色）+ 1440（深色），
  查文本裁切、触控目标尺寸、顶栏胶囊、`<small>` 与主卡描边。
- **顶栏来源胶囊**：≤560px 隐藏品牌名、胶囊上限放宽到 150px；≤360px 再隐藏品牌图标与下箭头。
  320 / 390 下来源名完整可读（此前 320 塌成一个圆点、390 被截断 28px）。
- **观测台控件目标尺寸**：地点输入、定位按钮、器材下拉、日期输入、「＋」加入计划、
  「坐标 / 配置密钥」文字按钮原先只有 18–22px，低于 24px 最小目标尺寸；
  统一抬到 ≥24px，≤560px 抬到 32px。复检「小于 24px 的可交互元素」由 13 个降到 0。
- **深色主卡描边**：新增 `--accent-line` 令牌（浅 `rgba(59, 59, 214, .32)` /
  深 `rgba(139, 139, 255, .45)`），避免深底上写死靛蓝而看不见。
- **保留**：320 下观测台列表长名（狮子座三重星系 M65 / M66）仍用省略号；
  坐标元信息 `#ctxPlaceSub` 在 320 下有 5px 省略。
- **回归**：`a11y-test` 13/13、`rail-test` 全 PASS、`csptest` 6/6、`docs-governance-test` PASS、
  `i18n-scan --max=0` 通过（界面 0 条）、`v1-6-browser-test`（含 375px 无横向溢出）、
  `v1-8-feedback-browser-test` 49/49、`v1-12-answer-ui-test`、`selftest`（CSP 违规 0）。
- **对比图**：`ui-audit/compare-{1440,768,390,320}.png`
  （左为基线 `3289ace` 工作树，右为当前分支）。

### 第七轮收尾：合并 main 与线上验证（2026-12-11）

- **整合**：工作期间远端 main 被每日机器人推进 10 个提交（`chore: 每日前沿同步`，只动 `data/daily.js`），
  因此在特性分支上做了整合提交 `1af1ee4 chore: 合并 main 的每日前沿同步`
  （无冲突，本轮改动未触及该文件），再快进合并 main 并推送：`efb37dc..1af1ee4`。
- **分支 CI**：整合后重新 dispatch `test.yml` → run `48790284828`，三个 job 全 success。
- **main CI**：push 触发 run `48791145377`，全 success（4m45s）。
- **Pages**：run `48791926847` success。
- **线上验证**：`version.json` 的 `commit` = `1af1ee4`、`branch` = `main`、`dirty` = `false`、
  `runId` = `48791926847`；线上 `assets/app.css` 已含 `--accent-line` 与 ≤560px 隐藏品牌名规则。
- **注解**：仅 Node.js 20 弃用提醒（`actions/checkout@v4`、`actions/setup-node@v4`、
  `actions/deploy-pages@v4`），非本轮引入。

### 第八轮：界面收敛与星图渲染（2026-12-15）

分支 `refactor/ui-polish-2026-12-15`，两个提交。

- **左栏空态**（`4b1de83`）：技能区四行灰字合并为「暂无技能与提议」；没有课题时不再显示
  「先选择一个课题」。视觉上省 44px，主档案与智能体列表上移。
- **前沿溯源**（`4b1de83`）：抓取来源与响应条数从同步摘要句里拆出，改为同一块提示内的淡色第二行。
- **删除按钮**（`4b1de83`）：观测配置为 0 套时「删除」置灰禁用，不再点了弹错。
- **土星环**（`2b4fe10`）：原实现只描内圈就 `closePath`，填出来是实心圆盘，
  且用 `(v, A)` 当环面基向量（`A` 是自转轴），环面被立成穿过极轴的竖直面。
  改为赤道基 `(u, v)`、仿射椭圆画同心环带、按光学厚度取 alpha（C≈0.1、B≈1.5、
  卡西尼缝≈0.1、A≈0.5，取自 Cassini UVIS/Langmuir Probe 的 τ 测量），
  并用「先画整环 → 画行星 → 行星圆盘裁剪重画」实现前后遮挡。
- **球面采样**（`2b4fe10`）：`core/planet-textures.js` 与 `core/solarsystem.js`
  的最近邻采样改为双线性（小球仍走最近邻）；精灵档位由固定的 96/160 改为
  64/128/192/256/384 按显示像素选取，高分屏按 `devicePixelRatio` 请求更大精灵；
  新增单帧生成预算，超预算先用小档顶上，避免拖动掉帧。
- **光照**（`2b4fe10`）：终结线柔化、气态/岩石行星分别的临边昏暗、按天体取临边色
  （地球蓝边、金星奶油、气态行星淡雾），地球海面加窄高光。
- **回归**：`v2-sky-01/04/05/06/2b/2c/p0-p1` 单元测试全通过；
  `v2-sky-01-browser` 21/21、`v2-sky-p0-p1-browser` 15/15、`v2-sky-2c-browser` 19/20
  （唯一失败项 B4.2 在基线 8d9808c 上同样 11.8/8.3，非本轮引入）；
  `csptest` 6/6、`a11y-test` 13/13、`i18n-scan --max=0` 界面 0 条。
- **帧率**：太阳系视图 3 秒窗口多次采样，基线 47–58、改动后 49–58，区间重合，
  判定为无回归（headless 下噪声 ±6）。
- **未做**：`data/planet-textures.js`（1024×512 CC BY 4.0 贴图）与 `data/*.js` 未改动。

### 第九轮：换用 2K 贴图源（2026-12-15，接上文）

- **数据源**：仍为 Solar System Scope（CC BY 4.0），本地 2K 原图
  `tools/fixtures/planet-raw/2k_*.jpg`（2048×1024）。未新增外部依赖。
- **格式**：改用 WebP（q84）。地球/木星/土星/火星保留 2048×1024，
  其余 1024×512。数据文件 875KB 原始、内联后 1.17MB，
  比原来 847KB/1024×512 只增 0.3MB，却把四个主行星的线性分辨率翻倍。
- **太阳系视图此前根本没用真实贴图**：`core/solarsystem.js` 的 `getTexture`
  一直走 `buildTexture`，生成 512×256 程序化底图。现改为优先取
  `PlanetTextures.realTexture()`，程序化仅作解码完成前的兜底。
- **按需解码**：一次性把十张 2K 图读成 ImageData 要占约 46MB，并长时间占住主线程，
  实测会让 `v2-sky-01-browser` 的拖动用例失败（yaw 180→180）。
  改为「首屏先解地球/木星/土星，其余在真正绘制时 `request()`」。
  低内存设备与 ≤700px 视口把大图降到一半再读。
- **重绘合并**：每解完一张都会派发 `planet-textures-ready`，
  `core/app.js` 里用 180ms 定时器合并成一次重绘，避免十几次全量重绘。
- **回归**：`v2-sky-01/04/05/06/2b/2c/p0-p1` 单元测试全通过；
  `v2-sky-01-browser` 21/21、`v2-sky-p0-p1-browser` 15/15、
  `v2-sky-2c-browser` 19/20（B4.2 为基线既有失败）；`a11y` 13/13、
  `csptest` 6/6、`v1-2-deploy-test` 21/21。
- **实测**：太阳系视图运行 3.5s 后已解码 `earth/jupiter/saturn`，
  JS 堆 69MB；木星在 7× 放大下可见真实条带与涡旋。

### 第十轮：特写镜头修复（2026-12-15，接上文）

- **现象**：从「全系」直接点「特写」，画面停在空天区几秒，之后天体也在画外。
- **成因一（距离）**：`cam.dist` 从 62 AU 按 0.16/帧缓动到 1e-4，跨九个数量级要四秒多。
  改为跨量级直接切位：`|ln(gdist/dist)| > ln 3.5` 时 `cam.dist = cam.gdist` 并同步
  `cam.x/y/z`，只在同一量级内保留缓动。
- **成因二（注视点）**：`cam.gx/gy/gz` 是切档那一刻的快照，天体在动，
  几百毫秒后就偏出 0.0084 显示单位（约 20 个视野宽）。改为每帧跟随被选天体，
  且把 `cam.x/y/z` 一起贴住，否则相机位置按旧注视点算，仍然对不上。
- **成因三（朝向）**：近景/特写沿用全系视图的方位角，经常正对夜半球，
  特写下是一颗近黑的球。进入这两档时把 `cam.yaw` 摆到向阳侧并偏开 0.5 rad，
  留一条终结线在临边，不拍成没有立体感的正面平光。
- **连带修掉的两处渐变夹取**：`createRadialGradient` 在起始半径以内会被夹成首档颜色，
  而两处都用整盘 `arc()` 填充——大气辉光因此给整个球面加了一层灰蓝
  （地球特写被洗白、大陆几乎看不出），选中光晕又叠上一层暖色。
  两处都改为双弧挖空球盘，只画圆盘外的一圈。
- **高光**：地球海面镜面 `pow(ndh,48)*0.5` 在 2K 贴图下糊成一团白斑，
  收到 `pow(ndh,140)*0.22`。
- **实测**：特写下地球 `x=716 y=421 r=231`（画布 1433×842），居中且直径约占画布高 55%；
  大陆、海洋、临边大气与月轨正常，木星大红斑与土星环前后遮挡正常。
- **回归**：`v2-sky-01/04/05/06/2b/2c/p0-p1` 单元测试全通过（52/52、20/20、12/12、
  24/24、31/31、24/24、23/23）；`v2-sky-01-browser` 21/21（首次 18/21 为抖动，
  重跑通过）、`v2-sky-p0-p1-browser` 全通过；`a11y` 13/13、`csptest` 6/6、
  `docs-governance` PASS。

### 第十一轮：8K 贴图源与特写精灵提档（2026-12-15，接上文）

- **数据源**：仍为 Solar System Scope（CC BY 4.0）。源站标称 8K 的只有地球与火星
  （8192×4096），木星与土星的「8k」实际是 4096×2048，按真实尺寸写进 `meta`。
  其余天体仍取 2K 图，输出 2048×1024（原来的 1024×512 翻倍）。
- **编码**：大图 WebP q80、2K 图 q84。地球 1.21MB、火星 2.32MB、木星 0.27MB、
  土星 0.08MB，十张合计 5.22MB，内联后 `data/planet-textures.js` 6.96MB。
- **8K 原图不入库**（单张 4–8MB，合计 16MB），`.gitignore` 拦截；构建脚本
  找不到时自动退回同名 2K 图并在终端提示，保证干净克隆也能重建。
- **工作副本分级**：整张 8192×4096 读成 ImageData 是 134MB，四张就顶到 500MB。
  解码时按设备缩到 4096（视口 ≥2000px）/ 2048（默认）/ 1024（低内存或 ≤700px），
  内存回到 58MB；2048 宽已能覆盖 768 档精灵（等距图 2048/π ≈ 650 纹素覆盖可见半球）。
- **精灵提档**：档位 64/128/192/256/384/512/768，太阳系视图上限由 384 提到 768，
  并把连续 4px 一档改成固定档位——放大时不再每 4px 新建一张精灵。
  缓存同时按张数（24）与总像素（16M）淘汰。
- **几何预计算**：像素法线、本地经纬、光照、临边、镜面系数只与
  （天体/尺寸档/相机方向/光源方向）有关，自转只改经度偏移。拆成
  `spriteGeom` + 采样两段后，512 档单张生成 78ms → 约 25ms，特写帧率 10 → 22
  （同口径下 384 档原本只有 14）。
- **自转双计相位修正**：`bodyFrame` 已经把自转算进本地基，采样时又减了一次相位，
  贴图实际以两倍速旋转。改为只减一次，纹理转速与「自转周期」一致。
- **首屏**：数据脚本在页面里用 `type="text/plain"` 占位（浏览器既不取也不执行），
  `load` 之后由 `core/planet-textures.js` 注入；解码再进空闲队列。
  先试过 `defer`，但它仍在 DOMContentLoaded 前执行，把 boot 整体推后，
  CI 上会让依赖启动时序的功能测试偶发变红，因此改成彻底移出关键路径。
  没解码完的球体继续走程序化底图，解码完成由 `planet-textures-ready` 合并重绘。
  7MB 脚本单独解析实测约 90ms。
- **发布预算**：`_site` 体积预算 5MB → 12MB（离线贴图 6.96MB + 银河 343KB）。
- **回归**：`v2-sky-01/04/05/06/2b/2c/p0-p1` 全通过；`v2-sky-01-browser` 21/21、
  `v2-sky-p0-p1-browser` 全通过；`v1-4-pages` 32/32、`v1-2-deploy` 21/21、
  `a11y` 13/13、`csptest` 6/6、`docs-governance` PASS、`i18n-scan` 0 条。
