---
title: 2026 Local-First 同步引擎架构实战：Zero v1.x、ElectricSQL、PowerSync v1.32、LiveStore 与 Jazz v2 深度选型
published: 2026-12-27T15:03:03+08:00
description: "告别手动缓存失效、Loading 骨架屏与离线状态打架：基于 2026 年 12 月最新开源生态（Zero v1.0–v1.2、ElectricSQL & PGlite、PowerSync v1.32.4、LiveStore v0.5.1 与 Jazz v2 Beta）整理的 Local-First 同步引擎实战指南，用 4 张中文图解拆透三大技术路线、写路径与乐观更新一致性、可直接落地的配置模板，以及多租户权限与 WAL 膨胀五条生产红线。"
image: "./cover.webp"
tags: ["Local-First", "同步引擎", "Zero", "ElectricSQL", "PowerSync"]
category: 系统架构
draft: false
---

写现代 Web、桌面端或跨端应用时，大部分工程师的真实时间并不是花在业务规则上，而是花在无穷无尽的**状态搬运**上：

- 打开页面先闪 400ms 骨架屏，切换 Tab 再重新发一遍 `GET` 请求；
- 改完一条记录后，手写一堆 `invalidateQueries` 猜测哪些列表缓存受到牵连；
- 用户切到地铁弱网环境，点击提交转圈超时，不知道到底写入成功没有；
- 多人同时编辑同一个看板，或者一个前端页面挂着多个 **AI Agent 沙箱** 同时读写状态，竞态条件和脏缓存瞬间把界面撕裂。

在前面的 [《2026 一库搞定 AI 混合检索实战》](/posts/postgres-hybrid-search-rag-2026/) 里，我们把向量检索与 BM25 收敛进了单库 PostgreSQL；在 [《2026 AI Agent 持久化执行架构实战》](/posts/durable-execution-ai-agents-2026/) 里，我们解决了服务端长任务的断点回放。这篇文章补上“端云协同状态层”的关键拼图——**Local-First 同步引擎（Sync Engine）**。

截至 **2026 年 12 月**，Local-First 同步引擎已经从几年前的“极客概念玩具”彻底跨入生产可用周期：**Zero 迈入 v1.0–v1.2 稳定线、PowerSync 将核心服务端从 FSL 全面转向 Apache 2.0 并推进到 v1.32.4、ElectricSQL 并入 Databricks 加速 PGlite 边缘与 AI Agent 状态同步、LiveStore 落地 v0.5.1、Jazz v2 Beta 完成 SQLite 存储底座重构。**

本文将用 **4 张中文架构图解**、**全维选型矩阵** 和 **可直接复制的配置模板**，带你一次性看透五大主流引擎的取舍与生产避坑红线。

---

## 一、告别骨架屏：同步引擎如何重写读写模型？

传统前后端架构是典型的 **请求/响应（Request-Response）** 模型：每次交互都必须穿过公网到达后端 API 和数据库，等待结果返回后才能更新视图。即使引入了 TanStack Query、SWR 或 Apollo Client，本质上也只是在前端内存里打了一层“容易过期的补丁缓存”。

**Local-First 同步引擎** 则把数据层彻底反转：

![传统 CRUD 请求响应与 Local-First 同步引擎架构对比](./01-crud-vs-sync-engine.webp)

- **本地库即一等公民**：浏览器（IndexedDB / OPFS + WASM SQLite 或 PGlite）、移动端（原生 SQLite）或桌面端直接持有业务数据的**工作集子集**；
- **读取永远是本地查询（0–2ms）**：UI 直接绑定响应式本地查询（ZQL / SQL / CoValue），切换路由、筛选、排序都不再发网络请求，骨架屏彻底退场；
- **写入先乐观落本地，再异步同步**：用户点击保存立刻看到结果（0ms 感知延迟），变更事件进入本地队列并在后台推送给服务端权威数据库；
- **增量流自动回推与对账**：服务端提交事务后，同步引擎通过 **PostgreSQL WAL 逻辑复制**、**事件日志** 或 **CRDT 合并**，把增量补丁自动推回所有在线客户端，并平滑确认或回滚本地乐观状态。

