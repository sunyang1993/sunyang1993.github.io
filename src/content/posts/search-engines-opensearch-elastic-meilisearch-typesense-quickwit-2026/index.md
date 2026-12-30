---
title: "2026 开源全文与混合搜索引擎选型实战：OpenSearch v3.10、Elasticsearch 9.6、Meilisearch v1.60、Typesense v30 与 Quickwit v0.9 深度对比"
published: 2026-12-30T12:00:56+08:00
description: "从亿级日志检索到毫秒级站内搜索，2026 年的开源搜索引擎早已分化成四条截然不同的架构路线。本文基于 2026 年 12 月最新稳定生态（OpenSearch v3.10.1、Elasticsearch 9.6.0、Meilisearch v1.60.2、Typesense v30.2 与 Quickwit v0.9.3），用 4 张中文图解拆透选型边界、许可证与中文分词差异、In-Query Fusion 与 DiskBBQ 混合检索演进、可直接运行的部署模板，以及复盘 Java4Shell 等 2026 真实 CVE 后的五条生产安全红线。"
image: "./cover.webp"
tags: ["全文检索", "OpenSearch", "Elasticsearch", "Meilisearch", "Typesense"]
category: 系统架构
draft: false
---

在 AI 应用与 RAG 全面落地的 2026 年，工程圈一度流行过“把所有搜索都塞进向量库”的乐观幻想；但真到了生产环境，大家很快就重新尊重了一个老常识：**精确错误码、商品 SKU、订单号、中文专有名词与复杂分面聚合，依然得靠倒排索引与 BM25 托底**。

与此同时，2026 年 12 月的开源全文与混合搜索引擎生态，已经分化成清晰得多的阵营——从 JVM/Lucene 全家桶、Rust 即时搜索，到 C++ 内存型与对象存储无状态日志引擎，各自都在补齐混合检索、向量量化、MCP 接入与安全边界：

1. **OpenSearch `v3.10.1`**（2026-11-24 发布，**Apache 2.0**）：`v3.10` 重磅引入 **In-Query Fusion（节点内融合模式）**，不再强制依赖外部 search pipeline 就能完成 BM25 + 向量分数归一化并嵌套进 `bool`/`dis_max` 查询；同时提供 `half_float`、`bf16` 与 2-bit/4-bit 向量量化及 MCP 协议集成；
2. **Elasticsearch `9.6.0`**（2026-12-07 发布，`x-pack` 外支持 **AGPLv3** / SSPL / ELv2 多许可）：持续推进 **DiskBBQ**（`bbq_disk`，基于磁盘与 mmap 的分层 K-means IVF + Better Binary Quantization，`9.6` 新增 `iso_sizing` 自动校准），向量内存占用较全内存 HNSW 下降超 95%；并补齐了 **ES|QL S3 数据联邦**、列式模式（Columnar Mode）、Kibana AI 协作代理与 Jina OCR 文档摄取；
3. **Meilisearch `v1.60.2`**（2026 年 12 月安全补丁，核心引擎 **MIT** + 企业功能双许可）：`v1.60`（2026-12-07）将向量过滤与模板渲染路由转正，并新增 `ignoreEmbedderFailure` 容错配置；`v1.54+` 内置的原生 **`/mcp` 端点** 可直接向 AI 代理开放只读检索工具；内置 **Charabia** 引擎支持基于 `jieba` 词典的中文分词管线；
4. **Typesense `v30.2`**（2026 主力稳定线，**GPL-3.0**，`v31.0` RC 推进中）：`v30` 将历史 `overrides` 重构为顶层 **Curation Sets（`/curation_sets`）**，强化跨集合同义词、MMR 结果多样性、关联 JOIN 与对话式检索；`v31.0` RC 已开始默认切换到非 root 系统用户并增加 `max-query-len` 查询长度保护；
5. **Quickwit `v0.9.3`**（Rust + **Tantivy** 底座，2025 年初并入 Datadog 后承诺核心 **Apache 2.0** 开源）：专注**不可变 S3/GCS 对象存储**之上的云原生日志与 OTLP 链路检索，`0.9` 将 **Ingest V2** 设为默认摄取层，并用 `chinese_compatible` + `record: position` 兼顾 CJK 检索。

