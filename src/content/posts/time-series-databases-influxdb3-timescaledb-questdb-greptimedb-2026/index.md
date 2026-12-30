---
title: "2026 开源时序数据库选型实战：InfluxDB 3 Core 72 小时限制之后，TimescaleDB 2.32、VictoriaMetrics v1.159、QuestDB 10.4 与 GreptimeDB v1.4 深度对比"
published: 2026-12-30T15:05:52+08:00
description: "InfluxDB 3 Core 开源单节点默认 432 个 Parquet 文件（约 72 小时）查询上限并彻底移除 Flux，逼着大批 InfluxDB 2.x 用户重新做一次架构拍板。本文基于 2026 年 12 月最新稳定生态（InfluxDB 3 Core 3.12.4、TimescaleDB 2.32.3、VictoriaMetrics v1.159.0、QuestDB 10.4.0、GreptimeDB v1.3.x / v1.4.0-beta.2），用 4 张中文图解拆透四大路线、可直接跑通的 Docker 与 SQL 模板、迁出 InfluxDB 2.x 的三条落地策略，以及复盘 2026 公开 CVE 后的五条生产安全红线。"
image: "./cover.webp"
tags: ["时序数据库", "InfluxDB", "TimescaleDB", "QuestDB", "GreptimeDB"]
category: 系统架构
draft: false
---

当设备采集频率从每分钟一次飙到每秒上万点、或者 K8s 监控的活跃序列数冲破百万，拿通用关系型数据库硬扛很快就会撞墙：索引膨胀、写放大、磁盘暴涨、一条 7 天聚合查询直接拖死线上业务库。

但到了 **2026 年底**，时序数据库（TSDB）的选型前提已经和两年前完全不同：**InfluxDB 3** 用 Rust + Apache Arrow + DataFusion + Parquet 彻底重写，**开源 Core 版虽然采用 MIT / Apache 2.0 双许可，却默认带有 432 个 Parquet 文件（约 72 小时）的单次查询上限且彻底移除了 Flux**；与此同时，**TimescaleDB**（背后公司已更名为 **Tiger Data**）、**VictoriaMetrics**、**QuestDB** 与 **GreptimeDB** 各自在混合列存、极低内存 PromQL、QWP 二进制协议与存算分离可观测湖仓上拉开了鲜明差距。

在展开之前，先把本文和站内几篇相关文章的边界划清：

- 如果你关注的是 **OTel + Grafana Alloy 日志/指标/链路三合一自建监控栈**，请直接看 [2026 自建可观测性栈实战](/posts/self-hosted-observability-stack-2026/)；
- 如果你的核心诉求已经从“按时间窗口高频读写”转向“宽表多维即席分析”，可以参考 [2026 实时 OLAP 与湖仓分析引擎选型实战](/posts/realtime-olap-clickhouse-doris-starrocks-pinot-2026/)；
- 如果你倾向直接复用 PostgreSQL 运维体系，配套的高可用与容灾方案见 [2026 生产级 PostgreSQL 高可用、连接池与容灾备份实战](/posts/postgresql-ha-pooling-backup-2026/)。

本文聚焦 **通用时序数据库存储引擎本身**，覆盖物联网遥测、工业设备、金融逐笔行情、系统指标与 InfluxDB 2.x 迁移选型。

> [!TIP]
> **给赶时间同学的一句话拍板建议**：
> - **只要近期热点查询 + 开放 Parquet 对象存储**：选 **InfluxDB 3 Core v3.12.4**（MIT / Apache 2.0，冷历史交给外部引擎）；
> - **已有重度 PostgreSQL 栈、离不开事务与业务表 JOIN**：选 **TimescaleDB v2.32.3**（Hypercore 混合引擎自建免费，但注意 TSL 禁止包装成对外托管 DBaaS）；
> - **纯 K8s / Prometheus 高基数监控、追求极低内存开销**：选 **VictoriaMetrics v1.159.0**（Apache 2.0）；
> - **金融逐笔行情、超低延迟高频 IoT 或无缝替换 ILP 写入**：选 **QuestDB v10.4.0**（Apache 2.0，支持 QWP 二进制协议与 `ASOF JOIN`）；
> - **想把 Metrics / Logs / Traces 统一压到对象存储降本**：选 **GreptimeDB v1.3.x**（Apache 2.0，关注 **v1.4.0-beta.2** 的原生 PromQL 与 `narthex` 格式）。