> [!TIP]
> **Local-First 不等于“必须做纯 P2P 无服务器应用”**。到了 2026 年，工程界更务实的主流称呼其实是 **Sync Engine（端云同步引擎）**：保留 PostgreSQL / MySQL / MongoDB 等中心权威库做权限校验、审计与跨端协作，只在客户端获得“离线可用、毫秒响应、免手写缓存失效”的体验。

---

## 二、2026 五大主流同步引擎与三大技术路线

按底层复制机制和数据模型划分，2026 年最值得关注的五款开源同步引擎清晰地收敛为 **三条技术路线**：

![2026 五大 Local-First 同步引擎三大技术路线全景](./02-five-engines-architecture.webp)

先看一张汇总 **2026 年 12 月最新状态、开源协议、存储底座与写路径机制** 的对比矩阵：

| 维度 | Zero（Rocicorp） | ElectricSQL | PowerSync | LiveStore | Jazz v2 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **最新代表版本** | **v1.0 – v1.2**（2026-06 达 1.0） | **`@electric-sql/client@1.5.28`** | **Service v1.32.4**（2026-12-24） | **v0.5.1** | **v2.0.0-beta.x** |
| **开源协议** | **Apache 2.0** | **Apache 2.0** | **Apache 2.0**（2026 年底由 FSL 切换） | **Apache 2.0** | **MIT** |
| **技术路线** | PG WAL + 服务端 IVM | PG WAL + HTTP Shape 流 | 多库 CDC + SQLite 同步流 | 事件溯源 + 反应式 SQLite | SQLite 底座 + CoJSON / CRDT |
| **权威后端库** | PostgreSQL 15+ | PostgreSQL（兼容 Lakebase） | PG / MySQL / MongoDB / SQL Server / Convex 等 | 可插拔 Sync Backend（Cloudflare / Electric / WS 等） | 自建 Sync Server / Cloudflare DO & R2 |
| **客户端存储** | IndexedDB（Replicache 内核） | 内存 / **PGlite**（WASM PG） | 原生 / WASM **SQLite** | WASM **SQLite**（OPFS 持久化） | 异步 **SQLite**（原生 / Web） |
| **写入路径** | **Custom Mutators**（前后端双执行） | **Out-of-Band API**（读走 Shape，写走自有接口） | 本地写队 + **`uploadData()`** 回调 | **`Events.synced`** 追加写 + Materializer | 直接写本地 CoValue，自动合并同步 |
| **多端与生态** | Web / React / Solid 优先 | Web / Node / Bun / **AI Agent 沙箱** | Web / React Native / Flutter / Swift / Kotlin | Web / Expo / Node（深度整合 Effect 4） | TS / React + 实验性 Rust / Swift / Kotlin / Go |
| **2026 核心里程碑** | API 稳定承诺、OTel 延迟指标、IVM 性能提升 | **2026-08-11 被 Databricks 并购** | **Sync Streams（edition 3）GA**、v2.0 SDK | OPFS 并发快照修复、Effect 4 升级 | **SQLite 存储大重构**、E2EE 加密协作 |

下面逐一拆解这五款引擎真正决定选型的工程细节：

### 1. Zero v1.0–v1.2：Web 应用的“零毫秒”全栈同步标杆

Rocicorp 在 2026 年 6 月正式发布 **Zero 1.0**（功能上紧跟 0.26.2，但标志着 API 进入向后兼容与生产支持承诺阶段），并在随后的 **v1.1** 和 **v1.2** 中持续补强可观测性与增量计算性能：

- **v1.0**：引入 Supabase 专用 Schema 变更钩子（通过 `COMMENT ON PUBLICATION` 绕开托管库不支持 DDL 事件触发器的限制），并修复了 Litestream 恢复损坏、CDC 异常状态处理与关闭时的 `IPC_CHANNEL_CLOSED` 竞态问题；
- **v1.1**：原生导出 **`zero_replication_lag`** 等 OpenTelemetry 指标，生产环境可直接接入 Grafana 监控同步延迟；
- **v1.2**：集中优化 **IVM（Incremental View Maintenance，增量视图维护）** 执行路径，显著降低大规模关联查询时的内存开销与变更重算耗时。

它的核心架构由 `zero-client` 和中间层 `zero-cache` 组成：`zero-cache` 消费 Postgres 逻辑复制流（`wal_level = logical`），在服务端维护轻量 SQLite 副本并按 **ZQL（Zero Query Language）** 实时向客户端推送最小增量差异。**如果你的团队是纯 Postgres + Web / React 全栈，希望拿到开箱即用的“读写一体 + 0ms 响应 + 强类型校验”，Zero 是 2026 年最稳的默认选项。**

