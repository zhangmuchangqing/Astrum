# ASTRUM P0-02-R1 Windows 退出码异常

## 1. 原始现象

`node tools/p0-source-connectivity-test.js`：

```text
RESULT 40/40
exit=-1073740791 (0xC0000409)
```

断言全部通过，但进程返回非零。

## 2. 根因

1. 测试结尾直接调用 `process.exit(fail ? 1 : 0)`。
2. 测试中 `searchMany` 仍可能保留 in-flight `fetch` / 定时器；`process.exit` 在未完成的 undici 句柄上强制退出，Windows 返回 `0xC0000409`。
3. 预算测试使用 `maxCalls: 1` 且 `budgetMs: 1`，仍可能发起一次真实网络请求。

## 3. 修复

1. `core/sources.js`：`maxCalls` / `budgetMs` 改用 `== null` 判断，`maxCalls: 0` 真正阻止请求。
2. `tools/p0-source-connectivity-test.js`：
   - 预算测试改为 `maxCalls: 0`；
   - 移除 `process.exit`，改为 `process.exitCode = fail ? 1 : 0`，让 Node 自然退出。

## 4. 修复后实测

```text
PASS | 报告局限包含 ADS NOT_CONFIGURED
RESULT 40/40
EXIT=0
```

- 断言通过数：40
- 失败数：0
- 进程退出码：**0**
- 环境：Windows / PowerShell 7 / Node v24.19.0

## 5. 复核

- 未使用 `process.exit(0)` 掩盖失败。
- 未删除或跳过任何断言。
- `catch` 分支仍设置 `process.exitCode = 1`。
- 完整回归见 `ASTRUM-P0-02-R1-REGRESSION-REPORT.md`。

## 6. 结论

**PASS**
