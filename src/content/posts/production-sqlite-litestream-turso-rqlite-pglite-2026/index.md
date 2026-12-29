---
title: 2026 生产级 SQLite 与边缘嵌入式数据库实战：LiteFS 归档之后，SQLite 3.55、Litestream v0.5、Turso/libSQL、rqlite v10 与 PGlite 深度选型
published: 2026-12-29T09:02:45+08:00
description: "LiteFS 开源仓库已于 2026 年 12 月 16 日正式归档只读，而 Supabase 在 10 月宣布收购 Turso 开启“Database-per-Agent”时代：基于 2026 年 12 月最新生态（SQLite 3.55.0、Litestream v0.5.21、libSQL-server v0.24.32、Turso Database v0.9-pre、rqlite v10.10.2 与 PGlite v0.6.4），用 4 张中文图解拆透四条生产路线、WAL 与 LTX 分层压缩、可运行配置模板与五条高可用安全红线。"
image: "./cover.webp"
tags: ["SQLite", "Litestream", "Turso", "rqlite", "PGlite"]
category: 系统架构
draft: false
---

过去几年，“把 SQLite 放上生产环境”经历了从争议到真香的完整周期。到了 **2026 年 12 月**，嵌入式与边缘数据库生态迎来了三件足以改写架构选型的标志性事件：

1. **`superfly/litefs` 正式落幕**：继商业托管服务 LiteFS Cloud 早在 2024 年底关停后，Fly.io 维护的 FUSE 透明复制引擎 LiteFS（最终标签 `v0.5.14`）已于 **2026 年 12 月 16 日归档为只读仓库**。新项目不应再把核心数据层押注在 FUSE 代理方案上；
2. **Supabase 宣布收购 Turso（2026 年 10 月）**：伴随 1.5 亿美元新融资，Supabase 将 SQLite / libSQL 生态核心团队纳入版图，直指 **“Database-per-Agent”（每个 AI Agent 独享一个轻量隔离数据库）** 的新范式——相较沉重的 PostgreSQL 进程，按需毫秒级拉起成千上万个单文件数据库，成本和冷启动差距以数量级计；
3. **底层引擎全面跨代**：上游 **SQLite `3.55.0`**（2026 年 12 月 7 日发布）加入 `SQLITE_LIMIT_CTES` 防 DoS 限制并把默认 `SQLITE_MAX_MMAP_SIZE` 拉到 64 GiB；**Litestream `v0.5.21`** 完成纯 Go 驱动迁移与 LTX 分层压缩重构，还内置了 **MCP Server**；**rqlite `v10.10.2`** 把 `ANALYZE`、`RANDOM()` 和自动 `rowid` 全部纳入 Raft 确定性控制；而浏览器/WASM 侧的 **PGlite `v0.6.4`** 让“单机/端侧跑完整 Postgres + `pgvector`”成为事实标准。

如果你正在设计单机 SaaS、多租户 AI Agent 状态库或离线优先应用，建议配合站内这几篇专题一起读：

- 后端对象存储底座（承接 Litestream LTX 备份与快照），见 [2026 自建 S3 对象存储迁移实战：MinIO 归档之后，RustFS 1.1、SeaweedFS 4.59 与 Garage v2.6 深度选型](/posts/self-hosted-s3-minio-rustfs-seaweedfs-garage-2026/)；
- 前端离线同步层（PGlite + ElectricSQL 实战搭配），见 [2026 Local-First 同步引擎架构实战：Zero v1.x、ElectricSQL、PowerSync v1.32、LiveStore 与 Jazz v2 深度选型](/posts/local-first-sync-engines-2026/)；
- 需要重型混合检索与服务端并发事务时，见 [2026 一库搞定 AI 混合检索实战：PostgreSQL 19 + pgvector 1.0 + BM25（pg_textsearch / ParadeDB）与 RRF 融合](/posts/postgres-hybrid-search-rag-2026/)；
- 单台 VPS 极简部署底座，见 [2026 自建 PaaS 与容器部署栈实战：Coolify v4.7、Dokploy v0.32、Kamal v2.13 与 Uncloud v0.22 深度选型](/posts/self-hosted-paas-coolify-dokploy-kamal-uncloud-2026/)。

