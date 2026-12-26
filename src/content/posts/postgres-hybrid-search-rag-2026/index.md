---
title: 2026 一库搞定 AI 混合检索实战：PostgreSQL 19 + pgvector 1.0 + BM25（pg_textsearch / ParadeDB）与 RRF 融合
published: 2026-12-26T10:00:55+08:00
description: "告别外挂向量库与 Elasticsearch 双写同步地狱：基于 2026 年底最新稳定版（PostgreSQL 19、pgvector 1.0、pg_textsearch v1.6.1 / ParadeDB）整理的单库混合检索架构实战，用 4 张图解拆透 AIO + REPACK、halfvec 与二值量化、中文分词 BM25、迭代过滤扫描、RRF SQL 融合模板与生产调优红线。"
image: "./cover.webp"
tags: ["PostgreSQL", "pgvector", "BM25", "混合检索", "系统架构"]
category: 系统架构
draft: false
---

过去两年搭建 RAG 知识库或 AI Agent 记忆层时，很多团队都会不自觉地拼出一套“三件套”架构：**PostgreSQL 管业务元数据、Elasticsearch 管关键词检索、再外挂一个独立向量数据库管语义召回**。

Demo 跑通只要一下午，上线后的运维债却会跟一辈子：

- 业务删了一篇文章或改了租户权限，CDC 同步延迟几秒，用户就能搜出**越权或已删除的脏数据**；
- 查“错误码 `ERR_4092`”或精确产品型号时，纯向量检索经常飘到语义相近但编号完全错误的段落；
- 查“怎么解决并发写入死锁”这类口语表达时，纯关键词检索又容易漏掉写着“事务互等”的高质量文档；
- 最现实的是成本与心智负担：为了几百万条文档切片，团队却要同时维护三套备份、权限、监控和升级策略。

到了 **2026 年底**，PostgreSQL 生态完成了关键的三步合龙：**PostgreSQL 19（2026 年 11 月 19 日发布）**、**pgvector 1.0.0（2026 年 12 月 8 日发布）**，以及成熟的原生 BM25 扩展 **pg_textsearch v1.6.1 / ParadeDB `pg_search`**。对绝大多数中小到中大型 AI 应用而言，**单库混合检索（Hybrid Search）已经完全具备生产替代能力**。

这篇文章结合 **4 张架构与选型图解** 以及**可直接复制落地的 SQL 模板、索引参数与调优红线**，带你把 PostgreSQL 单库混合检索一次配通。

---

## 一、全局视角：2026 单库混合检索架构到底强在哪？

先把“传统多库拼接”和“2026 单库统一方案”放在一张图里对比：

![2026 单库 AI 混合检索全景架构：传统三库双写 vs PostgreSQL 19 单库统一方案](./01-postgres-hybrid-architecture.webp)

### 2025—2026 关键版本里程碑

| 组件 | 关键版本与时间 | 对 AI 混合检索最实用的特性 |
| :--- | :--- | :--- |
| **PostgreSQL 18** | 2025.09.25 发布 | 原生异步 I/O 子系统（`io_method`，Linux 支持 `io_uring`）、原生 `uuidv7()`、B-Tree Skip Scan、虚拟生成列 |
| **PostgreSQL 19** | **2026.11.19 发布** | 原生 **`REPACK (CONCURRENTLY)`** 在线整理表膨胀、**`WAIT FOR LSN`** 只读副本读写一致性、**`pg_plan_advice`** 执行计划稳定、并行 Autovacuum |
| **pgvector** | **1.0.0（2026.12.08）** | **HNSW 迭代扫描默认开启**、索引异步 I/O、AVX-512F / F16C 加速 `vector` 与 `halfvec`、`sparsevec` 补齐 `vector_dims` |
| **pgvectorscale** | 0.9.x 系列 | `StreamingDiskANN` 磁盘图索引 + 统计二值量化，面向千万级以上向量降低内存压力 |
| **pg_textsearch** | **v1.6.1（2026）** | **PostgreSQL License** 宽松协议、Block-Max WAND Top-K 剪枝、正式支持 PostgreSQL 17 / 18 / 19 |
| **ParadeDB `pg_search`** | v0.28+（持续迭代） | 基于 Rust Tantivy 引擎，内置 `pdb.chinese_compatible` 中文分词、模糊匹配、分面聚合与 JSON 检索（**AGPL-3.0 / 企业许可**） |

