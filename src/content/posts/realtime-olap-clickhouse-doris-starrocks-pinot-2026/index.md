---
title: 2026 实时 OLAP 与湖仓分析引擎选型实战：ClickHouse 26.12、Apache Doris 4.2、StarRocks 4.2 与 Apache Pinot 1.6 深度对比
published: 2026-12-29T11:02:44+08:00
description: "基于 2026 年 12 月最新稳定版本（ClickHouse 26.12 / 26.8 LTS、Apache Doris 4.2.0、StarRocks 4.2.1 与 Apache Pinot 1.6.1）的实时 OLAP 与湖仓分析引擎实战指南：用 4 张中文图解拆透 Shared-Nothing 与存算分离 Shared-Data 架构差异、Iceberg/Paimon/Lance 湖仓读写边界、可运行的部署与 SQL 模板，以及复盘 CVE-2026-116366 与 CVE-2026-138352 后的五条生产安全红线。"
image: "./cover.webp"
tags: ["实时OLAP", "ClickHouse", "ApacheDoris", "StarRocks", "湖仓一体"]
category: 系统架构
draft: false
---

如果说前两年的分析型数据库还在争“谁在 ClickBench 扁平大宽表上跑得更快”，那么到了 **2026 年 12 月**，实时 OLAP 赛道已经集体跨入了一个全新阶段——**“存算分离默认化 + 开放湖表原位读写（Iceberg / Paimon / Lance） + 向量/全文多模态融合”**：

1. **ClickHouse `26.12`（2026 年 12 月 17 日发布）**：年底大版本将 **自适应编解码器选择（Adaptive Codec Selection）** 转为默认开启（按列自动挑选 `T64`、`ALP`、`LZ4`、`ZSTD`），`LIMIT BY` 支持溢写磁盘，**Iceberg REST / Unity / AWS Glue Catalog 正式 GA** 并支持 Iceberg v3 `UPDATE` / `DELETE`，同时一口气清理 29 个未使用的第三方库精简二进制体积。生产求稳线则有 **`26.8 LTS`** 镇场。
2. **Apache Doris `4.2.0`（2026 年 12 月 14 日发布）**：官方 Docker 镜像明确提供 `ubuntu26.04` 与 `ubi9` 双底座，把 **Lance 多模态湖仓只读接入**推进到可用阶段（支持 Lance Catalog、`s3()` / `local()` TVF、`vector_search()` 与 `full_text_search()`），并持续强化存算分离与内存溢写防 OOM 能力。
3. **StarRocks `4.2.0 / 4.2.1`（2026 年 11 月 27 日 / 12 月 16 日发布）**：在 Shared-Data（存算分离）集群中**默认启用 Range 分布**并支持**多计算节点并发写同一 Tablet**；对外部开放湖表补齐 **Iceberg v2 `UPDATE` / `MERGE INTO`（Merge-On-Read）** 与 **C++ 原生 Paimon Reader**（`4.2.1` 起补齐 Paimon `INSERT` / `CTAS` 写入与 DDL）。
4. **Apache Pinot `1.6.1`（2026 年 12 月 16 日发布）**：在新增 SQL DDL 与 `GROUPING SETS` / `ROLLUP` / `CUBE` 的同时，紧急修补了影响 `1.2.0`–`1.6.0` 的 **CVSS 9.8 高危 RCE 漏洞 `CVE-2026-138352`**，服务端运行时迈向 Java 25。

在决定自建集群前，建议结合站内这几篇上下游基础设施文章一起看：

