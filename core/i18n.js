/* ASTRUM · 界面语言（i18n）
 *
 * 范围说明：翻译**界面框架**（设置、侧栏、按钮、页签）与**答案的界面骨架**
 * （档位徽标、缺口提示、推荐问句）。不翻译知识库条目正文与天体数据：
 * 那些内容带核验日期与出处，翻译会连带破坏可追溯性——宁可保持中文。
 *
 * 用法：把待翻译的中文原文直接作为 key —— L('使用身份')。
 * 缺词条时自动回退中文，所以可以**逐步接入**，不会出现空白或 undefined。
 * 注意：由「固定片段 + 变量」拼出来的句子，整段匹配不到词表，
 * 必须在生成处把每一段分别 L() 包住（见 core/agents.js 顶部说明）。
 */
(function (root) {
  'use strict';

  var KEY = 'astrum.lang';
  var lang = 'zh';

  /* 英文词条：键是中文原文，值是英文 */
  var EN = {
    /* 页签 */
    '设置': 'Settings',
    '来源': 'Sources',
    '观测': 'Observing',
    '数据与档案': 'Data & Profiles',
    '帮助': 'Help',

    /* 分组标题 */
    '对话与表述': 'Conversation',
    '显示': 'Appearance',
    '计算口径': 'Calculation',
    '技能记录': 'Recurring patterns',
    '档案': 'Profiles',
    '历史记录': 'History',
    '数据': 'Data',
    '数据与核验': 'Data & verification',
    '运行状态': 'Runtime',
    '运行时自检': 'Runtime self-check',
    '运行时自检：读取当前页面状态，不上传任何数据。': 'Runtime self-check: reads current page state only; nothing is uploaded.',
    'Agent 运行时': 'Agent runtime',
    '已开启': 'Enabled',
    '未开启': 'Disabled',
    '未开启（地址加 ?agentRuntime=1 生效）': 'Disabled (add ?agentRuntime=1 to the URL)',
    '云模型': 'Cloud model',
    'Agent 可用来源': 'Agent source',
    '无可用云端来源': 'No usable cloud source',
    '正常': 'OK',
    '注意': 'Attention',
    '证据源体检：尚未执行': 'Evidence check: not run yet',
    '体检模型': 'Check model',
    '体检证据源': 'Check evidence sources',
    '体检中…': 'Checking…',
    '可用': 'Available',
    '模型可用：{0}': 'Model OK: {0}',
    '模型失败：{0}': 'Model failed: {0}',
    '体检失败：{0}': 'Check failed: {0}',
    '网络错误': 'Network error',
    '未配置': 'Not configured',
    '离线可用': 'Offline ready',
    '已连通': 'Connected',
    '关于': 'About',
    '通用': 'General',
    '界面语言': 'Language',

    /* 设置行 */
    '按问题自动切换风格': 'Adapt style per question',
    '使用身份': 'Persona',
    '默认语体': 'Default register',
    '默认深度': 'Default depth',
    '显示协作链路': 'Show agent trace',
    '显示置信度': 'Show confidence',
    '显示儒略日': 'Show Julian date',
    '自动滚动到答案': 'Auto-scroll to answer',
    '星图标注': 'Sky labels',
    '大字号': 'Large text',
    '紧凑模式': 'Compact layout',
    '数值精度': 'Precision',
    '观测方式': 'Mode',
    '主镜': 'Telescope',
    '相机': 'Camera',

    /* 选项值 */
    '看星 / 拍摄': 'Observing / imaging',
    '查数据 / 读论文': 'Data / papers',
    '了解原理': 'How it works',
    '自适应': 'Adaptive',
    '专业': 'Technical',
    '科普': 'Popular',
    '精简': 'Brief',
    '标准': 'Standard',
    '详尽': 'Detailed',
    '极简': 'Minimal',
    '标注': 'Labeled',
    '密集': 'Dense',
    '目视级': 'Visual',
    '摄影级': 'Photographic',
    '肉眼': 'Naked eye',
    '双筒望远镜': 'Binoculars',
    '天文望远镜': 'Telescope',
    '天文摄影': 'Astrophotography',

    /* 数据与档案 */
    '导出全部（含对话）': 'Export all (incl. chats)',
    '导入备份': 'Import backup',
    '导出配置（不含对话与密钥）': 'Export settings (no chats/keys)',
    '导入配置': 'Import settings',
    '恢复默认': 'Reset to defaults',
    '新建档案': 'New profile',
    '重命名当前档案': 'Rename profile',
    '清空当前对话': 'Clear this chat',
    '清空全部历史': 'Clear all history',
    '本机统计': 'Local stats',

    /* 侧栏 */
    '对话': 'Chats',
    '回答来源': 'Answer source',
    '智能体': 'Agents',
    '试试这样问': 'Try asking',
    '科研技能': 'Research skills',
    '研究课题': 'Research topics',

    /* 答案操作 */
    '复制': 'Copy',
    '分享': 'Share',
    '反馈': 'Report',
    '云量': 'Cloud cover',
    '查询中…': 'Querying…',

    /* 侧栏对话 */
    '搜索对话': 'Search chats',
    '还没有对话': 'No chats yet',
    '没有匹配的对话': 'No matching chat',

    /* 设置 · 关于 */
    '本地优先': 'Local first',
    '星历与知识库都在本机运行，断网可用。每条结论的来源与核验日期，会在答案的「依据」中逐条标注。':
      'Ephemeris and knowledge base both run on this device and work offline. Each conclusion carries its source and verification date in the evidence section.',
    '数据与隐私': 'Data & privacy',
    '数据存在哪、怎么导出与删除，以及哪些操作会让内容离开本机。':
      'Where data lives, how to export or delete it, and which actions send content off this device.',
    '查看说明': 'Read the note',

    /* 设置小节 */
    '表达方式': 'How it speaks',
    '答案呈现': 'In the answer',
    '视觉': 'Visual',

    /* 每日前沿 */
    '前沿': 'Frontier',
    '每日前沿': 'Daily frontier',
    '最新论文与机构报道': 'Latest papers and reports',
    '尚未同步': 'Not synced yet',
    '预印本': 'Preprints',
    '机构报道': 'Reports',
    '长期阵地': 'Standing sources',
    '打开原文': 'Open source',
    '围绕它提问': 'Ask about it',
    '同步于 ': 'Synced ',
    '。内容来自公开接口，未经本项目核验，因此不参与答案推理；引用前请打开原文核对。':
      '. Pulled from public APIs and NOT verified by this project, so it does not take part in answer reasoning. Check the original before citing.',
    '今日': 'Today',
    '近 7 天': 'Last 7 days',
    '近 30 天': 'Last 30 days',
    '最后成功': 'Last success',
    '本次新增': 'New this run',
    '篇论文': 'papers',
    '条报道': 'reports',
    '失败': 'Failures',
    '个来源': 'sources',
    '该时间范围内没有新论文；最近一次成功同步于 ':
      'No new papers in this range. Last successful sync: ',
    '。可切换到「近 30 天」查看更早的条目。':
      '. Switch to "Last 30 days" to see earlier items.',
    '部分来源失败，历史数据已保留': 'Some sources failed; history preserved',
    '尚未同步（暂无成功记录）': 'Not synced yet (no successful run recorded)',
    '正在读取最新数据…': 'Reading the latest data…',
    '刷新数据': 'Refresh data',
    'GitHub Actions 更新任务已排队（第 {0} 次）':
      'GitHub Actions update is queued (run #{0})',
    'GitHub Actions 正在更新（第 {0} 次运行）':
      'GitHub Actions is updating (run #{0})',
    '最近一次自动更新运行失败（{0}）':
      'The latest automatic update run failed ({0})',
    '尚未执行每日同步': 'Daily sync has not run yet',
    '最近一次成功同步：': 'Last successful sync: ',
    '暂无': 'None',
    '正在更新（正在抓取来源）': 'Updating (fetching sources)',
    '上次更新未完成（可能中断）': 'The last update did not finish (possibly interrupted)',
    '本次更新失败：{0}': 'This update failed: {0}',
    '全部来源不可用': 'all sources unavailable',
    '部分来源失败（其余来源已更新）': 'Some sources failed; the rest were updated',
    '新增 {0} 篇论文（更新 {1} 篇已有）':
      '{0} new papers ({1} existing papers updated)',
    '新增 {0} 条报道': '{0} new reports',
    '失败来源：': 'Failed sources: ',
    '本次更新成功：新增 {0} 篇论文（更新 {1} 篇已有）':
      'Update successful: {0} new papers ({1} existing papers updated)',
    '本次同步成功，未发现新论文（更新 {0} 篇已有元数据）':
      'Sync successful; no new papers found ({0} existing records refreshed)',
    '抓取来源（响应条数）：': 'Fetched sources (response counts): ',
    '数据日期 ': 'Data date: ',
    '；今日/近 7 天/近 30 天按论文发表日（北京时间）筛选。内容来自公开接口，未经本项目核验，因此不参与答案推理；引用前请打开原文核对。':
      '; Today / 7 days / 30 days are filtered by publication date (UTC+8). Pulled from public APIs and NOT verified by this project, so it does not take part in answer reasoning. Check the original before citing.',
    '今天没有检索到符合条件的新论文。': 'No new papers matching the filters were found today.',
    '近 {0} 天没有检索到符合条件的新论文。':
      'No new papers matching the filters were found in the last {0} days.',
    '查看近 30 天论文': 'View papers from the last 30 days',
    '尚未获取到论文数据。请检查 GitHub Actions 的每日同步状态，或点击「刷新数据」。':
      'No paper data yet. Check the GitHub Actions daily sync status, or click "Refresh data".',

    /* V1.11 流式回答 */
    '停止生成': 'Stop',
    '正在停止…': 'Stopping…',
    '已停止生成': 'Stopped',
    '输出中断': 'Output interrupted',
    '正在切换非流式模式': 'Switching to non-streaming mode',
    '生成失败': 'Generation failed',
    '正在生成回答': 'Generating answer',
    '正在生成回答 · {0}': 'Generating answer · {0}',
    '科研依据': 'Research basis',
    '参考来源': 'References',
    '数据来源': 'Data sources',
    '来源与核验': 'Sources & verification',
    '数据与参数': 'Data & parameters',
    '研究记录': 'Research record',
    '答案核验': 'Answer verification',
    '执行记录与核验': 'Execution log & verification',
    '科研详情与执行记录': 'Research details & execution log',
    '查看来源与依据': 'View sources & evidence',
    '查看科研依据': 'View research basis',
    '继续追问': 'Ask a follow-up',
    '有帮助': 'Helpful',
    '没有帮助': 'Not helpful',
    '更多': 'More',
    '已记录：有帮助': 'Recorded: helpful',
    '展开查看': 'Expand',
    '{0} 篇论文': '{0} papers',
    '{0} 条依据数据': '{0} data points',
    '{0} 项数据': '{0} data points',
    '{0} 个机构来源': '{0} institutional sources',
    '科研详情（结论 / 参数 / 证据 / 局限）':
      'Research details (conclusions / parameters / evidence / limitations)',
    '需要注意': 'Note',
    '阅读提示': 'Reading note',
    '已由用户停止生成；以上为已生成的部分内容，研究结论仍以证据链为准。':
      'Stopped by user; the text above is partial. Research conclusions still follow the evidence chain.',
    '已停止生成，未得到模型表述。研究结论仍按证据链保留。':
      'Stopped before any model text. Research conclusions remain based on the evidence chain.',
    '流式输出中断（{0}）：已保留已生成的部分，未重复生成。研究结论仍以证据链为准。':
      'Stream interrupted ({0}). Partial output is kept and was not regenerated. Research conclusions still follow the evidence chain.',
    '云端表述失败（{0}）：{1}。研究结论仍按证据链保留，未用模型输出替代。':
      'Model expression failed ({0}): {1}. Research conclusions remain based on the evidence chain and were not replaced by model output.',
    '服务端建议 {0} 秒后重试。': 'The server suggests retrying after {0} seconds.',
    '可重新发送本条问题重试。': 'You can resend this question to retry.',
    '云端表述失败：{0}。研究结论仍按证据链保留，未用模型输出替代。':
      'Model expression failed: {0}. Research conclusions remain based on the evidence chain and were not replaced by model output.',
    '模型返回空内容：未生成可用表述。研究结论仍按证据链保留，未用模型输出替代。':
      'The model returned empty content, so no usable wording was produced. Research conclusions remain based on the evidence chain.',
    '本次未完成文献检索（未获得可核验证据），无法给出带文献依据的结论。可稍后重试，或在设置中检查证据源。':
      'Literature retrieval did not complete (no verifiable evidence), so a citation-backed conclusion cannot be given. Retry later or check the evidence sources in Settings.',
    '本次未完成文献检索（未获得可核验证据）；以下为基于通用知识的解释，不作为研究结论。':
      'Literature retrieval did not complete (no verifiable evidence). The following is a general-knowledge explanation and is not a research conclusion.',
    '此条回答生成于旧版本，未包含执行记录（无法区分「未执行」与「记录缺失」）。':
      'This answer was generated by an older version and has no execution record (cannot tell "not executed" from "record missing").',
    'Agent 执行链': 'Agent execution chain',
    '持久化开关；地址参数 ?agentRuntime=0/1 优先':
      'Persisted switch; the URL parameter ?agentRuntime=0/1 takes priority',
    ' · 由地址参数强制': ' · forced by URL parameter',
    ' · 来自设置': ' · from settings',
    '执行记录': 'Execution record',
    '路由': 'Routing',
    '规划': 'Plan',
    '运行时': 'Runtime',
    '模型': 'Model',
    '说明': 'Note',
    '未进入编排': 'Not orchestrated',
    '未调用': 'Not called',
    'Agent 模式': 'Agent mode',
    '普通模式': 'Standard mode',
    '完成': 'Completed',
    '部分完成': 'Partially completed',
    '失败': 'Failed',
    '未执行': 'Not executed',
    '未知': 'Unknown',
    'legacy 路径，无执行步骤': 'Legacy path, no execution steps',
    '本次没有可执行步骤': 'No executable steps in this run',
    '本次未进入研究编排（legacy 路径：{0}），因此没有执行记录。':
      'This run did not enter research orchestration (legacy path: {0}), so there is no execution record.',
    '本次未进入研究编排（legacy 路径），因此没有执行记录。可在设置 → 运行时自检中查看原因。':
      'This run did not enter research orchestration (legacy path), so there is no execution record. See Settings → Runtime self-check for details.',
    '本次没有可执行步骤，未生成结论。可在设置 → 运行时自检中检查配置。':
      'No executable steps were produced, so no conclusion was generated. Check Settings → Runtime self-check.',
    '执行了 {0} 个步骤，其中 {1} 个失败（{2}：{3}），未生成结论。':
      'Executed {0} steps, {1} of which failed ({2}: {3}), so no conclusion was generated.',
    '证据链已就绪，但模型返回空内容，未生成表述。可在设置中重新体检模型。':
      'The evidence chain is ready, but the model returned empty content, so no wording was generated. Re-test the model in Settings.',
    '模型调用失败（{0}），未生成表述。研究结论仍按证据链保留。':
      'The model call failed ({0}), so no wording was generated. Research conclusions remain based on the evidence chain.',
    '本次未生成可用表述（执行状态：{0}）。可换个更具体的问法，或在设置中检查模型与证据源状态。':
      'No usable wording was generated (execution status: {0}). Ask a more specific question or check the model and evidence sources in Settings.',
    '导出诊断信息': 'Export diagnostics',
    '已导出诊断信息（不含密钥）': 'Diagnostics exported (no keys included)',
    '诊断信息包含疑似密钥字段，已中止导出':
      'Diagnostics appear to contain key-like fields, so the export was aborted',
    '还没有本地数据。构建时运行 tools/sync-daily.js 可生成；GitHub Actions 每天自动执行一次。':
      'No local data yet. Run tools/sync-daily.js at build time; GitHub Actions does it daily.',
    '研究者的博客、机构精选与爱好者论坛。这些不做自动抓取：论坛内容未经筛选，混进列表反而降低信噪比。':
      'Researcher blogs, institutional picks and amateur forums. These are not scraped: unfiltered forum content would only add noise.',

    /* 智能体角色 */
    '总控，意图解析与协奏': 'Conductor · intent & orchestration',
    '知识，事实与依据': 'Knowledge · facts & evidence',
    '宇宙学，尺度、起源与演化': 'Cosmology · scale, origin, evolution',
    '星历，位置与时间': 'Ephemeris · position & time',
    '观测，条件与器材': 'Observing · conditions & gear',
    '星图，空间定位': 'Sky map · spatial locating',
    '表达，语体与叙事': 'Voice · register & narrative',
    '爆发，变星、超新星与高能天体': 'Transients · variables, supernovae, high energy',

    /* 首屏 */
    '让每一次抬头，都有据可依。': 'Every glance upward, grounded in evidence.',
    '问一个天文问题，例如：今晚在上海能看到什么？（可拖入图片、FITS、文本）':
      'Ask an astronomy question — e.g. what can I see tonight in Shanghai? (drop images, FITS or text)',

    /* 观测台 */
    '观测台': 'Observatory',
    '观测上下文': 'Observing context',
    '实时': 'Live',
    '日期': 'Date',
    '时刻': 'Time',
    '地点': 'Location',
    '搜索全球任意地名，或输入 39.9,116.4': 'Search any place, or type 39.9,116.4',
    '手动坐标': 'Manual coordinates',
    '任意经纬度，全球可用': 'Any latitude/longitude',
    '纬度': 'Latitude',
    '经度': 'Longitude',
    '名称（可选）': 'Name (optional)',

    /* 侧栏补充 */
    '最近 12 条': 'Latest 12',
    '点击配置': 'Click to configure',
    '新建智能体': 'New agent',
    '今晚看什么': 'Tonight',
    '目标怎么找': 'Find a target',
    '黑洞与宇宙': 'Black holes',
    '前沿争议': 'Frontier debates',
    '天象科普': 'Sky events',
    '新对话': 'New chat',

    /* 通用 */
    '切换档案': 'Switch profile',
    '新建': 'New',
    '保存': 'Save',
    '取消': 'Cancel',
    '研究任务执行中': 'Research task running',
    '已取消，等待收尾': 'Cancelled; finishing',
    '取消中，等待当前步骤收尾': 'Cancelling; waiting for the current step to settle',
    '暂停': 'Pause',
    '已暂停': 'Paused',
    '暂停请求已发出': 'Pause requested',
    '等待暂停生效': 'Waiting for pause to take effect',
    '正在暂停，等待安全边界': 'Pausing; waiting for a safe boundary',
    '暂停请求待确认': 'Pause requested; awaiting confirmation',
    '暂停请求已发出，等待安全边界': 'Pause requested; waiting for a safe boundary',
    '步骤已停在安全边界，等待暂停保存确认': 'Step stopped at a safe boundary; waiting for pause to be saved',
    '已暂停（已保存到本机任务记录）': 'Paused (saved to the local task record)',
    '暂停保存失败：任务未进入已暂停状态，可重试暂停': 'Pause could not be saved: the task is not paused yet; try again',
    '暂停保存失败：任务未进入已暂停状态，请重试': 'Pause could not be saved: the task is not paused; please try again',
    '暂停保存失败：任务未进入已暂停状态，可重试暂停。': 'Pause could not be saved: the task is not paused; you can try again.',
    '暂停请求已发出，尚未进入已暂停状态': 'Pause requested; the task is not paused yet',
    '任务记录保存失败': 'Task record could not be saved',
    '已取消：不再启动新步骤': 'Cancelled: no new steps will start',
    '已取消': 'Cancelled',
    '等待人工确认后才能继续': 'Waiting for human confirmation before continuing',
    '运行中': 'Running',
    '已完成': 'Completed',
    '已跳过': 'Skipped',
    '已停在安全边界': 'Stopped at safe boundary',
    '运行 {0}': 'Running {0}',
    '完成 {0}': 'Completed {0}',
    '失败 {0}': 'Failed {0}',
    '跳过 {0}': 'Skipped {0}',
    '已取消 {0}': 'Cancelled {0}',
    '步骤': 'step',
    '追加定向检索': 'Extra targeted search',
    '重规划': 'Replanning',
    'Agent 执行中 · {0}': 'Agent running · {0}',
    'Agent 完成 · {0}': 'Agent finished · {0}',
    '工具 {0}': '{0} tools',
    '证据 {0}': '{0} evidence items',
    '独立评审要求补充取证': 'Independent review requested more evidence',
    '独立评审 · {0}': 'Independent review · {0}',
    '进度组件缺失，已降级显示': 'Progress component missing; showing reduced status',
    '研究任务未能完成，未生成结论。': 'Research task did not complete; no conclusions were generated.',
    '任务已取消；已完成步骤不会作为结论使用。': 'Task cancelled; completed steps are not used as conclusions.',
    '研究任务未能完成，未生成结论。缺失数据不会被当作事实。': 'Research task did not complete. Missing data is not treated as fact.',
    '研究任务执行失败：': 'Research task failed: ',
    '研究执行报告': 'Research report',
    '研究概览': 'Overview',
    '核心研究结论': 'Key conclusions',
    '天体基础参数': 'Object parameters',
    '相关论文': 'Related papers',
    '观测数据': 'Observations',
    '证据验证': 'Evidence',
    '冲突与不确定性': 'Conflicts & uncertainty',
    '研究局限': 'Limitations',
    '研究问题': 'Research question',
    '研究主题': 'Subject',
    '检索时间': 'Retrieved',
    '数据覆盖': 'Coverage',
    '已验证': 'Verified',
    '推断': 'Inferred',
    '未证实': 'Unverified',
    '未获取': 'Not available',
    '仅摘要': 'Abstract only',
    '查看原文': 'Open source',
    '查看英文原文摘要': 'View original English abstract',
    '原文：': 'Original: ',
    '知识来源与执行状态': 'Knowledge sources & execution status',
    '用户上传资料': 'User-uploaded material',
    '系统内置知识': 'Built-in knowledge',
    '外部科研资料': 'External research sources',
    '模型已有知识': 'Model background knowledge',
    '已读取': 'Read',
    '有命中': 'Matched',
    '未命中': 'No match',
    '已获取': 'Retrieved',
    '部分失败': 'Partly failed',
    '不可用': 'Unavailable',
    '未调用': 'Not called',
    '无用户资料': 'No user material',
    '未使用': 'Not used',
    '综合研判': 'Synthesis',
    '简单事实回答': 'Direct answer',
    '原理解释': 'Explanation',
    '科研数据回答': 'Research data',
    '多论文对比': 'Paper comparison',
    '综合科研回答': 'Research synthesis',
    '表述来源：': 'Expression source: ',
    '。模型只组织已有材料，不构成新的科研证据。': '. The model only organizes existing material; it is not new research evidence.',
    '冲突': 'Conflict',
    '有未完成的研究任务': 'Unfinished research task',
    '继续任务': 'Resume task',
    '待确认': 'Needs confirmation',
    '步骤待确认': 'Step needs confirmation',
    '授权重跑': 'Rerun with approval',
    '确认复用': 'Reuse confirmed',
    '放弃该步': 'Abandon step',
    '已记录确认：': 'Confirmation recorded: ',
    '任务恢复失败': 'Task resume failed',
    '论文': 'Papers',
    '全文': 'Full text',
    '全文范围': 'Full-text scope',
    '页': 'p.',
    '全文获取失败': 'Full text unavailable',
    '{0} 条结论 · {1} 篇论文': '{0} conclusions · {1} papers',
    '删除': 'Delete',
    '本地计算': 'Local calculation',
    '知识库': 'Knowledge base',
    '可用': ' available',
    '联网检索': 'Web search',
    '未选择': 'not selected',
    '已选择': 'selected',
    '当前离线': 'currently offline',
    '已选择，当前离线': 'selected, currently offline',
    '模型表述': 'Model phrasing',
    '缺密钥或未就绪': 'missing key or not ready',
    'Agent': 'Agent',
    '未开启': 'off',
    '已开启': 'on',
    '已开启（不可用）': 'on (unavailable)',
    'LLM 规划': 'LLM planning',
    '当前配置': 'Current configuration',
    '本次计划': 'Planned for this request',
    '外部检索': 'External search',
    '将尝试': 'will try',
    '将尝试（当前离线）': 'will try (currently offline)',
    '不调用': 'not called',
    '将调用': 'will call',
    '已开启，本次不使用': 'on, not used this time',
    '可取消': 'cancellable',
    '不可中途取消': 'cannot be cancelled mid-run',
    '当前配置只说明可用能力；实际是否调用以提交后的本次计划和答案中的实际执行记录为准': 'Current configuration only lists available capabilities; what is actually used is shown by the request plan and the execution record in the answer.',
    '实际执行': 'Actual execution',
    '外部科研来源': 'External research sources',
    '已获取': 'retrieved',
    '部分失败': 'partially failed',
    '不可用': 'unavailable',
    '未调用': 'not called',
    '未记录': 'not recorded',
    '模型表述已调用': 'model phrasing called',
    '模型表述已取消': 'model phrasing cancelled',
    '模型表述未调用': 'model phrasing not called',
    '模型表述失败，保留证据链结论': 'model phrasing failed; evidence-chain answer kept',
    'Agent 实际执行 {0} 个': '{0} Agent(s) actually executed',
    'Agent 已开启但本次未实际执行': 'Agent runtime is on but no Agent actually ran',
    'Agent 未使用': 'Agent not used',
    '规划：LLM 生成': 'Planning: generated by LLM',
    '规划：模板': 'Planning: template',
    '规划：来源未记录': 'Planning: source not recorded',
    '后续模板重规划': 'later template replan',
    '（LLM 失败/非法后回退）': ' (fell back after LLM failure/invalid output)',
    '（LLM 已开启但未执行）': ' (LLM on but not executed)',
    '失败后保留本地结果/证据链结论': 'fell back to local result/evidence-chain conclusion',
    '模型请求成功返回，附件 {0} 个随请求提交（未单独验证模型是否采用）': 'model request returned successfully; {0} attachment(s) were included (model usage not independently verified)',
    '已发起模型请求，附件 {0} 个随请求提交（等待响应）': 'model request started; {0} attachment(s) included (awaiting response)',
    '附件已加入模型请求内容 {0} 个（尚未发出）': '{0} attachment(s) included in model request payload (not sent yet)',
    '模型请求已取消，附件 {0} 个曾随请求提交': 'model request cancelled; {0} attachment(s) had been included in the request',
    '模型请求失败，附件 {0} 个曾随请求提交（未成功返回）': 'model request failed; {0} attachment(s) were included (no successful response)',
    '附件请求状态：{0}': 'Attachment request status: {0}',
    '附件请求：未记录（不能推断未发送）': 'Attachment request: not recorded (cannot infer it was not sent)',
    '浏览器报告在线': 'browser reports online',
    '浏览器报告离线': 'browser reports offline',
    '浏览器在线状态不代表 Provider 可访问或检索成功；规划、请求与来源结果分别记录': 'Browser online status does not prove Provider reachability or retrieval success; planning, requests and source results are recorded separately',
    '解析中（本机）': 'Parsing (local)',
    '解析成功（本机）': 'Parsed (local)',
    '部分成功（本机）': 'Partially parsed (local)',
    '暂不支持解析': 'Parsing not supported',
    '超出上限': 'Over the size limit',
    '解析失败': 'Parsing failed',
    '当前未选择云端/设备模型：内容仅在本机使用，不会发送给模型': 'No cloud/device model selected: content stays local and is not sent to a model',
    '解析完成前不会发送给模型': 'Not sent to a model until parsing finishes',
    '未成功解析的内容不会发送给模型': 'Content that was not parsed successfully is not sent to a model',
    '可能随本次模型请求发送摘要（每次请求独立决定）': 'A summary may be included in this model request (decided per request)',
    '可能作为图像输入随本次模型请求发送': 'May be sent as image input with this model request',
    '当前模型来源不支持图像输入，图片仅在本机预览，不会发送': 'The current model source does not support image input; images are previewed locally only and are not sent',
    '仅在本机解析为坐标/事实，不会作为附件发送给模型': 'Parsed locally into coordinates/facts only; not sent as an attachment to a model',
    '仅作记录，不会发送给模型': 'Recorded only; not sent to a model',
    '以上文件均在本机浏览器解析；解析成功不等于已发送。只有选择云端/设备模型且本次模型请求实际附带时，才视为已提交给模型。': 'All files are parsed locally in the browser; successful parsing does not mean they were sent. They count as submitted to a model only when a cloud/device model is selected and this request actually includes them.',
    '未解析成功的文件不参与本次回答；仍可继续提问，但基于这些文件的内容不可用。': 'Files that failed to parse are not used in this answer; you may still ask, but content from those files is unavailable.',
    '结论可追溯到星历计算或文献；不确定处会明确标注，不编造。附件只在本机解析；仅当你选择云端/设备模型时，已解析的文本摘要或图像才会随模型请求提交。': 'Conclusions trace back to ephemeris calculations or literature; uncertainty is marked, never fabricated. Attachments are parsed locally; parsed text summaries or images are submitted with a model request only when you choose a cloud/device model.'
  };

  /* 第二、三批词表单独成文件，在这里合并。
   * 缺词条仍是回退中文，所以几批可以独立增补、互不影响。 */
  ['I18N_EN_EXTRA', 'I18N_EN_SETTINGS', 'I18N_EN_CONTENT', 'I18N_EN_ANSWER'].forEach(function (name) {
    var extra = root[name];
    if (!extra) return;
    Object.keys(extra).forEach(function (k) { EN[k] = extra[k]; });
  });

  var DICTS = { en: EN };

  function read() {
    try { return root.localStorage.getItem(KEY) || 'zh'; } catch (e) { return 'zh'; }
  }

  function init() {
    var v = read();
    lang = DICTS[v] ? v : 'zh';
    apply();
    return lang;
  }

  /* 把中文原文翻译成当前语言；没有词条就原样返回 */
  function t(s) {
    if (lang === 'zh') return s;
    var d = DICTS[lang];
    if (!d) return s;
    return Object.prototype.hasOwnProperty.call(d, s) ? d[s] : s;
  }

  /* 带占位符的词条：{0} {1} 依次替换。
   *
   * 为什么不沿用「前缀 + 变量 + 后缀」的拼法：
   *   中文「在{城市}今晚几点看{目标}最好？」和英文
   *   "In {city}, when is the best time tonight to see {target}?" 变量位置不同，
   *   按前缀后缀硬拼，英文会变成 "In Beijing, best time tonight to see M42?" 这种
   *   半通不通的句子。占位符让每种语言自己排语序，代码只负责喂值。
   *
   * 键仍是中文原句（含占位符），所以 applyDom 不会误伤——带 {0} 的串不会出现在 DOM 里。 */
  function tpl(s, a, b) {
    return t(s)
      .replace(/\{0\}/g, a == null ? '' : String(a))
      .replace(/\{1\}/g, b == null ? '' : String(b));
  }

  function set(v) {
    lang = DICTS[v] ? v : 'zh';
    try { root.localStorage.setItem(KEY, lang); } catch (e) {}
    apply();
    return lang;
  }

  /* 扫描静态标记：[data-i18n] 改文本，[data-i18n-ph] 改 placeholder。
   * 原文就写在 HTML 里（中文），翻译表以它为 key，缺失则保持原样。 */
  function applyStatic() {
    try {
      document.querySelectorAll('[data-i18n]').forEach(function (el) {
        var zh = el.getAttribute('data-i18n') || el.textContent.trim();
        /* 必须无条件写回，不能只在「翻译结果与原文不同」时才写。
         * 这些元素里放的是英文兜底文案，中文模式下 t(zh) 返回的正是 zh，
         * 一旦跳过写入，页面上就会一直显示那句英文 —— 首屏标题就踩了这个坑。 */
        el.textContent = t(zh);
      });
      document.querySelectorAll('[data-i18n-ph]').forEach(function (el) {
        var zh = el.getAttribute('data-i18n-ph');
        el.setAttribute('placeholder', t(zh));
      });
      /* 只有图标的控件靠 aria-label 传达名称，必须跟着语言变，
       * 否则英文界面下读屏会念出一句中文。 */
      document.querySelectorAll('[data-i18n-aria]').forEach(function (el) {
        var zh = el.getAttribute('data-i18n-aria');
        el.setAttribute('aria-label', t(zh));
      });
    } catch (e) {}
  }

  /* 渲染后翻译：本项目大量用 HTML 字符串拼 DOM（答案骨架、评审块、器材名…），
   * 逐个改渲染点必然漏，所以在渲染完成后对文本节点做一次**整段精确匹配**替换。
   *
   * 只处理「整段文本等于词条键」的节点，所以：
   *   - 界面标签（距离 / 依据 / 评审结论）会被翻；
   *   - 知识条目正文（长句）不会被翻，也不会被部分替换成中英混排。
   * 幂等：英文值不是中文键，重复调用不会产生叠加。 */
  function applyDom(rootNode) {
    if (lang !== 'en') return 0;
    var host = rootNode || (typeof document !== 'undefined' ? document.body : null);
    if (!host || !document.createTreeWalker) return 0;
    var walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT, null);
    var node, count = 0;
    /* 必须跳过脚本与样式节点：TreeWalker(document.body) 也会走到 <script> 的文本，
     * 一旦匹配到词条就会改写 JS 源码 —— 页面看起来正常，行为却坏了。
     * 这个坑是我加上这一层后的第一次运行就踩到的（联网用例集体失败）。 */
    var SKIP = /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|CODE|PRE)$/;
    while ((node = walker.nextNode())) {
      var parent = node.parentNode;
      if (parent && SKIP.test(parent.nodeName)) continue;
      var raw = node.nodeValue;
      if (!raw) continue;
      var key = raw.trim();
      if (!key || EN[key] === undefined) continue;
      if (!/[\u4e00-\u9fff]/.test(key)) continue;
      node.nodeValue = (key === raw) ? EN[key] : raw.replace(key, EN[key]);
      count++;
    }
    return count;
  }

  /* <html lang> 与字体：英文用系统字体栈更合适 */
  function apply() {
    applyStatic();
    applyDom(document.body);
    try {
      document.documentElement.setAttribute('lang', lang === 'en' ? 'en' : 'zh-CN');
      document.body.classList.toggle('lang-en', lang === 'en');
    } catch (e) {}
  }

  function current() { return lang; }

  root.I18N = { init: init, t: t, tpl: tpl, set: set, current: current, applyDom: applyDom, DICTS: DICTS };
})(typeof window !== 'undefined' ? window : globalThis);
