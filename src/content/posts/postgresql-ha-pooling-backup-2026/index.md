---
title: 2026 生产级 PostgreSQL 高可用、连接池与容灾备份实战：Patroni v5.0、CloudNativePG v1.31、PgBouncer 1.26.2、PgDog 与 pgBackRest v2.60 深度选型
published: 2026-12-29T12:00:57+08:00
description: "别让单点主库、连接风暴、脑裂写入与未演练的备份毁掉线上业务：基于 2026 年 12 月最新稳定生态（PostgreSQL 19.0、Patroni v5.0.0、CloudNativePG v1.31.0、PgBouncer 1.26.2、PgDog v0.1.68、pgBackRest v2.60.2 与 Barman v3.21），用 4 张中文图解拆透四层生产架构、可运行配置模板、CVE-2026-145683 紧急安全升级清单与五条容灾红线。"
image: "./cover.webp"
tags: ["PostgreSQL", "Patroni", "CloudNativePG", "PgBouncer", "pgBackRest"]
category: 系统架构
draft: false
---

当你按照前文把业务元数据、全文检索和向量召回都收进单库方案（参见 [2026 一库搞定 AI 混合检索实战：PostgreSQL 19 + pgvector 1.0 + BM25 与 RRF 融合](/posts/postgres-hybrid-search-rag-2026/)）之后，紧接着就会遇到比“选哪个扩展”更要命的问题：**怎么保证这颗承载全部核心数据的 PostgreSQL 心脏扛住故障、高并发短连接与误删灾难？**

很多团队在上线初期只配了一台单节点 PG + 每日 `pg_dump` 定时任务，直到半夜遇到下面任一事故才开始补课：

- Serverless、微服务或 AI Agent 并发拉起上千条短连接，把 `max_connections` 直接打满，新请求全报错；
- 宿主内核卡顿或跨机房网络抖动，主备双双认为自己可写，触发**脑裂（Split-Brain）**导致时间线分叉、数据覆盖；
- 真正执行灾难恢复时，才发现 S3 里的备份文件早已出现静默页损坏，或者没人知道怎么在 RTO 窗口内完成时间点恢复（PITR）。

站在 **2026 年 12 月底**，开源 PostgreSQL 生产底座刚刚迎来一波极其密集的关键版本更新：

- **PostgreSQL 19.0** 已于 2026 年 11 月 19 日发布（社区同时宣布自 2027 年 2 月 11 日的 `19.1` 起，小版本发布周期将由每季度调整为**每两个月一次**）；
- **Patroni `v5.0.0`**（2026 年 12 月 16 日发布，MIT）：重磅引入**跨站点/机房拓扑感知（`site` / `synchronous_cross_site`）**，同时移除了严格同步模式下隐患极大的 `*` 通配符回退机制；
- **CloudNativePG `v1.31.0`**（2026 年 12 月 10 日发布，Apache-2.0）：支持原生 OTLP 日志直推与 Pod 原地扩缩容，默认适配 PostgreSQL 19 镜像——并明确宣告这是**最后一版内置 Barman Cloud 支持的次版本**；
- **PgBouncer `v1.26.2`**（2026 年 12 月 15 日发布，ISC）：一次性修复 **10 个高危安全漏洞**（`CVE-2026-145678` ~ `CVE-2026-145687`），其中 **`CVE-2026-145683`** 在事务/语句池模式下可致跨用户执行任意 SQL（CVSS 9.9）；
- **PgDog `v0.1.68`**（2026 年 12 月，AGPL-3.0）：Rust 编写的新一代协议感知代理，把多核连接池、读写分离、透明分片与基于逻辑复制的在线重分片（Live Resharding）装进一个二进制；
- **pgBackRest `v2.60.2`**（2026 年 12 月 21 日发布，MIT）：`v2.60` 主线起默认开启 `checksum-page-error` 在恢复阶段阻断页校验损坏，并新增 GCS Workload Identity Federation、对象存储预取与 OpenSSL 4 支持；
- **Barman `v3.21.0`**（GPL-3.0，3.20+ 要求 Python 3.12+）与 **`plugin-barman-cloud v0.16.0`**（Apache-2.0）：承接 Kubernetes 环境下插件化云备份标准。