> [!TIP]
> **赶时间的一句话选型结论**：
> - **单节点应用（SaaS / 自建工具）+ 零运维灾备**：**SQLite `3.55.0` + Litestream `v0.5.21`**（配 S3 / R2 / RustFS 或 NATS JetStream）；
> - **需要远程 HTTP/Hrana 协议、嵌入式只读副本，或想马上上生产的多租户服务**：**libSQL（`libsql-server v0.24.32`）**；
> - **追求 Rust 重写内核、异步 I/O、`BEGIN CONCURRENT` 并发写与原生页级加密**：重点评估 **Turso Database（原 Limbo，`v0.9.0-pre.x` 演进中）**，暂留稳健回退边界；
> - **需要 3/5 节点自动选主高可用、拒绝单点磁盘故障**：**rqlite `v10.10.2`**（Raft 强一致集群，HTTP JSON API 开箱即用）；
> - **浏览器端 / 单元测试 / 端侧 RAG 需要完整 Postgres 语法与 `pgvector`**：**PGlite `v0.6.4`**。

---

## 一、2026 生产级嵌入式数据库全景与 LiteFS 归档后的四条路线

很多团队在选 SQLite 替代方案时，最大的误区是把“单机灾备”“边缘副本”“分布式共识”和“WASM 嵌入式 Postgres”混为一谈。先用一张全景图划清边界：

![2026 生产级 SQLite 与边缘嵌入式数据库生态全景及选型分流](./01-sqlite-ecosystem-landscape-2026.webp)

下面把六套代表方案在 2026 年 12 月的真实状态、协议与核心边界拉齐对比：

| 对比维度 | LiteFS（遗产） | SQLite `3.55.0` + Litestream `v0.5.21` | libSQL（`libsql-server v0.24.32`） | Turso Database（原 Limbo） | rqlite `v10.10.2` | PGlite `v0.6.4` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **维护状态** | **已归档只读**（2026-12-16，`v0.5.14`） | 极度活跃（SQLite 12-07；Litestream `v0.5.21`） | 稳定生产（C 分支，Turso 收购并入 Supabase 后持续演进） | 高速演进（Rust 重写，`v0.9.0-pre.x` 预发布阶段） | 极度活跃（2026-12-15 发版，内置 SQLite `3.55.0`） | 极度活跃（npm `0.6.4`，周下载量达千万级） |
| **开源协议** | Apache 2.0 | Public Domain + **Apache 2.0** | **MIT** | **MIT**（部分协议 crate 为 Apache 2.0） | **MIT** | **Apache 2.0** |
| **实现语言** | Go（FUSE 文件系统） | C + 纯 Go（`modernc.org/sqlite`） | C（SQLite Fork）+ Rust（`sqld`） | **纯 Rust 从零重写** | Go + Raft + C（SQLite） | C（PostgreSQL 编译至 WASM） |
| **写入模型** | 单主（FUSE 拦截） | 单主写入（本机文件） | 单主写入（支持远程 Hrana） | **`BEGIN CONCURRENT` MVCC 并发写** | 经 Raft 日志串行提交（强一致） | 单用户/单主连接多路复用 |
| **高可用 / 复制** | 主从文件流（需 Consul/Lease） | 流式 LTX 备份到对象存储 / NATS + 实验性 VFS 只读 | 嵌入式只读副本（Embedded Replicas）+ 主从 | 原生异步架构 + 云端/分支演进 | **内置 Raft 3/5 节点自动选主** | 配合 `@electric-sql/pglite-sync` 做 Shape 同步 |
| **原生静态加密** | 无 | 无（依赖磁盘/S3 加密） | 支持 SQLite/扩展生态 | **内置 AEGIS-256 / AES-256-GCM 页级加密** | 依赖磁盘/传输 TLS | 依赖浏览器/宿主环境 |
| **核心适用场景** | 仅存量迁移参考 | 单机 Web 服务、内部工具、AI Agent 单库灾备 | 边缘多读单写、自建 `sqld` API 服务 | 多租户高密度文件库、AI Agent 并发原型 | 中小流量高可用配置库、边缘 3 节点集群 | 浏览器离线库、单测替代 Docker PG、端侧向量库 |