> [!WARNING]
> **上线或巡检生产集群前，先核对四组 2026 真实 CVE 水位线**：
> - **JVM 底座（Elasticsearch / OpenSearch / Logstash）**：CISA 已收录 **`CVE-2026-114938`（“Java4Shell”）**——OpenJDK AVX-512 Base64 解码器中的堆越界写漏洞，可能影响自带 JDK 的搜索与采集组件触发预认证 RCE，请立即核查官方容器/发行版补丁；同时注意 Elastic ML 反序列化 RCE **`CVE-2026-72649`** 与 OpenSearch Dashboards TSVB/Vega RCE **`CVE-2026-18420` / `CVE-2026-84942`**（升级至 OpenSearch `3.8+` / `3.10.1`）；
> - **Meilisearch `<= v1.60.1`**：命中 **`CVE-2026-152861`**（CVSS **5.3**，租户令牌越权绕过：通过 `/search` 或 `/multi-search` 引用跨索引关联时可能绕过行级过滤水合受限文档），**请立即升级至 `v1.60.2+`**，暴露 `/mcp` 端点前更须先打补丁；
> - **Typesense `< v30.2`（或 `< v29.1`）**：命中 **`CVE-2026-47216`**（`/multi_search` 未认证 DoS 崩溃）与 **`CVE-2026-47225`**（Scoped API Key 配合服务端缓存导致跨权限结果串读）；使用 Spring 集成的还须警惕 **`CVE-2026-59369` / `CVE-2026-59415`** 过滤与文档 ID 注入；
> - **Quickwit `<= v0.9.2`**：`v0.9.2` 修复了 Kafka 参数命令执行风险 **`GHSA-g85h-2988-4cv8`** 与 Tantivy 列式字典异常 **`GHSA-7pph-m7rw-cqhv`**；**`v0.9.3`** 移除了受牵连的 `emSign` 中间/根证书链（`RUSTSEC-2026-0381`~`0383`）。

在拍板自建哪一款全文搜索引擎之前，先确认你是不是**真的需要新增一座检索集群**。建议搭配站内三篇互补文章一起看，先把架构边界切干净：

- **业务数据量在千万级以下、不想多运维一套引擎**：优先评估 [2026 一库搞定 AI 混合检索实战：PostgreSQL 19 + pgvector 1.0 + BM25（pg_textsearch / ParadeDB）与 RRF 融合](/posts/postgres-hybrid-search-rag-2026/)；
- **以高维语义检索、多租户向量分片或湖原生嵌入为主**：对照 [2026 专用向量数据库选型实战：Chroma Cloud 停服之后，Qdrant v1.21、Milvus 3.0、LanceDB 与 Weaviate v1.41 深度对比](/posts/vector-databases-qdrant-milvus-lancedb-weaviate-chroma-2026/)；
- **核心痛点其实是日志、指标与分布式链路采集**：参考 [2026 自建可观测性栈实战：OpenTelemetry + Grafana Alloy、VictoriaLogs、SigNoz、OpenObserve 与 ClickStack 深度选型](/posts/self-hosted-observability-stack-2026/)。

> [!TIP]
> **赶时间的 30 秒选型结论**：
> - **站内搜、文档库、电商分面、容错即输即搜（小团队零运维首选）**：选 **`Meilisearch v1.60.2`**（核心 MIT，开箱即用 `/mcp`）或 **`Typesense v30.2`**（极低尾延迟、强 Curation 与 JOIN，注意 GPL-3.0 边界）；
> - **企业级复杂聚合、合规宽松开源、原生 In-Query 混合检索**：选 **`OpenSearch v3.10.1`**（纯 Apache 2.0，无商业协议焦虑）；
> - **已重度绑定 Elastic 生态、ES|QL 分析与亿级低内存向量（DiskBBQ）**：留在 **`Elasticsearch 9.6.0`** 并核对 AGPLv3/ELv2 合规与 JDK 安全补丁；
> - **TB/PB 级归档日志、OTLP Trace、极致压低磁盘账单**：选 **`Quickwit v0.9.3`**（无状态计算 + S3 对象存储，Apache 2.0）。