> [!NOTE]
> 在升级到 PostgreSQL 18/19 之前，老项目若仍在运行 `pgvector 0.8.0–0.8.1`，建议优先升级至 **`0.8.2+` 或 `1.0.0`**——`0.8.2`（2026 年 2 月）修复了并行构建 HNSW 索引时的缓冲区溢出漏洞（CVE-2026-3172），而 `1.0.0` 直接把 HNSW 迭代扫描设为默认并移除了对 PG 13/14 的支持（要求 PG 15+）。

### 为什么 PostgreSQL 19 特别适合做检索底座？

- **一次写入、强事务一致**：文档正文、租户 `tenant_id`、权限标签、BM25 倒排索引和向量索引在同一张表、同一个事务里提交，彻底消除跨库双写窗口；
- **时间有序主键 `uuidv7()`**：切片表用 `DEFAULT uuidv7()` 替代随机 UUIDv4，显著减少 B-Tree 页分裂，让热索引页稳稳留在共享缓存里；
- **在线维护不再锁表**：高频更新知识库容易产生表膨胀，PG 19 原生 `REPACK (CONCURRENTLY)` 可以在不阻塞日常读写的前提下重写并回收空间（注意不能放在显式事务块内，且暂不支持分区表与 UNLOGGED 表）；
- **主写从读不丢新数据**：如果向量检索走只读副本，刚入库的文档可以调用 PG 19 的 `WAIT FOR LSN '<primary_lsn>' WITH (MODE 'standby_replay', TIMEOUT '5s');` 实现轻量级 Read-Your-Writes。

---

## 二、向量存储与索引选型：省下 50%～97% 内存

很多团队一上来就建 `vector(1536)` + 默认 HNSW 索引，数据涨到一百万条才发现内存告急。其实 `pgvector` 和 `pgvectorscale` 已经给了非常成熟的三级阶梯：

![向量存储压缩与索引选型：1536 维 100 万条裸向量内存占用与规模分档](./02-vector-quantization-memory.webp)

### 裸向量体积算清楚再开规格

以 **100 万条、1536 维** 的典型 Embedding 为例（以下仅计算**裸向量字段体积**，不含 PostgreSQL 行头开销与 HNSW 邻接图，实际 HNSW 常驻内存通常需要在此基础上预留 `1.3×` 至 `1.8×` 余量）：

| 数据类型 / 方案 | 单维开销 | 100 万条裸向量体积 | 索引维度上限 | 典型用法 |
| :--- | :--- | :--- | :--- | :--- |
| `vector`（FP32） | 4 Byte | **约 6.14 GB**（5.72 GiB） | 2,000 维 | 中小规模高保真精排、对照基准 |
| **`halfvec`（FP16）** | 2 Byte | **约 3.07 GB**（2.86 GiB） | **4,000 维** | **2026 默认首选**，内存直接减半且支持 3072 维大模型向量 |
| **`binary_quantize`（1-bit）** | 1 bit | **约 0.19 GB**（183 MiB） | 64,000 bit | 表达式索引做超快粗排（Hamming `<~>`），外层回表用 FP16/FP32 精排 |
| **`pgvectorscale` DiskANN** | 压缩图 + 落盘 | 仅压缩图常驻内存 | 按固定 typmod | **千万级以上**单机内存放不下完整 HNSW 时启用 NVMe 磁盘图索引 |