> [!IMPORTANT]
> **别混淆 `libSQL` 与 `Turso Database`**：
> 很多文档把二者统称为 “Turso”，但它们是**两个完全不同的代码仓库**：
> - **`tursodatabase/libsql`** 是基于 SQLite C 源码的开源 Fork，包含 `sqld`（`libsql-server`），久经生产验证，但仍继承 SQLite 传统单写锁模型；
> - **`tursodatabase/turso`** 是前身为 **Limbo** 的纯 Rust 从零重写引擎，兼容 SQLite SQL 方言与文件格式，主打原生异步 I/O、MVCC 并发写和内置页级加密。选型时请按“要绝对稳（libSQL）”还是“要前沿并发与内置加密（Turso Database）”明确区分，切勿盲目把 `pre` 预发布标签直接上关键账务库。

---

## 二、SQLite 3.55.0 底层调优与 Litestream v0.5 LTX 复制链路

把裸 SQLite 用稳，第一步不是加代理，而是**把 WAL 模式与连接参数设对**；第二步才是挂上 **Litestream `v0.5.21`** 实现秒级 RPO 的无侵入灾备。

![SQLite WAL 并发读写边界与 Litestream v0.5 LTX 分层压缩链路](./02-sqlite-wal-ltx-replication.webp)

### 1. SQLite `3.55.0` 生产级亮点与必备 PRAGMA 基线

2026 年 12 月 7 日发布的 **SQLite `3.55.0`** 对生产运维非常友好：
- 新增 **`SQLITE_LIMIT_CTES`** 运行时/编译时限制，防止恶意或失控的复杂 CTE（包括 Agent 生成的递归查询）把 CPU/内存打满；
- 默认 **`SQLITE_MAX_MMAP_SIZE`** 提升至 **64 GiB**，在大内存机器上配合合理 `mmap_size` 显著减少 `read()` 系统调用；
- **`PRAGMA integrity_check`** 可检测部分索引（Partial Index）中的多余条目，**`PRAGMA quick_check`** 可检测 `WITHOUT ROWID` 表主键乱序；
- CLI 新增 **`.safe`** 安全模式（`.recover` 导出脚本现已自动启用）以及 **`.if` / `.elseif` / `.else` / `.endif` / `--runtests`** 和 `capable(X)` 函数，方便在 CI 里直接用纯 CLI 脚本校验数据库迁移。

每个新建数据库连接（**注意：`busy_timeout`、`synchronous`、`foreign_keys`、`cache_size` 等大多是连接级设置，不是持久化建表属性**）建议统一初始化以下基线：

```sql
-- 持久化属性：只需对数据库文件执行一次，但启动时幂等执行更稳妥
PRAGMA journal_mode = WAL;          -- 开启预写日志：读写互不阻塞，支持多读一写
PRAGMA auto_vacuum = INCREMENTAL;   -- 允许按需回收空闲页，避免文件只涨不缩

-- 连接级属性：每个业务连接打开时都必须执行
PRAGMA synchronous = NORMAL;        -- WAL 模式下兼顾性能与崩溃安全（掉电最多丢最后未 checkpoint 事务）
PRAGMA busy_timeout = 5000;         -- 遇到写锁等待 5 秒再抛 SQLITE_BUSY，而非立刻失败
PRAGMA foreign_keys = ON;           -- SQLite 默认关闭外键约束！务必显式开启
PRAGMA cache_size = -64000;         -- 负数代表 KB：为当前连接分配约 64 MiB 页缓存
PRAGMA temp_store = MEMORY;         -- 排序/临时表放内存，降低磁盘写放大
PRAGMA mmap_size = 268435456;       -- 256 MiB 内存映射（按宿主机空闲内存调整）
PRAGMA wal_autocheckpoint = 1000;   -- 每积累 1000 页（默认 4 KiB 约 4 MiB）尝试自动 checkpoint

-- 应用关闭或定时维护任务执行一次，帮助查询规划器保持统计信息新鲜
PRAGMA optimize;
```

> [!WARNING]
> **写事务必须用 `BEGIN IMMEDIATE`，不要用默认 `BEGIN`（DEFERRED）**：
> 在 WAL 模式下，如果两个连接同时用默认 `BEGIN` 开启读事务，随后都试图升级为写事务（`UPDATE`/`INSERT`），SQLite 会**立刻跳过 `busy_timeout` 直接抛出 `SQLITE_BUSY`**（死锁预防机制），哪怕你设了 30 秒超时也没用！凡是包含写入的事务，一律显式写 `BEGIN IMMEDIATE;`。