---

## 一、先画清边界：2026 开源全文与混合检索四层架构图

很多系统架构变臃肿，不是因为选错了引擎，而是**把“站内商品搜索”“亿级日志排障”和“业务主库事务查询”全往同一个 Elasticsearch 集群里塞**。

![2026 开源全文与混合搜索引擎四层选型架构](./01-search-engine-architecture-map-2026.webp)

按工作负载拆开看，边界其实非常直观：

1. **轻量站内即时检索层（Meilisearch / Typesense）**：面向终端用户打字联想、拼写容错（Typo Tolerance）、价格/类目分面筛选。单节点就能抗住日常中小站点流量，但**不适合承担 TB 级高频追加日志**；
2. **通用企业搜索与混合检索层（OpenSearch / Elasticsearch）**：围绕 Lucene 倒排索引构建，擅长复杂 Bool 嵌套、多字段加权、嵌套文档、高并发聚合与 BM25 + k-NN 融合，代价是需要认真管理 JVM 堆内存、分片数量与集群升级；
3. **云原生对象存储日志检索层（Quickwit）**：底层用 Rust 写的 **Tantivy** 替代 Lucene，把不可变索引段直接落盘到 S3/GCS/MinIO，计算节点几乎无状态，存储成本直接按对象存储单价计算（比长期挂热盘的 SSD 集群低一个量级），代价是不适合做毫秒级高频单文档原地更新（Update/Delete）；
4. **邻近边界（Postgres BM25 与专用向量库）**：数据量温和且强依赖 ACID 事务过滤时，直接留在 PostgreSQL 最省心；亿级纯粹多模态语义召回与高吞吐向量索引，则交给 Qdrant / Milvus / LanceDB 等专用向量数据库。

---

## 二、五大引擎硬核对照：版本、许可证、中文分词与 AI 能力

选型会上最容易被忽略、却往往在半年后爆发的两颗雷，就是**开源许可证合规**和**中文（CJK）分词效果**。

![五大开源搜索引擎核心架构、许可证与中文分词对比](./02-license-version-and-cjk-matrix-2026.webp)

下面把五款主力引擎在 2026 年 12 月的核心维度拉到同一张表里核对：

| 维度 | OpenSearch | Elasticsearch | Meilisearch | Typesense | Quickwit |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **2026-12 稳定水位** | **`v3.10.1`**（11-24） | **`9.6.0`**（12-07） | **`v1.60.2`**（12 月补丁） | **`v30.2`**（`v31.0` RC） | **`v0.9.3`**（`0.9` 线） |
| **底层语言与索引** | Java / **Apache Lucene** | Java / **Apache Lucene** | Rust / **LMDB + Charabia** | C++ / **内存倒排 + RocksDB** | Rust / **Tantivy + S3** |
| **核心许可证** | **Apache 2.0** | **AGPLv3** / SSPL / ELv2（`x-pack` 外） | **MIT**（核心）/ 企业功能 BUSL-1.1 | **GPL-3.0** | **Apache 2.0** |
| **部署与存储成本** | 较高（多节点 + 热盘） | 较高（DiskBBQ 显著省 RAM） | 极低（单二进制/单容器） | 中等（全量索引常驻内存） | 极低存储（计算无状态 + S3） |
| **中文（CJK）分词** | 插件 **`analysis-ik`** / `smartcn` | 插件 **`analysis-ik`** / `smartcn` | 内置 **Charabia（`jieba` 管线）** | **ICU**（`locale: "zh"`） | **`chinese_compatible`**（单字切分） |
| **混合检索/量化** | **In-Query Fusion**、2/4-bit、`bf16` | **DiskBBQ**（`iso_sizing`）、RRF | 内置 Embedder + 稳定向量过滤 | 内置向量 + MMR + 对话式检索 | 主攻全文/日志/OTLP（无原生重向量） |
| **AI Agent / MCP** | 原生 MCP 集成 | Kibana AI 协作代理 | **原生 `/mcp` 端点**（只读工具） | 生态 MCP 封装 / REST API | 面向日志/Trace API 检索 |
| **典型必防 CVE** | Dashboards `CVE-2026-18420` | Java4Shell `CVE-2026-114938` | `<=1.60.1` `CVE-2026-152861` | `<30.2` `CVE-2026-47216` / `47225` | `<=0.9.2` `GHSA-g85h-2988-4cv8` |

