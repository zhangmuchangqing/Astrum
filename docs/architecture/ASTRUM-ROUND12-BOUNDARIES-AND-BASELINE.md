# ASTRUM · 第十二轮模块边界与现状基线（简版）

- 仓库：`D:/Projects/Astrum`，分支 `refactor/ui-polish-2026-12-15`
- 基线：阶段 A 在 `b08e4fc` 上取样；随后 `d294061` 回退与硬约束冲突的预设实现，本轮改动在其后
- 形态：普通 `<script>` + IIFE + 全局对象；多文件静态站 + `astrum-standalone.html` + `file://`；GitHub Pages 发布 `_site`
- 目标：只做可回退、可复核的体验与架构防回归，不改天文算法、数据契约、模型/检索权限

## 1. 真实调用路径

| 层次 | 位置 | 职责 | 不负责 |
|---|---|---|---|
| 启动/装配 | `index.html`、`core/module-manifest.js`、启动守卫 | 按序加载脚本；必需模块清单；缺失时阻断并列出 `全局名 (脚本路径)` | 不推行业务状态 |
| UI/表现 | `core/app.js` 表单与状态栏、`core/answer-sections*.js`、`core/answer-plan.js`、`core/task-progress.js` | DOM 结构、文案、转义、交互；任务进度只做事件投影 | 不取证、不推进 TaskState、不写业务存储 |
| 应用流程 | `core/request.js`、`core/control.js`、`core/control-bridge.js`、`core/orchestrator.js` | 路由、阶段推进、中断/暂停/恢复/交付 | 不直接拼答案 DOM |
| 领域 | `core/astro.js`、`core/agents.js`、`core/planner.js`、`core/evidence.js`、`core/claims.js`、`core/reducer.js`、`core/report.js`、`core/answer-composer.js` | 本地计算、证据/主张/合成 | 不依赖供应商私有协议 |
| 适配/基础设施 | `core/model-gateway.js`、`core/model-protocol.js`、`core/sse.js`、`core/source-adapters.js`、`core/sources*.js`、`core/store.js`、`core/task-store.js` | 模型协议、SSE、Provider、缓存、存储与 CAS | 不决定答案语义 |

> `core/app.js` 仍是 UI 总装入口；本轮未搬迁模块，只在真实调用路径上增加进度投影边界。

## 2. 关键对象的所有权

| 对象 | 创建者 | 唯一修改者 | 持久化 | 消费者 | 校验/缺失语义 |
|---|---|---|---|---|---|
| Answer | `AgentCore` / `Control` / 适配器 | `answer-composer.finalize` 仅整理结构；渲染器只读 | `Thread` | `renderAnswer`、章节注册表 | 缺章节按注册表降级；渲染异常进 `diagnostics` |
| TaskState | `AstroTask.create` / `Control.prepare` | `Control`/`Orchestrator`（阶段与步骤）、`TaskStore` CAS 落盘 | `TaskStore`（revision） | `ControlBridge`、UI 进度、恢复入口 | `validate`；陈旧 revision → `STALE_WRITE` |
| Plan | `AstroPlanner` | 规划/重规划阶段 | 随 TaskState | `Orchestrator` | 计划校验失败不伪造步骤 |
| StepResult | `Orchestrator` 执行器 | 对应步骤收尾 | 随 TaskState/检查点 | `Report`、步骤面板 | `failed/paused/cancelled` 不压成布尔值 |
| Evidence | `AstroEvidence.fromSourceItem` / 附件模块 | 证据链去重/归并 | 随答案/研究记录 | Claims、Composer、UI | 缺 DOI/URL 保持空值；摘要不冒充全文 |
| Claim | `AstroClaims.buildClaimsFromEvidence` | Reducer/评审只读归并 | 随答案 | `Report`、UI | 未知关系单独表达 |
| ProviderResult | `Sources.searchMany` / 各适配器 | `sources-search` 汇总 | 仅答案内 `retrievedAt` 等 | Composer、来源状态 | 错误分类不伪造命中 |
| Settings | `settings-model` 默认值合并 | `app.js` 读写 localStorage | localStorage/Profile 命名空间 | 设置渲染器、运行配置 | `parsePayload` 失败显式拒绝；不静默覆盖 |

