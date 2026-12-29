---
title: 2026 专用向量数据库选型实战：Chroma Cloud 停服之后，Qdrant v1.21、Milvus 3.0、LanceDB 与 Weaviate v1.41 深度对比
published: 2026-12-29T10:00:56+08:00
description: "Chroma Cloud 已于 2026 年 12 月 22 日正式停服，而 Milvus 3.0、Qdrant v1.21、LanceDB（Lance SDK 1.0）与 Weaviate v1.41 正集体迈入“量化压缩 + 原生混合检索 + 湖原生零 ETL”新阶段：用 4 张中文图解拆透四大路线选型、100 万 1536 维内存账本、可直接运行的部署与 Python 模板，以及复盘 CVE-2026-158813 / CVE-2026-25628 后的五条生产安全红线。"
image: "./cover.webp"
tags: ["向量数据库", "Qdrant", "Milvus", "LanceDB", "Weaviate"]
category: 系统架构
draft: false
---

过去三年，“做 RAG 就随便挑个向量数据库”几乎成了默认起手式；而到了 **2026 年 12 月**，专用向量数据库赛道刚刚经历了一轮足够改写架构决策的洗牌：

1. **Chroma Cloud 正式停服（2026 年 12 月 22 日）**：继 2026 年 10 月 23 日 Replit 宣布收购 Chroma 并将重心转向 Agent 记忆与上下文层后，官方托管服务 Chroma Cloud 走完了仅 60 天的退出窗口——**12 月 7 日禁用写入，12 月 22 日彻底关闭读取**。不过开源社区版 **ChromaDB（`v1.5.x`，Apache 2.0）** 仍持续维护，自建部署不受影响，只是给所有强依赖闭源/单一托管 SaaS 的团队敲响了“可迁出性”警钟；
2. **头部引擎全面跨过“纯 ANN”时代**：**Qdrant `v1.21.0`**（2026 年 12 月 21 日发布）把 **PiPNN** 并行建图设为大段默认算法（HNSW 建图提速 5–8 倍），配齐 `turbo8` / `turbo16` 原生量化、BM25 `TextQuery` 与 `with_prefetch_scores` 逐路得分调试；**Milvus `v3.0.8`**（2026 年 12 月 16 日发布）以 **Vector Lakebase** 之姿打通外部数据湖表格式（Lance / Parquet / Iceberg / Vortex），实现零 ETL 原位建索引；**Weaviate `v1.41.x`**（2026 年 11 月 23 日起）把 4-bit RQ 量化推进至 GA，并补上 HFresh 磁盘索引（支持 MUVERA 多向量）与决策模型重排；
3. **多模态数据湖与嵌入式路线成熟**：**Lance 格式与 core SDK 迈入 `1.0.0`**（Python / Node 包 `lancedb 0.42.1`），把 RaBitQ（`IVF_RQ`）高压缩量化、Tantivy BM25 混合检索和零拷贝数据分支装进一个无需独立守护进程的 Rust 内核里。

在动手引入任何新组件前，建议结合站内这几篇上下游专题一起看：

- **如果数据量仍在 500 万以下且已用 PostgreSQL**：先评估是否真需要独立向量库，见 [2026 一库搞定 AI 混合检索实战：PostgreSQL 19 + pgvector 1.0 + BM25（pg_textsearch / ParadeDB）与 RRF 融合](/posts/postgres-hybrid-search-rag-2026/)；
- **上游文档解析与切片质量（决定 RAG 召回上限）**：见 [2026 开源文档解析与 PDF 转 Markdown 实战：PaddleOCR-VL-1.8、MinerU 4、Docling 2.159 与 Marker v2](/posts/doc-parsing-docling-mineru-paddleocr-2026/)；
- **替代 Milvus 默认内置的已归档 MinIO 镜像**：见 [2026 自建 S3 对象存储迁移实战：MinIO 归档之后，RustFS 1.1、SeaweedFS 4.59 与 Garage v2.6 深度选型](/posts/self-hosted-s3-minio-rustfs-seaweedfs-garage-2026/)；
- **基于向量存储构建 Agent 长期记忆层**：见 [2026 AI Agent 长期记忆架构实战：Mem0 v2.2、Letta V1、Graphiti 1.0 与 Cognee v1.6 深度选型](/posts/agent-memory-mem0-letta-graphiti-cognee-2026/)；
- **与 Lance / Parquet 湖仓协同分析**：见 [2026 现代开源数据栈实战：DuckDB 2.0 LTS、DuckLake 1.1 与 Polars 2.2 全链路指南](/posts/duckdb-2-ducklake-polars-2026/)。