这篇文章用 **4 张 Retina 中文图解**、**可直接落地的配置模板**、**核心选型矩阵** 和 **五条生产安全红线**，带你一次搭建可观测、可自愈、可演练的 PostgreSQL 生产底座。

---

## 一、生产级 PostgreSQL 四层高可用全景

把高可用当成“配一个主从复制就行”，是线上事故最常见的根源。真正的生产级 PostgreSQL 必须把**连接路由、共识选主、数据复制与异地容灾**拆成职责清晰的四层：

![生产级 PostgreSQL 四层高可用架构全景](./01-pg-production-four-layers.webp)

1. **入口与连接池层（隔离风暴与拓扑变化）**：PostgreSQL 采用多进程模型，每个空闲连接都会占用独立后端进程与内存，且频繁建连开销高昂。应用侧应一律经由 `PgBouncer` 或 `PgDog` 复用连接，配合故障切换后的平滑重连。
2. **高可用与控制层（仲裁与自隔离）**：在物理机 / VM 环境用 `Patroni + etcd`（配合 Linux Watchdog 硬件或 `softdog` 内核级自隔离）；在 Kubernetes 环境优先交给 `CloudNativePG` Operator 直接基于 K8s API 协调角色与 Pod 生命周期。
3. **数据与复制层（定义 RPO 边界）**：同城可用区通过同步流复制保障 **RPO = 0**，跨地域灾备走异步流复制避免拖垮主库写延迟，异常恢复则依靠 `pg_rewind` 快速回滚分叉 WAL。
4. **备份与容灾层（兜住人为误删与硬件灾难）**：流复制无法防范 `DROP TABLE` 或恶意覆盖（误操作会毫秒级同步到所有备库）。必须通过 `pgBackRest` 或 `Barman / plugin-barman-cloud` 将全量/块增量与连续 WAL 归档至独立对象存储（参见 [2026 自建 S3 对象存储迁移实战：MinIO 归档之后，RustFS 1.1、SeaweedFS 4.59 与 Garage v2.6 深度选型](/posts/self-hosted-s3-minio-rustfs-seaweedfs-garage-2026/)），并定期自动执行恢复演练。

---

## 二、核心组件选型矩阵（2026 年 12 月最新稳定版）

![2026 PostgreSQL 高可用、连接池与备份六大组件选型矩阵](./02-ha-pooling-backup-matrix.webp)

| 层级 | 组件与最新版 | 协议 | 运行形态 | 核心优势 | 关键边界 / 2026 注意事项 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **高可用（VM/裸金属）** | **Patroni `v5.0.0`** | MIT | Python + DCS（`etcd` 等） | 事实标准；5.0 新增 `site` 感知与 `synchronous_cross_site` | 移除严格同步模式 `*` 回退；`leader` 切换期状态改为 `promoted` |
| **高可用（Kubernetes）** | **CloudNativePG `v1.31.0`** | Apache-2.0 | K8s Operator | 无需独立 `etcd`；声明式库/角色、Pod 原地扩缩容、原生 OTLP 日志 | **最后支持内置 Barman Cloud 的次版本**，`v1.32.0` 彻底移除 |
| **轻量连接池** | **PgBouncer `v1.26.2`** | ISC | C 单线程事件循环 | 内存占用极低、协议级预处理稳定、经受二十年生产考验 | **不含读写分离与分片**；低于 `1.26.2` 受 10 个高危 CVE 影响 |
| **路由/分片池** | **PgDog `v0.1.68`** | AGPL-3.0 | Rust 多核异步 | 读写分离、透明分片、跨分片聚合、逻辑复制在线重分片 | 对外提供托管改版服务需遵守 AGPL-3.0 开源义务 |
| **主力备份（VM/混合）** | **pgBackRest `v2.60.2`** | MIT | C 并行引擎 | 高吞吐多线程 S3 压缩归档、增量/差分/块增量、GCS WIF | `v2.60+` 默认开启 `checksum-page-error=y`，恢复时遇坏页立即报错 |
| **备份（K8s/企业）** | **Barman `v3.21.0` / `plugin-barman-cloud v0.16.0`** | GPL-3.0 / Apache-2.0 | Python 3.12+ / CNPG-I 插件 | 块级增量云备份、`local-to-cloud`；CNPG 官方推荐插件 | Barman 3.20+ 强制要求 **Python 3.12+** |