- **如果数据量仍在单机 GB–TB 级、追求零运维嵌入分析**：先看 [2026 现代开源数据栈实战：DuckDB 2.0 LTS、DuckLake 1.1 与 Polars 2.2 全链路指南](/posts/duckdb-2-ducklake-polars-2026/)；
- **上游实时事件与 CDC 流式接入层**：见 [2026 现代消息队列与事件流架构实战：Kafka 4.4、Redpanda v26.3、AutoMQ、NATS v2.15 与 Apache Iggy 深度选型](/posts/event-streaming-kafka-redpanda-automq-nats-iggy-2026/)；
- **存算分离集群的底层自建 S3 对象存储（替代已归档 MinIO）**：见 [2026 自建 S3 对象存储迁移实战：MinIO 归档之后，RustFS 1.1、SeaweedFS 4.59 与 Garage v2.6 深度选型](/posts/self-hosted-s3-minio-rustfs-seaweedfs-garage-2026/)；
- **如果核心目标是高并发语义召回与独立 ANN 索引服务**：对比阅读 [2026 专用向量数据库选型实战：Chroma Cloud 停服之后，Qdrant v1.21、Milvus 3.0、LanceDB 与 Weaviate v1.41 深度对比](/posts/vector-databases-qdrant-milvus-lancedb-weaviate-chroma-2026/)。

> [!TIP]
> **赶时间的一句话选型结论**：
> - **日志、可观测性指标、行为埋点等 Append-Only 扁平大宽表**：首选 **ClickHouse `26.8 LTS`**（求稳生产）或 **`26.12`**（需要 Iceberg v3 写与自适应压缩）；
> - **统一实时数仓、高频主键更新（Upsert）、MySQL 协议直连 BI + 想原位检索 Lance 多模态数据集**：首选 **Apache Doris `4.2.0`**；
> - **多表星型/雪花模型复杂 Join、高并发面向用户报表 + 希望直接用 SQL 对 Iceberg v2 执行 `MERGE INTO` / `UPDATE`**：首选 **StarRocks `4.2.1`**；
> - **超低延迟、超高 QPS 的面向终端用户（User-Facing）实时多维聚合（尤其已有 Kafka + Java 基础设施）**：评估 **Apache Pinot `1.6.1`**（**严禁停留在 `1.6.0` 及以下**）。

---

## 一、2026 实时 OLAP 全景与四大引擎核心定位

与单机嵌入式的 DuckDB 不同，这一层解决的是**“持续流式写入 + 多人高并发查询 + TB/PB 级存算分离与湖表直连”**的团队级分析问题。先用一张全景图看清 2026 年 12 月五大引擎的分层边界：

![2026 实时 OLAP 与湖仓分析引擎生态全景](./01-realtime-olap-landscape-2026.webp)

下面把四款分布式/集群型主力引擎在 **2026 年 12 月**的真实版本、开源许可、运行时与湖仓能力拉齐对比：

| 对比维度 | ClickHouse `26.12` / `26.8 LTS` | Apache Doris `4.2.0` | StarRocks `4.2.1` | Apache Pinot `1.6.1` |
| :--- | :--- | :--- | :--- | :--- |
| **最近稳定版与日期** | `26.12`（2026-12-17）<br>`26.8 LTS`（生产长支） | `4.2.0`（2026-12-14） | `4.2.1`（2026-12-16）<br>（`4.2.0`：2026-11-27） | `1.6.1`（2026-12-16） |
| **开源协议** | **Apache 2.0** | **Apache 2.0** | **Apache 2.0** | **Apache 2.0** |
| **核心语言与运行时** | C++ 单二进制（无 JVM） | Java（FE）+ C++（BE） | Java（FE）+ C++（BE/CN）<br>**推荐 JDK 21 + glibc 2.34+** | Java（全链路）<br>**服务端需 Java 25+** |
| **通信协议** | HTTP（`8123`）/ 原生 TCP（`9000`） | **兼容 MySQL 协议**（`9030`） | **兼容 MySQL 协议**（`9030`） | REST / SQL HTTP（`8000` / `8099`） |
| **架构模式** | Shared-Nothing 为主<br>+ S3 / Object Storage 分层 | 存算一体 **与** 存算分离（含 `ms` 元数据服务） | Shared-Nothing **与** Shared-Data（默认 Range 分布） | Controller / Broker / Server / Minion 分离 |
| **高频主键 Upsert** | 弱（异步 `MergeTree` / `FINAL` 读惩罚） | **强**（Unique Key / MoW） | **强**（Primary Key + 云原生持久索引） | 支持 Partial/Full Upsert（实时表） |
| **多表复杂 Join** | 中（强项在大宽表 OBT） | **强**（MPP + CBO + Spill） | **极强**（Cascades CBO + Runtime Filter） | 弱–中（偏单表预聚合/星型广播） |
| **开放湖仓格式** | Iceberg REST/Unity/Glue GA<br>**Iceberg v3 `UPDATE`/`DELETE`** | Iceberg v3、Paimon 写/BLOB 读<br>**Lance 只读 Catalog + 向量/全文** | **Iceberg v2 `UPDATE`/`MERGE INTO`**<br>**原生 C++ Paimon 读 + `4.2.1` 写** | 离线/实时分段存储，偏流式 serving |
| **2026 必查安全补丁** | **`CVE-2026-116366`**（CVSS 9.5）<br>修补：`26.8.36.3-lts` / `26.10.3.7+` | **`CVE-2026-31377`**（CVSS 7.5）等<br>修补：`4.0.8` / `4.1.4` / `4.2.0+` | **`CVE-2026-80346`** 等（`<= 4.0.13`）<br>建议直上 `4.2.1` | **`CVE-2026-138352`**（CVSS 9.8）<br>修补：**`1.6.1+`** |