> [!IMPORTANT]
> **中文场景实战踩坑提示（少走 80% 弯路）**：
> 1. **Meilisearch 的 `localizedAttributes`**：虽然 Charabia 默认自动识别语言，但在中英混排或中日韩混合文档里，强烈建议为中文字段显式绑定 `["zho"]` 或 `["cmn"]`，并把不同语种拆成独立字段（如 `title_zh` / `title_en`）；**修改分词规则或跨版本升级后必须触发重建索引**；
> 2. **Typesense 的 `num_typos` 误召回**：中文字段配置 `"locale": "zh"` 后，建议把 `num_typos` 设为 `0` 或 `1`（默认 `2` 会把短中文词的拼写容错放大，导致大量风马牛不相及的结果混进前排）；
> 3. **Quickwit 的 `chinese_compatible`**：它会把每个 CJK 字符按单字切开，**务必同时加上 `record: position`**，这样才能用短语查询（Phrase Query）准确命中“订单超时”而不是散落全篇的“订”“单”“超”“时”。

---

## 三、2026 关键技术分水岭：In-Query Fusion vs DiskBBQ vs 边缘检索

为什么 2026 年的选型结论和两年前完全不一样？因为大家终于不再卷“谁能塞下向量字段”，而是开始卷**“能不能把混合检索的复杂度和内存账单打下来”**。

![OpenSearch In-Query Fusion 与 Elasticsearch DiskBBQ 及边缘检索对比](./03-hybrid-query-fusion-and-storage-2026.webp)

### 3.1 OpenSearch 3.10 的 `fusion` 模式：拆掉笨重的 Search Pipeline

过去在 OpenSearch 做 BM25 + 向量混合检索，必须提前创建一个全局 `search_pipeline`，把归一化逻辑和业务查询割裂在两个地方，而且 `hybrid` 子句还很难安全嵌套进复杂的权限 `bool` 过滤里。

在 **`v3.10.1`** 里，开启 **`fusion`** 对象后，协调节点（Coordinating Node）会在 Query Rewrite 阶段直接内联完成分数归一化与融合（支持 `min_max` + `arithmetic_mean` 加权，或原生 `rrf`）。这意味着：

- **业务侧零全局状态依赖**：不同租户、不同页面可以在各自查询里独立调整权重与 `rank_constant`；
- **天然支持 `bool` 嵌套**：可以把 `hybrid` 放进 `bool.should`，同时把 `tenant_id`、`status: active` 死死锁在 `bool.must` 里，降低权限与业务条件拼错的概率。

### 3.2 Elasticsearch 9.6 的 `DiskBBQ`：终结“百万向量吃光几十 GB 内存”

传统 HNSW 全内存图的痛点非常残酷——按最粗略的理论字节数估算，100 万条 1536 维 `float32` 原始向量仅数据本体就要占约 **5.7 GiB**（`1000000 × 1536 × 4` 字节），加上 HNSW 图邻居指针、副本分片和 JVM 预留余量，实际 RAM 消耗动辄飙到 **15–20 GiB 以上**。

