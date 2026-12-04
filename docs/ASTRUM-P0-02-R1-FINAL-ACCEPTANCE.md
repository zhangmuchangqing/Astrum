# ASTRUM P0-02-R1 最终验收

- 日期：2026-12-04
- 基线：`6ef54d7bf2e5cdc770b45de4ea897e2b3337ba81`
- 本轮未 commit / push / deploy

## 1. 判定

| 项目 | 判定 | 依据 |
|---|---|---|
| A. OpenAlex 429 机制 | **PASS** | 单次上限重试、Retry-After 秒/日期/缺失/异常、超时、429 保留 |
| B. OpenAlex 自动化测试 | **PASS** | 14/14，退出码 0 |
| C. 证据字段完整性 | **PASS** | 22/22；arxivId/abstract/pdfUrl/evidenceType 已补齐 |
| D. Windows 退出码 | **PASS** | 40/40 且真实退出码 0 |
| E. P0-01 回归 | **PASS** | 31/31、16/16、40/40、14/14、16/16 |
| F. P0-02-R1 总体 | **PASS** | 68 项离线全通过，0 失败 |
| G. 工作区安全 | **PASS** | 未覆盖用户改动，未 reset/clean，未 add -A |

## 2. 修改文件

- `core/sources.js`
  - `maxCalls`/`budgetMs` 支持 0（真实阻止请求）
  - 导出 `openAlex`、`fetchJSONBackoff`、`retryAfterMs`、`resetHealth` 供测试
  - arXiv 链接 https
- `core/research.js`
  - `toViewItem` 补 `arxivId`、`abstract`、`pdfUrl`、`evidenceType`
  - 导出 `toViewItem` 供测试
- `tools/p0-source-connectivity-test.js`
  - 预算测试 `maxCalls: 0`
  - 移除强制 `process.exit`，改 `process.exitCode`
- `.github/workflows/test.yml`
  - 接入两个 P0-02 测试
- 新增 `tools/p0-02-openalex-recovery-test.js`（14 项）
- 新增 `tools/p0-02-evidence-fields-test.js`（22 项）
- 新增 5 份 P0-02-R1 文档

## 3. 测试汇总

```text
p0-source-connectivity-test   40/40 exit=0
p0-closure-test               31/31 exit=0
p0-relevance-test             16/16 exit=0
p0-source-health-test         14/14 exit=0
v1-5-cache-test               16/16 exit=0
p0-02-openalex-recovery-test  14/14 exit=0
p0-02-evidence-fields-test    22/22 exit=0
全量离线                      68/68 FAIL=0
```

- 通过：68 个脚本 / 153 项断言（受影响 7 项合计）
- 失败：0
- 跳过：0（浏览器/i18n 不属本轮离线入口）

## 4. 真实 API 与线上状态

- OpenAlex 429 恢复测试为 **Mock 控制逻辑测试**，不冒充真实恢复。
- 真实 OpenAlex 在 Node 为 200；浏览器仍可能 429。
- ADS 有效 Token 仍 **BLOCKED**；arXiv/S2 浏览器 CORS 仍存在。
- 因此 P0-02 的“线上真实论文闭环”仍为 PARTIAL，不由本轮测试 PASS 改变。

## 5. 未解决问题

1. 证据项未直接携带 `executionId`，仍由执行快照承载。
2. 直接 `Research.run` 的 `verificationStatus` 为 unverified（生产 evidence.search 才附加核验）。
3. ADS 有效/无效 Token 真实测试需要用户本地 Token。
4. 浏览器 arXiv/S2 需代理授权。
5. 本轮无 CI/部署验证。

## 6. 结论

**P0-02-R1 = PASS**

本轮三个目标（OpenAlex 429 测试收口、证据字段测试、Windows 退出码）全部有可复核的实测证据；但 P0-02 线上真实论文闭环仍为 PARTIAL，不能据此判定产品 READY。