> [!NOTE]
> **怎么理解“单机层 DuckDB 2.0”与这四款集群引擎的协同？**
> 绝大多数中小团队并不需要一上来就部署 3 FE + 3 BE 的存算分离集群。如果日增量在几 GB 到几十 GB、并发查询低于几十 QPS，**DuckDB 2.0 + Parquet/DuckLake** 放在一台 16 核机器上往往更便宜也更好维护；只有当遇到**“每秒数万行持续流式写入 + 多租户低延迟并发 + 集中权限治理”**时，才应该把任务交给 ClickHouse / Doris / StarRocks / Pinot。

---

## 二、架构拆解：单二进制 Shared-Nothing vs 存算分离 Shared-Data

选型踩坑最深的地方，往往不是 SQL 语法，而是**扩容模型与对象存储依赖**。下图对比了 2026 年最主流的两种生产拓扑：

![Shared-Nothing 与存算分离 Shared-Data 架构对比](./02-storage-compute-architecture.webp)

### 1. Shared-Nothing（代表：ClickHouse 传统部署 / 存算一体 Doris）
- **数据与算力紧耦合**：每台节点同时持有本地 NVMe 数据分片（Shard）并负责扫描计算；
- **优势**：极致本地 IO 吞吐与压缩比（ClickHouse `26.12` 默认开启自适应编解码后，整数、浮点、高熵哈希列无需人工反复试错 `CODEC`）；没有额外 Meta Service 组件，单机起步极快；
- **代价**：扩缩容往往伴随分片重平衡，写多读少或突发大查询时无法独立只扩计算节点。

### 2. Shared-Data / 存算分离（代表：Doris `4.2` 解耦模式 / StarRocks `4.2` Shared-Data）
- **存储下沉到 S3 兼容对象存储**：实际数据块以不可变列存文件落在云端 S3、**RustFS** 或 **SeaweedFS** 中，计算节点（BE / CN）仅挂载本地 NVMe 作为热数据缓存；
- **独立元数据协调层**：Doris 引入独立的 `ms`（Meta Service）进程，StarRocks 4.2 则在 Shared-Data 集群下默认将新建无分布声明的表切换为 **Range 分布（`enable_range_distribution = true`）**——系统按排序键范围自动分裂/合并 Tablet，告别早期“手拍哈希分桶数拍错就只能删表重建”的噩梦；
- **2026 年的质变点**：StarRocks `4.2` 允许**多个 CN 节点并发写入同一个 Tablet**，大幅消除大批量回填（Backfill）与单分区导入瓶颈；而 Doris `4.2` 的 **Lance Catalog** 直接把原本存在对象存储上的多模态视频帧、文档切片与 Embedding 暴露成可 SQL 联邦查询的只读表，省掉一遍搬运 ETL。

---

## 三、选型决策矩阵与三大典型场景实战

