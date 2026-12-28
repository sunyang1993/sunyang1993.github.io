---
title: 2026 开源内存 KV 与分层缓存架构实战：Valkey 9.2、Redis 8.12、Dragonfly v2.2、Garnet 与 Apache Kvrocks 深度选型
published: 2026-12-28T18:00:55+08:00
description: "告别单一 Redis 集群扛万物、许可证踩雷与内存尖峰 OOM：基于 2026 年 12 月最新稳定版本（Valkey 9.2.2、Redis 8.12.2、Dragonfly v2.2.1、Microsoft Garnet v2.2.11 与 Apache Kvrocks v2.16.0），用 4 张中文图解拆透三大架构范式、DSAL / AGPLv3 许可证边界、Forkless 无叉快照与 Path Hash 路由、可运行部署模板，以及复盘 CVE-2026-63639 / CVE-2026-125939 / CVE-2026-81934 后的五道生产安全红线。"
image: "./cover.webp"
tags: ["Valkey", "Redis", "Dragonfly", "Garnet", "Kvrocks"]
category: 系统架构
draft: false
---

过去十几年里，后端团队提到“缓存、会话、限流、排行榜”，条件反射式的答案几乎只有一个：**上 Redis**。但站在 **2026 年 12 月**，围绕 RESP 协议的开源与源可用 KV 生态已经完成了彻底的多极化演进——许可证几经震荡，底层数据结构也在今年集体告别了几十年前的经典实现：

- **Valkey `9.2.2`**（Linux Foundation 托管，永久 **BSD-3-Clause**）：在 2026 年交出了最具工程含金量的答卷——**Forkless 无叉快照与全量同步**彻底缓解 `fork()` 写时复制（CoW）内存翻倍抖动，**Path Hash** 原生前缀树数据结构直击 API 路由与 LLM Prompt 前缀缓存，大有序集合底层切换为 **`fbtree`（B+ 树）**，加上 **LZ4 / Zstd 复制压缩**、可复用 **ACL Role** 与内置 **`HOTKEYS`** 热点探测，已稳居云原生默认缓存标准；
- **Redis `8.12.2`**（2026 年 11 月 22 日发布 `8.12.0`，12 月发布 `8.12.2` 补丁；采用 **AGPLv3 / RSALv2 / SSPLv1** 三重许可）：自 Redis 8 起重新引入 OSI 认证的 **AGPLv3** 选项，并将原 Redis Stack（JSON、时序、布隆过滤器、Query Engine）与原创的 **Vector Sets** 并入单二进制；`8.12` 更进一步内置 **Roaring Bitmap**、**B+ 树紧凑有序集合**、**HNSW SQ8 向量量化**、Set 成员级 TTL（`SEXPIRE`）与防驱逐 **`BLESS`**；
- **Dragonfly `v2.2.1`**（Shared-Nothing 多线程 C++ 引擎）：**务必注意 2026 年的重大许可证转向**——`v2.0` 及更早版本为 BSL 1.1，自 **`v2.1.0` 起改为 Dragonfly Source-Available License（DSAL）**（生产环境累计 ≤ 100 vCPU 免费，超额需商业许可，禁止转售托管数据库服务）；技术上则实现了 AOF 持久化成熟化、恢复期间立即可读、模糊搜索与更严格的 ACL 校验；
- **Microsoft Garnet `v2.2.11`**（MIT 永久宽松许可，C# / .NET）：基于源自 FASTER 演进的 **Tsavorite** 线程可扩展分层存储引擎（内存 + 本地 SSD + 云端对象存储），登上 **PVLDB 2026** 并在 `v2.2` 系列提供基于 **Bf-Tree** 的范围索引预览；
- **Apache Kvrocks `v2.16.0`**（Apache 2.0 顶级项目，C++ + **RocksDB `v11.1.1`**）：以极低成本用 NVMe SSD 扛住 TB 级冷热 KV 数据，`v2.16.0` 补齐条件 `SET`（`IFEQ` / `IFNE` / `IFDEQ` / `IFDNE`）、`CLIENT PAUSE`、`CLUSTERX FLUSHSLOTS` 与 `TDIGEST.TRIMMED_MEAN`，并集中加固了 Lua 与畸形 RDB 校验。

