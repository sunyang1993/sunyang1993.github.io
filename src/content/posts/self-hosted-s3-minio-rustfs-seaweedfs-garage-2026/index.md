---
title: 2026 自建 S3 对象存储迁移实战：MinIO 归档之后，RustFS 1.1、SeaweedFS 4.59 与 Garage v2.6 深度选型
published: 2026-12-28T15:00:56+08:00
description: "MinIO 开源社区版已于 2026 年 2 月 13 日归档只读，最终社区版多项高危 CVE（含 CVE-2026-113466）不再修复：基于 2026 年 12 月最新稳定生态（RustFS v1.1.0、SeaweedFS 4.59、Garage v2.6.0 与 rclone v1.76.1），用 4 张中文图解拆透三大开源 S3 替代路线的架构差异、可运行部署模板、rclone 四阶段无损迁移与复盘 CVE-2026-54917 / CVE-2026-62378 后的五条生产安全红线。"
image: "./cover.webp"
tags: ["S3对象存储", "MinIO", "RustFS", "SeaweedFS", "Garage"]
category: 开源项目
draft: false
---

过去十年，“自建 S3 对象存储”几乎不需要选型——一条 `docker run minio/minio` 走天下。但站在 **2026 年 12 月**，这条默认路径已经彻底走到尽头：继 2025 年底停止向社区发布官方二进制镜像并精简管理控制台之后，上游 `minio/minio` 开源仓库已在 **2026 年 2 月 13 日正式归档**（并在 **4 月 25 日**进入彻底只读锁定状态），全面转向商业版 **MinIO AIStor**。

更棘手的是安全账单：停留在最终社区版 `RELEASE.2025-10-15T17-29-55Z` 的实例，面对 2026 年陆续披露的 **`CVE-2026-113466`**（内嵌控制台硬编码密钥导致的 RCE 风险）、**`CVE-2026-156782`**（`x-minio-fanout-list` 缺失授权校验可覆盖任意对象）、**`CVE-2026-150417`**（管理端 `updateURL` 校验不足）以及 **`CVE-2026-41145` / `CVE-2026-40344`**（无签名分块 trailer 绕过校验），再也等不到社区免费补丁。

好消息是，开源对象存储生态并没有停摆，反而清晰地收敛出了三条成熟路线：

- **RustFS `v1.1.0`**（Apache 2.0，Rust 编写）：2026 年 9 月达成 `1.0.0 GA`，年底演进至 `v1.1.0`。定位最接近 MinIO 的直接平替——无 GC 抖动、Reed-Solomon 纠删码、同构 `xl.meta` 布局思路，并在存储内核原生内置了兼容 **Apache Iceberg REST Catalog** 的 **S3 Tables**；
- **SeaweedFS `4.59`**（Apache 2.0，Go 编写）：老牌高性能分布式存储，靠 Master + Volume 追加写实现海量小文件 `O(1)` 磁盘寻址；热数据多副本 + 冷数据 `RS(10,4)` 纠删码自动分层，同样内置 Apache Iceberg REST Catalog，同时兼顾对象存储与 POSIX 文件挂载；
- **Garage `v2.6.0`**（AGPLv3，Rust 编写）：由 Deuxfleurs 团队维护，面向低资源节点与跨地域（Geo-distributed）容灾场景；**2026 年 11 月底发布的 `v2.6.0`** 正式上线了受 NLnet 资助的**原生 Web 管理 UI** 与官方 Helm Chart，同时宣告 `v1.x`（止步于 `v1.3.1`）正式 EoL，并同步开启面向 S3 版本控制与对象锁的 `v3.0.0` Beta 演进。

如果你正在为上层数据湖、日志可观测性或自建应用挑存储底座，建议把本文与站内三篇专题串联阅读：

- 对接 DuckLake / Apache Iceberg 湖仓分析，见 [2026 现代开源数据栈实战：DuckDB 2.0 LTS、DuckLake 1.1 与 Polars 2.2](/posts/duckdb-2-ducklake-polars-2026/)；
- 承接 Loki、OpenObserve、ClickStack 等冷热日志对象存储，见 [2026 自建可观测性栈实战](/posts/self-hosted-observability-stack-2026/)；
- 在自建 VPS 上编排应用备份与对象桶，见 [2026 自建 PaaS 与容器部署栈实战](/posts/self-hosted-paas-coolify-dokploy-kamal-uncloud-2026/)。