> [!TIP]
> **给中小团队的“最少组件”决策公式**
> - **物理机 / 云主机部署**：`Patroni v5.0`（3 节点 `etcd`）+ `PgBouncer 1.26.2` + `pgBackRest v2.60.2` -> S3 兼容存储，全部宽松开源协议（MIT / ISC），零许可证心智负担。
> - **Kubernetes 部署**：`CloudNativePG v1.31.0` + `plugin-barman-cloud v0.16.0`（自带连接池 CR 支持底层管理 PgBouncer，且可直接把 PostgreSQL 日志通过 OTLP 推入 [自建可观测性栈 VictoriaLogs / SigNoz / OpenObserve](/posts/self-hosted-observability-stack-2026/)）。
> - **单主库遇到写入瓶颈但不想重做业务 SQL**：在现有 PG 前置引入 `PgDog` 先做读写分离与多核池化，再按需对核心大表开启透明分片。

---

## 三、高可用核心：Patroni v5.0 拓扑感知与脑裂防护

高可用架构最怕两件事：一是跨机房同步复制选错了节点，导致写延迟从 1 ms 暴涨到 40 ms；二是发生网络分区时旧主库没及时停写，制造出无法自动合并的脑裂。

下面这张图完整拆解了 **Patroni v5.0** 从正常续租、分区失联、`softdog` 强制隔离到 `pg_rewind` 回归集群的全链路：

![Patroni v5.0 脑裂防护、Watchdog 自隔离与跨机房选主流程](./03-patroni5-failover-splitbrain.webp)

### 3.1 Patroni v5.0 三大关键变化与破坏性变更

1. **站点感知（`site` / `PATRONI_SITE`）**：为每个节点打上机房/可用区标签后，克隆建备（bootstrap / `reinit`）优先挑同站点源节点；自动故障转移在复制位置平手时优先提升旧主同站点备库；手工切换可用 `patronictl switchover --site dc2` 或按站点过滤 `patronictl list --site dc1`。
2. **`synchronous_cross_site` 跨站点同步策略**：支持 `any`（默认）、`prefer_local`、`prefer_remote`、`local_only`、`remote_only`、`balanced` 六种模式，可以在 DCS 中动态修改而无需重启数据库。
3. **重大破坏性变更——移除 `*` 通配符回退**：
   - 在 Patroni 5.0 之前，开启 `synchronous_mode_strict: true` 时若没有健康的同步备库，Patroni 会退回写入 `synchronous_standby_names = '*'`，导致任何滞后备库、`nosync` 节点甚至 `pg_receivewal --synchronous` 都能放行事务提交，静默削弱安全边界。
   - **v5.0.0 彻底删掉了这一回退**：只有被 Patroni 内部状态明确登记的同步备库才能确认提交。升级前务必核查你的备库拓扑与外部接收端！

> [!WARNING]
> **升级 Patroni v5.0 前必查的两项行为变化**
> 1. **PostgreSQL 17+ 逻辑槽清理**：升级后首个 HA 周期内，备库可能会自动删除非临时、未激活且满足 `failover=true` 与 `synced=false` 的逻辑复制槽（会绕过 `ignore_slots` 与 `pause` 模式）。
> 2. **角色状态字符串调整**：`/cluster` REST API 和 `patronictl list` 在提升完成前会把节点状态报告为 **`promoted`** 而非 `leader`。如果外部负载均衡健康检查或自动化脚本严格匹配 `"leader"`，请先兼容调整。

### 3.2 可运行的 Patroni v5.0 `patroni.yml` 模板（同城双中心示例）