### 2. ElectricSQL & PGlite：并入 Databricks 后的读路径与边缘利器

ElectricSQL 走了一条极致克制的道路——**只把读路径做到极致简单**，完全基于标准 HTTP/REST 协议的 **`/v1/shape`** 流式接口分发 PostgreSQL 表子集（Shape），甚至可以直接挂在 CDN 前面做请求合并和缓存。

**2026 年 8 月 11 日**，**Databricks 宣布并购 ElectricSQL**，明确提出将 PGlite（编译到 WebAssembly 的轻量嵌入式 Postgres）与 Electric 的实时同步能力深度融入 Lakebase 生态，让**浏览器、边缘节点以及分布式 AI Agent 沙箱**都能拥有独立的嵌入式 Postgres 本地状态，并无缝回流到云端中心库。这与我们在 [《2026 AI 编程代理沙箱隔离实战》](/posts/ai-agent-sandbox-guide-2026/) 中讨论的微虚拟机沙箱思路高度契合——每个 Agent 任务分配一份轻量 PGlite 状态库，离线/隔离执行完再同步汇总。

### 3. PowerSync v1.32.4：跨端 SQLite 与全面 Apache 2.0 开源

2026 年 PowerSync 交出了两份重量级答卷：

1. **彻底开源**：核心服务端 `powersync-service` 从源代码可用的 **FSL** 正式切换为 OSI 认证的 **Apache 2.0 许可证**（历史 FSL 版本也会在发布两年后自动转为 Apache 2.0），打消了企业自托管部署的合规顾虑；
2. **Sync Streams（`edition: 3`）正式 GA**：用更灵活的参数化 SQL 查询流取代了早期受限的 `bucket_definitions` Sync Rules，原生支持显式 **`JOIN`**、**CTE（`with:`）**、按需动态订阅与 TTL 回收，同时后端数据库覆盖扩展到 PostgreSQL、MySQL、MongoDB、Azure DocumentDB、SQL Server 与 Convex，客户端 v2.0 SDK 全面覆盖 Web、React Native 与 Flutter。

> [!WARNING]
> **紧急安全版本提醒**：**2026 年 12 月 24 日**发布的 **PowerSync Service v1.32.4** 修复了一项高危访问控制漏洞——部分依赖 `JOIN` 做权限过滤的 Sync Streams 可能将未授权数据错误同步给其他用户。所有自托管实例务必立即升级至 **`v1.32.4` 或更高版本**！

### 4. LiveStore v0.5.1：事件溯源 + 反应式 SQLite 的时间旅行派

LiveStore 与前三位“直接同步数据库行变化”不同，它把前端状态架构彻底改造成 **本地事件溯源（Event Sourcing）+ 反应式 SQLite**：

- 用户的每一次操作都写成不可变事件（`Events.synced`），再由纯函数 **Materializer** 投影成强类型 SQLite 表；
- 天然具备撤销/重做、审计历史、DevTools 回放与解耦视图层（UI 表结构演进不破坏历史事件日志）的能力；
- 在 2026 年的 **v0.5.1** 迭代中，它完成了对 **Effect 4** 的升级，修复了 Web 端刷新时 OPFS 并发快照失效边界，并优化了 React `useStore` 的 Suspense 行为。目前仍处于 0.x 活跃演进期，适合愿意拥抱事件建模、重度使用 TypeScript / Effect 的前沿团队。

### 5. Jazz v2 Beta：端到端加密与 SQLite 重构后的 CRDT 新范式

如果你做的是**白板协作、文档评论、隐私笔记或不想自己写同步 API 的多端协作产品**，Jazz 是五者中最彻底的“免后端 CRUD”方案。2026 年 Jazz 迎来 **v2 重大转折**：从 `v2.0.0-alpha.60` 起执行了核心存储层向 **SQLite 的彻底重构**（读写速度大幅提升、服务端内存显著下降），随后进入 **`2.0.0-beta.x`** 阶段：