### 1. 建表模板：直接上 `uuidv7()` + `halfvec`

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE kb_chunks (
    id          uuid PRIMARY KEY DEFAULT uuidv7(),
    tenant_id   bigint NOT NULL,
    doc_id      text NOT NULL,
    visibility  text NOT NULL DEFAULT 'team',
    title       text NOT NULL,
    content     text NOT NULL,
    -- 以 1536 维为例，生产环境推荐直接用 halfvec 省一半内存
    embedding   halfvec(1536) NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
);

-- 常规租户与权限过滤组合索引（配合 PG 18+ B-Tree Skip Scan 利用率更高）
CREATE INDEX idx_kb_chunks_tenant_vis
    ON kb_chunks (tenant_id, visibility, created_at DESC);

-- HNSW 余弦距离索引（数据量百万级以内主力选择）
CREATE INDEX idx_kb_chunks_emb_hnsw
    ON kb_chunks
    USING hnsw (embedding halfvec_cosine_ops)
    WITH (m = 16, ef_construction = 64);
```

> [!TIP]
> **如果你要建 1-bit 二值量化粗排 + `halfvec` 重排**：不需要额外冗余一列存 `bit(1536)`，直接用表达式索引即可，写入和更新自动维护：
>
> ```sql
> CREATE INDEX idx_kb_chunks_emb_bq
>     ON kb_chunks
>     USING hnsw ((binary_quantize(embedding)::bit(1536)) bit_hamming_ops);
> ```
>
> 查询时先按 Hamming 距离 `<~>` 粗排取 Top 50～100，再按 `embedding <=> query_vec` 精排取 Top 10～20，兼顾极低内存与高召回率。

### 2. 必开防坑开关：过滤查询与迭代扫描

在老版本 `pgvector` 里，最容易踩的坑就是带 `WHERE tenant_id = 42` 的向量查询突然只返回 2 条甚至 0 条——因为 HNSW 默认做**后置过滤（Post-filtering）**，遍历完初始候选池没凑够 `LIMIT` 就提前停了。

`pgvector 1.0.0` 已默认启用迭代扫描，你仍应在会话级明确设置扫描模式与熔断阈值，防止极窄过滤条件拖垮 CPU：

```sql
-- 宽松排序（召回率更高、速度更快，适合后续还有 RRF 或 Rerank 重排的场景）
SET LOCAL hnsw.iterative_scan = 'relaxed_order';

-- 单次查询最多遍历的索引元组上限，防止极端低命中率过滤引发长尾慢查
SET LOCAL hnsw.max_scan_tuples = 20000;

-- 需要提高召回时可适当放大 ef_search（默认 40）
SET LOCAL hnsw.ef_search = 100;
```

如果你用的是 `strict_order`，数据库会严格保持精确距离顺序，但遇到高选择性 `WHERE` 过滤时延迟会略高于 `relaxed_order`。**混合检索场景下统一选 `relaxed_order` 最划算**，因为外层本来还要经过 RRF 重新洗牌。

### 3. 千万级以上如何平滑切换 `pgvectorscale`？

当向量规模突破千万级、HNSW 内存预算捉襟见肘时，可以挂载 `pgvectorscale` 使用 `USING diskann`（注意当前版本要求列必须声明固定维度 typmod，如 `vector(1536)`，建索引前建议临时调大 `maintenance_work_mem`）：

```sql
CREATE EXTENSION IF NOT EXISTS vectorscale CASCADE;

SET maintenance_work_mem = '2GB';

CREATE INDEX idx_kb_chunks_diskann
    ON kb_chunks_large
    USING diskann (embedding vector_cosine_ops);