## 3. 启动与模块清单（AR-02）

- 权威清单：`core/module-manifest.js`（`ASTRUM_MODULE_MANIFEST`），字段 `script/global/deps/fallback`，区分 `required/optional`。
- 启动守卫读取清单，必需模块缺失时显示 `全局名 (脚本路径)`；清单缺失时才退回内置 `FALLBACK` 列表。
- `tools/module-manifest-test.js` 校验：清单 ↔ `index.html` 顺序 ↔ 依赖先后 ↔ 启动守卫 fallback ↔ CSP 内联哈希 ↔ `csptest` 探针顺序 ↔ `build-standalone` 顺序 ↔ Pages 白名单。
- 修改 `index.html` 内联守卫后必须运行 `node tools/sync-csp-hash.js` 与 `node tools/build-standalone.js`。
- UX-03 新增两个必需模块并按序接入清单、页面加载、启动守卫、探针与 standalone：`core/run-mode-view.js`（`AstroRunModeView`，纯展示投影，无路由/状态权威）与 `core/run-guard.js`（`AstroRunGuard`，UI 请求代次守卫）；均在 `core/task-progress.js` 之前加载。

## 4. 阶段 A 基线与性能判断（PERF）

测量条件：Windows + Node v24.19.0，headless Chrome（`--headless=new`，禁用扩展），`file://` 加载 `index.html`；本机数据 `data/daily.js` 588 篇论文 + 59 条新闻；固定合成答案 12 次重复（无网络、无真实 Key）。命令：`node tools/ui-perf-baseline.js --runs=12`。

| 项 | 观察 | 结论 |
|---|---|---|
| 页面 DOMContentLoaded | ~4.2 s（共享环境波动，前一采样 2.35 s） | 主要受 10.8 MB 本地资源影响（贴图 7.1 MB、每日数据 0.6 MB、app.js 0.39 MB） |
| 短答案 `renderAnswer`（2 章节） | 中位数 3.9 ms（p95 5.8，25 个节点） | 无需分段/虚拟滚动 |
| 长答案（40 段 + 100 条证据 + 评审/引用/冲突） | 中位数 29.5 ms（p95 31.7，1203 个节点） | 一次性渲染虽近 30 ms，但未出现持续卡顿证据，不足以支持虚拟列表预设 |
| 每日前沿首屏 | 103 条条目，1727 个 DOM 节点，HTML 82 KB | 规模可控，不做预设懒加载/虚拟滚动 |
| Node 缓存/冷加载等旧基线 | 与历史同量级；本轮无运行时缓存 | 未发现重复本地搜索瓶颈 |

> 说明：初始在 `b08e4fc` 上采样时，旧提交自带的证据列表懒加载把长答案降到 326 节点 / 9.4 ms；该实现未先测量、且伴随远程搜索结果 LRU，本轮按硬约束回退后，完整渲染的实测基线为 1203 节点 / 29.5 ms。

因此本轮**不**引入 LRU 搜索缓存、倒排索引、虚拟列表、自制火焰图或性能遥测上传；只新增离线可重跑的测量工具 `tools/ui-perf-baseline.js`，后续优化须先有前后同口径数据。

## 5. 本轮体验变更（UX-02）