> [!TIP]
> **赶时间同学的一句话选型结论**：
> - **追求 Apache 2.0、想以最小改动平替 MinIO，或跑 AI 训练/数据湖高频读写**：选 **RustFS `v1.1.0`**；
> - **要塞进数亿至数十亿级小文件、需要热冷自动 EC 分层或同时挂载 POSIX**：选 **SeaweedFS `4.59`**（务必高于 `4.30` 以避开 `CVE-2026-54917`）；
> - **单台低配 VPS、Homelab 或跨机房多地部署，追求极低内存与运维极简**：选 **Garage `v2.6.0`**（前提是业务不依赖原生对象锁与 S3 版本控制，且可接受 AGPLv3）。

---

## 一、MinIO 归档时间线与三大开源替代路线全景

决定迁移前，先看清两件事：**继续留在 MinIO 社区版的真实代价**，以及**三套替代品各自解决什么问题**。

![MinIO 社区版归档时间线与三大开源 S3 替代路线](./01-minio-exit-and-three-routes.webp)

把 2026 年 12 月四套方案的核心维度拉齐对比：

| 对比维度 | MinIO 社区版（遗产） | RustFS `v1.1.0` | SeaweedFS `4.59` | Garage `v2.6.0` |
| :--- | :--- | :--- | :--- | :--- |
| **维护状态** | 已归档只读（2026-02-13） | 活跃（2026-09 GA，2026 底 `v1.1.0`） | 活跃（高频周/月度发版） | 活跃（`v1.x` 已 EoL，`v3.0` Beta 中） |
| **开源协议** | AGPLv3（商业转向 AIStor） | **Apache 2.0** | **Apache 2.0** | **AGPLv3** |
| **开发语言** | Go | Rust | Go | Rust |
| **冗余机制** | Reed-Solomon EC | Reed-Solomon EC | 热副本 + 冷 `RS(10,4)` EC | 整块多副本（按 Zone 分布） |
| **S3 高级特性** | 完整（含锁/版本控制） | 高兼容（版本控制/策略/对象锁） | 高兼容（版本控制/对象锁/生命周期） | 聚焦核心 S3（`v2.6` 无原生锁/版本控制） |
| **Iceberg / 表目录** | 仅商业版持续演进 | **内置 S3 Tables（`/iceberg/v1/<bucket>`）** | **内置 Iceberg REST Catalog** | 不内置 |
| **管理界面** | 2025 年已移除社区 UI | 内置 Web Console（`9001`） | Filer / Master 管理页（`8888`/`9333`） | **v2.6 新增原生 Web UI（`3903`）** |
| **内存与部署开销** | 中 | 中（Rust 无 GC 抖动） | 中高（分离 Master/Volume/Filer） | **极低（常见部署 < 1 GB RAM）** |
| **从 MinIO 迁移难度** | — | 低（概念/结构最接近，仍建议走 S3 同步） | 中（需重新规划拓扑与 `s3.json`） | 中（需生成 `GK...` 密钥并改用新布局） |

> [!IMPORTANT]
> **别把“源码能编译”当成“可继续放公网生产”**：
> MinIO 归档后，合规审计（SOC 2 / 等保 / 客户安全评审）会直接标红“使用 EOL 且存在公开未修复 CVE 的组件”。即使暂缓迁移，也必须立刻把旧 MinIO 的管理端口与 S3 端口撤出公网，仅允许内网白名单访问，并在反向代理层拦截带 `STREAMING-UNSIGNED-PAYLOAD-TRAILER` 的异常签名请求。

---

## 二、底层架构拆解：为什么三者的性能与运维手感完全不同？

选存储引擎不能只看官网跑分图，真正决定上线半年后半夜会不会报警的，是它们的**数据路径与元数据组织方式**。

![RustFS、SeaweedFS 与 Garage 底层存储架构对比](./02-storage-architecture-comparison.webp)

### 1. RustFS：为无 GC 与 MinIO 平替而生的 Rust 存储内核