```

如果还有高频分类标签过滤（如 `SMALLINT[]`），可以直接把标签列加进 `USING diskann (embedding vector_cosine_ops, labels)`，启用 Filtered DiskANN 提升过滤场景下的召回与延迟稳定性。

---

## 三、补齐关键词半边天：pg_textsearch vs ParadeDB 怎么选？

PostgreSQL 自带的 `tsvector` + GIN 索引虽然免费零依赖，但存在三个老问题：**缺少真正的语料级 BM25 打分（`ts_rank` 忽略全局逆文档频率与文档长度归一化）、中文默认无法按词切分、以及大结果集 Top-K 排序容易扫描过多元组**。

2026 年做中文混合检索，主流路线已经收敛成下面三选一：

![PostgreSQL 两大 BM25 扩展选型对比：原生 tsvector vs pg_textsearch v1.6.1 vs ParadeDB pg_search](./03-bm25-extensions-matrix.webp)

| 对比维度 | 原生 `tsvector` + GIN | `pg_textsearch` v1.6.1 | ParadeDB `pg_search` |
| :--- | :--- | :--- | :--- |
| **开源许可** | PostgreSQL License | **PostgreSQL License**（宽松友好） | **AGPL-3.0**（商用闭源托管需注意） |
| **底层实现** | 内置倒排 / `ts_rank` | 原生 C + **Block-Max WAND** | **Rust Tantivy**（类 Lucene） |
| **PG 19 兼容性** | 内置 | **正式支持 PG 17 / 18 / 19** | 跟随主版本持续迭代 |
| **中文分词方案** | 需装 `zhparser` / `pg_jieba` | 通过 `text_config` 复用 **`zhparser` / `pg_jieba`** | **内置 `pdb.chinese_compatible`**（支持繁简转换 `t2s`） |
| **核心运算符** | `@@` | `<@>`（**负分，越负越相关，升序排**） | `|||` / `@@@` + `pdb.score(id)` |
| **特色能力** | 零扩展依赖 | 轻量纯粹、并行建索引、分区表友好 | **模糊容错、分面聚合（Facet）、多字段 JSON 搜索** |
| **推荐场景** | 纯英文极简原型 | **许可敏感、追求轻运维与 PG 19 原生生态** | **对模糊匹配、分面筛选、繁简中文开箱即用有强需求** |

### 路线 A：`pg_textsearch` + `zhparser`（宽松协议首选）

先启用中文分词器与 `pg_textsearch`，创建自定义文本搜索配置，再建 BM25 索引：

```sql
CREATE EXTENSION IF NOT EXISTS zhparser;
CREATE EXTENSION IF NOT EXISTS pg_textsearch;

-- 创建中文文本搜索配置（把名词、动词、形容词、成语等词性映射给 simple 字典）
CREATE TEXT SEARCH CONFIGURATION public.chinese_cfg (PARSER = zhparser);
ALTER TEXT SEARCH CONFIGURATION public.chinese_cfg
    ADD MAPPING FOR n, v, a, i, e, l WITH simple;

-- 创建 BM25 索引
CREATE INDEX idx_kb_chunks_bm25
    ON kb_chunks
    USING bm25 (content)
    WITH (text_config = 'public.chinese_cfg');
```

> [!WARNING]
> **切记 `pg_textsearch` 的分数方向是反的！**
> 它的 `<@>` 运算符返回的是**负值 BM25 分数**（例如 `-4.82` 比 `-1.15` 相关性更高），目的是直接复用升序索引扫描。所以写 SQL 时必须用 **`ORDER BY content <@> ... ASC`**；若同时在 `WHERE` 子句或参数化查询里使用，必须用 **`to_bm25query('关键词', 'idx_kb_chunks_bm25')`** 显式绑定索引名。

```sql
-- 显式绑定索引名，便于在 WHERE 条件、多索引表和预处理语句中稳定走索引
SELECT
    id,
    title,
    content <@> to_bm25query('并发 死锁 ERR_4092', 'idx_kb_chunks_bm25') AS bm25_neg_score
FROM kb_chunks
WHERE tenant_id = 42
  AND content <@> to_bm25query('并发 死锁 ERR_4092', 'idx_kb_chunks_bm25') < -0.1