如果你正在整体梳理 2026 年的数据与 AI 基础设施底座，建议串联阅读站内这三篇专题：

- 同属开源基础设施换代与许可证重排案例，见 [2026 自建 S3 对象存储迁移实战：MinIO 归档之后，RustFS 1.1、SeaweedFS 4.59 与 Garage v2.6 深度选型](/posts/self-hosted-s3-minio-rustfs-seaweedfs-garage-2026/)；
- 区分“热点状态缓存”与“高吞吐事件流与持久化日志”，见 [2026 现代消息队列与事件流架构实战：Kafka 4.4、Redpanda v26.3、AutoMQ、NATS v2.15 与 Apache Iggy 深度选型](/posts/event-streaming-kafka-redpanda-automq-nats-iggy-2026/)；
- 将 Valkey Path Hash 与网关层限流、语义 / 前缀缓存结合，见 [2026 开源 AI Gateway 网关选型与安全实战：LiteLLM v1.115、Bifrost v2.9、Portkey 与供应链防线](/posts/ai-gateway-litellm-bifrost-portkey-2026/)。

> [!TIP]
> **赶时间同学的一句话选型结论**：
> - **追求零许可证风险、稳妥替换传统 Redis 7.x 与云厂商托管对齐**：首选 **Valkey `9.2.2`**（BSD-3-Clause，搭配 Rust 内核驱动 `valkey-glide`）；
> - **需要“一库多模”（JSON + 全文/混合检索 + Vector Sets + Roaring Bitmap）且能合规履行 AGPLv3 或购买商业许可**：选 **Redis `8.12.2`**；
> - **单机多核垂直吃满、想用 1–2 台节点替代十几片集群且总生产核数 ≤ 100 vCPU**：评估 **Dragonfly `v2.2.1`**（注意 DSAL 商业红线）；
> - **追求 MIT 许可 + 原生内存/SSD/对象存储分层、或在 .NET 与高频缓存场景深耕**：试用 **Microsoft Garnet `v2.2.11`**；
> - **内存预算极紧、数据集达数百 GB 至数 TB 但可接受亚毫秒~数毫秒 P99**：直接上 **Apache Kvrocks `v2.16.0`**。

---

## 一、三大存储范式与 2026 五款引擎选型坐标系

很多缓存事故的根源，并不是引擎不够快，而是**把“纯内存高速易失缓存”“多核单机巨型分片”和“大容量 SSD 持久化 KV”混为一谈**：要么给 2 TB 历史会话死买昂贵 DRAM 内存，要么在 16 核机器上跑单线程主进程然后抱怨 CPU 跑不满，又或者忽略了 BSL / DSAL / AGPLv3 对对外 SaaS 的合规约束。

先把 2026 年的五款代表引擎放进清晰的架构坐标系里：

![三大存储范式与 2026 五款 RESP 引擎选型坐标系](./01-kv-architecture-spectrum.webp)

这三大范式的底层取舍非常直观：