### 2. Litestream `v0.5.21` 核心变化：从 WAL 切换到 LTX 分层压缩

Litestream `v0.5.x` 是自项目诞生以来最大的一次架构重写，彻底解决了旧版 `v0.3.x` 在高频写入下“恢复时要按顺序回放成千上万个小 WAL 段”的痛点：

- **LTX（Litestream Transaction Log）格式**：原本源自 LiteFS，将按页排序的修改帧与单调递增的事务 ID（TXID）打包，天然支持**分层压缩（Hierarchical Compaction）**——默认在 L0（原始增量）→ L1（30 秒窗口）→ L2（5 分钟窗口）→ L3（1 小时窗口）之间后台合并，并支持将全量快照直接上传至 **L9** 减少合并开销。灾难恢复时通常只需拉取约十几个合并后的 LTX 文件即可快速还原任意时间点（PITR）；
- **纯 Go SQLite 驱动**：从 CGO 依赖的 `mattn/go-sqlite3` 切换为 `modernc.org/sqlite`，跨平台静态编译容器镜像再也不踩 libc 坑；
- **CLI 与配置语义变化**：
  - 旧的 `litestream wal` 命令已更名为 **`litestream ltx`**；
  - `replicas:` 数组简化为单个 **`replica:`** 块（每个数据库强制单一真相源），`snapshot:` 提升到全局顶层；
  - 新增 **NATS JetStream Object Store** 复制目标（`type: nats`），适合不想单独维护对象存储的内网集群；
  - 内置 **MCP Server**：支持独立运行 `litestream mcp` 或在配置文件中设置 `mcp-addr`，直接让 AI 运维助手通过 Unix 控制 Socket 查询复制延迟、预览恢复并执行完整性检查；
  - 实验性 **`litestream-vfs`**：作为 SQLite 可加载扩展，允许只读查询节点直接按页从对象存储读取 LTX 副本，无需提前下载整个 DB 文件。

### 3. 可直接运行的 `litestream.yml`（v0.5.21 + S3 兼容存储）

注意 **`v0.5.21` 的关键行为变更**：AWS SDK 现在优先信任显式配置的 `region:`，不再自动探测桶所在区域。若桶区域与环境默认不一致，必须显式钉死 `region:`（自定义 S3 兼容存储如 Cloudflare R2、RustFS、SeaweedFS 可搭配 `endpoint` 与 `force-path-style: true`）。

```yaml
# /etc/litestream.yml (Litestream v0.5.21+)
# 凭证推荐通过环境变量注入，避免明文落盘
access-key-id: ${AWS_ACCESS_KEY_ID}
secret-access-key: ${AWS_SECRET_ACCESS_KEY}

# 可选：开启内嵌 MCP 端点供受控运维 Agent 只读查状态（务必只监听本地回环或内网）
mcp-addr: "127.0.0.1:8550"

# 全局增量同步间隔
sync-interval: 1s

# 全局全量快照策略（v0.5+ 为顶层块）
snapshot:
  interval: 24h
  retention: 168h   # 保留 7 天可回溯历史

# LTX 分层压缩时间窗口
levels:
  - interval: 30s   # L1
  - interval: 5m    # L2
  - interval: 1h    # L3

# 单数据库严格对应单个 replica（单一真相源）
dbs:
  - path: /var/lib/myapp/app.db
    replica:
      type: s3
      bucket: my-sqlite-backups
      path: prod/app-db
      region: us-west-2                    # v0.5.21 务必显式钉死真实 Region
      endpoint: https://s3.example.local   # 对接自建 RustFS / SeaweedFS / R2 时填写
      force-path-style: true               # 非 AWS S3 兼容存储通常需要开启
      part-size: 10MB
      concurrency: 5
```

配套的体检、运行、只读查库与恢复校验命令：