> [!TIP]
> **赶时间的一句话选型结论**：
> - **存量 PG 业务、向量规模 < 500 万**：继续用 **PostgreSQL + `pgvector`**，先别背多一套分布式运维债；
> - **通用在线 RAG、多租户 SaaS、追求极致 QPS 与 Rust 轻量部署**：首选 **Qdrant `v1.21.0`**（Apache 2.0）；
> - **十亿级规模、多模态文档、既有 Iceberg / Parquet / Lance 湖仓拒绝双写 ETL**：首选 **Milvus `v3.0.8`**（Apache 2.0，务必升级修复 `CVE-2026-158813`）；
> - **单机工具、AI 训练/评测流水线、零运维嵌入式多模态库**：首选 **LanceDB `0.42.1`**（Apache 2.0，底层 Lance 格式可与 DuckDB/PyTorch 零拷贝共享）；
> - **需要原生混合语义模块、HFresh 磁盘索引或决策模型重排**：评估 **Weaviate `v1.41.x`**（**但务必先核查 `wl/` 目录商业授权边界**）；
> - **纯本地原型与框架胶水（LangChain / LlamaIndex）**：可继续用开源 **ChromaDB `v1.5.x`**（Apache 2.0），但不要再把生产 SLA 押注在已停服的 Chroma Cloud。

---

## 一、2026 专用向量数据库全景：Chroma Cloud 退场后的四条活跃路线

专用向量数据库早已不再只是“帮我算 Cosine 相似度”，而是演化出了四条边界分明的技术路线。先用一张全景图看清 2026 年 12 月的真实生态格局：

![2026 专用向量数据库生态全景与四条架构路线](./01-vector-db-landscape-2026.webp)

下面把五大代表项目在 **2026 年 12 月**的真实版本、开源许可、核心架构与典型边界拉齐对比：

| 对比维度 | Qdrant `v1.21.0` | Milvus `v3.0.8` | LanceDB `0.42.1` | Weaviate `v1.41.x` | ChromaDB `v1.5.x`（仅自建） |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **最近里程碑** | 2026-12-21 发布 `v1.21.0` | 2026-12-16 发布 `v3.0.8` | Lance core SDK `1.0.0`；Python/JS `0.42.1` | 2026-11-23 发布 `v1.41.x` | 2026-12-22 **Chroma Cloud 停服**；开源版持续维护 |
| **实现语言** | **Rust** | Go（协调层）+ C++（执行核） | **Rust**（Python/TS/Java 绑定） | **Go** | Python + Rust 核心 |
| **开源协议** | **Apache 2.0** | **Apache 2.0** | **Apache 2.0** | **BSD-3-Clause**（`wl/` 为商业许可） | **Apache 2.0** |
| **部署形态** | 单二进制 / 容器 / 分布式集群 | Standalone（内置 Woodpecker WAL）/ K8s 分布式 | **嵌入式进程内库**（直挂本地盘或 S3） | 单机容器 / 分布式集群 | 内存 / 本地 SQLite 目录 / Client-Server |
| **核心索引创新** | **PiPNN 并行建图** + `turbo8/16` + BQ | **Storage V3 湖原生外表** + DiskANN + HNSW | **RaBitQ（`IVF_RQ`）** + Lance 列式随机读 | **HFresh 磁盘索引**（MUVERA）+ 4-bit RQ | HNSW + 稀疏/全文检索 |
| **混合检索能力** | 原生 `TextQuery` BM25 + Sparse + RRF/DBSF | 密集 + 稀疏 + BM25 + 服务端排序/聚合 | **Tantivy BM25 FTS** + `RRFReranker` | BM25 + 向量 + 决策模型 Rerank | 密集 + 稀疏（BM25/SPLADE）+ 正则过滤 |
| **多向量 / 复杂结构** | Named Vectors / Multivector | **`StructArray` 原生父子嵌套**（ColBERT / ColPali） | 原生 Arrow 列式 / 多模态二进制列 | Named Vectors / MUVERA 降维多向量 | 单集合基础字段 |
| **核心适用场景** | 在线低延迟 RAG、多租户 SaaS | 十亿级向量、数仓/数据湖零 ETL 检索 | 单机/无服务 AI 应用、训练评测数据闭环 | 强语义混合搜索、企业 RBAC 团队平台 | 本地快速原型、轻量教学与开源框架集成 |