- **设计哲学**：直接用 Rust 重写现代纠删码对象存储内核，消除高并发小对象场景下 Go 运行时的 GC 停顿。社区公开基准测试显示，在 4KB 小对象等高频元数据场景下，RustFS 吞吐最高可达同构 MinIO 部署的约 **2.3 倍**（实际收益取决于 NVMe IOPS 与网络带宽）。
- **磁盘与湖仓能力**：支持多盘 Reed-Solomon 纠删码与 `xl.meta` 风格布局；`v1.0.0 GA` 起在内核层内置 **S3 Tables**，直接通过 `/iceberg/v1/<bucket>` 暴露 Apache Iceberg REST Catalog，DuckDB、Spark、PyIceberg 无需再额外部署独立 Metastore 就能读写 Parquet 表。
- **升级留意点**：`v1.1.0` 优化了分片上传系统调用开销，并收紧了启动期存储池纠删码集合宽度校验。从 `1.0.x` 升级前务必核对各节点磁盘数与环境变量是否一致。

### 2. SeaweedFS：Needle 追加写 + 热冷自动分层的“小文件怪兽”

- **设计哲学**：借鉴 Facebook Haystack 论文，把海量小文件打包追加写入大体积 Volume 文件中，Master 只维护 Volume 级别路由而非每个文件的元数据，从而实现接近 **`O(1)` 的单次磁盘读取**。
- **分层与双模**：热写入默认走副本（低延迟），随后后台异步把冷 Volume 转为 **`RS(10,4)` 纠删码**分片，大幅压低大容量归档盘成本（开源核心已包含基础 EC，企业版则扩展了自定义纠删比与自动位翻转巡检）。同时，它既提供 S3 API（`8333`）与内置 Iceberg REST Catalog，也能通过 Filer 挂载为 POSIX 目录。
- **运维代价**：生产多节点集群需要同时编排 Master（Raft 仲裁）、Volume、Filer（及其底层元数据存储，如 LevelDB/PostgreSQL/Redis）和 S3 Gateway 四类角色，复杂度高于单二进制方案。

### 3. Garage：无主去中心化、专治“小机器与跨机房”

- **设计哲学**：彻底放弃复杂纠删码与重型中心节点，改用**无主对等（P2P）架构 + 一致性哈希环 + LMDB 本地嵌入式元数据**。每个数据块以整块多副本（`replication_factor`）形式跨 Zone 放置，天生能扛住跨地域高延迟和网络分区。
- **极简与边界**：常驻内存轻松压在 **1 GB 以内**，非常适合把 3 台不同可用区或不同云厂商的轻量 VPS 拼成一个抗单机房故障的 S3 集群。但代价同样坦诚：**`v2.6.0` 仍不提供原生 S3 对象锁（Object Lock）与版本控制**（规划在演进中的 `v3.0.0`），并且不支持 AWS 完整版 IAM JSON 策略，而是采用简洁的 Key-Bucket RBAC 授权模型。

> [!NOTE]
> **如果你原本依赖 MinIO 的 WORM 合规锁（Object Lock）做防勒索备份**，请直接从 **RustFS `v1.1.0`** 或 **SeaweedFS `4.59`** 中选择，暂不要把这类备份桶迁入 Garage `v2.6.0`。

---

## 三、三套方案生产起步配置模板（已钉死版本与最小权限）

下面三份模板均遵循两条底线：**钉死明确镜像版本号（禁止 `:latest`）**，以及**所有端口默认仅绑定 `127.0.0.1`**，由上游 HTTPS 反向代理或 WireGuard 组网接入，绝不把裸 HTTP 管理口暴露给公网。

### 方案 A：RustFS `v1.1.0` 单节点起步（Docker Compose）

先在宿主机准备数据目录并授权给容器非 root 用户 `rustfs`（UID/GID `10001:10001`），否则启动时会直接报写入权限错误：

```bash
sudo mkdir -p /srv/rustfs/data /srv/rustfs/logs
sudo chown -R 10001:10001 /srv/rustfs/data /srv/rustfs/logs

# 生成强密钥写入 .env（不要把 .env 提交进 Git）
cat > .env <<EOF
RUSTFS_ACCESS_KEY=rf_$(openssl rand -hex 12)
RUSTFS_SECRET_KEY=$(openssl rand -hex 32)
EOF
chmod 600 .env
```

保存为 `docker-compose.yml`（故意移除官方示例里的 `:-rustfsadmin` 默认弱密码兜底，缺变量立即启动失败）：