1. **范式一：单线程命令执行 + Cluster 水平分片（Valkey 9.2 / Redis 8.12）**。通过单线程规避锁竞争，借助 I/O 多线程处理网络收发，再用 16384 槽位横向扩展。它的强项是**语义最完整、确定性延迟极佳、全语言生态最成熟**；过去最大的痛点是 `fork()` 写时复制抖动和单分片吞吐天花板——前者已在 Valkey 9.2 的 Forkless 机制中大幅缓解。
2. **范式二：Shared-Nothing 多线程无锁架构（Dragonfly v2.2 / Microsoft Garnet v2.2）**。按 Key 哈希将内存空间切给各个 CPU 核心上的独立分片线程，直接吃满 16–128 核大机，无需运维复杂的外部 Cluster 槽位迁移与 Proxy 层。Dragonfly 走 C++ + `io_uring` / fiber 协程路线；Garnet 则在 C# / .NET 上用 Tsavorite 把“无锁线程扩展”和“分层落盘”同时做了出来。
3. **范式三：SSD 优先 / 磁盘分层 KV（Garnet + Tsavorite / Apache Kvrocks v2.16）**。当数据集远超物理内存（例如百 GB 级特征库、风控名单、长期会话历史），纯内存方案的账单会呈指数级恶化。Kvrocks 直接用 RocksDB LSM-Tree 接管所有数据落盘，用少量 Block Cache 承接热点，成本通常可降到纯内存方案的 **1/5 至 1/8**，代价是随机冷读延迟从微秒级升至亚毫秒或低毫秒级。

### 五款引擎核心规格横向速查（2026 年 12 月）

| 维度 | Valkey `9.2.2` | Redis `8.12.2` | Dragonfly `v2.2.1` | Microsoft Garnet `v2.2.11` | Apache Kvrocks `v2.16.0` |
| --- | --- | --- | --- | --- | --- |
| **开源/可用协议** | **BSD-3-Clause**（OSI 开源） | AGPLv3 / RSALv2 / SSPLv1 | **DSAL**（≤100 vCPU 免费） | **MIT**（OSI 宽松） | **Apache 2.0**（OSI 开源） |
| **主要实现语言** | C | C | C++20 | C#（.NET） | C++ |
| **线程模型** | 主线程执行 + IO 多线程 | 主线程执行 + IO 多线程 | Shared-Nothing 多线程 | Shared-Nothing + Tsavorite | 多线程 + RocksDB 线程池 |
| **存储介质定位** | 纯内存（支持 Forkless 快照） | 纯内存 + 模块/核心整合 | 纯内存 + 可选分层与 AOF | 内存 / SSD / 云存储分层 | **SSD 优先**（RocksDB v11.1.1） |
| **2026 标志性新特性** | Forkless、Path Hash、`fbtree` ZSet、ACL Role、`HOTKEYS` | Roaring Bitmap、B+ 树 ZSet、SQ8 向量、`SEXPIRE`、`BLESS` | 成熟 AOF、恢复期立即可读、模糊搜索、ACL 强化 | PVLDB 2026、Bf-Tree 范围索引预览 | 条件 `SET`、`CLIENT PAUSE`、`CLUSTERX FLUSHSLOTS` |
| **默认端口 / 镜像** | `6379` / `valkey/valkey:9.2.2` | `6379` / `redis:8.12.2` | `6379` / `docker.dragonflydb.io/dragonflydb/dragonfly:v2.2.1` | `6379` / `ghcr.io/microsoft/garnet` | `6666` / `apache/kvrocks:2.16.0` |
| **最适合场景** | 通用生产缓存、云原生默认底座 | 强依赖 JSON/Search/Vector 一体化 | 单机高并发吞吐、减少分片运维 | 微软生态、分层远端缓存 | 海量冷热 KV、大幅压降 DRAM 账单 |

---

## 二、许可证大洗牌与 2026 数据结构代际跃迁

选型之前必须把**法务边界**和**技术演进**一起看透——2026 年最容易踩的坑，是沿用两年前的印象做决策。

![2024–2026 许可证演变与核心数据结构代际跃迁](./02-license-and-engine-evolution.webp)

### 2.1 三条容易误判的许可证红线