Elasticsearch 9.x 线推出的 **DiskBBQ（`bbq_disk`）** 把分层 K-means IVF 与 Better Binary Quantization 结合，让高维向量常驻磁盘与 mmap 文件页，`9.6.0` 还加入了 **`iso_sizing`** 自动校准能力。在可接受极小召回权衡的前提下，向量常驻内存占比骤降 **95% 以上**——对预算敏感、向量规模又冲上千万/亿级的团队，硬件成本会直接出现断层式下降。

### 3.3 Meilisearch `v1.60.2` 与 Typesense `v30.2`：把 AI 检索变回“前端一行的事”

和动辄 3 节点起步的 Lucene 集群不同，站内搜索与知识库产品的核心诉求是**开发速度、拼写容错与即输即所得**。Meilisearch `v1.60` 的 `ignoreEmbedderFailure` 特别务实——**哪怕上游 Embedding API 临时抖动或超时，全文 BM25 检索依然照常吐出结果，不会把整个搜索框打成 500**；而 `sampledCount` 则把超大目录的 Facet 统计延迟大幅压低。

---

## 四、可直接复制的实战模板：10 分钟跑通四条主力路线

下面所有命令与配置均基于 2026 年 12 月官方文档校验，你可以按需挑一条在本地 Docker 快速拉起体验。

### 4.1 OpenSearch `v3.10.1`：In-Query Fusion（免 Pipeline 嵌套 RRF）

假设索引 `docs-hybrid` 已写入文本字段 `content`（已挂中文分词）和向量字段 `embedding`：

```bash
curl -sS -X POST "http://localhost:9200/docs-hybrid/_search" \
  -H "Content-Type: application/json" \
  -d '{
  "_source": { "exclude": ["embedding"] },
  "query": {
    "bool": {
      "must": [
        { "term": { "tenant_id": "public-demo" } },
        { "term": { "status": "published" } }
      ],
      "should": [
        {
          "hybrid": {
            "fusion": {
              "normalization": { "technique": "rrf" },
              "combination": {
                "technique": "rrf",
                "parameters": { "rank_constant": 60 }
              }
            },
            "queries": [
              { "match": { "content": "分布式事务幂等校验" } },
              {
                "neural": {
                  "embedding": {
                    "query_text": "分布式事务幂等校验",
                    "k": 50
                  }
                }
              }
            ]
          }
        }
      ],
      "minimum_should_match": 1
    }
  }
}'
```

如果你需要按权重做线性加权（例如关键词 `0.3`、语义 `0.7`），把 `fusion` 换成 `min_max` + `arithmetic_mean` 即可：

```json
"fusion": {
  "normalization": { "technique": "min_max" },
  "combination": {
    "technique": "arithmetic_mean",
    "parameters": { "weights": [0.3, 0.7] }
  }
}
```

### 4.2 Meilisearch `v1.60.2`：Docker Compose + 中文分词 + 原生 `/mcp`

```yaml
services:
  meilisearch:
    image: getmeili/meilisearch:v1.60.2
    container_name: meilisearch
    restart: unless-stopped
    command:
      - meilisearch
      - --experimental-mcp-route
    environment:
      MEILI_ENV: production
      MEILI_MASTER_KEY: "${MEILI_MASTER_KEY}" # 至少 16 字节随机密钥，勿写死提交进 Git
    ports:
      - "127.0.0.1:7700:7700" # 仅绑定本机回环，对外走反向代理 + TLS
    volumes:
      - meili_data:/meili_data
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://127.0.0.1:7700/health"]
      interval: 10s
      timeout: 5s
      retries: 5

volumes:
  meili_data:
```

启动后，显式配置中文字段 `localizedAttributes`，并给 AI 代理创建**最小权限只读 Key**（不要把 Master Key 塞给任何 Agent）：