- 新增 `core/task-progress.js`（纯视图模型，`AstroTaskProgress`）：把真实 Control 事件投影为步骤状态与主状态；不生成百分比、不改 TaskState。
- 状态语义：`running` → `pause_requested` → `pause_boundary` → `paused` / `pause_failed`；`cancelled`、`waiting_approval` 单独表达。
- `core/app.js`：90ms 合并 DOM 更新；`task.paused` + `task.persist_failed` 同批时最终为 `pause_failed`，保存失败不提示“任务已暂停”；点击取消先显示“取消中，等待当前步骤收尾”。进度状态区 `role=status` + `aria-live=polite`，步骤明细不逐条播报。
- 既有选择器、章节注册表、Answer/TaskState 数据结构不变。

## 6. 类型检查试点评估（AR-03）

当前仓库零运行时依赖、无锁文件，构建/测试只用 Node 内置模块；上一轮引入的 `package.json`、`tsconfig.json`、`src/types.d.ts` 与在线安装 TypeScript 的 workflow 已回退（存在大量 `any`、未锁版本、违反部署零工具链约束）。

**本轮结论：暂不引入类型检查工具链。** 适合试点的是 `core/settings-model.js` 与 `core/answer-plan.js` 这类纯数据/纯函数边界；后续若引入，需用户批准新增 devDependency + lockfile，固定 TypeScript 精确版本，仅开发期运行 `tsc --noEmit`，且不进入 `_site`/standalone。届时 JSDoc 类型必须从现有测试 fixture 与持久化字段推导，外部 JSON/存储/模型输出仍保留运行时校验。

## 7. 回退核验与 UX-03/UX-04（本地待推送）

- **T0 回退核验**：`b08e4fc..8716d2b` 差异与 `git grep` 未发现远程搜索 LRU/localStorage 缓存、`?simple=1` 简明模式、彩色置信度徽章、自制火焰图/默认性能遥测、未锁定 TypeScript 工具链或大量 `any` 声明残留；`origin/refactor/ui-polish-2026-12-15` 为 `8716d2b` 祖先（本地领先 2 个提交，可 fast-forward，未 push）。
- **UX-03 运行模式**：`core/run-mode-view.js` 区分 `configured`（已配置/可用）、`planned`（本次计划，提交前）与 `actual`（答案 `meta.execution`/`sourcePlan`/`cloudExpression`/`llmExecution`/`attachmentsRequest` 证据）；`#runModeLine` 在输入区显示配置摘要、提交后显示本次计划；答案内 `.run-actual` 只陈述真实记录，无伪 Agent/联网/发送；失败回退单独标注 `data-state="fallback"`。
- **UX-03 附件**：`app.js` 在加入文件时即创建 `parsing` 占位项，按 `attachments.js` 真实状态渲染（解析中/成功/部分成功/不支持/超限/失败）；明确“本机浏览器解析”与“仅选择云端/设备模型且本次实际附带才提交”；`streamAnswer` 在模型请求真正携带附件时记录 `meta.attachmentsRequest`，不把未发送内容自动加入请求，不展示正文/密钥。
- **UX-03 异步保护**：`AstroRunGuard` 以 `seq + Profile` 令牌隔离旧响应、取消后晚到响应与跨 Profile 响应；`ask` 每次有效提交开启新代次，取消使旧令牌失效；新配置只影响后续请求，不改写已执行答案的来源说明。
- **UX-04 键盘与焦点**：设置/反馈/抽屉/来源/观测台/星图/太阳系弹层具备 `role=dialog`、`aria-modal`、Tab 循环、Escape 关闭与焦点返回（触发元素失效时回退到可见控件）；星图支持方向键平移、`+/-` 缩放、Esc 关闭；保留太阳系原有 Tab 语义；窄屏与 200% 缩放无阻断横向溢出；动态状态维持既有 `role=status`/`aria-live` 克制播报。
- **测试**：新增 `run-mode-view-test.js`、`run-guard-test.js`、`ux03-browser-test.js`、`ux04-a11y-browser-test.js`，已纳入本地 `v1-4-ci-test.js` 与 `.github/workflows/test.yml`（仅本地修改，未触发远端工作流）。