> [!WARNING]
> **切勿照搬 2024 年的旧认知判断许可证**：
> 1. **Dragonfly 已不再是 BSL 1.1**：`v2.0` 及以前确实使用 BSL 1.1，但从 **`v2.1.0` 起已切换为 Dragonfly Source-Available License（DSAL）**。根据官方条款，非生产环境不限核数，但**所有并行运行的生产实例（含副本）累计超过 100 vCPU 必须购买商业授权**，且严禁将软件打包为独立数据库或缓存服务对外售卖；
> 2. **Redis 8 可选 AGPLv3，但并非“无条件宽松”**：Redis 8 在引入 AGPLv3 后重新获得了 OSI 开源标签，但若你将修改后的 Redis 源码作为网络服务提供给外部用户，必须按 AGPLv3 开源相应修改；对于希望规避传染性审查的商业产品或 SaaS，仍需法务评估或选择 **BSD-3 / MIT / Apache 2.0** 阵营；
> 3. **Valkey / Garnet / Kvrocks 是三大 OSI 宽松主力**：分别由 Linux Foundation、Microsoft（MIT）与 Apache Software Foundation（Apache 2.0）背书，可无顾虑用于内网、私有化交付与公有云 SaaS 底座。

### 2.2 为什么 2026 年被称为“数据结构代际跃迁年”

非常有意思的是，Valkey `9.2` 与 Redis `8.12` 在今年**不约而同地对经典 Sorted Set 动了大手术**：

- 传统有序集合依赖**哈希表 + 跳表（Skiplist）**，每个节点分散堆分配且伴随约 37 字节以上的指针与跨度元数据，CPU 缓存命中率低；
- **Valkey `9.2`** 将大有序集合切换为高扇出、缓存友好的 B+ 树变体 **`fbtree`**（小集合仍保持紧凑 `listpack`），官方基准显示每成员内存开销下降 **36%–43%**，配合连续内存与 SIMD 查找，`ZADD` 与分数更新吞吐在特定负载下提升最高达 **105%**；
- **Redis `8.12`** 同样把大有序集合迁至 B+ 树布局（最高可省约 **63%** 内存），同时直接内置基于 CRoaring 的 **Roaring Bitmap**（稀疏位图内存最高省 **5.7 倍**）、针对 HNSW 向量索引的 **`COMPRESSION SQ8`**（节省约 **70%** 向量索引内存、召回率约 99%）、JSON 对象紧凑存储（最多省约 **32%** 内存）以及原生 **`SEXPIRE`**（终于能给 Set 单个成员设过期时间，不必再拿 ZSet 硬模拟）。

> [!NOTE]
> **关于基准测试（Benchmark）的防坑提醒**：
> 评估 Dragonfly、Garnet 这类多线程引擎时，**不要再用单线程老工具 `redis-benchmark` 下结论**，否则瓶颈永远卡在压测端本身。应当使用多线程压测工具 **`memtier_benchmark`**，并同时记录 **P99 / P99.9 尾延迟、真实内存碎片率（RSS / used_memory）和开启持久化/TLS 后的退化幅度**，而不是只看官方宣传图里的纯内存 `SET` 峰值 QPS。

---

## 三、深度拆解：Valkey 9.2 的 Forkless 快照与 Path Hash 前缀路由

在所有 2026 年的新能力里，**Valkey 9.2** 有两项特性对一线架构师和 AI 工程团队的体感提升最直接：**Forkless 无叉快照**解决了内存爆表宿疾，**Path Hash** 则把多层路径与 LLM 前缀路由做进了单条指令。

![Valkey 9.2 Forkless 无叉快照 vs Path Hash 前缀路由](./03-forkless-and-pathhash-flow.webp)

### 3.1 Forkless 快照与全量同步：彻底告别 `fork()` 写时复制炸弹

在传统单线程内存库里，触发 `BGSAVE` 或新增从节点做全量同步时，会调用 Linux `fork()`。虽然刚 fork 瞬间只复制页表，但只要此时写入流量偏大，修改过的内存页会不断触发 **Copy-on-Write（CoW）**，最坏情况下物理内存直接翻倍，瞬间把本来留了 30% 余量的节点打到 **OOM Killer**。