```bash
# 1. 为中文字段绑定 Charabia 中文分词管线
curl -fsS -X PUT "http://127.0.0.1:7700/indexes/articles/settings/localized-attributes" \
  -H "Authorization: Bearer ${MEILI_MASTER_KEY}" \
  -H "Content-Type: application/json" \
  -d '[
    { "locales": ["zho"], "attributePatterns": ["title_zh", "body_zh"] },
    { "locales": ["eng"], "attributePatterns": ["title_en", "body_en"] }
  ]'

# 2. 创建仅供 /mcp 使用的只读密钥（仅允许 listIndexes / describeIndex / searchInIndexes / facetSearch）
curl -fsS -X POST "http://127.0.0.1:7700/keys" \
  -H "Authorization: Bearer ${MEILI_MASTER_KEY}" \
  -H "Content-Type: application/json" \
  -d '{
    "description": "mcp-readonly-articles",
    "actions": ["search", "indexes.get", "documents.get"],
    "indexes": ["articles"],
    "expiresAt": "2027-06-30T00:00:00Z"
  }'
```

### 4.3 Typesense `v30.2`：中文 Schema + Curation Sets 规则置顶

注意 `v30` 起旧的 `/collections/{name}/overrides` 已迁移为顶层 `/curation_sets`，API Key 权限须改为 `curation_sets:*`：

```bash
# 1. 创建中文集合（显式指定 locale: "zh"）
curl -fsS -X POST "http://127.0.0.1:8108/collections" \
  -H "X-TYPESENSE-API-KEY: ${TYPESENSE_API_KEY}" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "docs",
    "fields": [
      { "name": "title", "type": "string", "locale": "zh" },
      { "name": "body", "type": "string", "locale": "zh" },
      { "name": "category", "type": "string", "facet": true },
      { "name": "updated_at", "type": "int64" }
    ],
    "default_sorting_field": "updated_at"
  }'

# 2. 查询中文内容并收敛拼写容错，降低短词误召回
curl -fsS "http://127.0.0.1:8108/collections/docs/documents/search?q=混合检索&query_by=title,body&num_typos=1" \
  -H "X-TYPESENSE-API-KEY: ${TYPESENSE_API_KEY}"
```

### 4.4 Quickwit `v0.9.3`：低成本中文日志索引（`chinese_compatible`）

保存 `index-config.yaml`：

```yaml
version: 0.9
index_id: app-logs-zh
doc_mapping:
  mode: lenient
  field_mappings:
    - name: timestamp
      type: datetime
      fast: true
      input_formats: [rfc3339]
    - name: service
      type: text
      tokenizer: raw
      fast: true
    - name: message
      type: text
      tokenizer: chinese_compatible
      record: position # 务必保留位置信息，确保短语检索生效
  timestamp_field: timestamp
search_settings:
  default_search_fields: [message]
```

启动单容器并注册索引、写入一条中文日志测试：

```bash
docker run -d --name quickwit \
  -p 127.0.0.1:7280:7280 \
  -v "$(pwd)/qwdata:/quickwit/qwdata" \
  quickwit/quickwit:v0.9.3 run

curl -fsS -X POST "http://127.0.0.1:7280/api/v1/indexes" \
  -H "Content-Type: application/yaml" \
  --data-binary @./index-config.yaml

curl -fsS -X POST "http://127.0.0.1:7280/api/v1/app-logs-zh/ingest?commit=force" \
  -H "Content-Type: application/json" \
  -d '{"timestamp":"2026-12-30T04:00:00Z","service":"order-api","message":"订单创建超时触发幂等重试"}'
```

---

## 五、复盘 2026 真实 CVE：五条生产安全红线

搜索引擎里躺着的通常是全公司最敏感的文档、工单、日志和客户订单。2026 年接连爆发的几起漏洞非常扎心——**从 JVM 运行时到租户令牌过滤，再到查询缓存串读，每一个都能直接击穿业务隔离**。

![复盘 2026 真实 CVE 后的五条搜索引擎生产安全红线](./04-production-security-redlines-2026.webp)

上线前照着这五条红线逐项打勾：

1. **封死公网裸端口，所有管理面与 MCP 端点走内网零信任 + mTLS/TLS**
   - Docker 端口映射一律写 `127.0.0.1:9200:9200` / `127.0.0.1:7700:7700`；
   - 严禁把 OpenSearch Dashboards、Kibana 或 Meilisearch `/mcp` 直接挂到公网 IP；
