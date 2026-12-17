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