Valkey `9.2` 的解法非常工程化：在进程内由后台线程直接完成快照与全量同步，配合 `forkless-infrastructure-enabled yes`（启动项，**每 Key 增加 4 字节跟踪元数据，不支持运行时热开**）和 `forkless-policy prefer-forkless`（支持运行时 `CONFIG SET` 切换）：

- 内存水位不再因为一次 `BGSAVE` 或副本扩容而翻倍飙升，非常适合内存紧凑的容器、VPS 或大规格单机；
- 全量同步与 RDB 落盘还可以配合整条流压缩 **`rdbcompression lz4`** / **`repl-compression lz4`**（若构建时带 `BUILD_ZSTD=yes` 亦可选 `zstd`），跨机房或跨可用区同步带宽显著下降；
- **权衡代价要心里有数**：极端高频写入期间，后台快照阶段可能引入轻微写等待或尾延迟抖动；且 AOF 重写与部分槽位迁移仍可能走 `fork()` 路径，因此容器仍应保留合理内存余量，并在压测环境中观察延迟曲线。

### 3.2 Path Hash（`PH*`）：为 API 网关与 AI Agent 前缀缓存而生

过去我们要在缓存里做“按最深路径前缀匹配”（例如 HTTP 网关路由表、多租户配置继承、或者 **AI 推理集群中哪台 GPU Worker 已经缓存了这段长 System Prompt 前缀**），只能拆成十几个 Key 或靠 Lua 脚本循环拼接前缀查询。

Valkey `9.2` 原生新增了基于基数树（Radix Tree）的 **Path Hash** 数据类型，一个 Key 里就能存放二进制安全的树形路径与字段映射：

```text
# 1. 写入多级路由 / LLM Prompt 前缀节点（示例）
127.0.0.1:6379> PHSET router:llm "sys/v2/zh" FIELDS 2 worker gpu-a01 ttl_hint 600
OK
127.0.0.1:6379> PHSET router:llm "sys/v2/zh/code-review" FIELDS 2 worker gpu-b04 ttl_hint 900
OK
127.0.0.1:6379> PHSET router:llm "sys/v2/zh/code-review/java" FIELDS 2 worker gpu-c02 ttl_hint 900
OK

# 2. 按最长前缀命中（一次往返直接拿到命中的 KV-Cache 节点）
127.0.0.1:6379> PHPREFIXES router:llm "sys/v2/zh/code-review/java/spring-boot" COUNT 1 WITHVALUES
1) 1) "sys/v2/zh/code-review/java"
   2) 1) "worker"
      2) "gpu-c02"
      3) "ttl_hint"
      4) "900"

# 3. 仅更新不存在的字段（FNX 条件原子写入，避免并发覆盖）
127.0.0.1:6379> PHSET router:llm "sys/v2/zh/code-review" FNX FIELDS 1 worker gpu-fallback
(nil)
```

把这段逻辑放到 AI Gateway 前面，Router 只需 **1 次网络 RTT** 就能把同一份系统提示词前缀精确导向已有热 KV Cache 的推理节点，配合 Valkey 的 `HOTKEYS GET` 还能实时定位被打爆的热点前缀。

---

## 四、可直接落地的部署与客户端迁移模板

以下四组配置均已在 2026 年 12 月官方文档参数对齐，**切勿把示例口令直接用于生产**，生产环境请通过密钥管理方案注入（可参考 [2026 开发者与 AI Agent 零泄漏密钥管理实战](/posts/secrets-management-openbao-infisical-sops-fnox-varlock-2026/)）。

### 4.1 方案 A：Valkey `9.2.2` 生产调优模板（Forkless + LZ4 + ACL Role）

创建 `valkey.conf`：