ORDER BY bm25_neg_score ASC
LIMIT 20;
```

### 路线 B：ParadeDB `pg_search`（中文开箱即用 + 分面搜索）

如果你的业务不介意 AGPL-3.0 协议（或计划采购企业许可），而且希望少装一个 C 扩展分词器、同时拿到繁简转换和分面统计，ParadeDB 的中文配置非常省心。建索引前还可以直接通过类型转换预览分词结果：

```sql
-- 预览中文分词 + 繁体转简体效果
SELECT 'PostgreSQL 混合檢索實戰 2026！'::pdb.chinese_compatible('chinese_convert=t2s')::text[];

-- 使用 ParadeDB 索引（新版 v2 API 支持 USING paradedb；旧版仍兼容 USING bm25）
CREATE INDEX idx_kb_chunks_pdb
    ON kb_chunks
    USING paradedb (
        id,
        tenant_id,
        (title::pdb.chinese_compatible('chinese_convert=t2s')),
        (content::pdb.chinese_compatible('chinese_convert=t2s'))
    );
```

查询时使用 `|||` 与 `pdb.score(id)`（注意 ParadeDB 的分数是**正值，越高越相关，降序排**）：

```sql
SELECT id, title, pdb.score(id) AS bm25_score
FROM kb_chunks
WHERE tenant_id = 42
  AND content ||| '并发死锁 ERR_4092'
ORDER BY bm25_score DESC
LIMIT 20;
```

---

## 四、核心实战：一条 SQL 完成双路召回与 RRF 融合

直接把 BM25 分数和余弦距离相加是新手最常犯的错误——两者的量纲、分布和正负方向完全不同（BM25 无上界，余弦距离在 0～2 之间）。

**RRF（Reciprocal Rank Fusion，倒数排名融合）** 的聪明之处在于：**它完全忽略原始分数，只看每篇文档在各自召回队列里的名次（Rank）**。公式非常简洁：

```text
rrf_score(doc) = w_bm25 / (k + rank_bm25) + w_vec / (k + rank_vec)
```

其中平滑常数 `k` 行业惯例取 **`60`**，既防止第 1 名一票碾压其他候选，又能让**同时出现在两路前列的文档**实现断层领先。

![混合检索全流程：双路 CTE 召回、迭代过滤、RRF 融合与 Rerank 精排](./04-hybrid-rrf-pipeline.webp)

### 可直接复制的生产级 RRF 混合检索模板（`pg_textsearch` 版）

下面这条 SQL 封装了**租户权限隔离 + `pg_textsearch` 关键词 Top 50 + `pgvector` 语义 Top 50 + RRF 融合 + 返回可解释命中来源**：

```sql
BEGIN;

SET LOCAL hnsw.iterative_scan = 'relaxed_order';
SET LOCAL hnsw.max_scan_tuples = 20000;
SET LOCAL hnsw.ef_search = 100;