---

## 一、先选路线：2026 开源时序数据库四大技术阵营

今天再把所有 TSDB 放在一张“单机每秒多少万行”的跑分榜里比较，很容易被厂商定制基准带偏。真正决定后期运维痛苦程度的，是**写入协议、物理存储形态、查询语义与开源许可边界**这四件事。

![2026 开源时序数据库四大技术路线全景](./01-tsdb-architecture-landscape-2026.webp)

这五款代表性引擎恰好划出了四条截然不同的架构路径：

1. **湖原生 Parquet 引擎（InfluxDB 3 Core）**：不再维护私有 TSM 树，而是把时间序列直接写成开放的 Apache Parquet 文件。好处是高基数友好、没有厂商格式锁定；代价是没有后台 Compactor 时，碎片文件会直接制约单机长周期查询。
2. **PG 扩展混合行列表（TimescaleDB）**：把热数据留在 PostgreSQL 行存里吃满事务和更新能力，把冷 Chunk 自动转成列存（Hypercore）。团队不用学新查询语言、不用养两套备份体系，代价是受限于 PG WAL 写入模型以及 TSL 商业边界。
3. **极端场景专精双雄（QuestDB & VictoriaMetrics）**：两者都是 **纯 Apache 2.0**，但完全服务于两类负载——QuestDB 瞄准微秒级时间轴、`ASOF JOIN` / `WINDOW JOIN` 与海量二进制写入；VictoriaMetrics 瞄准 PromQL / MetricsQL 与百万级活跃指标的极致压缩。
4. **统一可观测湖仓底座（GreptimeDB）**：用 Rust 实现云原生分布式存算分离，把 Metrics、Logs 和 Traces 收口在对象存储之上，同时暴露 SQL、PromQL、MySQL 与 PostgreSQL 协议，适合想逐步收敛多套监控存储的团队。

---

## 二、深拆 InfluxDB 3 Core：“72 小时查询上限”到底是怎么回事？

2026 年社区讨论最猛烈的时序数据库争议，莫过于“InfluxDB 3 Core 开源了，但怎么只能查 72 小时？”——这里其实存在不少误读。先说结论：**InfluxDB 3 Core 不会自动删除 72 小时以前的数据，真正拦住你的是默认 `--query-file-limit=432`。**

![InfluxDB 3 Core 72 小时查询上限底层机制拆解](./02-influxdb3-72h-parquet-mechanism-2026.webp)

把账算清楚就一目了然：

- InfluxDB 3 Core 写入时先进入 WAL 与内存缓冲，默认大约每 **10 分钟**刷写生成一个 Parquet 文件；
- 连续写入 1 天大约产生 `24 × 6 = 144` 个 Parquet 文件，连续 3 天（72 小时）恰好就是 `144 × 3 = 432` 个文件；
- 由于 **Core 开源单节点版不包含后台 Compactor（文件合并服务）**，这些 10 分钟碎片会一直堆积下去（第 433 个及之后的文件照常落盘保留，并不会被删）；
- 一旦你发起跨度超过 72 小时的查询，DataFusion 查询规划器需要同时打开超过 432 个 Parquet 元数据，为了防止单机直接 OOM 崩溃，Core 会触发保护报错：`Query would exceed file limit of 432 parquet files`。

> [!IMPORTANT]
> **迁出 InfluxDB 2.x 之前必须确认的两个断层**：
> 1. **Flux 已彻底退场**：InfluxDB 3（无论 Core 还是 Enterprise）都不再支持 Flux 脚本语言，历史 Flux 任务与告警脚本必须迁移到 **SQL** 或 Processing Engine 插件；仅保留 InfluxQL 用于兼容旧查询。
> 2. **内存缓存只认 SQL**：InfluxDB 3 Core 新增的 **Last Value Cache（`last_cache()`）** 与 **Distinct Value Cache（`distinct_cache()`）** 能把最新值与下拉框标签枚举压到极低延迟，但**两者都只支持 SQL，不支持 InfluxQL**。

