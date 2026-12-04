# ASTRUM P0-02 测试报告

- 测试时间：2026-12-03
- 代码基线：`6ef54d7bf2e5cdc770b45de4ea897e2b3337ba81`
- 本轮未推送、未部署，因此没有新的 GitHub Actions Run。

## 1. 自动化测试实际结果

| 测试 | 结果 | 退出码 |
|---|---|---|
| p0-closure-test | 31/31 | 0 |
| p0-relevance-test | 16/16 | 0 |
| p0-source-connectivity-test | 40/40 | 异常（0xC0000409） |
| p0-source-health-test | 14/14 | 0 |
| v1-5-cache-test | 16/16 | 0 |

说明：`p0-source-connectivity-test` 打印 40/40 后出现 Windows 进程退出码异常。CI 曾通过，但本地存在不确定性，需清理未完成 fetch/定时器后重新确认。

## 2. 真实 API 测试

见 `ASTRUM-P0-02-API-VERIFICATION.md`：

- SIMBAD 200 + NO_RESULTS
- OpenAlex 200（Node）
- Crossref DOI 200
- arXiv 200（Node）
- Semantic Scholar 429
- ADS 401

## 3. 真实证据链测试

`p0-02-real-chain.js` 实际结果：

```text
STATUS=HAS_VALID_EVIDENCE CALLS=8 STOP=maxCalls
6 条 research_paper：3 条 arXiv + 3 条 OpenAlex
全部 relevant / eligibleForConclusion=true
```

字段审计见 `ASTRUM-P0-02-EVIDENCE-CHAIN-AUDIT.md`。

## 4. 浏览器测试

线上 `6ef54d7` 实际 CDP 验收：

- SIMBAD 200
- OpenAlex 429
- Wikipedia 200，贡献 5 条
- ADS NOT_CONFIGURED 已显示
- Semantic Scholar NETWORK_ERROR
- arXiv CORS 阻断
- 无虚假论文，报告标注“未获得外部论文/天文数据库来源”
- 无应用未捕获异常

## 5. 缺口测试（尚未补充）

1. OpenAlex Retry-After 缺失/异常/重试成功/重试失败/预算耗尽。
2. Provider → Registry → Compose → Agent → Critic 的集成断言。
3. 证据 ID 跨轮追问。
4. 刷新后执行记录与 evidenceId 持久化。
5. arXiv ID / abstract 视图字段断言。
6. ADS 有效 Token（BLOCKED）。

## 6. 结论

**PARTIAL**

- 原有 P0-01 回归仍通过。
- 真实 Node 证据链已验证到 6 条论文。
- 仍缺 OpenAlex 恢复测试、Agent 集成断言、线上真实论文（受 429/CORS 限制）。