```yaml
services:
  rustfs:
    image: rustfs/rustfs:1.1.0
    container_name: rustfs-server
    restart: unless-stopped
    security_opt:
      - "no-new-privileges:true"
    ports:
      - "127.0.0.1:9000:9000"   # S3 API（含 /iceberg/v1/<bucket>）
      - "127.0.0.1:9001:9001"   # Web Console（仅限内网/VPN/SSO 反代）
    environment:
      RUSTFS_VOLUMES: /data
      RUSTFS_ADDRESS: 0.0.0.0:9000
      RUSTFS_CONSOLE_ADDRESS: 0.0.0.0:9001
      RUSTFS_CONSOLE_ENABLE: "true"
      RUSTFS_ACCESS_KEY: ${RUSTFS_ACCESS_KEY:?请先在 .env 中设置强 Access Key}
      RUSTFS_SECRET_KEY: ${RUSTFS_SECRET_KEY:?请先在 .env 中设置强 Secret Key}
      RUSTFS_OBS_LOGGER_LEVEL: info
      RUSTFS_OBS_LOG_DIRECTORY: /logs
    volumes:
      - /srv/rustfs/data:/data
      - /srv/rustfs/logs:/logs
```

> [!WARNING]
> **切勿复用默认凭据 `rustfsadmin / rustfsadmin`**：官方镜像首次启动不会强制要求修改密码，若直接映射到公网 `0.0.0.0:9000`，数小时内就会被自动化脚本接管。

### 方案 B：SeaweedFS `4.59` 单机一体化 + 桶级 IAM（Docker Compose）

先准备只读挂载的 `s3.json`，利用 SeaweedFS 的 `Action:bucket` 语法把业务 Key 锁死在指定桶内（`REPLACE_WITH_*` 请替换为 `openssl rand -hex` 生成的随机串）：

```json
{
  "identities": [
    {
      "name": "bootstrap-admin",
      "credentials": [
        {
          "accessKey": "REPLACE_WITH_ADMIN_ACCESS_KEY",
          "secretKey": "REPLACE_WITH_ADMIN_SECRET_KEY"
        }
      ],
      "actions": ["Admin"]
    },
    {
      "name": "app-reports",
      "credentials": [
        {
          "accessKey": "REPLACE_WITH_APP_ACCESS_KEY",
          "secretKey": "REPLACE_WITH_APP_SECRET_KEY"
        }
      ],
      "actions": [
        "Read:reports",
        "Write:reports",
        "List:reports"
      ]
    }
  ]
}
```

保存 `docker-compose.yml`（生产多节点时把 `master`、`volume`、`filer`、`s3` 拆为独立服务，且**严禁公网暴露 `9333` 与 `8888`**）：

```yaml
services:
  seaweedfs:
    image: chrislusf/seaweedfs:4.59
    container_name: seaweedfs-server
    restart: unless-stopped
    security_opt:
      - "no-new-privileges:true"
    ports:
      - "127.0.0.1:8333:8333"   # S3 API 端口
      - "127.0.0.1:9333:9333"   # Master 管理端口（仅内网）
      - "127.0.0.1:8888:8888"   # Filer HTTP（仅内网）
    volumes:
      - seaweed_data:/data
      - ./s3.json:/etc/seaweedfs/s3.json:ro
    command:
      - "server"
      - "-dir=/data"
      - "-ip.bind=0.0.0.0"
      - "-s3"
      - "-s3.port=8333"
      - "-s3.config=/etc/seaweedfs/s3.json"

volumes:
  seaweed_data:
```

### 方案 C：Garage `v2.6.0` 轻量集群配置与初始化

先生成 `rpc_secret` 与初始 `admin_token`：

```bash
openssl rand -hex 32   # 填入 rpc_secret
openssl rand -base64 32 # 填入 admin_token（或改用环境变量 GARAGE_ADMIN_TOKEN）
```

编写 `garage.toml`（单机测试把 `replication_factor` 改为 `1`，三台及以上跨 Zone 生产节点设为 `3`）：

```toml
metadata_dir = "/var/lib/garage/meta"
data_dir = "/var/lib/garage/data"
db_engine = "lmdb"

replication_factor = 3
consistency_mode = "consistent"

rpc_bind_addr = "[::]:3901"
rpc_public_addr = "192.0.2.10:3901"   # 替换为本机内网/VPN 可达地址
rpc_secret = "REPLACE_WITH_64_HEX_CHARS"

[s3_api]
api_bind_addr = "[::]:3900"
s3_region = "garage"
root_domain = ".s3.example.com"

[admin]
api_bind_addr = "127.0.0.1:3903"      # Admin API + v2.6 原生 Web UI
admin_token = "REPLACE_WITH_STRONG_TOKEN"
```

