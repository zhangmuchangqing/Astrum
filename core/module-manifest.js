/* ASTRUM · 关键模块清单（启动守卫 / 加载顺序测试 / 文档共同引用）
 * 仅描述必需模块的脚本、全局导出与失败策略；不含运行时逻辑。 */
(function (root) {
  'use strict';

  root.ASTRUM_MODULE_MANIFEST = {
    schemaVersion: 1,
    required: [
      { script: 'data/catalog.js', global: 'CATALOG', deps: [], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'data/knowledge.js', global: 'KNOWLEDGE', deps: [], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/astro.js', global: 'Astro', deps: [], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/agents.js', global: 'AgentCore', deps: ['Astro'], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/model-protocol.js', global: 'AstroModelProtocol', deps: [], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/sse.js', global: 'AstroSSE', deps: [], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/source-adapters.js', global: 'AstroSourceAdapters', deps: [], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/sources-prompt.js', global: 'AstroSourcePrompt', deps: [], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/sources-device.js', global: 'AstroSourceDevice', deps: [], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/sources-search.js', global: 'AstroSourceSearch', deps: [], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/sources.js', global: 'Sources', deps: ['Astro', 'AgentCore', 'AstroModelProtocol', 'AstroSSE', 'AstroSourceAdapters', 'AstroSourcePrompt', 'AstroSourceDevice', 'AstroSourceSearch'], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/solarsystem.js', global: 'SolarView', deps: ['Astro'], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/sky-layers.js', global: 'SkyLayers', deps: [], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/sky-viewmodel.js', global: 'SkyVM', deps: [], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/sky-background.js', global: 'SkyBackground', deps: [], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/sky-renderer.js', global: 'SkyRender', deps: ['SkyVM', 'SkyLayers'], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/answer-sections.js', global: 'AstroAnswerSections', deps: [], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/answer-plan.js', global: 'AstroAnswerPlan', deps: [], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/settings-model.js', global: 'AstroSettingsModel', deps: [], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/settings-renderers.js', global: 'AstroSettingsRenderers', deps: ['AstroSettingsModel'], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/run-mode-view.js', global: 'AstroRunModeView', deps: [], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/run-guard.js', global: 'AstroRunGuard', deps: [], fallback: '启动守卫阻断并列出缺失模块' },
      { script: 'core/task-progress.js', global: 'AstroTaskProgress', deps: [], fallback: '启动守卫阻断并列出缺失模块' }
    ],
    optional: [
      { script: 'core/research-ui.js', global: 'AstroResearchUI', deps: [], fallback: '仅隐藏科研面板，答案章节照常渲染' },
      { script: 'core/feedback.js', global: 'AstroFeedback', deps: [], fallback: '隐藏反馈入口，不影响问答' },
      { script: 'core/attachment-evidence.js', global: 'AstroAttachmentEvidence', deps: [], fallback: '附件仅走旧解析路径' }
    ]
  };
})(typeof window !== 'undefined' ? window : globalThis);