```yaml
scope: prod-pg-cluster
namespace: /service
name: pg-dc1-node1

# Patroni v5.0 站点元数据（修改需重启 Patroni；须全部节点升到 5.0 后再启用）
site: dc1

restapi:
  listen: 0.0.0.0:8008
  connect_address: 10.10.1.11:8008

etcd3:
  hosts:
    - 10.10.0.10:2379
    - 10.10.0.11:2379
    - 10.10.0.12:2379

# 硬件/内核级自隔离防脑裂：需预先加载 modprobe softdog
watchdog:
  mode: required
  device: /dev/watchdog
  safety_margin: 5

bootstrap:
  dcs:
    ttl: 30
    loop_wait: 10
    retry_timeout: 10
    maximum_lag_on_failover: 1048576
    synchronous_mode: true
    synchronous_mode_strict: false
    synchronous_node_count: 1
    # 仅选同站点备库作同步确认，兼顾低延迟与本地 RPO=0
    # 如需跨机房强一致可改为 remote_only 或 balanced
    synchronous_cross_site: local_only
    postgresql:
      use_pg_rewind: true
      use_slots: true
      parameters:
        wal_level: logical
        max_connections: 200
        shared_buffers: 4GB
        archive_mode: "on"
        archive_command: "pgbackrest --stanza=prod archive-push %p"
        archive_timeout: 60s

postgresql:
  listen: 0.0.0.0:5432
  connect_address: 10.10.1.11:5432
  data_dir: /var/lib/postgresql/19/data
  bin_dir: /usr/lib/postgresql/19/bin
  pgpass: /var/lib/postgresql/.pgpass
  authentication:
    replication:
      username: replicator
      password: <REPLACE_REPLICATION_PASSWORD>
    superuser:
      username: postgres
      password: <REPLACE_SUPERUSER_PASSWORD>
    rewind:
      username: rewind_user
      password: <REPLACE_REWIND_PASSWORD>
```

集群上线后，你可以动态调整跨站点同步策略而无需重启 PG：

```bash
# 查看 dc1 站点内的成员拓扑与复制延迟
patronictl -c /etc/patroni/patroni.yml list --site dc1

# 演练计划内无损切主到 dc2 站点
patronictl -c /etc/patroni/patroni.yml switchover --site dc2

# 线上热修改 synchronous_cross_site 等 DCS 参数
patronictl -c /etc/patroni/patroni.yml edit-config
```

### 3.3 Kubernetes 首选：CloudNativePG v1.31 + `plugin-barman-cloud`

如果你在 Kubernetes 上跑 PostgreSQL，**CloudNativePG（CNPG）`v1.31.0`** 的优势在于彻底免除了自建外部 `etcd` 集群，直接用 K8s API 做选主，并在 1.31 版本补齐了 **原生 OpenTelemetry（OTLP）日志导出**（无需额外 DaemonSet）和 **Pod 原地 CPU/内存扩缩容**。

> [!IMPORTANT]
> **切勿再新建 `spec.backup.barmanObjectStore` 内置配置！**
> `CloudNativePG v1.31.0` 是最后一版包含内置 Barman Cloud 支持的次版本，**`v1.32.0` 将彻底移除**。新集群请直接采用 CNPG-I 架构下的 `plugin-barman-cloud`（`v0.16.0`），通过 mTLS 与 Operator 通信。

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: s3-backup-creds
  namespace: db
type: Opaque
stringData:
  ACCESS_KEY_ID: "<REPLACE_S3_ACCESS_KEY>"
  ACCESS_SECRET_KEY: "<REPLACE_S3_SECRET_KEY>"
---
apiVersion: barmancloud.cnpg.io/v1
kind: ObjectStore
metadata:
  name: prod-s3-store
  namespace: db
spec:
  retentionPolicy: "30d"
  configuration:
    # 兼容 AWS S3、RustFS、SeaweedFS 或 Garage
    destinationPath: "s3://pg-backups-prod/cnpg/"
    endpointURL: "https://s3.example.internal"
    s3Credentials:
      accessKeyId:
        name: s3-backup-creds
        key: ACCESS_KEY_ID
      secretAccessKey:
        name: s3-backup-creds
        key: ACCESS_SECRET_KEY
    wal:
      compression: gzip
    data:
      compression: gzip