2. **盯紧底层运行时与补丁水位，别忽略“非搜索代码”漏洞**
   - JVM 栈（Elasticsearch / OpenSearch / Logstash）重点核对 **`CVE-2026-114938`（Java4Shell）** OpenJDK 补丁；
   - Rust 栈（Quickwit）升至 **`v0.9.3+`**，剔除问题 `emSign` 根证书并限制 Kafka 外部参数（`GHSA-g85h-2988-4cv8`）；
3. **强制审计多租户隔离与缓存边界，不迷信单一过滤开关**
   - Meilisearch 使用 Tenant Token 或跨索引关联前，确认已升至 **`v1.60.2+`**（修复 `CVE-2026-152861`）；
   - Typesense 使用 Scoped API Key 时确认已升至 **`v30.2+`**（修复缓存串读 `CVE-2026-47225` 与 `/multi_search` DoS `CVE-2026-47216`），业务层拼接过滤表达式必须走参数化转义（防 Spring `CVE-2026-59369` 注入）；
4. **给 AI Agent 与 `/mcp` 签发“短有效期 + 最小索引 + 只读”凭证**
   - 禁用 Master Key / 管理员角色直连 MCP；
   - 为每个 Agent 单独建 Key，显式锁死 `indexes` 白名单、只读 `actions` 和过期时间（建议不超过 90–180 天轮换）；
5. **开启查询复杂度、长度与内存保护阈值**
   - 限制单次查询字符串长度（如关注 Typesense `v31` 的 `max-query-len`）、限制深分页（用 `search_after` / 游标替代超高 `from`），并监控异常几何/正则查询（防范如 Meilisearch `CVE-2026-132750` 的内存放大 DoS）；
   - 在 OpenSearch Dashboards 上收敛 TSVB / Vega 写入权限，避免 `CVE-2026-18420` 类可视化脚本注入风险。

---

## 六、一张表收尾：按场景一次拍板

| 你的真实业务场景 | 首选方案 | 备选方案 | 关键提醒 |
| :--- | :--- | :--- | :--- |
| **文档站 / 博客 / 内部 Wiki 即输即搜** | **`Meilisearch v1.60.2`** | Typesense `v30.2` | 显式配 `localizedAttributes` 中文分词，开 `/mcp` 先打 `v1.60.2` 补丁 |
| **电商商品 / SaaS 强分面过滤 + 置顶运营** | **`Typesense v30.2`** | Meilisearch `v1.60.2` | 迁移旧版 overrides 到 `/curation_sets`，中文设 `num_typos=0/1` |
| **中大型企业搜索 + RAG 混合检索（规避 AGPL）** | **`OpenSearch v3.10.1`** | Postgres BM25 + pgvector | 直接用 `fusion` 模式嵌套 `bool`，装 `analysis-ik` 中文分词 |
| **已重度使用 Elastic 栈 / 千万级低 RAM 向量** | **`Elasticsearch 9.6.0`** | OpenSearch `v3.10.1` | 优先评估 `bbq_disk`（DiskBBQ）控内存，核查 Java4Shell 补丁 |
| **TB/PB 级日志归档 + OTLP 链路低成本检索** | **`Quickwit v0.9.3`** | VictoriaLogs / ClickStack | 无状态挂 S3，中文字段用 `chinese_compatible` + `record: position` |
| **中小业务表 < 1000 万行，强事务一致性** | **PostgreSQL + BM25/pgvector** | Meilisearch 同步旁路 | 别为了“搜几万条订单”提前引入一座分布式集群 |

> [!TIP]
> **落地节奏建议**：第一周先用 **Docker Compose** 把候选引擎连同真实 1 万条中文样本灌进去，拿 30 条高频业务 Query（涵盖长句、缩写、SKU、错别字与多租户权限过滤）跑一遍盲测，再决定是否立项集群部署——往往比看十篇横评更快得出正确结论。
