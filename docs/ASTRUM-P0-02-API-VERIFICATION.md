# ASTRUM P0-02 真实 API 验证

- 验证时间：2026-12-03 15:11:24Z 起
- 环境：Node v24.19.0，直接 HTTPS 请求
- 原始日志：`D:\Projects\Astrum-local\temporary-reports\p0-02-api-verification.log`
- 脚本：`D:\Projects\Astrum-local\temporary-reports\p0-02-api-verification.js`

## 1. 真实请求结果

| 来源 | 请求 | HTTP | 耗时 | 结果 |
|---|---|---|---|---|
| SIMBAD | TAP `SELECT ... WHERE main_id='M 31'` | 200 | 5393 ms | 真实天体：M 31，RA 10.684708，Dec 41.268750，otype AGN |
| SIMBAD | `NOT_A_REAL_OBJECT_XYZ_123` | 200 | 1462 ms | `rows: []`，真实无结果 |
| arXiv | Atom API `all:"Hubble tension"` | 200 | 1260 ms | 2 条 `<entry>`，`application/atom+xml` |
| Semantic Scholar | Graph API `paper/search` | 429 | 765 ms | 限流，`n=0`，未返回数据 |
| OpenAlex | `works?search=Hubble tension` | 200 | 2434 ms | 41395 条；首条 DOI `10.1088/1361-6382/ac086d` |
| Crossref | `works/10.1088/1361-6382/ac086d` | 200 | 2068 ms | 标题、DOI、2021-07-09 元数据 |
| NASA ADS | `v1/search/query?q=Hubble tension` | 401 | 2557 ms | 缺少 Authorization，Token 未配置 |

## 2. CORS 实测

| 来源 | `Access-Control-Allow-Origin` | 浏览器可用性 |
|---|---|---|
| SIMBAD | `*` | 可用 |
| OpenAlex | `*` | 可用（但共享 IP 可 429） |
| Crossref | `*` | 可用 |
| arXiv | 无 | 浏览器 CORS 阻断 |
| Semantic Scholar | 无 | 浏览器 CORS 阻断 |
| ADS | `http://0.0.0.0:8000`（非生产源） | 需 Token + CORS 处理 |

## 3. 状态判定

- SIMBAD：**AVAILABLE**，并已验证 **NO_RESULTS**。
- OpenAlex：**AVAILABLE**；此前线上 429 属真实 **RATE_LIMITED**。
- Crossref：DOI 查询 **AVAILABLE**；关键词检索在应用内受期刊 venue 过滤，可能 **NO_RESULTS**。
- arXiv：Node **AVAILABLE**；浏览器 **NETWORK_ERROR（CORS）**。
- Semantic Scholar：**RATE_LIMITED**（Node）/ **NETWORK_ERROR（CORS）**（浏览器）。
- ADS：**NOT_CONFIGURED**（401），有效 Token 测试 **BLOCKED**。

## 4. ADS 测试矩阵

| 场景 | 结果 |
|---|---|
| 无 Token | 已验证：`NOT_CONFIGURED` |
| 无效 Token | 单元测试模拟 401 → `AUTH_REQUIRED` |
| 401 | 已模拟验证 |
| 403 | 已模拟验证 `ACCESS_DENIED` |
| 429 | 已模拟验证 `RATE_LIMITED` |
| 超时 | 已模拟验证 `TIMEOUT` |
| 网络错误 | 已模拟验证 `NETWORK_ERROR` |
| 成功无结果 | 逻辑覆盖，未用真实 Token |
| 成功有论文 | **BLOCKED**：无合法 Token，未伪造 |

## 5. 结论

真实 API 验证为 **PARTIAL**：

- 已真实验证 SIMBAD、OpenAlex、Crossref DOI、arXiv（Node）。
- 未完成 ADS 有效 Token、浏览器端 arXiv/S2（CORS）与 OpenAlex 稳定 200。
- 所有失败均保留真实状态，未降级为 `NO_RESULTS`。