为了避免“看跑分选型，上线全翻车”，先对照工作负载形状做一次诚实归类：

![实时 OLAP 四大工作负载选型决策矩阵](./03-workload-decision-matrix.webp)

下面给出三个**可直接复制验证**的 2026 年 12 月最新部署与 SQL 实战模板。

### 实战一：ClickHouse `26.12` 安全单机启动 + 核验自适应编解码

生产环境切记把 HTTP (`8123`) 与原生 TCP (`9000`) 绑定在回环地址或内网网卡，且**不要保留空密码的 `default` 用户**：

```yaml
# docker-compose.clickhouse.yml
services:
  clickhouse:
    image: clickhouse/clickhouse-server:26.12
    container_name: ch-26-12
    restart: unless-stopped
    ports:
      - "127.0.0.1:8123:8123"   # HTTP 接口（外层由反代/内网隔离）
      - "127.0.0.1:9000:9000"   # Native TCP 接口
    environment:
      CLICKHOUSE_DB: analytics
      CLICKHOUSE_USER: app_admin
      CLICKHOUSE_PASSWORD: "${CH_ADMIN_PASSWORD}"
      CLICKHOUSE_DEFAULT_ACCESS_MANAGEMENT: "1"
    ulimits:
      nofile:
        soft: 262144
        hard: 262144
    volumes:
      - ch_data:/var/lib/clickhouse

volumes:
  ch_data:
```

启动后连入 `clickhouse-client`，无需手写繁琐的 `CODEC(...)`，直接建表灌入测试数据并用 `mergeTreeCodecBlockCounts` 检查 `26.12` 自动选中的最优编解码组合：

```sql
CREATE TABLE analytics.events (
    ts        DateTime64(3),
    tenant_id UInt32,
    latency   Float64,
    trace_id  String
)
ENGINE = MergeTree
ORDER BY (tenant_id, ts);

-- 模拟 50 万行混合分布数据并触发 merge
INSERT INTO analytics.events
SELECT
    now64(3) - toIntervalSecond(number % 86400),
    number % 200,
    round(12.345 + (number % 1000) * 0.01, 3),
    hex(sipHash128(number))
FROM numbers(500000);

OPTIMIZE TABLE analytics.events FINAL;

-- 核验自适应编解码实际生效情况（enable_adaptive_codec_selection 在 26.12 默认为 1）
SELECT name, value
FROM system.settings
WHERE name = 'enable_adaptive_codec_selection';
```

> [!IMPORTANT]
> **求稳生产环境用 `26.8 LTS` 还是 `26.12`？**
> ClickHouse 每月发一个小版本（按“年.月”命名），只有标注 **LTS** 的分支提供长达一年的安全修复。若团队不追求 `26.12` 新增的默认自适应编解码或 Iceberg v3 `UPDATE` / `DELETE`，生产优先锁定 **`26.8.36.3-lts` 及以上补丁版本**（已修补 `CVE-2026-116366`）；使用 `26.12` 时也请定期追踪其稳定补丁小版本。

### 实战二：Apache Doris `4.2.0` 启动与 Lance 多模态湖表联合检索

Apache Doris `4.2.0` 官方提供一键脚本与拆分角色镜像（`apache/doris:fe-4.2.0-ubuntu26.04`、`be-4.2.0-ubuntu26.04`、`ms-4.2.0-ubuntu26.04`，也提供 `-ubi9` 版本）：

```bash
# 快速拉起 Doris 4.2.0 本地实验环境（需先检查本机 Docker 资源 >= 8GB 内存）
curl -fsSL https://doris.apache.org/files/start-doris.sh | bash -s -- -v 4.2.0

# 通过 MySQL 客户端连接 FE（默认端口 9030）核验节点状态
mysql -h 127.0.0.1 -P 9030 -u root -e "SELECT * FROM frontends()\G SELECT * FROM backends()\G"
```

连接成功后，可以直接挂接对象存储（如 AWS S3 或自建 RustFS / SeaweedFS）上的 **Lance 数据集**，在同一条 SQL 里完成**“业务标量过滤 + 向量相似度检索”**：

