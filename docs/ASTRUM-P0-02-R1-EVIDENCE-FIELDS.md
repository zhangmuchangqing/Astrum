# ASTRUM P0-02-R1 证据字段完整性

- 测试：`tools/p0-02-evidence-fields-test.js`
- 结果：**22/22 PASS，退出码 0**
- 样本：固定真实结构（arXiv Atom、OpenAlex 论文元数据），不联网

## 1. 字段覆盖

| 字段 | arXiv 样本 | OpenAlex 样本 | 说明 |
|---|---|---|---|
| evidenceId | E1/E2 | E1/E2 | 研究运行内唯一、稳定 |
| provider | arxiv.org | openalex.org | 来源域名 |
| title | 有 | 有 | 真实题名 |
| authors | Camarena, Marra | Kamionkowski, Riess | 真实作者 |
| publicationDate | 2023-07-05 | 2023-08-24 | 真实日期 |
| DOI | 空 | 10.1146/annurev-nucl-111422-024107 | 缺失不伪造 |
| arxivId | 2307.02434v1 | 空 | 缺失不伪造 |
| abstract | summary | abstract_inverted_index | 与全文区分 |
| pdfUrl | https://arxiv.org/pdf/2307.02434v1 | 空 | 仅真实字段派生 |
| sourceUrl | https://arxiv.org/abs/2307.02434v1 | https://doi.org/... | 可追溯 |
| evidenceType | abstract | abstract | 全文标记为 fulltext |
| verificationStatus | unverified | unverified | 未核验不升级 |
| executionId | 未单列 | 未单列 | 由执行快照承载 |
| retrievedAt | 有 | 有 | 检索时间 |

## 2. 本轮修复

`core/research.js` `toViewItem()` 原先缺少：

- `arxivId`
- `abstract`
- `pdfUrl`
- `evidenceType`

现已补齐；`core/sources.js` arXiv 链接统一为 https。

## 3. 关键断言

```text
PASS | arXiv ID 保留 | 2307.02434v1
PASS | arXiv 摘要保留
PASS | arXiv 链接为 https
PASS | arXiv pdfUrl 真实派生
PASS | 证据视图 arxivId
PASS | 证据视图 abstract
PASS | 证据视图 evidenceType=abstract
PASS | 证据视图无 DOI 时不伪造
PASS | OpenAlex DOI 保留
PASS | OpenAlex 无 arXiv ID 不伪造
PASS | OpenAlex 摘要不被当全文
PASS | 全文标记保持 fulltext
PASS | 天文数据库记录类型保留
PASS | 证据记录内容含 arXiv ID
PASS | 证据记录摘要非全文
PASS | evidenceId 全部存在 | ["E1","E2"]
PASS | evidenceId 唯一且稳定
PASS | 证据字段随研究输出保留
```

## 4. 真实与样本区分

- 本文档的 22 项为固定样本测试，**不是**本轮真实网络响应。
- 真实网络结果见 `ASTRUM-P0-02-API-VERIFICATION.md` 与 `ASTRUM-P0-02-EVIDENCE-CHAIN-AUDIT.md`（6 篇真实论文）。
- 仍缺：证据项直接携带 `executionId`；`verificationStatus` 在直接 `Research.run` 路径为 unverified（生产 `evidence.search` 才附加核验）。

## 5. 结论

**PASS**（字段完整性），但 `executionId` 单列与直接路径核验状态仍为已知缺口。