> [!IMPORTANT]
> **Weaviate `v1.41` 的“双层许可证”务必提前看清**：
> 很多选型表只写 Weaviate 是 `BSD-3-Clause`，但从代码仓库结构来看，**核心引擎（`wl/` 目录之外）才是 BSD-3-Clause**；涉及多租户集群 **Namespaces**（`namespace:collection` 隔离）、API Key 过期策略等企业级能力均位于 **`wl/` 目录**，需要商业 **Weaviate License Key**。如果你的团队要求 100% 纯开源零商业条款约束，请优先选 Apache 2.0 阵营（Qdrant / Milvus / LanceDB）。

---

## 二、内存账本与索引选型：100 万 × 1536 维到底怎么省 80%+ 内存？

向量数据库线上账单爆炸，九成原因不是 QPS 太高，而是把原始 `FP32` 浮点向量全量塞进内存图索引里。先算一笔透明的硬账（按 **100 万条 × 1536 维** 计算，不含额外 Payload 元数据与图邻接表开销）：

![100 万条 1536 维向量量化压缩内存账本与索引选型](./02-quantization-memory-and-indexing.webp)

- **FP32（4 字节/维）**：`1536 × 4 = 6,144 B/条` → 仅原始向量约 **5.72 GiB**；加上 HNSW 图边结构通常膨胀到 **7–8 GiB**。千万级就是 70–80 GiB 起步；
- **FP16 / BF16（2 字节/维）**：`3,072 B/条` → 约 **2.86 GiB**（省 50%），几乎无精度损失；
- **SQ8 / `turbo8`（1 字节/维）**：`1,536 B/条` → 约 **1.43 GiB**（省 75%）。Qdrant 基于旋转量化（TurboQuant）的 `turbo8` 存储原生压缩，能比简单截断 `uint8` 更好地保留高维几何距离；
- **4-bit 量化（RQ `bits=4`）**：`768 B/条` → 约 **0.72 GiB**（省 87.5%）。Weaviate `v1.40+` GA 的 4-bit Rotational Quantization 搭配 `centering=True` 均值中心化与 `rescore_limit` 精排，能把召回率拉回生产可用水位；
- **1-bit 二值量化 / RaBitQ（`num_bits=1`）**：`192 B/条` → 约 **0.18 GiB**（省 96.9%！）。把原始向量下沉到 NVMe 或 S3 对象存储，仅把量化码放进内存做粗排，再按 Top-K 候选集做精准重排（Rescore）。

除了“省内存”，2026 年的索引突破还发生在**建图速度**与**磁盘卸载**两个方向：

1. **Qdrant `v1.21.0` 的 PiPNN（Pick-in-Partitions Nearest Neighbors）**：传统 HNSW 逐点增量插入会在多核 CPU 上产生严重的随机访存瓶颈。PiPNN 通过重叠分区并行构建近邻图，对 ≥ 30,000 点的大段（Segment）已**默认开启**，官方实测建图提速 **5–8 倍**（搭配 GPU 镜像 `v1.21.0-gpu-amd` 更快），并用更直观的 `indexing_effort`（`low` / `medium` / `high` / `xhigh`）替代繁琐的 `ef_construct` 手工盲调；
2. **LanceDB 的 `IVF_RQ`（RaBitQ）与 Weaviate 的 HFresh**：二者都围绕“**低内存常驻 + 高吞吐磁盘/对象存储回读**”设计。当你面对亿级图文多模态库，却不想花大价钱采购 TB 级内存节点时，磁盘/湖原生路线往往比堆满 HNSW 内存更划算。

---

## 三、架构深潜：混合检索调试闭环 vs 湖原生零 ETL

2026 年的线上检索系统，很少再靠单一“向量相似度”裸奔——而是走向**多路混合检索**与**湖原生零 ETL 架构**两条主线：

![多路混合检索可解释调试链路与 Milvus 3.0 湖原生零 ETL 架构](./03-hybrid-search-and-lake-native-arch.webp)

### 1. 实战一：Qdrant `v1.21.0` 安全部署与多路混合检索调试

先用最小化的 `docker-compose.yml` 拉起 Qdrant `v1.21.0`（**注意默认仅绑定 `127.0.0.1`**，避免管理端口裸露公网，并显式注入强 API Key）：