### 可直接跑通：启动 InfluxDB 3 Core 并签发管理员令牌

下面使用官方镜像 `influxdb:3-core` 启动本地持久化实例，并演示如何创建最小权限令牌与按需调整 `--query-file-limit`（生产环境切忌盲目调到上万）：

```bash
# 1. 启动 InfluxDB 3 Core（数据持久化到本地目录，按需适度调整文件数上限）
docker run -d \
  --name influxdb3-core \
  -p 127.0.0.1:8181:8181 \
  -v "$(pwd)/influx3_data:/var/lib/influxdb3/data" \
  influxdb:3-core \
  influxdb3 serve \
    --node-id=node0 \
    --object-store=file \
    --data-dir=/var/lib/influxdb3/data \
    --query-file-limit=432

# 2. 签发管理员 Token（仅保存一次，务必放入密钥管理器，切勿提交 Git）
docker exec -it influxdb3-core influxdb3 create token --admin

# 3. 通过 CLI 写入示例传感器数据（使用刚刚获取的 Token）
export INFLUXDB3_AUTH_TOKEN="<YOUR_ADMIN_TOKEN>"
docker exec -e INFLUXDB3_AUTH_TOKEN="$INFLUXDB3_AUTH_TOKEN" influxdb3-core \
  influxdb3 write --database metrics "env_sensor,site=edge-01 temp=24.6,humidity=51.2"

# 4. 用标准 SQL 查询最近数据（替代旧版 Flux）
docker exec -e INFLUXDB3_AUTH_TOKEN="$INFLUXDB3_AUTH_TOKEN" influxdb3-core \
  influxdb3 query --database metrics \
  "SELECT time, site, temp, humidity FROM env_sensor ORDER BY time DESC LIMIT 5"
```

> [!WARNING]
> 如果业务确实需要经常直查 30 天、90 天乃至全年原始明细，**不要靠把 `--query-file-limit` 改成 10000 硬顶**——那只是把报错延迟到高峰期变成 OOM。更稳妥的做法是采用**策略 B（湖仓双轨）**：让 InfluxDB 3 Core 专注最近 72 小时热点写入与 `last_cache()` 看板，历史 Parquet 直接交给 [DuckDB 2.0 LTS + DuckLake 1.1](/posts/duckdb-2-ducklake-polars-2026/) 离线扫描；或者直接采用**策略 C**，切到下文没有文件数硬上限的另外四款引擎。

---

## 三、五大开源时序数据库能力、协议与许可对比矩阵

下表汇总了 **2026 年 12 月** 各引擎开源核心版的公开版本、许可边界与关键特性（不包含难以复现的单一厂商营销跑分）：

![五大开源时序数据库能力、协议与许可对比矩阵](./03-five-engines-matrix-and-protocols-2026.webp)

如果从 **TSBS（Time Series Benchmark Suite）** 与真实工程负载两个维度来看，选型时最容易踩的误区有三点：

| 常见误区 | 真实工程结论 | 应该怎么验证 |
| :--- | :--- | :--- |
| 只看“峰值插入行数 / 秒” | 很多榜单开启了无持久化刷盘或关闭压缩，与生产差距极大 | 开启真实的掉电刷盘策略与压缩任务，连续压测 24 小时看尾部延迟与内存曲线 |
| 把“高基数写入”和“低延迟点查”混为一谈 | InfluxDB 3 / VictoriaMetrics 对高基数更宽容，TimescaleDB 的 `segmentby` 选错反而会导致压缩率骤降 | 用真实业务 `device_id / tenant_id` 基数造数据，测试 7 天窗口聚合 + 单设备最新值双负载 |
| 忽略许可证的“商业红线” | InfluxDB 3 Core、VM、QuestDB、GreptimeDB 核心均为宽松协议，而 TimescaleDB 的 Hypercore 与连续聚合属于 **TSL** | 自建内部使用五款全部免费；若你要把时序能力打包为外部多租户托管云服务卖给客户，避开 TSL 功能或提前采购商业授权 |

---

## 四、四款主流替代引擎实战模板（复制即跑）

选完方向后，用各自最小可运行容器 + 核心建表/查询语句在本地跑通一轮，10 分钟就能感受生态和心智模型差异。