启动容器后，按顺序完成**拓扑分配 → 建桶 → 建业务 Key → 签发短期 scoped 管理令牌**（而不是长期到处复制全局 `admin_token`）：

```bash
# 1. 查看节点 ID 并分配 Zone 与容量
garage status
garage layout assign -z dc1 -c 200G <NODE_ID_PREFIX>
garage layout apply --version 1

# 2. 建桶并仅授予业务 Key 该桶读写权限
garage bucket create app-assets
garage key create app-assets-rw
garage bucket allow --read --write app-assets --key app-assets-rw

# 3. 为 v2.6 Web UI / 运维脚本签发带过期时间和最小 scope 的令牌
garage admin-token create --expires-in 30d \
  --scope ListBuckets,GetBucketInfo,ListKeys,GetKeyInfo,CreateBucket,CreateKey,AllowBucketKey,DenyBucketKey \
  ops-readonly-ui
```

> [!WARNING]
> **Garage `v2.6.0` 原生 Web UI 安全提示**：新 UI 直接挂载在 Admin API 端口 `3903` 上，且令牌通过普通 HTTP `Authorization: Bearer` 传输。**严禁将 `3903` 直接暴露到公网**——务必仅监听 `127.0.0.1` 或 WireGuard 网段，再经 HTTPS 反向代理 + 额外身份认证接入。

---

## 四、零停机实战：用 `rclone v1.76.1` 从 MinIO 四阶段无损迁移

不管目标选的是 RustFS、SeaweedFS 还是 Garage，**不要依赖已经停止维护的旧版 `mc` 客户端作为唯一迁移链路**，更不要尝试直接把旧 MinIO 磁盘目录硬挂载给异构引擎。最稳妥、可审计、可断点重跑的通用方案，是使用 **`rclone v1.76.1`** 跑完四阶段流水线。

![MinIO 到新 S3 底座四阶段无损迁移流水线](./03-minio-zero-downtime-migration.webp)

### 阶段 1：盘点源端与配置双端 Remote

先查清源端有没有以下三类“迁移暗雷”：
1. **多版本历史对象（Versioning）**：普通 `rclone sync` 只同步最新版本，如需保留历史版本必须提前评估或导出版本清单；
2. **桶策略与公开读 ACL**：在目标端提前建桶并按最小权限显式配置，**不要默认同步匿名读权限**；
3. **跨引擎密钥差异**：Garage 的 Access Key 是 `GK...` 前缀，切流时必须同步更新应用环境变量。

使用 `~/.config/rclone/rclone.conf`（权限设为 `600`）配置源端和目标端：

```ini
[src-minio]
type = s3
provider = Minio
env_auth = false
access_key_id = REPLACE_WITH_MINIO_RO_KEY
secret_access_key = REPLACE_WITH_MINIO_RO_SECRET
endpoint = http://192.0.2.5:9000
force_path_style = true

[dst-s3]
type = s3
provider = Other
env_auth = false
access_key_id = REPLACE_WITH_TARGET_RW_KEY
secret_access_key = REPLACE_WITH_TARGET_RW_SECRET
endpoint = http://192.0.2.10:9000
region = us-east-1
force_path_style = true
```

*(迁往 Garage 时，把 `region` 改为 `garage.toml` 里的 `s3_region`，例如 `garage`。)*

### 阶段 2：业务不停机全量热拷贝（Initial Copy）

先加 `--dry-run` 预演一轮，确认对象数与目标桶名无误后，再开启全量热同步：

```bash
# 先干跑确认范围
rclone sync src-minio:app-assets dst-s3:app-assets \
  --dry-run --s3-no-check-bucket --fast-list

# 正式热拷贝（限速避免打满旧 MinIO 磁盘/网卡，按需调整 --bwlimit）
rclone sync src-minio:app-assets dst-s3:app-assets \
  --s3-no-check-bucket \
  --fast-list \
  --transfers 16 \
  --checkers 16 \
  --s3-chunk-size 64M \
  --s3-upload-concurrency 8 \
  --s3-use-multipart-etag=true \
  --bwlimit 150M \
  --stats 10s \
  --progress \
  --log-file /tmp/rclone-initial.log
```