```yaml
# docker-compose.qdrant.yml
services:
  qdrant:
    image: ghcr.io/qdrant/qdrant:v1.21.0
    container_name: qdrant
    restart: unless-stopped
    ports:
      - "127.0.0.1:6333:6333"   # REST API & Dashboard（外层由反向代理 + TLS 接管）
      - "127.0.0.1:6334:6334"   # gRPC API
    environment:
      # 自动映射为 service.api_key；生产环境请通过密钥管理平台注入
      QDRANT__SERVICE__API_KEY: "${QDRANT_API_KEY}"
      # 集群模式下 v1.20+ 默认强制内部 gRPC 鉴权（只接受读写 Key，拒绝只读 Key / JWT）
    volumes:
      - qdrant_storage:/qdrant/storage

volumes:
  qdrant_storage:
```

> [!WARNING]
> **两个极易踩坑的 `v1.21` / `v1.22` 升级细节**：
> 1. **`qdrant-client` 1.21.0+ 已放弃支持 Python 3.10**，部署脚本需使用 **Python 3.11+**；
> 2. Qdrant `v1.21.0` 发布说明已预告：从 **`v1.22.0`** 起官方容器镜像将全面切换为 **distroless**（不含 `sh`/`bash`），提前把健康检查改为 HTTP `/healthz` 探针，别再依赖 `docker exec qdrant sh`。另外内部 TLS 栈 `rustls` 已从 `ring` 切至 **`aws-lc-rs`**，为后量子密钥交换铺路。

下面这份 Python 脚本一次性演示 Qdrant `v1.21` 三大杀手级能力：**`turbo8` 量化存储**、**PiPNN + `indexing_effort` 建图**，以及用 **`with_prefetch_scores=True`** 拆解多路混合检索融合前的每一路得分（配合加权 `DbsfQuery` 与强制租户过滤）：

```python
# Requires: Python >= 3.11, pip install "qdrant-client>=1.21.0"
import os
from qdrant_client import QdrantClient, models

client = QdrantClient(
    url="http://127.0.0.1:6333",
    api_key=os.environ["QDRANT_API_KEY"],
)

collection = "kb_docs_v21"

# 1. 创建集合：使用 turbo8 原生 8-bit 量化向量（1/4 内存）+ PiPNN 并行建图
if not client.collection_exists(collection):
    client.create_collection(
        collection_name=collection,
        vectors_config={
            "dense": models.VectorParams(
                size=1536,
                distance=models.Distance.COSINE,
                datatype=models.Datatype.TURBO8,
            )
        },
        optimizers_config=models.OptimizersConfigDiff(
            indexing_threshold=30000,
        ),
        hnsw_config=models.HnswConfigDiff(
            indexing_algorithm="auto",   # >= 30,000 点默认启用 PiPNN
            indexing_effort="high",      # 可选：low / medium / high / xhigh
        ),
        # 生产多租户必开：强制查询必须携带租户过滤条件，防止误查全表
        strict_mode_config=models.StrictModeConfig(
            enabled=True,
        ),
    )
    # 为正文创建原生全文索引（配合 v1.20+ TextQuery BM25）
    client.create_payload_index(
        collection_name=collection,
        field_name="content",
        field_schema=models.TextIndexParams(
            type="text",
            tokenizer=models.TokenizerType.MULTILINGUAL,
            lowercase=True,
        ),
    )
    client.create_payload_index(
        collection_name=collection,
        field_name="tenant_id",
        field_schema=models.KeywordIndexParams(type="keyword", is_tenant=True),
    )

# 2. 多路混合查询 + 加权 DBSF 融合 + 逐路得分回传（方便调权与排查 Bad Case）
tenant_filter = models.Filter(
    must=[models.FieldCondition(key="tenant_id", match=models.MatchValue(value="org_demo"))]
)
dense_vec = [0.01] * 1536  # 替换为真实 Embedding 向量

res = client.query_points(
    collection_name=collection,
    query_filter=tenant_filter,
    prefetch=[
        models.Prefetch(query=dense_vec, using="dense", limit=40),
        models.Prefetch(
            query=models.Document(text="湖原生零 ETL 架构", model=""),
            using="content",
            limit=40,
        ),
    ],
    query=models.DbsfQuery(dbsf=models.Dbsf(weights=[1.5, 1.0])),
    with_prefetch_scores=True,   # 调试神器：保留每条 prefetch 支路原始得分
    limit=10,
)

for pt in res.points:
    print(f"id={pt.id} final={pt.score:.4f} prefetch={pt.prefetch}")
```