### 1. TimescaleDB v2.32.3（PG 扩展 + Hypercore 混合行列表）

TimescaleDB 的最大杀招就是“零新栈”——同一条 SQL 里就能把传感器时序表和业务设备台账表做 JOIN。在较新版本中，通过 `timescaledb.enable_columnstore = true` 开启 **Hypercore** 列存压缩时，会自动创建匹配的默认压缩策略；你也可以按业务冷热窗口显式覆盖。

```sql
-- 1. 创建超表（Hypertable）并开启 Hypercore 列存配置
CREATE TABLE sensor_metrics (
    time        TIMESTAMPTZ NOT NULL,
    device_id   TEXT        NOT NULL,
    temperature DOUBLE PRECISION,
    humidity    DOUBLE PRECISION
);

SELECT create_hypertable('sensor_metrics', by_range('time', INTERVAL '1 day'));

-- 2. 按设备 ID 分段、按时间倒序排列，7 天后自动转为压缩列存 Chunk
ALTER TABLE sensor_metrics SET (
    timescaledb.enable_columnstore = true,
    timescaledb.segmentby = 'device_id',
    timescaledb.orderby   = 'time DESC'
);

SELECT add_columnstore_policy('sensor_metrics', after => INTERVAL '7 days');

-- 3. 5 分钟时间桶聚合（TimescaleDB 2.x 2026 版本持续优化 time_bucket 性能）
SELECT time_bucket('5 minutes', time) AS bucket,
       device_id,
       avg(temperature) AS avg_temp
FROM sensor_metrics
WHERE time > now() - INTERVAL '24 hours'
GROUP BY bucket, device_id
ORDER BY bucket DESC
LIMIT 20;
```

> [!IMPORTANT]
> **许可与升级双重提醒**：
> - `create_hypertable` 等核心能力属 **Apache 2.0**；但 **Hypercore 列存压缩、连续聚合（Continuous Aggregates）与 Hyperfunctions** 属于 **TSL（Timescale License）**，自建免费但禁止对外售卖托管 DBaaS。
> - 修改 `timescaledb.segmentby` / `orderby` 只对**尚未压缩的新 Chunk**生效，历史已压缩 Chunk 不会自动重排。
> - 升级时务必直接选择 **`2.32.x` 最新补丁**（与 PG 16 / 17 / 18 保持同步），彻底避开下文提到的 `2.23.0–2.25.1` 和 `<= 2.29.1` 漏洞区间。

### 2. QuestDB v10.4.0（金融逐笔行情与高频 IoT）

如果你手上是股票/加密行情逐笔 Tick、工业高频传感器，或者现网已经在用 Telegraf 发 InfluxDB Line Protocol（ILP），QuestDB 几乎是迁移成本最低的极速选择。**10.x** 周期引入了基于 WebSocket 的二进制列式协议 **QWP（QuestDB Wire Protocol）**，查询结果可直接以 Apache Arrow DataFrame 流式返回；**10.4.0** 又强化了可原地编辑的物化视图与更公平的 QWP/ILP 资源调度。

```bash
# 仅绑定本机回环地址，防止 9000 Web 控制台与 9009 ILP 写入端口裸奔公网
docker run -d \
  --name questdb \
  -p 127.0.0.1:9000:9000 \
  -p 127.0.0.1:9009:9009 \
  -p 127.0.0.1:8812:8812 \
  -v "$(pwd)/questdb_data:/var/lib/questdb" \
  questdb/questdb:10.4.0
```

连上 `http://127.0.0.1:9000` 或 `psql -h 127.0.0.1 -p 8812 -U admin` 后，体验 QuestDB 最具代表性的 **指定时间戳分区** 与 **`ASOF JOIN`**（把每笔成交精准对齐到当时最新的一条报价，写标准 SQL 反而极其啰嗦且慢）：