WITH params AS (
    SELECT
        42::bigint                    AS tenant_id,
        'team'::text                  AS visibility,
        '并发死锁 ERR_4092 处理方案'   AS q_text,
        -- 由应用层调用 Embedding 模型生成并作为参数传入
        '[0.012, -0.045, ...]'::halfvec(1536) AS q_vec,
        60                            AS rrf_k,
        50                            AS branch_limit,
        1.0::float8                   AS w_bm25,
        1.0::float8                   AS w_vec
),
-- 1. 关键词路：pg_textsearch BM25（负分升序）
bm25_hits AS (
    SELECT
        c.id,
        ROW_NUMBER() OVER (
            ORDER BY c.content <@> to_bm25query(p.q_text, 'idx_kb_chunks_bm25') ASC, c.id
        ) AS rank
    FROM kb_chunks c
    CROSS JOIN params p
    WHERE c.tenant_id = p.tenant_id
      AND c.visibility = p.visibility
      AND c.content <@> to_bm25query(p.q_text, 'idx_kb_chunks_bm25') < -0.05
    ORDER BY c.content <@> to_bm25query(p.q_text, 'idx_kb_chunks_bm25') ASC, c.id
    LIMIT (SELECT branch_limit FROM params)
),
-- 2. 语义路：pgvector 1.0 halfvec + HNSW 迭代扫描
vec_hits AS (
    SELECT
        c.id,
        ROW_NUMBER() OVER (
            ORDER BY c.embedding <=> p.q_vec ASC, c.id
        ) AS rank
    FROM kb_chunks c
    CROSS JOIN params p
    WHERE c.tenant_id = p.tenant_id
      AND c.visibility = p.visibility
    ORDER BY c.embedding <=> p.q_vec ASC, c.id
    LIMIT (SELECT branch_limit FROM params)
),
-- 3. RRF 倒数排名融合
fused AS (
    SELECT
        COALESCE(b.id, v.id) AS id,
        b.rank AS bm25_rank,
        v.rank AS vec_rank,
        COALESCE(p.w_bm25 / (p.rrf_k + b.rank), 0.0) +
        COALESCE(p.w_vec  / (p.rrf_k + v.rank), 0.0) AS rrf_score
    FROM bm25_hits b
    FULL OUTER JOIN vec_hits v ON b.id = v.id
    CROSS JOIN params p
)
SELECT
    c.id,
    c.doc_id,
    c.title,
    left(c.content, 240) AS snippet,
    f.bm25_rank,
    f.vec_rank,
    round(f.rrf_score::numeric, 6) AS rrf_score
FROM fused f
JOIN kb_chunks c ON c.id = f.id
ORDER BY f.rrf_score DESC
LIMIT 15;