> [!TIP]
> **两个最容易踩的内存与权限坑**：
> - **`--s3-no-check-bucket`**：当你的目标 Key 只被授予了单桶读写权、没有 `CreateBucket` / `ListAllBuckets` 全局权限时，加上该参数可避免 `rclone` 在启动时因尝试探测/建桶报 `403 AccessDenied`；
> - **`--fast-list`**：它能大幅减少 `LIST` 请求次数，但如果单桶包含**数千万级小文件**，会把对象键树一次性放进内存，触发 OOM。遇到千万级小文件桶请去掉 `--fast-list` 改用目录逐级遍历。

### 阶段 3：停写/切写窗增量追平与校验（避开 Multipart ETag 假阳性）

在低峰切写窗口内暂停源端写入（或先切为只读），跑最后一次增量追平并做差异核验：

```bash
# 1. 增量追平
rclone sync src-minio:app-assets dst-s3:app-assets \
  --s3-no-check-bucket \
  --fast-list \
  --transfers 32 \
  --checkers 32 \
  --s3-chunk-size 64M \
  --s3-use-multipart-etag=true \
  --log-file /tmp/rclone-delta.log

# 2. 差异核验（导出完整报告）
rclone check src-minio:app-assets dst-s3:app-assets \
  --s3-no-check-bucket \
  --fast-list \
  --combined /tmp/rclone-check-report.txt
```

**为什么大文件在 `rclone check --checksum` 时经常报错？**
因为 S3 分片上传对象的 `ETag` 不是整文件 MD5，而是 `<分片组合MD5>-<分片数N>`。如果源端和目标端分片大小不同，即便文件内容一模一样，两边的 ETag 也会不一样！遇到此类大文件假阳性时，**不要盲目重新覆盖上传**：先对比字节大小（`--size-only`），再对报告里标红的大文件抽样下载做 `sha256sum` 比对（或对新上传对象提前写入自定义 `X-Amz-Meta-Sha256` 元数据）。

### 阶段 4：切流、观测与保留只读回滚窗

1. 切换应用的 `S3_ENDPOINT` / `ACCESS_KEY` / `SECRET_KEY`（强烈建议统一通过密钥管理注入，而非散落在各个 `.env` 里，详见 [2026 开发者与 AI Agent 零泄漏密钥管理实战](/posts/secrets-management-openbao-infisical-sops-fnox-varlock-2026/)）；
2. 在 Grafana / 日志系统里紧盯前 24 小时的 `403`、`404`、`NoSuchKey`、`SignatureDoesNotMatch` 与 `P99` 延迟；
3. **绝对不要当天删库**：把旧 MinIO 设为**断公网 + 只读模式**保留 7–14 天；若发生业务异常，切回旧端点即可止血，确认零读流量后再执行安全销毁与磁盘擦除。

---

## 五、复盘 2026 真实 CVE：自建 S3 生产安全五条红线

对象存储往往是全公司备份、用户附件、模型权重与日志数据的终点站。复盘 2026 年围绕 MinIO、SeaweedFS、RustFS 和 Garage 出现的真实漏洞与安全公告，上线前必须卡死下面五条硬红线：

![2026 自建 S3 对象存储生产安全五条红线](./04-s3-production-hardening-redlines.webp)

1. **红线一：淘汰已归档组件，杜绝默认凭据上线**
   - *教训*：MinIO 最终社区版 `RELEASE.2025-10-15T17-29-55Z` 遗留 `CVE-2026-113466`（硬编码密钥/RCE）、`CVE-2026-156782`（未授权对象覆盖）等无补丁漏洞；RustFS 若保留默认 `rustfsadmin` 同样形同裸奔。
   - *门禁*：锁定活跃版本（RustFS `>= 1.1.0`、SeaweedFS `>= 4.59`、Garage `>= 2.6.0`），CI/Compose 中使用 `${VAR:?msg}` 强制校验强密钥。