```sql
CREATE CATALOG lance_ai PROPERTIES (
    "type" = "lance",
    "lance.catalog.type" = "filesystem",
    "warehouse" = "s3://my-lake-bucket/lance-warehouse",
    "s3.endpoint" = "http://rustfs.internal:9000",
    "s3.access_key" = "<your_access_key>",
    "s3.secret_key" = "<your_secret_key>",
    "s3.region" = "us-east-1",
    "use_path_style" = "true"
);

-- 注意：Doris 4.2 中 Lance 集成当前为只读（写入/更新仍需通过 Lance SDK 完成）
SELECT
    episode_id,
    task_type,
    _distance
FROM vector_search(
    "table" = "lance_ai.robotics.task_episodes",
    "column" = "frame_embedding",
    "query_vector" = "[-0.04, 0.27, 0.18, 0.05]",
    "top_k" = "50",
    "metric" = "cosine",
    "filter" = "task_type = 'pick' AND success = false",
    "use_index" = "true"
)
ORDER BY _distance ASC, episode_id;
```

### 实战三：StarRocks `4.2.1` 快速验证与 Iceberg v2 `MERGE INTO`

StarRocks `4.2.1` 的多架构 All-in-One 镜像同时支持 `linux/amd64` 与 `linux/arm64`（本地 Apple Silicon 笔记本也能直接跑通验证）：

```bash
# 仅绑定本地回环端口，避免实验环境裸露在局域网或公网
docker run -d --name sr-4-2-1 \
  -p 127.0.0.1:9030:9030 \
  -p 127.0.0.1:8030:8030 \
  -p 127.0.0.1:8040:8040 \
  starrocks/allin1-ubuntu:4.2.1

# 通过 MySQL 客户端连接验证版本与 Iceberg MERGE INTO 能力
mysql -h 127.0.0.1 -P 9030 -u root -e "SELECT current_version();"
```

在接入外部 **Iceberg Format Version 2（Parquet）** 目录后，过去必须回落到 Spark 任务执行的 Upsert / Delete 清洗链路，现在可以在 StarRocks `4.2.1` 里一条标准 SQL 原子提交：

```sql
MERGE INTO iceberg_catalog.my_db.customer_target AS t
USING staging_orders AS s
ON t.customer_id = s.customer_id
WHEN MATCHED AND s.order_status = 'CANCELLED' THEN
    DELETE
WHEN MATCHED THEN
    UPDATE SET
        t.last_order_date = s.order_date,
        t.order_count = t.order_count + 1
WHEN NOT MATCHED THEN
    INSERT (customer_id, last_order_date, order_count)
    VALUES (s.customer_id, s.order_date, 1);
```

> [!WARNING]
> **StarRocks `4.2` 升级与 `MERGE INTO` 的三个硬前提**：
> 1. **基础环境抬升**：官方推荐 **JDK 21**（JDK 17 已标记弃用），Linux 构建底座已从 CentOS 7 迁至 **Rocky Linux 9**，宿主机需满足 **`glibc 2.34+`**；
> 2. **Iceberg 表版本限制**：`MERGE INTO` 与 `UPDATE` 仅支持 **Format Version 2 + Parquet** 表（V1 / V3 表会被分析器拒绝），且 **`WHEN MATCHED` 不能修改分区列**；
> 3. **源数据唯一性校验**：目标表每行最多只能匹配源表一行，若源表有重复键会直接在运行时报错终止，请先按业务主键去重或聚合。此外 `4.2.1` 新增的 Paimon 写入支持 `INSERT INTO` / `OVERWRITE` / `CTAS`，但**仍不支持 Paimon `UPDATE` / `DELETE`**。

*(补充：如果只是本地验证 **Apache Pinot `1.6.1`**，可用 `docker run -p 127.0.0.1:2123:2123 -p 127.0.0.1:9000:9000 -p 127.0.0.1:8000:8000 apachepinot/pinot:1.6.1 QuickStart -type hybrid`，同时注意生产环境服务端需运行在 **Java 25+**。)*