---
apiVersion: postgresql.cnpg.io/v1
kind: Cluster
metadata:
  name: prod-pg
  namespace: db
spec:
  instances: 3
  postgresql:
    parameters:
      shared_buffers: "2GB"
      max_connections: "200"
  plugins:
    - name: barman-cloud.cloudnative-pg.io
      isWALArchiver: true
      parameters:
        barmanObjectName: prod-s3-store
  storage:
    size: 50Gi
---
apiVersion: postgresql.cnpg.io/v1
kind: Backup
metadata:
  name: prod-pg-manual-full
  namespace: db
spec:
  cluster:
    name: prod-pg
  method: plugin
  pluginConfiguration:
    name: barman-cloud.cloudnative-pg.io
```

---

## 四、连接池与透明路由：PgBouncer 1.26.2 vs PgDog v0.1.68

### 4.1 为什么 2026 年 12 月必须立刻排查 PgBouncer 版本？

2026 年 12 月 15 日发布的 **PgBouncer `1.26.2`**（代号 “Ten for the price of one”）是近年来最紧迫的 PostgreSQL 生态安全更新，一次修补了 `CVE-2026-145678` ~ `CVE-2026-145687` 共 **10 个安全漏洞**：

- **`CVE-2026-145683`（CVSS 9.9，严重）**：在 **`transaction` 或 `statement` 池模式**下，若客户端仍在向后端半途转发数据包，连接可能被提前归还到连接池，剩余字节会直接漏入下一个复用该后端连接的其他用户会话，导致**跨用户执行任意 SQL**（默认 `session` 模式不受影响）；
- **`CVE-2026-145678`（影响 1.6.0–1.26.1）**：当 `auth_query` 对过期或无密码账号返回 `NULL` 时，PgBouncer 错误缓存了字面量 `"md5"` 作为密码，导致未认证攻击者仅凭用户名即可用 `"md5"` 登录；
- **`CVE-2026-145680`（SCRAM 空密码绕过）**：在 `scram-sha-256` 下允许空密码登录存储密码为空的用户；
- **`CVE-2026-145681`（影响 1.21.0–1.26.1）**：开启 `max_prepared_statements` 时，处理 `Parse` 消息发生 OOM 会触发双重释放（double-free），并可能把状态失步的后端连接放回连接池；
- **`CVE-2026-145682`（`auth_query` 竞态提权）**：客户端可能在解绑 `auth_user` 辅助连接前提前完成登录，使后续查询以高权限 `auth_user` 身份执行。

下面是一份加固后的 `pgbouncer.ini` 事务池生产模板（注意：需要客户端驱动使用**协议级**预处理语句，而非裸文本 SQL `PREPARE`）：

```ini
[databases]
app_prod = host=10.10.1.5 port=5432 dbname=app_prod

[pgbouncer]
listen_addr = 0.0.0.0
listen_port = 6432
auth_type = scram-sha-256
auth_file = /etc/pgbouncer/userlist.txt

pool_mode = transaction
max_client_conn = 2000
default_pool_size = 40
min_pool_size = 10
reserve_pool_size = 10
reserve_pool_timeout = 3

# 1.21+ 支持事务模式协议级预处理语句（务必升级至 >= 1.26.2）
max_prepared_statements = 200

# 防御空闲/僵尸事务霸占连接槽
server_idle_timeout = 300
query_wait_timeout = 15
client_idle_timeout = 120
admin_users = pgbouncer_admin
```

### 4.2 什么时候从 PgBouncer 转向 PgDog（或 PgCat）？

`PgBouncer` 永远是单库纯连接池的极简王者，但它天生是单线程进程，也不理解 SQL 读写语义。如果你的业务开始遇到以下任一瓶颈，**`PgDog v0.1.68`**（Rust 多核、协议感知，PgCat 原作者的新一代继任者）值得直接纳入评估：

- 需要**应用零改造的自动读写分离**（`INSERT/UPDATE/DELETE` 走主库，`SELECT` 均衡分发至多台只读备库）；
- 需要**多核高吞吐**（单台代理打满 16–64 核而非堆多个 PgBouncer 端口）；
- 规划将来向**透明水平分片**演进：PgDog 内置 SQL 解析器可按 `user_id` / `tenant_id` 哈希路由、在内存中聚合跨分片 `COUNT(*) / SUM() / ORDER BY`，并支持借助 **PostgreSQL 逻辑复制完成零停机在线重分片**。

最小可运行的读写分离 + 2 分片 `pgdog.toml` 示例（需搭配独立 `users.toml` 定义凭据）：

```toml
[general]
port = 6432
default_pool_size = 50