```ini
# 网络与基础安全：仅绑定内网网卡，禁用默认无密访问
bind 127.0.0.1
protected-mode yes
port 6379

# 启动时开启 Forkless 基础设施（+4 字节/Key，不可运行时热修改）
forkless-infrastructure-enabled yes
forkless-policy prefer-forkless

# 整条流 LZ4 压缩（如需更高压缩率且镜像含 BUILD_ZSTD=yes，可改为 zstd）
rdbcompression lz4
repl-compression lz4

# 内存上限与淘汰策略（按容器可用内存预留至少 20%-25% 安全缓冲）
maxmemory 4gb
maxmemory-policy allkeys-lru

# 持久化：启用 AOF 与 RDB
appendonly yes
appendfsync everysec
```

使用 Docker 启动并配置 **Valkey 9.2 可复用 ACL Role**（把高危命令彻底收口）：

```bash
docker run -d \
  --name valkey-prod \
  -p 127.0.0.1:6379:6379 \
  -v "$(pwd)/valkey.conf:/etc/valkey/valkey.conf:ro" \
  -v valkey-data:/data \
  valkey/valkey:9.2.2 \
  valkey-server /etc/valkey/valkey.conf

# 进入 CLI 配置最小权限角色并绑定应用账号
docker exec -it valkey-prod valkey-cli <<'EOF'
ACL SETROLE app-cache ~app:* +@read +@write +@connection -@dangerous -@admin -@scripting -restore -script
ACL SETUSER svc_order on >REPLACE_WITH_STRONG_SECRET role=app-cache
ACL ROLES
ACL SAVE
EOF

# 运行时检查热点 Key（先确认热点采样配置已开启）
docker exec -it valkey-prod valkey-cli HOTKEYS HELP
```

> [!IMPORTANT]
> **从 Redis 迁往 Valkey 时的客户端兼容细节**：
> 存量 **`redis-py`** / Jedis / Go-Redis 走 RESP2/RESP3 协议通常无需改业务代码即可直连 Valkey。但部分新版客户端会检查 `HELLO` 返回的服务端名称（Valkey 默认自报 `valkey` 而非 `redis`）。如遇到客户端缓存或握手判定差异，可在迁移过渡期先开启：
> `CONFIG SET extended-redis-compatibility yes`；
> 对于新建微服务，更推荐直接迁移至 Linux Foundation 官方 Rust 内核驱动 **`valkey-glide`（v2.6–v2.7）**——原生适配 Valkey 9.2、Search 1.3、`FT.HYBRID`、AZ 亲和路由与 OpenTelemetry 链路追踪（目前已覆盖 Python、Java、Go、Node.js 与 Ruby GA）。

### 4.2 方案 B：Dragonfly `v2.2.1` 多核单机快速启动（注意 ≤100 vCPU 限制）

```bash
docker run -d \
  --name dragonfly-node \
  --ulimit memlock=-1 \
  -p 127.0.0.1:6379:6379 \
  -v dragonfly-data:/data \
  docker.dragonflydb.io/dragonflydb/dragonfly:v2.2.1 \
  --dir /data \
  --maxmemory=8gb \
  --requirepass=REPLACE_WITH_STRONG_SECRET
```

*(生产环境务必统计所有并发运行的 Dragonfly 实例含副本的 vCPU 总数，确保符合 DSAL 的 100 vCPU 免费上限或已签署商业许可。)*

### 4.3 方案 C：Microsoft Garnet `v2.2.11` 与 Apache Kvrocks `v2.16.0` 快速启动

**Microsoft Garnet（MIT，Linux 推荐 `--network=host` 获取最佳网络栈性能，本地开发用端口映射）：**

```bash
docker run -d \
  --name garnet-cache \
  --ulimit memlock=-1 \
  -p 127.0.0.1:6379:6379 \
  ghcr.io/microsoft/garnet \
  --port 6379 \
  --auth Password \
  --password REPLACE_WITH_STRONG_SECRET \
  --aof
```

**Apache Kvrocks `v2.16.0`（Apache 2.0 + RocksDB v11.1.1，默认端口 `6666`，适合大容量 SSD KV）：**