---

## 四、复盘 2026 真实 CVE：实时 OLAP 生产上线五条安全红线

实时 OLAP 集群往往同时挂载着核心业务订单明细、用户行为日志与对象存储 AK/SK，一旦管理面或协议解析层被击穿，后果就是全库脱裤加主机沦陷。复盘 2026 年四大引擎公开的高危漏洞后，上线前请把下面五条红线逐项打勾：

![实时 OLAP 生产安全与升级五条红线](./04-production-security-hardening.webp)

1. **红线 1：第一时间修补两起 CVSS 9.5+ 远程代码执行漏洞**
   - **ClickHouse (`CVE-2026-116366`, CVSS 9.5)**：请求解析/解压链路（含特定压缩头如 Brotli `Content-Encoding: br` 场景）存在整数溢出，可被未授权网络攻击者触发 RCE 或 CPU 死循环。请立即升至 **`26.3.62.3-lts`**、**`26.8.36.3-lts`**、**`26.9.27.3-stable`**、**`26.10.3.7-stable`** 或最新 **`26.12`**；
   - **Apache Pinot (`CVE-2026-138352`, CVSS 9.8)**：`ProtoBufCodeGenMessageDecoder` 会按表配置中的 `jarFile` 拉取并通过 `URLClassLoader` 加载任意 JAR，在未鉴权的 Controller 接口配合下可无凭证 RCE。必须升至 **`1.6.1+`**；若暂无法升级，立刻收紧 Controller 鉴权并在 Server JVM 上配置白名单参数 **`pinot.protobuf.codegen.decoder.allowed.jar.locations`**。
2. **红线 2：严禁将 HTTP / 管理 API / Meta Service 暴露到公网**
   无论 ClickHouse (`8123` / `9000`)、Doris FE HTTP / `ms` 元数据服务、StarRocks FE REST (`8030`) 还是 Pinot Controller (`9000`)，历史上都反复出现未授权或越权漏洞——例如 Doris **`CVE-2026-31377`**（CVSS 7.5，FE 元数据服务信任伪造头）、**`CVE-2026-58319`**（管理 REST 接口未鉴权），以及 StarRocks `<= 4.0.13` 中的 **`CVE-2026-82276`**（REST 鉴权绕过泄露集群拓扑与 JVM 信息）。所有端口一律收敛到内网 VLAN / 零信任隧道，只对外暴露业务后端 API。
3. **红线 3：补齐内部权限矩阵，隔离 JDBC 外部源与同步物化视图操作**
   Doris 的 **`CVE-2026-96443`**（JDBC URL 校验不足导致高权用户 RCE）、**`CVE-2026-68570` / `CVE-2026-72524`**（越权读写），以及 StarRocks `<= 4.0.13` 的 **`CVE-2026-80346`**（任意认证用户可删跨库旧式同步物化视图）与 **`CVE-2026-82306`**（`query_detail` 泄露其他用户查询历史），都在提醒我们：**不要给 BI 报表或 AI Text-to-SQL 代理分配高权限账号或外部 Catalog 创建权**，务必遵循最小权限并开启审计日志。
4. **红线 4：把对象存储凭证与算力节点最小权限化，拒绝硬编码 AK/SK**
   存算分离集群要连接 S3 / RustFS / SeaweedFS，优先使用短期临时凭证、IAM Role 或按 Bucket 前缀限制的只读/读写策略，尤其对外挂 Lance / Iceberg 只读目录不要下发删除与覆写权限。
5. **红线 5：提前演练“湖表保底 + 引擎可替换”退出路径**
   把最核心的事实明细以开放格式（**Iceberg / Paimon / Lance / Parquet**）沉淀在自有对象存储上，把 ClickHouse / Doris / StarRocks 当作**加速计算与热缓存层**。这样即使未来某个引擎遇到许可证变化、版本大改或灾难性故障，也能在数小时内拉起替代引擎挂载同一批开放湖表恢复查询——这才是 2026 年做重资产数据基建最稳妥的退路。