- 开箱自带 **CoJSON 内容寻址 CRDT**、**端到端加密（E2EE）** 与声明式角色权限；
- 支持 Cloudflare Durable Objects / R2 部署与自托管无服务器化；
- 在 TypeScript 之外推进了 Rust、Swift、Kotlin、Go 的实验性原生客户端。需要注意目前仍属 Beta 阶段，核心业务采用前建议锁定版本号并留好回归测试。

---

## 三、四套核心最小配置模板（可直接复制）

纸上谈兵不如看代码。下面给出四套引擎在 2026 年最新 API 下的核心配置与最小代码骨架，方便你直观对比开发体感。

### 模板 1：Zero v1.x —— 开启 PG 逻辑复制 + 自定义变更器

首先，Zero（和 ElectricSQL 一样）依赖 PostgreSQL 原生逻辑复制（`wal_level = logical`）。本地验证可以直接起容器：

```bash
docker run -d --name zero-postgres \
  -e POSTGRES_DB="zero" \
  -e POSTGRES_PASSWORD="change_me_local_only" \
  -p 5432:5432 \
  postgres:18 \
  postgres -c wal_level=logical
```

接着使用 `@rocicorp/zero` 定义前后端共享的 **Custom Mutators**（配合 Zod 做强校验）：

```typescript
import { defineMutator, defineMutators } from "@rocicorp/zero";
import { z } from "zod";

export const mutators = defineMutators({
  updateIssue: defineMutator(
    z.object({
      id: z.string(),
      title: z.string().min(1).max(120),
    }),
    async ({ tx, args: { id, title } }) => {
      // 客户端立即执行实现 0ms 乐观更新；服务端 Push 接口复用同一段校验与事务逻辑
      await tx.mutate.issue.update({ id, title });
    },
  ),
});
```

### 模板 2：ElectricSQL —— Auth Proxy 安全代理 + PGlite 本地表同步

ElectricSQL 的铁律是：**`/v1/shape` 只负责高效分流，不负责多租户鉴权**。生产环境必须在你的 Next.js / Hono / Node 网关层拦截请求、校验登录态，并**服务端强制覆写 `where` 与参数**后转发到内网 Electric 实例：

```typescript
// app/api/shapes/todos/route.ts（运行在你的服务端 Auth Proxy 中）
export async function GET(request: Request) {
  const user = await verifySession(request); // 自行接入 JWT / Session 校验
  if (!user) return new Response("Unauthorized", { status: 401 });

  const incomingUrl = new URL(request.url);
  const electricUrl = new URL("/v1/shape", process.env.ELECTRIC_INTERNAL_URL);

  // 只透传 Electric 同步游标等安全协议参数，绝不信任客户端传来的 table / where
  for (const key of ["offset", "handle", "live", "cursor"]) {
    const val = incomingUrl.searchParams.get(key);
    if (val !== null) electricUrl.searchParams.set(key, val);
  }

  electricUrl.searchParams.set("table", "todos");
  electricUrl.searchParams.set("where", '"org_id" = $1');
  electricUrl.searchParams.set("params[1]", user.orgId);

  if (process.env.ELECTRIC_SECRET) {
    electricUrl.searchParams.set("secret", process.env.ELECTRIC_SECRET);
  }

  const upstream = await fetch(electricUrl);
  return new Response(upstream.body, {
    status: upstream.status,
    headers: upstream.headers,
  });
}
```

客户端侧直接通过 `@electric-sql/pglite-sync` 将 Shape 流镜像到浏览器或 Agent 沙箱里的嵌入式 **PGlite** 表中：

```typescript
const shape = await pg.electric.syncShapeToTable({
  shape: {
    url: "https://your-app.example.com/api/shapes/todos",
  },
  table: "local_todos",
  primaryKey: ["id"],
  shapeKey: "org_todos_v1",
});
```

### 模板 3：PowerSync v1.32.4 —— `edition: 3` Sync Streams YAML

使用官方镜像 `journeyapps/powersync-service` 自托管时，推荐直接启用已 GA 的 `edition: 3` **Sync Streams**（配置通常经 Base64 编码后通过 `POWERSYNC_CONFIG_B64` 注入容器）：

