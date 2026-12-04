# ASTRUM P0-02 证据链审计

- 真实链路脚本：`D:\Projects\Astrum-local\temporary-reports\p0-02-real-chain.js`
- 原始日志：`D:\Projects\Astrum-local\temporary-reports\p0-02-real-chain.log`
- 问题：`哈勃张力争议的两派测量结论及论文证据`
- 结果：`STATUS=HAS_VALID_EVIDENCE`，`CALLS=8`，`STOP=maxCalls`

## 1. 真实证据记录（实际返回）

| ID | Provider | 标题 | 作者 | 日期 | DOI | arXiv ID |
|---|---|---|---|---|---|---|
| E1 | arxiv.org | The tension in the absolute magnitude of Type Ia supernovae | Camarena, Marra | 2023-07-05 | — | 2307.02434 |
| E2 | arxiv.org | Band-limited Features in the Primordial Power Spectrum... | Liu, Huang | 2019-10-13 | — | 1910.05670 |
| E3 | arxiv.org | Decaying Dark Matter and the Hubble Tension | Nygaard, Holm, Tram | 2023-07-01 | — | 2307.00418 |
| E4 | openalex.org | In the realm of the Hubble tension—a review of solutions | Di Valentino, Mena, Pan | 2021-07-09 | 10.1088/1361-6382/ac086d | — |
| E5 | openalex.org | The Hubble Tension and Early Dark Energy | Kamionkowski, Riess | 2023-08-24 | 10.1146/annurev-nucl-111422-024107 | — |
| E6 | openalex.org | The BAO+BBN take on the Hubble tension | Schöneberg, Lesgourgues, Hooper | 2019-10-01 | 10.1088/1475-7516/2019/10/029 | — |

全部 6 条：`sourceKind=research_paper`、`relevanceStatus=relevant`、`eligibleForConclusion=true`。

## 2. 字段覆盖

| 字段 | 当前状态 | 说明 |
|---|---|---|
| evidenceId | 有（E1..E6） | `toViewItem` 生成/继承 |
| provider | 有（host） | arxiv.org / openalex.org |
| title | 有 | 真实返回 |
| authors | 有 | 真实作者列表 |
| publicationDate | 有 | arXiv published / OpenAlex publication_date |
| DOI | OpenAlex 有；arXiv 无 | arXiv 预印本本身可能无 DOI |
| arXiv ID | **修复前视图为空** | 已补 `toViewItem.arxivId`（未提交） |
| abstract | **修复前视图为空** | 已补 `abstract=excerpt`（未提交）；arXiv summary 为摘要 |
| sourceUrl | 有 | 已改为 https |
| retrievedAt | 有 | 来源为实时检索时间 |
| evidenceType | **新增** | `abstract` / `fulltext` |
| verificationStatus | unverified（直接 Research 路径） | 生产 `evidence.search` 路径才附加 verification |
| executionId | 未在证据项上单列 | 由执行快照/章节承载 |

## 3. 证据类型区分

- arXiv：`summary` → 摘要，不是全文。
- OpenAlex：`abstract_inverted_index` → 摘要，不是全文。
- Crossref：元数据，不是结论。
- SIMBAD：天体数据库记录，不是论文。
- 本地知识：`origin=local_knowledge`，`UNVERIFIED`，不能冒充论文。

## 4. 结论可追溯性

- 6 条真实论文均能通过 `evidenceId` 指向具体标题、作者、日期和 URL。
- OpenAlex 4 条可通过 DOI 直接访问。
- arXiv 3 条可通过 arXiv ID 访问（修复后）。
- 摘要存在，但没有任何一条声称拥有全文。
- `evidenceStatus=HAS_VALID_EVIDENCE` 不等于 `VERIFIED`；最终门禁仍按证据数量/覆盖/引用完整性判定。

## 5. 已发现并修复的缺口

1. `core/research.js:1437` `toViewItem` 未输出 `arxivId`、`abstract`、`pdfUrl`、`evidenceType`。
2. `core/sources.js` `parseArxivXml` 使用 `http://arxiv.org`，已改为 https。

## 6. 仍存在的缺口

1. 直接 `Research.run` 不附加 `verification`，导致证据显示 unverified；需明确这是“未核验”而非“已核验”。
2. 无全文获取能力；`abstractOnly` 必须保持真实。
3. 证据项未直接带 `executionId`，只能通过章节/快照追溯。

## 7. 证据链结论

**PARTIAL → 接近 PASS（Node 真实链路）**：真实论文已进入证据集并可追溯；摘要与全文区分正确；尚缺统一 `executionId` 和浏览器端真实论文返回。
