// ASTRUM · 类型定义（仅开发时使用，不编译到生产，不参与页面加载）
// 用途：提供核心领域对象与全局模块的类型提示，辅助 IDE 与静态检查。

declare interface TaskState {
  schemaVersion: number;
  id: string;
  projectId: string | null;
  question: string;
  mode: 'single' | 'compare' | 'research';
  phase: 'INIT' | 'UNDERSTAND' | 'ROUTE' | 'LEGACY' | 'PLAN' | 'EXECUTE' | 'PROGRESS' | 'JUDGE' | 'COMPOSE' | 'DONE' | 'PARTIAL' | 'FAILED' | 'ABORTED';
  status?: 'idle' | 'waiting' | 'running' | 'paused' | 'finished' | 'cancelled';
  intent?: string;
  createdAt: string;
  updatedAt: string;
  phaseStartedAt?: string;
  intents: unknown[];
  entities: unknown[];
  context: Record<string, unknown>;
  plan?: Plan | null;
  goal?: Record<string, unknown> | null;
  steps: TaskStep[];
  claims: unknown[];
  evidence: Evidence[];
  eval?: { critic?: unknown; [key: string]: unknown } | null;
  verdict?: 'VERIFIED' | 'PARTIAL' | 'UNVERIFIED' | 'EVIDENCE_INSUFFICIENT' | null;
  budget: TaskBudget;
  pausedAt?: string | null;
  pauseRequestedAt?: string | null;
  recoveries?: number;
  planHistory?: unknown[];
  checkpoints?: unknown[];
  replans?: unknown[];
  trace?: unknown[];
  errors?: unknown[];
  events?: TaskEvent[];
  agentResults?: unknown[];
  cost?: TaskCost | null;
  [key: string]: unknown;
}

declare interface TaskBudget {
  used: Record<string, number>;
  limit: Record<string, number>;
}

declare interface TaskStep {
  id: string;
  kind?: string;
  status: string;
  tool?: string | null;
  [key: string]: unknown;
}

declare interface TaskEvent {
  type: string;
  payload?: Record<string, unknown>;
  at?: string;
  [key: string]: unknown;
}

declare interface TaskCost {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCost: number | null;
  currency: string | null;
  calls: number;
  lastProvider?: string | null;
  lastModel?: string | null;
  lastTier?: string | null;
  updatedAt?: string;
  [key: string]: unknown;
}

declare interface Evidence {
  evidenceId: string;
  provider: string;
  title: string;
  authors: string[];
  publicationDate: string;
  doi?: string;
  arxivId?: string;
  abstract: string;
  pdfUrl?: string;
  sourceUrl?: string;
  evidenceType: string;
  verificationStatus: 'pending' | 'supported' | 'weak';
  executionId?: string;
  retrievedAt: string;
  [key: string]: unknown;
}

declare interface Plan {
  id: string;
  steps: TaskStep[];
  review?: unknown;
  [key: string]: unknown;
}

declare interface SourcesConfig {
  key: string;
  endpoint: string;
  model: string;
  temperature: number;
  maxTokens: number;
}

// 全局对象类型
declare interface Window {
  Astro: any;
  CATALOG: any;
  KNOWLEDGE: any;
  AgentCore: any;
  Sources: {
    generate: (id: string, payload: any) => Promise<any>;
    generateRaw: (id: string, payload: any) => Promise<any>;
    streamChat: (id: string, payload: any, handlers: any) => Promise<any>;
    searchMany: (queries: string[], opts?: any) => Promise<any>;
    diagnose: () => Promise<any>;
  };
  AstroTask: any;
  AstroPlanner: any;
  AstroOrchestrator: any;
  AstroCriticAgent: any;
  AstroModelGateway: any;
  AstroConfidenceBadge: {
    render: (section: any, ctx: any) => any;
    statusOf: (section: any) => string;
    labels: Record<string, string>;
    colors: Record<string, string>;
  };
  AstroPerfLogger: {
    enable: () => boolean;
    disable: () => boolean;
    isEnabled: () => boolean;
    mark: (name: string) => number | null;
    measure: (from: string, to: string) => number | null;
    startRender: () => void;
    endRender: () => number | null;
    startSection: (kind: string) => any;
    endSection: (handle: any) => number | null;
    getFlameChartHTML: () => string;
    getMetricsHTML: () => string;
  };
}

// Node.js 环境
declare interface Global {
  window: Window;
  document: Document;
  require: (path: string) => any;
}