```yaml
config:
  edition: 3

streams:
  # 1. 连接即自动订阅的组织级数据
  org_projects:
    auto_subscribe: true
    query: |
      SELECT *
      FROM projects
      WHERE org_id = auth.parameter('org_id')

  # 2. 按需订阅的项目任务（需搭配 v1.32.4+ 规避 JOIN 权限缺陷）
  project_tasks:
    query: |
      SELECT tasks.*
      FROM tasks
      INNER JOIN projects ON projects.id = tasks.project_id
      WHERE tasks.project_id = subscription.parameter('project_id')
        AND projects.org_id = auth.parameter('org_id')

  # 3. 利用 edition: 3 新增的 CTE 表达复杂可见范围
  active_user_issues:
    with:
      user_teams: |
        SELECT team_id
        FROM memberships
        WHERE user_id = auth.user_id()
    query: |
      SELECT issues.*
      FROM issues
      WHERE issues.team_id IN (SELECT team_id FROM user_teams)
        AND issues.status != 'closed'
```

### 模板 4：LiveStore v0.5.1 —— 事件定义与 SQLite Materializer

如果你偏好把业务变更建模为不可变事件流，LiveStore 的 `schema.ts` 非常直观：

```typescript
import { defineMaterializer, Events, makeSchema, State } from "@livestore/livestore";

export const events = {
  todoCreated: Events.synced({
    name: "todo:created",
    payload: { id: Events.string(), text: Events.string() },
  }),
  todoCompleted: Events.synced({
    name: "todo:completed",
    payload: { id: Events.string() },
  }),
};

export const tables = {
  todos: State.SQLite.table({
    name: "todos",
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      text: State.SQLite.text(),
      completed: State.SQLite.boolean({ default: false }),
    },
  }),
};

const materializers = {
  todoCreated: defineMaterializer(events.todoCreated, (event, { db }) => {
    db.insertInto("todos")
      .values({ id: event.payload.id, text: event.payload.text, completed: false })
      .execute();
  }),
  todoCompleted: defineMaterializer(events.todoCompleted, (event, { db }) => {
    db.updateTable("todos")
      .set({ completed: true })
      .where("id", "=", event.payload.id)
      .execute();
  }),
};

const state = State.SQLite.makeState({ tables, materializers });
export const schema = makeSchema({ events, state });
```

---

## 四、写路径深水区：乐观更新与服务端权威如何不打架？

很多团队第一次评估 Local-First 时都会问同一个问题：**“如果客户端离线改了价格或库存，联网后怎么防止覆盖别人或绕过校验？”**

答案很简单——在 2026 年的商业 SaaS 同步引擎里，主流写路径早已抛弃了“客户端裸写直接 LWW（最后写入者获胜）”，而是全面转向 **“本地乐观预览 + 服务端权威重执行 + WAL 回推对账”**。

![Local-First 写路径与乐观更新一致性时序](./03-write-path-optimistic-loop.webp)

以一个典型工单标题修改为例，整个闭环分为严格有序的四步：

1. **客户端乐观落库（0ms）**：前端调用 mutator 或写入本地队列，界面立刻显示新标题，并附带唯一的客户端变异 ID / 幂等键；
2. **后台权威执行**：请求到达你的后端接口或 Push 处理器，**重新执行完整的身份认证、业务状态机检查与 DB 约束校验**（绝不信任客户端传来的最终状态快照，只信任“操作意图”）；
3. **WAL 确认回推**：一旦上游 PostgreSQL 事务提交，变更经由 WAL 逻辑复制流进入同步引擎并推送回客户端。客户端据此**移除临时乐观补丁、以服务端最终态覆盖收敛**；
4. **拒绝即回滚**：若服务端因权限不足、余额不够或状态冲突抛出拒绝响应，客户端丢弃该乐观层，**UI 自动回退到真实权威值**并弹出 Toast 提示用户，避免界面停留在“虚假成功”里。

> [!IMPORTANT]
> **切记区分“意图（Operation）”与“最终行快照（Row State）”**：像库存扣减、工单审批、金额累加这类强业务规则字段，必须通过服务端 Custom Mutator 或 REST/RPC 写入接口原子执行（例如 `UPDATE inventory SET qty = qty - 1 WHERE qty > 0`），而不要让多个离线客户端直接把各自读到的旧数字覆盖回去。

---

## 五、从 Demo 到生产：五条安全与运维红线

把同步引擎跑进本地 Demo 只需半小时，但真正上线承载多租户生产流量时，踩雷点几乎全部集中在**权限隔离、复制槽位和离线数据生命周期**这五个地方。