2. **红线二：封死路径穿越与鉴权绕过，及时追平安全补丁**
   - *教训*：**SeaweedFS `CVE-2026-54917`**（CVSS 最高达 High/Critical，影响 `< 4.30` 的 S3 API 与 Iceberg REST 网关）因 `gorilla/mux` 开启 `SkipClean(true)`，允许 `GET /bucket-A/../secret-bucket/key` 绕过鉴权读取跨桶数据；RustFS 早期 `1.0.0-beta.9` 之前也曾存在 **`CVE-2026-55188`**（复制目标接口鉴权绕过泄漏远端密钥）与 **`CVE-2026-73286`**（请求头折叠伪造标识）。
   - *门禁*：建立月度安全订阅，禁止停留在任何 Pre-1.0 Alpha/Beta 或 `< 4.30` 的历史镜像；在反向代理层额外开启规范化 URI 检查，拒绝含 `..` 或 `%2e%2e` 的异常对象路径。
3. **红线三：管理控制台、Filer UI 与 Admin API 零公网暴露**
   - *教训*：**RustFS `CVE-2026-27822`**（`1.0.0-alpha.83` 之前）与 **`CVE-2026-62378`**（Console `0.1.7–0.1.10`）均为控制台 PDF/文件预览引发的存储型 XSS，可窃取管理员会话接管集群；而 **Garage `v2.6.0`** 的 `3903` 端口管理界面以明文 Bearer Token 通信。
   - *门禁*：控制台（`9001` / `3903` / `8888` / `9333`）全部绑死内网或 WireGuard，强制经 HTTPS 反向代理 + SSO / MFA 访问；不可信用户上传的静态文件切勿和控制台挂在同一主域名下（防同源 XSS）。
4. **红线四：业务应用全面切换最小权限 Key，禁止根管理员密钥流转**
   - *门禁*：SeaweedFS 在 `s3.json` 中强制使用 `Read:<bucket>`、`Write:<bucket>` 精确限权；Garage 使用 `garage bucket allow` 逐桶授权，并给自动化脚本签发带 `--expires-in` 与最小 `--scope` 的 `admin-token`；RustFS 为每个微服务拆出独立 IAM 用户与桶策略，彻底告别一把根 Key 写进十个服务的做法。
5. **红线五：对象存储不等于备份，严格执行 3-2-1 隔离与恢复演练**
   - *教训*：把生产业务对象和数据库备份放在同一个自建 S3 集群上，一旦遇到误操作删池、升级故障或勒索加密，业务和备份会“一锅端”。
   - *门禁*：异地保留一份**物理隔离且开启不可变锁（或独立冷备账号）**的副本（例如搭配 `restic` / `kopia` 定时推送至另一家云商的对象存储），并**每季度做一次空库恢复演练**——没验证过恢复速度的备份，只是心理安慰。

---

## 总结：2026 年底怎么拍板？

回到开头那个问题：**MinIO 归档之后，我到底该迁往哪一家？** 给你一张 30 秒拍板表：

- **业务要商业友好 Apache 2.0 + 尽量少改运维习惯 + 顺便跑 Iceberg / AI 数据湖**：直接上 **RustFS `v1.1.0`**；
- **手里有数亿小文件、归档与热数据混跑、或想一机兼顾对象存储与 POSIX 文件挂载**：上 **SeaweedFS `4.59`**（确认镜像 `>= 4.30`）；
- **只有几台低配 VPS 或跨地域节点，追求 < 1 GB 内存、极简拓扑和 `v2.6` 新 Web UI**：上 **Garage `v2.6.0`**（提前确认无需原生对象锁/版本控制，且严守 `3903` 内网边界）。

不管选哪一条，记得把 **“从 MinIO 迁出来”** 与 **“顺手补齐最小权限、控制台隔离、异地冷备”** 放在同一张上线清单里——趁这一次底座换血，一次性把历史安全债还清。

> *本文涉及的产品版本（RustFS `v1.1.0`、SeaweedFS `4.59`、Garage `v2.6.0`、`rclone v1.76.1`）、归档时间节点（MinIO `2026-02-13`）及安全公告（`CVE-2026-113466`、`CVE-2026-156782`、`CVE-2026-150417`、`CVE-2026-41145`、`CVE-2026-54917`、`CVE-2026-55188`、`CVE-2026-62378`、`CVE-2026-27822`、`CVE-2026-73286`）均基于 2026 年 12 月公开资料整理，生产升级前请以各项目官方 Release Notes 与安全通告为准。*