```bash
# 1. 上线前体检：检查重复/未知 YAML 字段、旧环境变量，并校验 S3 ListObjectsV2 与 Region
litestream doctor -config /etc/litestream.yml -check-s3
# 若检测出 Region 未固定，可让 doctor 自动回写修复
litestream doctor -config /etc/litestream.yml -fix

# 2. 作为主进程拉起业务服务并伴随流式复制（优雅退出时自动协调）
litestream replicate -config /etc/litestream.yml -exec "/usr/local/bin/myapp"

# 3. 演练恢复到指定临时路径并做完整性校验（切勿只在事故当天第一次执行！）
litestream restore -config /etc/litestream.yml -o /tmp/restore-check.db /var/lib/myapp/app.db
sqlite3 /tmp/restore-check.db "PRAGMA integrity_check;"

# 4. 启动独立 stdio MCP Server 排查复制与恢复预览
litestream mcp -config /etc/litestream.yml

# 5. 查看 LTX 分层文件与时间戳（取代旧版 litestream wal）
litestream ltx -config /etc/litestream.yml /var/lib/myapp/app.db
```

---

## 三、架构深潜：libSQL vs Turso Database（Rust）vs rqlite v10

当“单机 + S3 备份”不够用——比如你需要在多台机器之间读本地低延迟副本、需要多写者并发吞吐，或者要求挂掉任意一台主机业务不断——就需要进入另外三套引擎的领地。

![libSQL、Turso Database（Rust）与 rqlite v10 底层架构对比](./03-turso-vs-libsql-vs-rqlite-arch.webp)

### 1. libSQL（`libsql-server v0.24.32`）：稳健的生产级网络化 SQLite

`sqld` 给单文件 SQLite 补齐了两项最关键的生产能力：
1. **HTTP / Hrana 远程协议**：无状态边缘函数（Serverless / Workers）无需挂载共享磁盘即可通过连接池访问数据库；
2. **嵌入式副本（Embedded Replicas）**：在应用进程本地持有一份实时同步的 SQLite 文件——**读走本地微秒级内存/磁盘，写自动转发至主节点**，并支持按命名空间创建大量隔离租户库。

自建 Docker Compose 起步模板：

```yaml
# docker-compose.libsql.yml
services:
  sqld:
    image: ghcr.io/tursodatabase/libsql-server:v0.24.32
    container_name: libsql-primary
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8080"   # 默认仅绑定本机，外层走反向代理 + TLS
    volumes:
      - sqld-data:/var/lib/sqld
    environment:
      SQLD_NODE: primary
      SQLD_DB_PATH: /var/lib/sqld/data.db
      SQLD_HTTP_LISTEN_ADDR: 0.0.0.0:8080
      # 生产环境务必启用 JWT 公钥鉴权，禁止无鉴权裸奔
      # SQLD_AUTH_JWT_KEY_FILE: /etc/sqld/jwt_pub.pem

volumes:
  sqld-data:
```

### 2. Turso Database（原 Limbo，`tursodatabase/turso`）：纯 Rust 重写与 `BEGIN CONCURRENT`

如果说 libSQL 是给 SQLite 穿上现代宇航服，那 **Turso Database** 就是用 Rust 重新造了一台兼容 SQLite 格式的引擎。2026 年它最引人注目的两项原生特性是：

- **MVCC + `BEGIN CONCURRENT`**：彻底打破 SQLite 单写锁上限。修改**不重叠行**的多个写事务可以真正并行提交；一旦两个并发事务撞在同一行，后者提交时会收到冲突错误（如 `SQLITE_BUSY` / `BusySnapshot` / `conflict`），由业务层执行带退避的事务重试；
- **原生页级 AEAD 加密**：不依赖闭源商业扩展，直接利用 SQLite 每 4 KiB 页的预留空间存 Nonce 与 Tag，支持 **AEGIS-256**（高性能）与 **AES-256-GCM**（合规标准），主数据库文件和 WAL 同步加密，密钥只驻留内存不落盘。

本地体验实验性 MVCC 与并发事务写法（注意：开源自建核心目前仍处于 `v0.9.0-pre.x` 演进阶段，上线前请按业务 SLA 压测）：

```bash
# 本地启动支持实验性 MVCC 的开发库（或云端使用 turso db create --tursodb <name>）
turso dev --experimental-mvcc
```

```sql
-- 开启 MVCC 日志模式后使用乐观并发写事务
PRAGMA journal_mode = 'mvcc';

BEGIN CONCURRENT;
UPDATE inventory SET quantity = quantity - 1 WHERE item_id = 42 AND quantity > 0;
INSERT INTO orders (item_id, user_id) VALUES (42, 7);
COMMIT;
-- 注意：应用层必须捕获 conflict / SQLITE_BUSY / BusySnapshot 并执行幂等重试
```