![Local-First 生产上线五条安全与运维红线](./04-production-security-checklist.webp)

| 序号 | 生产红线 | 真实翻车场景 | 强制落地动作 |
| :--- | :--- | :--- | :--- |
| **1** | **严禁公网裸露 Shape 端口** | ElectricSQL 容器直接映射公网端口，攻击者改写 `table=` / `where=` 拖走全库数据 | 将同步引擎与 Postgres 放在 Docker / K8s 内网；公网仅暴露 **Auth Proxy**，白名单放行游标参数并服务端强制注入租户条件 |
| **2** | **严查跨表 `JOIN` 权限边界** | 如 **2026-12-24** PowerSync 公告披露：部分含 `JOIN` 的 Sync Streams 存在越权同步漏洞 | 立即升级 **`powersync-service >= v1.32.4`**；CI 中必须跑“A 租户 JWT 订阅 B 租户主键”的负向隔离用例 |
| **3** | **严控 PG 逻辑复制槽位** | `zero-cache` 或同步节点失联重启后，孤立 Replication Slot 锁死旧 WAL 段，**直接打爆数据库磁盘** | 配置 `max_slot_wal_keep_size` 硬上限；接入 `zero_replication_lag` 等 OTel 指标与磁盘水位告警；定期巡检 `pg_replication_slots` |
| **4** | **离线队列幂等与 Schema 演进** | 弱网重试导致重复创建订单，或前端发版加字段后老标签页里的旧本地队列回放崩库 | 每次本地 mutation 必须携带客户端生成的 UUID **`Idempotency-Key`**；Schema 变更遵循“**先加可空列 / 扩展同步 → 发客户端 → 再收敛删旧列**”三步法 |
| **5** | **共享设备登出彻底清库** | 上一个用户登出后，业务数据仍静默躺在浏览器 OPFS / IndexedDB / 本地 SQLite 中 | 对敏感字段评估 E2EE 或按账号分库；登出钩子中显式执行**销毁本地 DB + 清理 OPFS/IndexedDB + 撤销订阅令牌**，并校验清理成功 |

---

## 六、30 秒选型决策表

最后，不用背参数，直接按你眼前的业务形态对号入座：

| 你的真实场景 | 推荐首选 | 选型理由与关键提醒 |
| :--- | :--- | :--- |
| **Postgres + Web / React 团队**，想把后台/SaaS 做到 Linear 级丝滑响应 | **Zero v1.x**（Apache 2.0） | 读写闭环最完整，Custom Mutators 体验极佳；上线务必监控 `zero_replication_lag` 与 WAL 槽位 |
| **已有成熟 REST/RPC 写接口**，只想补实时读同步，或给 **AI Agent 沙箱** 配嵌入式 PG | **ElectricSQL + PGlite**（Apache 2.0） | HTTP `/v1/shape` 对现有后端侵入最小，可挂 CDN 缓存；**Auth Proxy 强制鉴权不可省略** |
| **移动 App（Flutter / RN / 原生）离线作业**，或后端是 MySQL / MongoDB / SQL Server | **PowerSync v1.32.4+**（Apache 2.0） | 跨端 SQLite SDK 最成熟，Sync Streams `edition: 3` 功能强；**切记避开 v1.32.4 之前的旧镜像** |
| **重度 TypeScript / Effect 团队**，强依赖撤销重做、本地调试回放与事件审计 | **LiveStore v0.5.1**（Apache 2.0） | 不可变事件 + Materializer 解耦极其干净；注意 0.x 版本迭代节奏，生产需锁定小版本 |
| **多人实时协作白板/文档/隐私笔记**，强需开箱即用 E2EE 与免自写 CRUD | **Jazz v2 Beta**（MIT） | SQLite 存储重构后性能大幅跃迁，自带 E2EE 与细粒度协作权限；建议先在非核心模块或新产品试点 |

> [!TIP]
> **渐进式落地的最优路径**：千万别一上来把整套老系统推倒重写。选一个**高频读取、弱网痛点最明显、并发写入边界清晰**的子模块（例如工单列表 + 详情评论、看板拖拽或巡检表单），先用 Sync Engine 跑通一条“Auth Proxy + WAL 槽位告警 + 登出清库”的完整链路，再决定是否推广到全站。