# Shard 0：1 主 + 2 从
[[databases]]
name = "prod"
host = "shard0-primary.example.internal"
port = 5432
role = "primary"
shard = 0

[[databases]]
name = "prod"
host = "shard0-replica1.example.internal"
port = 5432
role = "replica"
shard = 0

[[databases]]
name = "prod"
host = "shard0-replica2.example.internal"
port = 5432
role = "replica"
shard = 0

# Shard 1：1 主 + 2 从
[[databases]]
name = "prod"
host = "shard1-primary.example.internal"
port = 5432
role = "primary"
shard = 1

[[databases]]
name = "prod"
host = "shard1-replica1.example.internal"
port = 5432
role = "replica"
shard = 1

[[databases]]
name = "prod"
host = "shard1-replica2.example.internal"
port = 5432
role = "replica"
shard = 1

[[sharded_tables]]
database = "prod"
column = "tenant_id"
data_type = "bigint"
```

---

## 五、备份与 PITR 实战：pgBackRest v2.60.2 与静默损坏防线

在 VM / 裸金属 / 混合云上，**`pgBackRest v2.60.2`** 依然是综合性能与可靠性最均衡的备份工具。相比 `v2.5x`，**`v2.60` 主线带来了一个极具价值的“安全默认项”：`checksum-page-error=y`**——只要初始化集群时启用了 `--data-checksums`，恢复阶段一旦检测到任意坏页校验失败，pgBackRest 会立即中断报错，防止你把静默损坏的库重新拉起上线。

### 5.1 生产级 `pgbackrest.conf`（S3 兼容存储 + Zstd 并行压缩）

```ini
[global]
repo1-type=s3
repo1-s3-bucket=prod-pg-backups
repo1-s3-endpoint=s3.example.internal
repo1-s3-region=us-east-1
repo1-s3-uri-style=path
repo1-s3-key=<REPLACE_S3_ACCESS_KEY>
repo1-s3-key-secret=<REPLACE_S3_SECRET_KEY>
repo1-path=/pgbackrest

# 保留策略：4 个全量 + 对应增量与连续 WAL，支持任意秒级 PITR
repo1-retention-full=4
repo1-retention-diff=14

# v2.60+ 默认开启：发现页校验和错误时在恢复阶段强硬报错阻断
checksum-page-error=y

# 并行压缩与块增量
compress-type=zst
compress-level=6
process-max=4
start-fast=y
delta=y
archive-async=y
spool-path=/var/spool/pgbackrest

[prod]
pg1-path=/var/lib/postgresql/19/data
```

### 5.2 初始化、备份与自动化恢复校验脚本

```bash
# 1. 首次创建仓库 stanza 并核查 WAL 归档链路
sudo -u postgres pgbackrest --stanza=prod stanza-create
sudo -u postgres pgbackrest --stanza=prod check

# 2. 执行全量备份与日常增量备份（建议全量每周、差异/增量每日）
sudo -u postgres pgbackrest --stanza=prod --type=full backup
sudo -u postgres pgbackrest --stanza=prod --type=incr backup

# 3. 演练 PITR 时间点恢复到隔离沙箱目录（绝不覆盖线上目录！）
sudo -u postgres pgbackrest --stanza=prod \
  --delta \
  --type=time \
  --target="2026-12-28 23:55:00+08" \
  --target-action=promote \
  --pg1-path=/var/lib/postgresql/pitr-verify \
  restore