```bash
docker run -d \
  --name kvrocks-ssd \
  -p 127.0.0.1:6666:6666 \
  -v kvrocks-data:/var/lib/kvrocks \
  apache/kvrocks:2.16.0 \
  --bind 0.0.0.0 \
  --port 6666 \
  --requirepass REPLACE_WITH_STRONG_SECRET
```

### 4.4 客户端直连验证与多线程压测命令

使用 `memtier_benchmark`（避免单线程 `redis-benchmark` 造成假瓶颈）对比你自己的真实读写比与 Value 大小：

```bash
# 模拟 1:10 读写比、256B Payload、4 线程 x 50 并发连接压测 30 秒
memtier_benchmark \
  -s 127.0.0.1 -p 6379 \
  -a REPLACE_WITH_STRONG_SECRET \
  --protocol=resp3 \
  --threads=4 --clients=50 \
  --ratio=1:10 --data-size=256 \
  --test-time=30 \
  --hide-histogram
```

---

## 五、2026 真实 CVE 复盘与生产安全五道红线

由于 Valkey 与 Redis 共享早期代码血缘，**2026 年曝出的高危内存损坏与 RCE 漏洞大多横跨双阵营**，同时“默认无密暴露 6379”依然是公网失陷的第一大诱因。上线前请对照下面这张纵深防御图逐条核验：

![2026 真实 CVE 复盘与生产安全五道纵深防线](./04-security-redlines-defense.webp)

### 2026 年必须知晓的四起典型高危漏洞

| CVE 编号 | 受影响阵营 | 缺陷成因与危害 | 已修复安全版本 |
| --- | --- | --- | --- |
| **`CVE-2026-63639`** | Valkey | `RESTORE` 反序列化畸形 Stream 消费者组 PEL NACK 时触发 **Use-After-Free / 双重释放**，已认证攻击者可导致 **RCE** | Valkey `7.2.14` / `8.0.10` / `8.1.9` / `9.0.5` / `9.1.1+` |
| **`CVE-2026-66373` / `CVE-2026-25243`** | Redis | 同源 `RESTORE` 畸形序列化载荷（含共享 Stream NACK 及历史 hash-zipmap 路径）导致双重释放 / 内存损坏与 **RCE** | Redis `8.6.3`（25243）/ `8.8.0+`（66373） |
| **`CVE-2026-125939`** | Valkey | Lua 脚本调试器（`SCRIPT DEBUG`）在客户端断开后未清理全局连接指针，触发 **UAF / RCE** | Valkey `7.2.17` / `8.0.14` / `8.1.13` / `9.0.9` / `9.1.5` / **`9.2.2+`** |
| **`CVE-2026-81934`** | Redis | TLS 开启场景下 `tlsProcessPendingData()` 存在 **UAF**，可能引发任意命令执行 | Redis `6.2.24` / `7.2.16` / `7.4.11` / `8.2.9` / `8.4.6` / `8.6.6` / `8.8.2` / `8.10.1+` |

*(此外，Valkey 还修复了集群模式畸形 RDB 越界读 DoS 漏洞 **`CVE-2026-86227`**；Apache Kvrocks `v2.16.0` 也集中修复了多项 Lua CVE 并默认拒绝 LuaJIT 字节码与加强了畸形 RDB `intset` 校验。)*

### 生产上线五道安全红线