```sql
CREATE TABLE trades (
    symbol SYMBOL,
    price  DOUBLE,
    amount DOUBLE,
    ts     TIMESTAMP
) TIMESTAMP(ts) PARTITION BY DAY;

CREATE TABLE quotes (
    symbol SYMBOL,
    bid    DOUBLE,
    ask    DOUBLE,
    ts     TIMESTAMP
) TIMESTAMP(ts) PARTITION BY DAY;

-- ASOF JOIN：按时间轴自动匹配成交时刻及之前最新一笔报价
SELECT
    t.ts,
    t.symbol,
    t.price AS trade_price,
    q.bid,
    q.ask
FROM trades t
ASOF JOIN quotes q ON (symbol);
```

对于对掉电一致性敏感的生产场景，建议显式关注 QuestDB 的 `cairo.commit.mode=adaptive` 配置，在吞吐与持久化安全之间取得平衡。

### 3. VictoriaMetrics v1.159.0（K8s 监控与高基数指标首选）

VictoriaMetrics 单节点版以一个轻巧的 Go 二进制直接兼容 Prometheus Remote Write、OTLP、InfluxDB 行协议和 StatsD。2026 年 **v1.159.0**（另有长期支持线 **v1.148.x LTS**）持续强化了嵌套子查询超时防护（`-search.maxQueryDuration`）、`mmap` 区域监控、跨源浏览器校验与 `s390x` 镜像支持；周边工具还补齐了用于实时估算基数的 `vmestimator` 和集成 MCP 的异常检测组件 `vmanomaly`。

```bash
# 单节点启动：显式锁死查询超时与数据保留周期，避免宽范围嵌套子查询打爆内存
docker run -d \
  --name victoria-metrics \
  -p 127.0.0.1:8428:8428 \
  -v "$(pwd)/vm_data:/victoria-metrics-data" \
  victoriametrics/victoria-metrics:v1.159.0 \
  --storageDataPath=/victoria-metrics-data \
  --retentionPeriod=90d \
  -search.maxQueryDuration=30s
```

需要同时采集日志、链路并在统一界面排障时，配合 [自建可观测性栈实战](/posts/self-hosted-observability-stack-2026/) 中的 `Grafana Alloy + VictoriaLogs + VictoriaTraces` 就能零改造拼出完整开源监控底座。

### 4. GreptimeDB v1.3.x / v1.4.0-beta.2（统一多信号 + 原生 PromQL 演进）

如果你不想分别运维一套指标库、一套日志库和一套 Trace 库，GreptimeDB（纯 **Apache 2.0**）用 Rust + 存算分离架构把三类信号统一落到对象存储之上，同时暴露 **HTTP（4000）/ gRPC（4001）/ MySQL（4002）/ PG（4003）** 四种接口，排查问题时可以直接拿 `mysql` 或 `psql` 客户端连上去写 SQL，也能无缝对接 Grafana PromQL 数据源。

```bash
# 启动 GreptimeDB 单机版（稳定生产推荐 v1.3.x，测试原生 PromQL 与 narthex 可换 v1.4.0-beta.2）
docker run -d \
  --name greptime \
  -p 127.0.0.1:4000-4003:4000-4003 \
  -v "$(pwd)/greptimedb_data:/greptimedb_data" \
  greptime/greptimedb:v1.3.3 standalone start \
    --http-addr 0.0.0.0:4000 \
    --rpc-bind-addr 0.0.0.0:4001 \
    --mysql-addr 0.0.0.0:4002 \
    --postgres-addr 0.0.0.0:4003
```

值得重点关注的 2026 年底新进展是：**GreptimeDB v1.4.0-beta.2** 引入了面向序列的实验性存储格式 **`narthex`** 以及对应的**原生 PromQL 引擎**——通过在 Datanode 节点直接下推局部聚合（开启参数 `experimental_narthex=true`），大幅压低了监控大盘查询时的 CPU 占用与尾延迟。由于目前仍属 Beta 阶段，建议先在预发环境与现有 Prometheus 看板双写比对，待 v1.4 正式 GA 后再切主流量。

---

## 五、生产上线五条安全与稳定性红线（复盘 2026 真实 CVE）

很多团队给时序数据库贴上“内部监控用，没那么敏感”的标签，结果公网扫描器几分钟就能扫爆无鉴权端口，或者一个被投毒的 AI MCP 查库请求直接执行了写操作。下面五条红线全部来自 **2026 年已公开披露的 CVE 公告与线上常见事故**：