# 4. 启动隔离实例后，校验核心表行数与索引物理一致性
pg_ctl -D /var/lib/postgresql/pitr-verify -o "-p 55432" start
psql -p 55432 -c "SELECT count(*) FROM pg_tables WHERE schemaname = 'public';"
```

> [!TIP]
> 把上面的第 3、4 步写进每周一次的 CI 定时任务，并把“**恢复耗时（实测 RTO）**”和“**最新可恢复时间差（实测 RPO）**”推送到你的监控看板——同时把备份对象存储桶设为**独立账号 + 版本控制 / Object Lock 不可变锁**，哪怕主库宿主机被勒索或误删凭证，备份依然无法被抹掉。

---

## 六、上线前必核：生产安全与容灾五条红线

结合 2026 年底密集暴露的安全漏洞与破坏性变更，以下五条建议直接打印出来贴在上线 checklist 顶部：

![生产级 PostgreSQL 五条安全与容灾红线](./04-production-five-redlines.webp)

1. **红线 1｜PgBouncer 立刻排查并升至 `>= 1.26.2`**：使用 `transaction` / `statement` 池或 `auth_query` 的实例，必须立刻修补 `CVE-2026-145683`（CVSS 9.9 跨用户 SQL 执行）等 10 个漏洞并重启进程。
2. **红线 2｜Patroni v5.0 升级前审计同步复制与逻辑槽**：确认没有外部脚本或滞后备库依赖已移除的 `*` 回退规则；检查 PG 17+ 备库上 `failover=true, synced=false` 的逻辑槽，并让监控脚本兼容 `promoted` 临时状态。
3. **红线 3｜K8s 环境完成 CNPG 插件化迁移**：`CloudNativePG v1.31.0` 是内置 Barman Cloud 的终点版，务必在升级 `v1.32.0` 前迁至 `plugin-barman-cloud v0.16.0` 并验证新备份可恢复。
4. **红线 4｜启用页校验和与备份防篡改**：新建库必开 `initdb --data-checksums`，备份保持 `checksum-page-error=y`，S3 仓库采用独立只写/不可变桶隔离，严禁把 PostgreSQL `5432`、Patroni `8008` 或 `etcd` `2379` 暴露至公网。
5. **红线 5｜未演练的备份视同无备份**：每季度至少做一次模拟主库宕机的切主与 Watchdog 隔离测试，每周自动跑一次隔离 PITR 演练并记录真实 RTO / RPO；记住 PostgreSQL 19.1 起社区改为**双月小版本发布（2027 年 2 月 11 日开始）**，提前规划滚动小版本升级窗口。

---

## 总结与落地路线图

- **今天就能做的 1 小时止血**：执行 `pgbouncer --version` 核查是否低于 `1.26.2`；检查 `pgbackrest info` 与最近一次 `check` 是否全绿；核对生产实例 `5432` / `8008` / `2379` 是否严格收口在内网。
- **本季度架构升级**：VM 集群按窗口滚动升至 `Patroni v5.0.0` 并补齐 `site` 元数据与 `softdog` Watchdog；K8s 集群把 `CloudNativePG` 备份切换至 `plugin-barman-cloud v0.16.0`；如遇到读写瓶颈或分片规划，在测试环境压测 `PgDog v0.1.68`。
- **长期护城河**：把“每周自动 PITR 恢复演练 + 季度故障注入切主”纳入常规工程节奏——真正让你睡得着觉的，从来不是架构图上画了几台备库，而是你亲眼确认过它能在分钟级无损拉起来。

### 延伸阅读

- **单库检索层实战**：[2026 一库搞定 AI 混合检索实战：PostgreSQL 19 + pgvector 1.0 + BM25（pg_textsearch / ParadeDB）与 RRF 融合](/posts/postgres-hybrid-search-rag-2026/)
- **备份落盘对象存储选型**：[2026 自建 S3 对象存储迁移实战：MinIO 归档之后，RustFS 1.1、SeaweedFS 4.59 与 Garage v2.6 深度选型](/posts/self-hosted-s3-minio-rustfs-seaweedfs-garage-2026/)
- **监控指标与 OTLP 日志聚合**：[2026 自建可观测性栈实战：OpenTelemetry + Grafana Alloy、VictoriaLogs、SigNoz、OpenObserve 与 ClickStack 深度选型](/posts/self-hosted-observability-stack-2026/)