## 8. 发布前审计修正（T1–T4，本地待推送）

- **规划来源证据**：`core/control.js` 在本次运行结果中显式记录 `planning = {source:'template'|'llm', configured, attempted, fallback, reason, replannedTemplate}`（不写入 TaskState 持久化结构）；只有 LLM 规划成功并采用才为 `llm`，失败/非法输出回退模板时保留 `attempted/fallback/reason`，后续 `critical_failed` 重规划只标 `replannedTemplate`。`core/app.js` 的 `meta.execution.planner` 只读取该字段；`core/run-mode-view.js` 对历史缺少 `planner.source` 的答案返回“规划来源未记录”，不再由 `task.replanned` 或事件推断。
- **网络状态语义**：`AstroRunModeView` 删除把 `navigator.onLine` 当“联网可用”的 `available` 布尔，改为 `browserOnline + providerVerified:false`；界面只显示“浏览器报告在线/离线”，并说明不代表 Provider 可访问或检索成功。计划、请求与来源成功状态分别来自计划投影、附件请求记录与 `sourcePlan`。
- **附件请求阶段**：`streamAnswer` 通过 `attachmentRequestRecord/markAttachmentAttempted/markAttachmentOutcome` 区分 `included → attempted → returned/failed/aborted`；仅在 payload 真正含附件时创建记录，失败/取消不显示成功；界面明确“成功返回不等于模型采用”；历史答案缺少 `attachmentsRequest` 显示“附件请求：未记录（不能推断未发送）”。
- **RunGuard 完整性**：`runScopeKey` 绑定 Profile + Project；`ask` 的 setTimeout 及 web/cloud 研究 Promise 回调在更新 DOM 前检查代次；`streamAnswer` 的 delta/settle 检查代次与已停止状态，旧答案请求结果只更新自身元数据不写当前 DOM；resume 保留独立 task id / revision / Profile 校验，并额外防止跨作用域或新提问后旧恢复结果回写；`offerResumeTask` 异步列表回写前检查作用域。
- **弹层与键盘**：新增 `modalStack`，仅 `#viewer/#solar` 与 sheet 类模态弹层进入栈，侧栏/观测台/来源 popover 不伪装为模态也不约束 Tab；嵌套弹层按栈只约束顶层，逐层关闭后返回下一层触发点或原触发元素；星图/太阳系快捷键仅在顶层活动且事件目标非输入/可编辑控件、非 Ctrl/Meta/Alt 组合键时生效；`Escape` 优先关闭顶层弹层。
- **新增测试**：`tools/planner-evidence-test.js`（规划来源四种场景 + 后续模板重规划标记）；扩展 `run-mode-view-test.js`、`run-guard-test.js`、`ux03-browser-test.js`、`ux04-a11y-browser-test.js` 覆盖历史答案、附件阶段、跨 Project、输入框/组合键不劫持、嵌套弹层、非模态侧栏、390px/640px 焦点环与可达性。已全部纳入本地 CI 清单。
- **P3 基线失败处置**：`tools/p3-llm-planner-test.js` 在 `f9a1f95`、`b08e4fc` 与当前 HEAD 上均以相同断言失败（`合法计划 ok got=false`）；根因是 `core/sources.js` 的 `buildToolRequest(id, payload)` 包装器把签名 `(id, payload)` 的 `buildRequest` 直接传给协议层 `model-protocol.js` 的 `buildRequest(payload)` 调用，导致请求构造时 `payload` 为 `undefined`、在 `sources-prompt.js` 读取 `payload.tone` 前于 `fetch` 阶段失败。最小修复为包装成 `function (p) { return buildRequest(id, p); }`；`git blame` 指向既有拆分提交 `8d802f1`，非本轮发布审计引入。修复后 `p3-llm-planner-test` 25/25，通过并纳入 CI 离线核心清单（mock fetch、无真实 Key、无网络依赖）。
