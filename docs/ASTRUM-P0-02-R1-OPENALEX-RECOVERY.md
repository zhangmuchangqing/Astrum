# ASTRUM P0-02-R1 OpenAlex 429 恢复机制

- 基线：`6ef54d7` + 本轮未提交修改
- 测试：`tools/p0-02-openalex-recovery-test.js`
- 结果：**14/14 PASS，退出码 0**

## 1. 真实调用链

```text
sources.js searchMany()
  -> openAlex()
  -> fetchJSONBackoff()
       -> fetchJSON()
       -> retryAfterMs()
       -> 单次有上限退避（最大 4s）
  -> 429 仍失败 -> classifyError -> RATE_LIMITED
  -> searchMany catch -> errors + healthFail -> providerStats
```

代码位置：

- `core/sources.js` `openAlex()`：`per-page` 请求、`fetchJSONBackoff`
- `core/sources.js` `fetchJSONBackoff()`：仅对 429 做一次重试
- `core/sources.js` `retryAfterMs()`：秒数与 HTTP 日期，最大 4000ms
- `core/sources.js` `searchMany()`：`maxCalls`、`budgetMs`、并发、缓存
- `core/sources.js` `healthFail()`：连续失败 3 次冷却 20s

## 2. 逐项审计

| 检查 | 结论 |
|---|---|
| 读取 Retry-After | 是 |
| 秒数格式 | 是（`retryAfterMs('2')=2000`） |
| HTTP 日期格式 | 是（约 2.4s，上限 4s） |
| 缺失/异常 | 回退 1200ms，不崩溃 |
| 有上限指数退避 | 单次重试；不是无限 |
| 最大重试次数 | 1 次（共 2 次请求） |
| 单次请求总耗时 | `fetchJSON` 8s 超时 |
| 并发竞争 | `maxCalls` 限制；测试 `maxActive=2` |
| 请求预算 | `budgetMs`；`maxCalls=0` 现可真正阻止请求 |
| 缓存命中 | 第二次同查询不重复请求 OpenAlex |
| 429 状态 | 保留 `RATE_LIMITED` |
| 最终失败原因 | 抛出 429 错误，不降级为 NO_RESULTS |
| 重试成功状态 | 返回真实论文；无旧错误残留 |

## 3. 本轮修复的真实缺陷

`searchMany()` 原实现：

```js
var maxCalls = opts.maxCalls || 12;
var budgetMs = opts.budgetMs || 9000;
```

`maxCalls: 0` 被 `||` 当成缺省值，预算耗尽时仍发出 4 个请求。已改为 `== null` 判断。

## 4. 测试矩阵实际结果

```text
PASS | Retry-After 秒数
PASS | Retry-After 缺失为 0
PASS | Retry-After 异常不崩溃
PASS | Retry-After HTTP 日期
PASS | 429 后重试成功 | calls=2
PASS | 连续 429 只重试一次 | calls=2
PASS | 连续 429 保留 RATE_LIMITED
PASS | 5xx 不重试 | calls=1
PASS | 超时保留 TIMEOUT
PASS | 预算/调用上限耗尽不请求 | calls=0
PASS | 并发不超过 maxCalls | maxActive=2
PASS | OpenAlex 成功解析论文
PASS | OpenAlex 429 后恢复 | calls=2
PASS | 缓存命中不重复请求 OpenAlex | calls=1
```

## 5. 限制

- 测试使用可控 Mock 验证重试控制，不冒充真实 429 恢复。
- 真实 OpenAlex 在 Node 已验证 200；浏览器共享 IP 仍可能 429。
- 缓存过期策略仍由既有 TTL 控制，本轮未改 TTL。