1. **锁死安全补丁底线，拒绝“几年不升老 6.x/7.0”**：新集群至少从 **Valkey `>= 9.2.2`**、**Redis `>= 8.12.2`**、**Kvrocks `>= 2.16.0`** 起步；老分支至少升级至对应 CVE 修复小版本，并纳入自动化依赖巡检。
2. **用 ACL Role 彻底封死高危命令**：几乎全部高危 RCE 都绕不开 `RESTORE`、`SCRIPT DEBUG`、`EVAL`、`CONFIG`、`MODULE` 或 `MIGRATE`。业务账号绝不允许复用 `default`，必须通过 `ACL SETROLE` 只放行必要命令与 Key 前缀（如 `~app:* -@dangerous -@admin -@scripting -restore -script`）。
3. **零公网裸露 + 全程 TLS 1.3**：缓存端口（`6379` / `6666`）和集群总线端口（`16379`）严禁绑定 `0.0.0.0` 到公网，应置于私有子网或零信任 Mesh 内（见 [2026 自建零信任内网穿透、反向代理与 Mesh 组网实战](/posts/zero-trust-tunnels-mesh-proxy-2026/)），跨主机复制必须启用 TLS 并定期轮换凭证。
4. **把 Forkless / 分层与 `HOTKEYS` 纳入容量防线**：为内存节点保留 20%–25% 安全缓冲并明确 `maxmemory-policy`；严禁业务把 Redis/Valkey 当作无 TTL 的永久垃圾桶；周期性排查热点 Key 与大 Key（`HOTKEYS GET` / `--bigkeys`）。
5. **严禁加载不可信外部 RDB 与盲信弱客户端**：`RESTORE` / 外部 RDB 文件视为不可信二进制输入，仅允许来自内部已签名的加密备份桶；同步检查旧语言驱动的超时、重连退避与 RESP3 兼容配置，避免故障切换瞬间产生连接风暴。

---

## 六、30 秒迁移与选型落地清单

如果你下周就要为新项目拍板，或计划把老旧的 Redis 6/7 集群平稳迁移出来，直接按这 5 步走：

1. **先盘点许可证与数据规模**：如果产品对外交付或托管 SaaS，优先在 **Valkey `9.2.2` / Garnet `v2.2.11` / Kvrocks `v2.16.0`** 三者中选型；若必须用 Dragonfly，先统计全量生产（含副本）vCPU 是否 ≤ 100。
2. **确认是否真需要多模插件**：只用 String / Hash / ZSet / List / Stream / Path Hash → 直接选 **Valkey `9.2.2`**；重度依赖 JSON + 全文混合检索 + 向量一体化 → 评估 **Redis `8.12.2`**（法务过关前提）或把向量/检索下沉到 [PostgreSQL 19 + pgvector 1.0 混合检索](/posts/postgres-hybrid-search-rag-2026/)，保持缓存层纯粹。
3. **压测一定要贴近生产**：用 `memtier_benchmark` 复现真实的读写比、Key 数量、Value 分布、TLS 和 AOF/Forkless 快照场景，重点看 **P99 与 RSS 内存波动**。
4. **双写或只读灰度迁移**：利用标准 RESP 协议兼容性先在测试环境回放核心命令，生产通过代理或应用双写灰度切换；对于 Valkey 9.2 与旧 `redis-py` 组合，提前验证 `extended-redis-compatibility` 开关，并规划逐步切换至 **`valkey-glide`**。
5. **上线前执行五道安全检查**：确认版本号高于上述 CVE 修复基线、`default` 用户已禁用或设强口令、`RESTORE` / `SCRIPT` 已通过 ACL 屏蔽、公网端口扫描为关闭、监控告警已覆盖内存水位 / 驱逐率 / 复制延迟与 P99。

---

## 参考资料与官方入口

- [Valkey 9.2 Release Notes 与 Path Hash / Forkless 文档（valkey.io）](https://valkey.io/)
- [Valkey GLIDE 官方驱动生态文档](https://valkey.io/)
- [Redis 8.12 Open Source 发行说明与安全公告（redis.io）](https://redis.io/)
- [Dragonfly GitHub 仓库与 DSAL 许可说明](https://github.com/dragonflydb/dragonfly)
- [Microsoft Garnet GitHub 仓库与容器镜像](https://github.com/microsoft/garnet)
- [Apache Kvrocks v2.16.0 官方发行说明](https://kvrocks.apache.org/)
- [NVD 漏洞公告：CVE-2026-63639 / CVE-2026-125939 / CVE-2026-66373 / CVE-2026-81934](https://nvd.nist.gov/)