### 3. rqlite `v10.10.2`：自带 Raft 多数派共识的“零运维小集群”

当你需要“**3 台便宜 VPS 组成抗单点宕机关系型数据库，且不想伺候 PostgreSQL Patroni + etcd + PgBouncer**”时，**rqlite `v10.10.2`**（MIT，2026 年 12 月 15 日发布）几乎没有同级对手：

- **为什么 2026 年的 `v10.10.x` 特别值得信赖？** 早期把 SQLite 塞进 Raft 状态机最大的隐患是“主从节点执行非确定性 SQL 产生静默分叉”。2026 年 12 月的三连补丁彻底堵死了这些口子：
  - `v10.10.0`：不再靠脆弱的正则改写 SQL，而是给每条写请求附加**确定性随机种子**，确保 `RANDOM()` 与 `RANDOMBLOB()` 在所有节点算出完全一致的值；
  - `v10.10.1`：升级内置 **SQLite `3.55.0`**，给自动 `rowid` 分配也引入种子控制，并刷新了内置 Web Console；
  - `v10.10.2`：把原本各节点异步执行的自动 **`ANALYZE`** 纳入 Raft 日志，消除跨节点状态漂移隐患；
- **自带 `/console` 状态台与 CRC32 校验**：v10 起开箱内置可视化状态控制台（`http://<node>:4001/console`）直观查看 TLS 状态、Leader 与集群成员健康度，并支持直连 S3 做自动快照备份。

快速启动与 HTTP API 验证：

```bash
# 本地单节点快速体验（生产环境应部署 3 或 5 节点奇数集群并启用 TLS 与 basic/cert 鉴权）
docker run -d --name rqlite-dev \
  -p 127.0.0.1:4001:4001 \
  rqlite/rqlite:10.10.2

# 写操作走 /db/execute（经 Raft 多数派提交）
curl -sS -XPOST 'http://127.0.0.1:4001/db/execute?pretty' \
  -H 'Content-Type: application/json' \
  -d '["CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)", ["INSERT OR REPLACE INTO kv VALUES (?, ?)", "engine", "rqlite-10.10.2"]]'

# 读操作走 /db/query（可按 level=none/weak/strong 权衡延迟与线性一致性）
curl -sS -G 'http://127.0.0.1:4001/db/query?pretty&level=weak' \
  --data-urlencode 'q=SELECT * FROM kv'
```

### 4. PGlite `v0.6.4`：当你的需求其实是“嵌入式 PostgreSQL”

别硬拿 SQLite 模拟 JSONB GIN 索引、PostGIS 空间查询或 `pgvector`。**PGlite `v0.6.4`**（Apache 2.0）把完整的 PostgreSQL 编译成了轻量 WASM，支持浏览器 `idb://` IndexedDB 持久化、Node.js 本地零依赖运行（写单元测试再也不用等 Docker 启动 PG 容器！），并且把 `initdb` 从核心二进制中拆离以加速冷启动，同时支持 **`pgvector`、`PostGIS`、`Apache AGE`** 与 `@electric-sql/pglite-sync` 实时增量同步。

```bash
npm install @electric-sql/pglite
```

```javascript
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite/vector';

// 浏览器用 idb:// 持久化，Node 单测可直接传入 memory:// 或本地目录路径
const db = await PGlite.create({
  dataDir: 'idb://local-rag-demo',
  extensions: { vector },
});

await db.exec('CREATE EXTENSION IF NOT EXISTS vector;');
await db.exec(`
  CREATE TABLE IF NOT EXISTS docs (
    id SERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    embedding vector(3)
  );
`);

await db.query(
  'INSERT INTO docs (title, embedding) VALUES ($1, $2), ($3, $4)',
  ['SQLite WAL', '[0.9, 0.1, 0.2]', 'PGlite WASM', '[0.2, 0.8, 0.6]'],
);

const { rows } = await db.query(
  'SELECT id, title, embedding <-> $1 AS distance FROM docs ORDER BY distance ASC LIMIT 2',
  ['[0.85, 0.15, 0.2]'],
);
console.log(rows);
```

---

## 四、生产部署决策矩阵与五条绝对红线

