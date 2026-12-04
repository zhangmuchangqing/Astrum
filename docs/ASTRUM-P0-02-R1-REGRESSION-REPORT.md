# ASTRUM P0-02-R1 回归报告

- 日期：2026-12-04
- 基线：`6ef54d7bf2e5cdc770b45de4ea897e2b3337ba81` + 未提交修改
- 环境：Windows / PowerShell 7 / Node v24.19.0
- 原始日志：`D:\Projects\Astrum-local\temporary-reports\p0-02-r1-regression.log`
- 全量离线日志：`D:\Projects\Astrum-local\temporary-reports\p0-02-r1-offline-full.log`

## 1. 受影响测试

| 测试 | 结果 | 退出码 |
|---|---|---|
| p0-source-connectivity-test | 40/40 | 0 |
| p0-closure-test | 31/31 | 0 |
| p0-relevance-test | 16/16 | 0 |
| p0-source-health-test | 14/14 | 0 |
| v1-5-cache-test | 16/16 | 0 |
| p0-02-openalex-recovery-test | 14/14 | 0 |
| p0-02-evidence-fields-test | 22/22 | 0 |

## 2. 全量离线回归

按 `.github/workflows/test.yml` 中离线脚本入口执行（排除浏览器、i18n 等依赖本机环境的步骤）：

```text
OFFLINE_TOTAL=68 FAIL=0
```

新增的 OpenAlex 与证据字段测试已接入 workflow，计入 68 项。

## 3. 真实 API（本轮未重复联网）

沿用 2026-12-03 真实记录：

- SIMBAD：200 + 真实 NO_RESULTS
- OpenAlex：Node 200（41,395 条）
- Crossref DOI：200
- arXiv：Node 200（2 条）
- Semantic Scholar：429
- ADS：401 / NOT_CONFIGURED

详见 `ASTRUM-P0-02-API-VERIFICATION.md`。

## 4. Git / CI

- 未 commit、未 push、未部署（按本轮约束）。
- 因此没有新的 GitHub Actions Run 与部署 SHA。
- 工作区变更：`core/sources.js`、`core/research.js`、`.github/workflows/test.yml`、2 个新测试、5 个 R1 文档、7 个 P0-02 文档。

## 5. 结论

**PASS**

- 断言全部通过。
- 所有测试进程退出码为 0。
- 未删除、未跳过、未降低任何既有断言。
- 未发现缓存或状态回归。