*(提示：实际生产使用 `TextQuery` /  payload 全文 BM25 时请核对当前服务端与 `qdrant-client` 对应的 `models.TextQuery` 或 `models.MatchText` 封装签名；中文场景建议预处理分词或在 `MULTILINGUAL` 分词器上实测召回。)*

### 2. 实战二：Milvus `v3.0.8` 部署与湖原生 External Collection

Milvus `v3.0` 最具颠覆性的变化，是把 **Standalone 的消息队列/WAL 内嵌为轻量 Woodpecker**，不再要求本地测试额外拉起 Pulsar/Kafka，同时引入 **Storage V3 湖原生外部集合（External Collections）**——直接把对象存储里的只读 `lance-table`、`parquet`、`iceberg-table` 或 `vortex` 映射成可查集合，**零拷贝、免双写同步**：

```bash
# 下载 v3.0.8 官方 Standalone Compose 模板（请先检查并替换内置存储与默认密码）
curl -sfL https://github.com/milvus-io/milvus/releases/download/v3.0.8/milvus-standalone-docker-compose.yml \
  -o docker-compose.milvus.yml

# ⚠️ 重要检查：官方默认模板仍自带 milvus-minio 镜像（MinIO 社区版已于 2026-02-13 归档只读）
# 生产环境请将 etcd/对象存储端点改接自建 RustFS / SeaweedFS 或云端托管 S3，并仅绑定 127.0.0.1:19530
docker compose -f docker-compose.milvus.yml up -d
```

通过 `pymilvus` 创建映射到外部 Lance 数据集的零 ETL 集合：

```python
import json
import os
from pymilvus import DataType, MilvusClient

client = MilvusClient(
    uri="http://127.0.0.1:19530",
    token=os.environ["MILVUS_TOKEN"],  # 生产务必禁用默认 root:Milvus
)

# 指向只读数据湖目录（支持: lance-table / parquet / iceberg-table / vortex）
external_spec = json.dumps({
    "format": "lance-table",
    "extfs": {
        "endpoint_url": os.environ["S3_ENDPOINT"],
        "access_key_id": os.environ["S3_ACCESS_KEY"],
        "access_key_value": os.environ["S3_SECRET_KEY"],
        "region": os.environ.get("S3_REGION", "us-east-1"),
        "use_virtual_host": "false",
    },
})

schema = client.create_schema(
    auto_id=False,
    enable_dynamic_field=True,
    external_source="s3://my-lake-bucket/datasets/docs.lance/",
    external_spec=external_spec,
)
schema.add_field("id", DataType.INT64, is_primary=True, external_field="record_id")
schema.add_field("vector", DataType.FLOAT_VECTOR, dim=1536, external_field="embedding")
schema.add_field("title", DataType.VARCHAR, max_length=512, external_field="document_title")

client.create_collection(collection_name="lake_docs_v3", schema=schema)

# Milvus 仅在自身索引层构建 ANN 索引，不改动源数据湖文件
index_params = client.prepare_index_params()
index_params.add_index(field_name="vector", index_type="AUTOINDEX", metric_type="COSINE")
client.create_index(collection_name="lake_docs_v3", index_params=index_params)
client.load_collection(collection_name="lake_docs_v3")
```

如果你需要给长文档/视频关键帧建模（如 ColBERT / ColPali“一个父实体带多条子向量”），Milvus 3.0 原生的 **`StructArray`** 可以直接在一条记录内部封装带标量属性的向量数组，并支持元素级局部更新，无需再手动维护脆弱的“父表 + 切片表”联查。

### 3. 实战三：LanceDB `0.42.1`（零守护进程 + RaBitQ + Tantivy BM25 混合检索）

对于不想多养一套集群的 AI 工具、桌面应用、离线知识库或批量评测脚本，**LanceDB** 是 2026 年最顺手的“嵌入式向量库 + 多模态湖仓”——装个 pip 包就能直连本地目录或 `s3://`：