选错工具最多浪费两周，踩中以下红线则会直接丢数据或半夜宕机。上线前逐条对照这张图和检查清单自查：

![生产级嵌入式数据库决策矩阵与五条高可用安全红线](./04-production-decision-and-redlines.webp)

### 五条必须写进团队规范的生产红线

1. **严禁把 SQLite / WAL 文件放在 NFS、SMB 或跨节点共享网络盘上**
   SQLite 的 WAL 共享内存文件（`-shm`）依赖 POSIX 本机文件锁与共享内存语义；一旦跨网络文件系统，锁失效会造成静默页损坏。多节点部署要么改用 **rqlite `v10.10.2`** / **libSQL `sqld`** 走网络协议，要么上真正的服务端 PostgreSQL。
2. **所有写事务必须显式 `BEGIN IMMEDIATE`，并固定读写连接池策略**
   避免 `BEGIN`（DEFERRED）从读升级为写时无视 `busy_timeout` 直接报 `SQLITE_BUSY`。典型优化模式是**单写连接池（Pool Size = 1）+ 多读连接池（Read-Only）**，把争用收敛在应用层队列里，尾延迟反而更稳。
3. **严防长生命周期读事务撑爆 `-wal` 文件**
   只要存在一个未提交或长时间扫描的读事务，SQLite 的 `checkpoint` 就无法把旧帧写回主库，`-wal` 文件会膨胀到几 GB 乃至打满磁盘。务必限制单条查询超时、避免在事务内等待外部 LLM API 或 HTTP 调用，并监控 `-wal` 文件大小告警。
4. **备份不等于可恢复——固定 Region、隔离凭证并定期自动化演练**
   - 升级 **Litestream `v0.5.21`** 后第一时间跑 `litestream doctor -check-s3`，固定真实 `region:`；
   - 给备份进程配置仅允许对指定 prefix 执行 `PutObject`/`GetObject`/`ListBucket` 的最小权限凭证，**不要给 `DeleteBucket`**；
   - 每周在 CI/定时任务里执行一次 `litestream restore` → `PRAGMA integrity_check;` → 行数抽检；未经恢复演练的备份视同不存在。
5. **收紧查询安全边界并把控制面撤出公网**
   - 若面向 AI Agent 或外部用户提供动态 SQL 能力，升级到 **SQLite `3.55.0`** 并合理设置 **`SQLITE_LIMIT_CTES`**，配合参数化查询杜绝注入与递归 CTE DoS；
   - `litestream` 的 `mcp-addr`、`libsql-server` 的 `8080`、以及 `rqlite` 的 `4001`/`/console` **绝不能无鉴权裸奔在公网**——必须开启 JWT / TLS 双向认证或收进内网反向代理。若存储敏感业务数据，优先启用磁盘加密（LUKS/KMS）或评估 Turso Database 的原生 AEGIS-256 / AES-256-GCM 页级加密。

> [!NOTE]
> **什么时候应该果断“毕业”迁回 PostgreSQL？**
> 当你的系统出现以下任意两个信号，就别再执着于扩展单机 SQLite：① 单库持续写入超过约 1,000–3,000 TPS 且跨表强事务难以分库；② 团队同时需要复杂的列级/行级权限（RLS）、分区表、窗口函数并发分析与重型扩展（`pgvector` + BM25）；③ 需要 10+ 微服务直接连同一个中心库且不想维护额外写入网关。反之，只要还能按**“一租户一库”**或**“一 Agent 一库”**水平拆分，2026 年的 SQLite 生态依然是成本最低、延迟最低、运维最轻松的选择。

---

## 参考与延伸阅读

- [SQLite 3.55.0 Release Notes（2026-12-07）](https://www.sqlite.org/releaselog/3_55_0.html)
- [superfly/litefs（2026-12-16 已归档只读）](https://github.com/superfly/litefs)
- [benbjohnson/litestream v0.5.21 Releases & LTX 文档](https://github.com/benbjohnson/litestream/releases)
- [tursodatabase/libsql 与 tursodatabase/turso（Rust 重写内核）](https://github.com/tursodatabase/turso)
- [rqlite v10.10.2 CHANGELOG](https://github.com/rqlite/rqlite/blob/master/CHANGELOG.md)
- [electric-sql/pglite 文档与 npm `@electric-sql/pglite`](https://github.com/electric-sql/pglite)