![时序数据库生产上线五条安全与稳定性红线](./04-tsdb-production-security-redlines-2026.webp)

### 落地核对清单（上线前逐项打勾）

| # | 红线主题 | 2026 公开风险与修复版本 | 立即执行的加固动作 |
| :--- | :--- | :--- | :--- |
| **01** | **端口鉴权与最小暴露** | `CVE-2026-19898`（`vmauth` ≤ `1.146.0` 认证限流不足，CWE-307）；`CVE-2026-0824`（QuestDB Web Console UI XSS） | 所有写入/控制台端口（`8181`/`8428`/`9000`/`9009`/`8812`/`4000-4003`）默认绑内网或 `127.0.0.1`；对外统一走反向代理 + 速率限制；InfluxDB 3 必须启用 `--admin` 并拆分读写 Token |
| **02** | **查询超时与内存熔断** | InfluxDB 3 误调高 `--query-file-limit` 导致规划期 OOM；嵌套 PromQL 子查询拖死单节点 | VictoriaMetrics 显式配置 `-search.maxQueryDuration`；写入接入前用 `vmestimator` 压测 Tag 基数；拒绝在生产直接对无时间边界的原始大表开放即席查询 |
| **03** | **协议注入与 AI MCP 隔离** | `CVE-2026-155910`（`node-influx` `< 5.13.1` 的 ILP CRLF 注入，CVSS 6.9）；`CVE-2026-144452`（`greptimedb-mcp-server` `< 0.6.2` 注释绕过只读检查，CVSS 6.1） | 升级 `node-influx >= 5.13.1` 并过滤换行符；给 AI Agent 开放时序查询前升级 `greptimedb-mcp-server >= 0.6.2`，且数据库账号本身必须是物理只读权限（别只靠应用层正则拦截） |
| **04** | **内核升级与恢复路径校验** | `CVE-2026-29089`（TimescaleDB `2.23.0–2.25.1` 升级 `search_path` 提权，CVSS 8.8）；`CVE-2026-70633/70635`（`<= 2.29.1` 压缩表解码越界读崩溃）；`CVE-2026-61625`（`vmrestore` `< 1.146.0` / `< 1.136.12` / `< 1.122.25` 路径穿越） | TimescaleDB 升至 `2.32.x`，严格限制对压缩超表的非信任 DML 权限；`vmrestore` 升级至修复线并仅在隔离根目录执行恢复任务 |
| **05** | **持久化与独立自监控** | 监控库自身宕机导致静默失明；冷备份长期未演练恢复失败 | 关键行情/工业库启用 `cairo.commit.mode=adaptive` 或 WAL 异地归档；TimescaleDB 搭配 `pgBackRest` 定期做 PITR 演练；**监控 TSDB 自身的告警必须部署在独立轻量实例或外部探针上** |

---

## 六、30 秒决策总结：下一步怎么落地？

如果你现在正在评审 2027 年初的时序数据架构或迁移旧版 InfluxDB 2.x，建议直接按下面的三步节奏推进，不走弯路：

1. **先盘清“三个硬指标”**：最长直查时间窗（≤72h 还是 ≥90d？）、是否需要与业务表做事务级 JOIN 或 `ASOF JOIN`、是否涉及对外售卖托管 SaaS（决定能不能用 TSL）。
2. **用真实采样数据跑 48 小时双写灰度**：至少把 **1 个核心业务表** 接进候选引擎，同时压入正常读写、冷热切换与重启恢复，实测磁盘压缩比和 p99 查询延迟，不要只看 5 分钟 Demo。
3. **先把鉴权、超时与升级版本锁进模板**：无论最终敲定哪一款，上线第一天就把 Token 分权、内网绑定、查询超时与最新安全补丁版本写进 Docker Compose / Helm Chart 与 CI 检查里，彻底避免带病运行。

如果你的团队正在做从 InfluxDB 2.x 或老旧自建 Prometheus 栈的迁移，也欢迎对照上面的 [开源协议矩阵](#三五大开源时序数据库能力协议与许可对比矩阵) 和 [五条安全红线](#五生产上线五条安全与稳定性红线复盘-2026-真实-cve) 逐项体检后再切主流量。