COMMIT;
```

> [!TIP]
> **如果你采用 ParadeDB `pg_search`**，只需要把 `bm25_hits` CTE 换成：
> ```sql
> WHERE c.tenant_id = p.tenant_id
>   AND c.visibility = p.visibility
>   AND c.content ||| p.q_text
> ORDER BY pdb.score(c.id) DESC, c.id
> ```
> 并在 `ROW_NUMBER()` 里同步改成 `DESC` 排序，其余 `vec_hits`、`fused` 逻辑完全不用动！

### 4. 权重微调与 Rerank 精排衔接

- **报错码 / 工单号 / SKU / 合同条款为主**：把 `w_bm25` 调高到 `1.3`～`1.5`，`w_vec` 保持 `1.0`；
- **自然语言问答 / 跨语言概念检索为主**：把 `w_vec` 调高到 `1.2`～`1.5`；
- **追求最高端到端精度**：让上面这条 SQL 返回 **Top 20** 候选切片，再丢给轻量 Cross-Encoder Reranker（如本地部署的 BGE-Reranker 或 Qwen3-Reranker）精排到 **Top 5～8** 喂给大模型。本地私有化推理与显存规划可以参考 [《2026 本地与私有大模型推理引擎选型实战：Ollama、llama.cpp、MLX、vLLM、SGLang 深度拆解》](/posts/llm-inference-engines-2026/)。

---

## 五、生产上线避坑清单与可观测闭环

在真实业务中把混合检索跑稳，下面 5 条检查项往往比调模型本身更关键：

1. **查 `EXPLAIN (ANALYZE, BUFFERS, SETTINGS)` 确认两路真走索引**
   - `pgvector 1.0.0` 新增了 `EXPLAIN (SETTINGS)` 输出 GUC 参数，排查慢查时顺手看一眼 `hnsw.ef_search` 和 `hnsw.iterative_scan` 是否按预期生效。
   - **警惕 `FULL OUTER JOIN` 提前丢掉租户过滤条件**：务必把 `tenant_id`、`visibility` 这类权限谓词同时写进 `bm25_hits` 和 `vec_hits` 两个子分支，既防越权，又让两路索引都能提前剪枝。
2. **定期评估而不是“体感调参”**
   - 准备 50～200 条真实高频查询与标准答案文档 ID，用 **Recall@10** 和 **MRR@10** 对比“纯 BM25 vs 纯向量 vs RRF 混合”。
   - 把 `bm25_hits` 耗时、`vec_hits` 耗时、返回 `bm25_rank` / `vec_rank` 分布打进 OpenTelemetry Span，对接 Langfuse 与 Promptfoo 回归门禁，具体落地方案见 [《2026 AI Agent 可观测性与评估闭环实战：OpenTelemetry GenAI + Langfuse v4 + Promptfoo》](/posts/ai-observability-otel-langfuse-2026/)。
3. **切片策略先于索引调参**
   - 推荐保留“章节标题路径 + 正文切片（400～600 字，重叠 60～80 字）”，否则脱离标题上下文的表格和步骤会让向量与 BM25 双双失明。
4. **控制表膨胀与异步 I/O 参数**
   - 高频增删切片的表在 PostgreSQL 19 下安排低峰期执行 `REPACK (CONCURRENTLY) kb_chunks;` 回收空间（提前确认磁盘有至少约 1× 表体积的临时余量）；
   - Linux 生产机且内核支持时，可在 PostgreSQL 18/19 评估开启 `io_method = 'io_uring'` 进一步提升冷读与 `VACUUM` 吞吐。
5. **用只读角色把混合检索暴露给 AI Agent**
   - 不要把带写权限的数据库账号塞进 Agent；在数据库层建一个 `SELECT` 只读账号并强制启用 Row-Level Security（RLS）隔离租户，再封装成 MCP 工具给编程代理或知识助手调用，安全边界配置参考 [《给 AI 装上“手和眼”：2026 MCP Server 与 Agent Skills 从零配置实战指南》](/posts/mcp-and-skills-guide/)。

> [!IMPORTANT]
> **什么时候还是需要独立搜索集群或专用向量库？**
> - 单表向量规模达**数亿级**且 QPS 要求亚十毫秒级全球多活分片；
> - 有极重度的日志型全文写入（如每秒数十万条日志采集分析，ClickHouse / OpenSearch 仍是更合适的归宿）；
> - 除此之外，**千万级文档切片以内的 RAG、企业内部知识库与 Agent 记忆层，PostgreSQL 19 + pgvector 1.0 + BM25 几乎是 2026 年运维成本最低、一致性最强的答案**。

---

## 六、上线前 5 分钟自检表

| 检查项 | 通过标准 |
| :--- | :--- |
| 版本基线 | PostgreSQL 18/19（首选 19），`pgvector >= 1.0.0`（最低 `>= 0.8.2` 修复 CVE-2026-3172） |
| 协议合规 | 对商用闭源分发有要求时确认采用 `pg_textsearch`（PostgreSQL License），避免误混 AGPL |
| 内存规划 | 优先 `halfvec`；千万级评估 `pgvectorscale` DiskANN；为 HNSW 图预留裸向量 1.3×～1.8× 内存 |
| 过滤正确性 | 权限条件写入双路 CTE；开启 `hnsw.iterative_scan = 'relaxed_order'` 与 `max_scan_tuples` |
| 分数方向 | `pg_textsearch` `<@>` 为**负分升序（`ASC`）**；ParadeDB `pdb.score(id)` 为**正分降序（`DESC`）** |
| 中文分词 | 已通过样本句测试 `zhparser` 或 `pdb.chinese_compatible` 分词结果，保留错误码与英文专有名词 |
| 持续维护 | 建好 `REPACK (CONCURRENTLY)` 巡检、OTel 召回延迟指标与离线 Recall@10 评测集 |

如果你也在纠结“新项目到底要不要单独上向量库”，我的建议很直接：**先在一台 PostgreSQL 上把这套单库混合检索跑起来，等真正的 QPS 或十亿级数据瓶颈把你逼到墙角时再拆分——九成以上的项目，根本走不到需要拆库的那一天。**