```python
# pip install "lancedb==0.42.1"
import lancedb
from lancedb.index import FTS, IvfRq
from lancedb.rerankers import RRFReranker

db = lancedb.connect("./local_lancedb")

data = [
    {"id": 1, "text": "Qdrant PiPNN accelerates HNSW graph builds by 5x to 8x", "vector": [0.1] * 128},
    {"id": 2, "text": "Milvus 3.0 external collections query Lance and Parquet directly", "vector": [0.2] * 128},
    {"id": 3, "text": "Weaviate 4-bit rotational quantization cuts memory footprint", "vector": [0.9] * 128},
]

table = db.create_table("articles", data=data, mode="overwrite")

# 1. 创建 Tantivy BM25 全文索引
table.create_index("text", config=FTS())

# 2. 创建 RaBitQ 量化向量索引（num_bits 可在 1..8 间按压缩率/召回权衡）
table.create_index(
    "vector",
    config=IvfRq(distance_type="cosine", num_bits=2),
    replace=True,
)

# 3. 混合检索（RRF 自动融合 BM25 与向量两路排名）
rows = (
    table.search(query_type="hybrid", vector_column_name="vector", fts_columns="text")
    .vector([0.1] * 128)
    .text("PiPNN HNSW")
    .rerank(RRFReranker())
    .limit(5)
    .to_arrow()
)
print(rows.to_pydict())
```

> [!TIP]
> **Weaviate `v1.41.x` 的 4-bit RQ 量化速览**：若你倾向使用 Weaviate `weaviate-client` v4，只需在 HNSW 上挂入 `Configure.VectorIndex.Quantizer.rq(bits=4, centering=True, rescore_limit=350)` 即可开启已 GA 的 4-bit 旋转量化（注意 **4-bit RQ 仅支持 HNSW**，且量化位宽在集合创建后不可更改，务必在灌库前确认参数）。

---

## 四、选型决策路径与生产上线五条安全红线

最后，把选型决策树与 2026 年真实踩坑后的五条安全底线浓缩在一张速查图里，上线前逐项打勾：

![专用向量数据库选型决策矩阵与生产安全五条红线](./04-decision-tree-and-security-redlines.webp)

1. **红线 1：严禁无鉴权暴露公网与内部通信端口**
   向量数据库默认绑定本地回环（`127.0.0.1`），公网入口必须经由反向代理 + TLS + 强 API Key / RBAC 接管。升级到 **Qdrant `v1.20+`** 后，若配置了 API Key，节点间内部 gRPC 默认也会强制校验读写 Key（拒绝只读 Key 与 JWT），建议将内部通信隔离至独立内网接口。
2. **红线 2：第一时间修补已知高危 CVE**
   - **Milvus**：务必运行在 **`v3.0.3` 及以上**（推荐 `v3.0.8`），以彻底修复 **`CVE-2026-158813`**（`v3.0.0`–`v3.0.2` 中 `HandleAlterConfig()` 缺少鉴权，攻击者可在未授权情况下篡改 etcd 配置）；
   - **Qdrant**：严禁停留在 `v1.9.3`–`v1.15.x` 区间，避免命中 **`CVE-2026-25628`**（通过 `/logger` 端点 `on_disk.log_file` 实现的任意文件写/追加漏洞），直接升级至 `v1.21.0` 并严格校验外部上传的快照与 `NaN` / `Inf` 脏向量。
3. **红线 3：多租户查询必须在服务端强制隔离**
   千万别只靠“应用层记得拼 `WHERE tenant_id = ?`”。在 Qdrant 中建议启用严格模式与租户键（如 `is_tenant=True` 与 `require_tenant_filter`），在 Milvus 中善用行级安全/分区键，在 Weaviate 中按业务需要评估多租户或隔离集群，从引擎层杜绝跨租户知识库越权泄漏。
4. **红线 4：清查并替换已归档的下游存储依赖**
   `minio/minio` 开源社区版已于 2026 年 2 月 13 日归档只读且高危漏洞不再修复，但许多部署模板（含 Milvus Standalone 默认 Compose）仍习惯性引用旧版 MinIO 镜像。新集群请直接对接 **RustFS / SeaweedFS / 云端托管 S3**，并配合非 root / distroless 运行策略收紧容器逃逸面。
5. **红线 5：提前锁定许可证边界与数据可迁出性**
   上线前核清每一项所需功能的开源条款（例如 Weaviate `wl/` 商业授权边界）。同时汲取 **Chroma Cloud 仅给 60 天窗口即停服**的现实教训：尽量保留**开放格式源数据**（如 Parquet / Lance + 原始文档切片清单），把向量库视为“可随时全量重建的检索索引”，定期演练冷备恢复与跨引擎导出——这才是 2026 年最稳健的长期主义架构。
