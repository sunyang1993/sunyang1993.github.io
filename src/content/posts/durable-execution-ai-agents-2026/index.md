---
title: 2026 AI Agent 持久化执行架构实战：Temporal v1.33、Restate v1.8、DBOS 3.8 与 Inngest v4 深度选型
published: 2026-12-26T12:00:55+08:00
description: "告别 AI Agent 长任务崩溃重跑、重复扣费与人工审批失联：基于 2026 年 12 月最新稳定版（Temporal v1.33.0、Restate v1.8.1、DBOS 3.8.0、Inngest v4.28.1）整理的持久化执行实战指南，用 4 张图解拆透事件账本回放、四套引擎架构差异、HITL 零算力挂起审批时序、可直接运行的 Python/TypeScript 模板与生产五大红线。"
image: "./cover.webp"
tags: ["持久化执行", "Temporal", "Restate", "DBOS", "系统架构"]
category: 系统架构
draft: false
---

当你把 AI Agent 从“演示级单轮聊天”推进到“多步规划 + 工具调用 + 人工审批 + 跨小时执行”的生产场景之后，很快就会发现传统后端里的 **Celery / BullMQ / 普通 Cron + Retry** 根本扛不住。

想象一个典型的退款或工单处理 Agent：

1. **第 1 步**：调用大模型分析用户投诉和订单流水（耗时 8 秒，消耗 6,000 Token）；
2. **第 2 步**：命中规则调用内部接口创建退款单并发送通知（产生真实外部副作用）；
3. **第 3 步**：需要等待风控同事在 Slack 或后台点击“批准”（可能等 10 分钟，也可能等 3 天）；
4. **第 4 步**：进程遇到容器发版重启、OOM 或上游 429 限流中断。

在普通任务队列里，这一脚踩下去就是事故：**整条任务从第 1 步重新执行**——大模型再烧一遍钱、退款单或通知重复创建、更糟的是已经等待了一天的审批上下文直接灰飞烟灭。

在前面的 [《2026 AI 编程代理沙箱隔离实战》](/posts/ai-agent-sandbox-guide-2026/) 和 [《2026 AI Agent 可观测性与评估闭环实战》](/posts/ai-observability-otel-langfuse-2026/) 里，我们分别解决了“边界安全”和“黑盒排障”；这篇文章补上生产级 Agent 的第三块底座——**持久化执行（Durable Execution）**。

基于 **2026 年 12 月最新稳定生态**，本文将通过 **4 张高清图解**、**四套主流引擎横向对比** 和 **可直接复制运行的最小实战模板**，带你把 **Temporal v1.33**、**Restate v1.8**、**DBOS 3.8** 与 **Inngest v4** 一次讲透、选对、落稳。

---

## 一、为什么普通重试队列扛不住长周期 AI Agent？

普通队列的语义是 **“至少投递一次消息（At-Least-Once）”**：它只保证任务函数最终会被再次拉起，**不记得这个函数内部已经走到第几行、哪次 LLM 返回了什么结果、哪个工具已经成功写入外部系统**。

持久化执行（Durable Execution）的核心思想非常朴素，却彻底改变了容错模型：**把工作流的每一次关键状态转移、LLM 响应和工具结果，以 Append-Only（只追加）方式落盘到持久化事件账本（Event History / Journal）中。**

![崩溃重放 vs 持久化执行账本对比图解](./01-why-durable-execution-loop.webp)

当进程在任意一步崩溃、重启或遭遇容器驱逐时，引擎会重新拉起工作流函数，并按顺序从账本中**回放（Replay）**历史记录：

- 账本里已经有结果的步骤（比如第 1 步的大模型推理、第 2 步的工单创建）：**直接返回已记录的返回值，跳过真实执行，零重复计费、零二次副作用**；
- 尚未落盘的步骤（比如第 3 步被中断的调用）：**精准从断点继续执行**，并按退避策略自动重试；
- 等待外部信号或人工审批时（HITL）：**将当前状态冻结落盘并立刻释放内存与计算槽位**，等待几小时甚至几天都不占用任何 CPU / Worker 费用。

> [!IMPORTANT]
> 持久化执行并不等于“绝对不会发生重复调用”（网络超时瞬间可能服务端已成功、客户端未收到响应），而是**把不确定窗口缩小到单个 Step / Activity 的边界内**。因此，凡是带有扣款、发信、写库等副作用的外部工具，依然必须搭配稳定的幂等键（`Idempotency-Key`）。

---

## 二、2026 四大持久化执行引擎架构全景

到了 2026 年底，持久化执行早已不是“大厂自研分布式框架”的专利，而是清晰分化出四条工程路线，分别对应不同规模、基础设施与语言栈的团队。

![2026 四大持久化执行引擎架构全景](./02-four-engines-architecture.webp)

先看一张汇总最新稳定版本、存储内核、开源协议与生态特征的速查表（核验基准：**2026 年 12 月**）：

| 维度 | Temporal | Restate | DBOS Transact | Inngest |
| :--- | :--- | :--- | :--- | :--- |
| **最新代表版本** | Server **v1.33.0** / Py SDK **1.38.0** | Server **v1.8.1** / Py SDK **1.6.0** | Py **`dbos` 3.8.0**（2026-12-15） | JS/TS **`inngest` 4.28.1** / AgentKit **0.13.2** |
| **开源协议** | Server / CLI / SDK 均为 **MIT** | Server **BSL 1.1**（4 年转 Apache 2.0）；SDK **MIT** | 核心库 **MIT**；Conductor 控制台商业授权 | SDK **Apache-2.0**；Server Fair Source（3 年转 Apache 2.0） |
| **底层存储** | 独立集群（PostgreSQL / MySQL / Cassandra） | 内嵌分布式日志 / RocksDB（单二进制） | **直连业务现有 PostgreSQL**（本地 SQLite） | 自建 Server 或官方托管云 |
| **部署复杂度** | 中～高（自建需维护 Server + 可见性存储） | 低（单二进制 / 单容器即可起步） | **极低**（纯代码库，零额外调度集群） | 低（Cloudflare / Vercel Serverless 友好） |
| **主要语言栈** | Go / Python / TS / Java / .NET / PHP | TS / Python / Go / Rust | Python / TypeScript / Go | TypeScript 为主，兼顾 Python |
| **2026 AI 核心亮点** | 原生 **OpenAI Agents SDK** 集成、Lambda/Cloud Run Serverless Worker、Standalone Activities | **Virtual Queues 默认开启**、`ctx.awakeable()` 回调、**Durable Actors**（开发者预览） | 无需双写的 PG 原生状态机、Durable Objects、Pydantic AI / OpenAI Agents SDK 集成 | `step.ai.infer()` 卸载推理等待、`step.waitForEvent()`、**AgentKit** 多智能体路由 |

### 1. Temporal v1.33.0：企业级多语言全能基准

如果你需要跨 Go、Python、Java、TypeScript 协作，或者希望核心调度服务端也完全采用宽松的 **MIT 许可证**，Temporal 依然是绕不开的工业标杆。

**2026 年 12 月最新进展要点**：
- **Server v1.33.0**（配套 CLI 内嵌 Web UI v2.61.0）：Visibility 查询原生支持 `NOW()` 与相对时间表达式（例如 `NOW() - '1h30m'`），同时新增 `TemporalPriorityKey` 和 `TemporalFairnessKey` 内置搜索属性，非常方便多租户 Agent 队列做公平调度；
- **CLI 小坑提醒**：`temporalio/admin-tools` 容器镜像里的 CLI 已不再内嵌本地 dev server，`temporal server start-dev` 需使用本机独立安装的 CLI 二进制；
- **Agent 生态**：官方正式推进 **OpenAI Agents SDK** 集成（Python 与 TypeScript 均已支持），模型推理与 MCP 工具调用自动映射为可重试 Activity。

### 2. Restate v1.8.1：高吞吐、低延迟与 Durable Actors 新锐

很多团队觉得 Temporal 集群偏重，希望像启动 Redis 或 Caddy 一样拉起一个轻量引擎。Restate 用 Rust 编写核心服务端，把“分布式日志 + 调度 + RPC 代理”打包进单二进制中。

**2026 年 12 月最新进展要点**：
- **Virtual Queues 默认启用**：在 v1.8 中虚拟队列调度器变为默认配置，并发背压与排队状态可直接通过 SQL 系统表（`sys_invocation_status`、`sys_vqueues`）查询，且 v1.8.1 新增 `canonical_id` 字段方便精确追踪单次调用实例；
- **安全与稳定性**：v1.8.1 修复了 `rustls` TLS 依赖安全问题与超长日志段裁剪边界，新增可选的 `experimental-enable-preflight-signal-recording`（开启后不可回滚至 v1.8.1 之前）；
- **Durable Actors 预览**：允许在容器或沙箱中运行自带 SQLite 状态的持久化 Actor，直接组合 LangGraph、OpenAI Agents SDK、Pydantic AI 等框架。

### 3. DBOS Transact 3.8.0：只用 PostgreSQL 的极简务实派

如果你已经在参考 [《2026 一库搞定 AI 混合检索实战》](/posts/postgres-hybrid-search-rag-2026/) 把向量检索和 BM25 都收敛进了 PostgreSQL，那么 **DBOS** 会是最顺滑的搭档：**不用再多养一套调度集群，直接把工作流状态、步骤检查点和队列写进业务 Postgres。**

- 本地开发零配置自动落回 SQLite；
- 生产只需配置环境变量 `DBOS_SYSTEM_DATABASE_URL`，所有工作流输入、输出和状态都可以用标准 SQL 排查；
- 唯一要注意授权边界：核心库 `dbos` 是 **MIT 协议**，但配套可视化管控台 **DBOS Conductor** 属于商业授权组件。

### 4. Inngest v4.28.1：Serverless 与 Next.js 团队的首选

对于部署在 Vercel、AWS Lambda 或 Cloudflare 上的全栈 TypeScript 团队，长连接 LLM 请求最大的痛点是 **Serverless 函数按挂钟执行时间计费且动辄触发超时**。

Inngest v4 把 **“推理等待卸载”** 做成了原生原语 `step.ai.infer()`：请求发出后立刻暂停你的 Serverless 函数，等大模型返回后再带结果唤醒函数继续跑下一步，既省超时报错又省空转计算费。

---

## 三、人机协同（HITL）与确定性回放时序拆解

在真实生产里，最能体现持久化执行价值的场景就是 **Human-in-the-Loop（人机协同审批）**。下图以一个“高危工具执行前必须人工批准”的 Agent 为例，拆解完整时序：

![AI Agent 确定性回放与人机协同 HITL 审批时序图](./03-hitl-replay-determinism.webp)

你会注意到整个链路里最优雅的两个设计：

1. **零算力挂起**：Agent 触发审批门禁（Temporal 的 Signal / Update、Restate 的 `ctx.awakeable()`、Inngest 的 `step.waitForEvent()`）后，Worker 立刻释放线程与内存去服务其他请求；哪怕审批人隔了一个周末才点“同意”，任务也能毫秒级原地复活。
2. **无缝回放跳过已付费步骤**：唤醒时引擎并不会把之前调用过的大模型摘要和检索再跑一遍，而是用落盘结果直接填充上下文，直奔被批准后的副作用工具执行。

> [!TIP]
> 如果你已经在用 OpenTelemetry 和 Langfuse 监控 Agent（详见 [《2026 AI Agent 可观测性与评估闭环实战》](/posts/ai-observability-otel-langfuse-2026/)），建议把 `workflow_id` / `invocation_id` 作为 Span Attribute 与 `trace_id` 绑定，这样回放重跑时能一眼区分哪些是“重放命中缓存”，哪些是“真实重新调用”。

---

## 四、四套引擎最小可运行实战模板

下面给出 4 份**严格对照 2026 年 12 月官方文档 API** 整理的最小可运行模板，方便你在一刻钟内本地对比体验。

### 1. Temporal v1.33.0（macOS CLI + Python SDK `1.38.0`）

```bash
# 安装 CLI 并启动本地开发服务（默认监听 localhost:7233，内置 Web UI）
brew install temporal
temporal server start-dev

# 安装 Python SDK
pip install "temporalio>=1.38.0"
```

```python
import asyncio
from datetime import timedelta
from temporalio import activity, workflow
from temporalio.client import Client
from temporalio.common import RetryPolicy
from temporalio.worker import Worker

# 1. 有副作用或非确定性操作必须放进 Activity
@activity.defn
async def call_llm_analyze(ticket_text: str) -> dict:
    # 实际项目中替换为 OpenAI / Anthropic / LiteLLM 调用
    return {"need_approval": True, "amount": 180, "summary": f"申请退款：{ticket_text}"}

@activity.defn
async def execute_refund(order_id: str, idempotency_key: str) -> str:
    # 务必向支付/财务接口透传 idempotency_key
    return f"refund_ok:{order_id}:{idempotency_key}"

# 2. Workflow 主体只做确定性编排，可安全挂起等待人工 Signal
@workflow.defn
class RefundAgentWorkflow:
    def __init__(self) -> None:
        self._approved: bool | None = None

    @workflow.signal
    async def submit_approval(self, approved: bool) -> None:
        self._approved = approved

    @workflow.run
    async def run(self, order_id: str, ticket_text: str) -> str:
        analysis = await workflow.execute_activity(
            call_llm_analyze,
            ticket_text,
            start_to_close_timeout=timedelta(seconds=60),
            retry_policy=RetryPolicy(maximum_attempts=3),
        )
        if analysis["need_approval"]:
            # 零算力挂起，最多等待 24 小时
            await workflow.wait_condition(
                lambda: self._approved is not None,
                timeout=timedelta(hours=24),
            )
            if not self._approved:
                return "rejected_by_human"

        # 使用稳定的 workflow_id 生成幂等键，禁止用 random 或当前时间戳
        idem_key = f"{workflow.info().workflow_id}-refund"
        return await workflow.execute_activity(
            execute_refund,
            args=[order_id, idem_key],
            start_to_close_timeout=timedelta(seconds=30),
        )

async def main() -> None:
    client = await Client.connect("localhost:7233")
    async with Worker(
        client,
        task_queue="agent-refund-queue",
        workflows=[RefundAgentWorkflow],
        activities=[call_llm_analyze, execute_refund],
    ):
        handle = await client.start_workflow(
            RefundAgentWorkflow.run,
            args=["ORD-9021", "重复扣款申请退回"],
            id="refund-ORD-9021",
            task_queue="agent-refund-queue",
        )
        # 模拟人工审批回调：也可由前端或 Slack Bot 通过 CLI / API 发送 Signal
        await handle.signal(RefundAgentWorkflow.submit_approval, True)
        print(await handle.result())

if __name__ == "__main__":
    asyncio.run(main())
```

### 2. Restate v1.8.1（Docker 单容器 + Python SDK `1.6.0`）

```bash
# 拉取并启动 v1.8.1 服务端（含 Web UI）与 CLI
docker pull docker.restate.dev/restatedev/restate:1.8.1
docker pull docker.restate.dev/restatedev/restate-cli:1.8.1

# 安装 Python SDK
pip install "restate-sdk>=1.6.0" pydantic
```

```python
import restate
from restate import RunOptions
from pydantic import BaseModel

class ClaimRequest(BaseModel):
    claim_id: str
    message: str

def evaluate_claim(message: str) -> dict:
    # 替换为真实 LLM / MCP 工具调用
    return {"requires_approval": True, "summary": message}

def notify_reviewer(claim_id: str, approval_id: str) -> None:
    # 将 approval_id 发给 Slack / 审批后台，审批后 POST 到 Restate 回调接口
    print(f"[notify] claim={claim_id} approval_id={approval_id}")

agent_service = restate.Service("ClaimApprovalAgent")

@agent_service.handler()
async def run(ctx: restate.Context, req: ClaimRequest) -> str:
    # ctx.run_typed 会把 LLM 返回值持久化进 Journal，回放时零重调
    result = await ctx.run_typed(
        "evaluate_claim",
        evaluate_claim,
        RunOptions(max_attempts=3),
        message=req.message,
    )
    if result["requires_approval"]:
        approval_id, approval_promise = ctx.awakeable(type_hint=str)
        await ctx.run_typed(
            "notify_reviewer",
            notify_reviewer,
            claim_id=req.claim_id,
            approval_id=approval_id,
        )
        # 挂起直到外部调用 /restate/awakeables/{approval_id}/resolve
        decision = await approval_promise
        if decision != "approved":
            return f"claim {req.claim_id} rejected"

    return f"claim {req.claim_id} processed"

app = restate.app(services=[agent_service])
```

### 3. DBOS Transact 3.8.0（直连 PostgreSQL，零额外集群）

```bash
pip install "dbos>=3.8.0"
# 本地开发不设此变量则自动使用 SQLite；生产环境直连现有 Postgres：
export DBOS_SYSTEM_DATABASE_URL="postgresql://user:password@localhost:5432/dbos_db"
```

```python
from dbos import DBOS

@DBOS.step()
def draft_reply(ticket: str) -> str:
    # 外部 LLM 请求：失败自动重试，成功结果写入 Postgres 检查点
    return f"建议回复：已核实工单 [{ticket}]"

@DBOS.step()
def dispatch_ticket(reply: str, ticket_id: str) -> str:
    # 透传稳定 ticket_id 保证幂等
    return f"sent:{ticket_id}:{reply}"

@DBOS.workflow()
def support_agent_workflow(ticket_id: str, ticket: str) -> str:
    draft = draft_reply(ticket)
    return dispatch_ticket(draft, ticket_id)

if __name__ == "__main__":
    DBOS.launch()
    print(support_agent_workflow("TK-1042", "登录超时"))
```

### 4. Inngest v4.28.1（TypeScript Serverless + `step.ai.infer`）

```bash
npm install inngest@latest @inngest/agent-kit @inngest/ai
```

```typescript
import { Inngest } from "inngest";
import { openai } from "@inngest/ai/models";

const inngest = new Inngest({ id: "durable-support-agent" });

export const ticketApprovalAgent = inngest.createFunction(
  { id: "ticket-approval-agent" },
  { event: "ticket/created" },
  async ({ event, step }) => {
    // 卸载 LLM 推理等待：Serverless 函数不空转计费、不撞超时
    const analysis = await step.ai.infer("analyze-ticket", {
      model: openai({ model: "gpt-4o" }),
      body: {
        messages: [
          { role: "system", content: "判定该工单是否涉及资金退款并给出摘要。" },
          { role: "user", content: event.data.text },
        ],
      },
    });

    // 零算力挂起，最多等待 24 小时的人工审批事件
    const approval = await step.waitForEvent("wait-for-human-approval", {
      event: "approval/received",
      timeout: "24h",
      match: "data.ticketId == event.data.ticketId",
    });

    if (!approval || !approval.data.approved) {
      return { status: "rejected_or_timeout" };
    }

    return {
      status: "approved",
      summary: analysis.choices[0].message.content,
    };
  },
);
```

> [!WARNING]
> **切记关注授权与托管成本差异**：Temporal 的 Server 与 SDK 全部是 MIT；Restate Server 为 BSL 1.1（允许自托管用于自有业务，但禁止对外提供竞品托管服务）；Inngest Server 采用 Fair Source（3 年后自动转为 Apache 2.0）；DBOS Transact 为 MIT，但可视化控制台 DBOS Conductor 需商业授权。如果企业法务要求零受限自托管，优先评估 **Temporal** 或纯代码库形态的 **DBOS Transact**。

---

## 五、2026 生产选型决策矩阵与五大避坑红线

如果你还在犹豫到底该先上哪一个，直接对照下面这张决策与避坑总表：

![2026 生产选型决策矩阵与五大避坑红线](./04-selection-matrix-2026.webp)

### 快速选型三问

1. **你的主力栈是不是 Vercel / Next.js 等无服务器 TypeScript 架构？**
   是 → 直接选 **Inngest v4**，用 `step.ai.infer()` + `step.waitForEvent()` 省掉 Serverless 超时和空转账单。
2. **你是不是已有稳定 PostgreSQL、团队不大、不想多养一套分布式调度集群？**
   是 → 先上 **DBOS Transact 3.8**（Python/TS/Go），半天即可获得崩溃恢复能力，且所有运行态数据都能直接 `SELECT`。
3. **你需要高吞吐微秒级调度 + 单二进制轻量运维，还是多语言大型微服务集群？**
   - 单二进制轻量运维、偏重有状态 Actor / 事件驱动微服务 → **Restate v1.8.1**；
   - 多语言混合团队、超长跨月业务流、要求服务端 100% MIT 开源 → **Temporal v1.33.0**。

### 上线前必查的五大避坑红线

1. **严禁破坏确定性回放**：不要在 Workflow 主函数里直接写 `datetime.now()`、`random.random()`、`uuid4()` 或直接发起 HTTP 请求；所有非确定性逻辑必须包装进 Activity / `ctx.run_typed` / `@DBOS.step` / `step.run`。
2. **所有副作用工具必须幂等**：通过 [MCP Server](/posts/mcp-and-skills-guide/) 或外部 API 调扣款、发邮件、建工单时，必须传入由 `workflow_id + step_name` 派生的确定性 `Idempotency-Key`。
3. **别把大文件塞进 Event History**：PDF、网页快照、长 Base64 图片如果直接当步骤返回值写进账本，会迅速撑爆事件历史容量并拖慢回放；正确做法是先写入对象存储（S3 / OSS），账本里只留 URI 与哈希校验值。
4. **区分可重试与不可重试错误**：对 `429 Rate Limit`、`503 Service Unavailable` 开启指数退避重试；对 `400 Bad Request`、提示词 Schema 校验失败或余额不足这类确定性错误直接标记为不可重试（Non-retryable），避免白烧配额。
5. **发版变更工作流必须做版本兼容**：线上往往同时挂着几百个处于 `waiting_approval` 状态的旧任务。修改分支顺序或增减步骤时，务必启用引擎的版本隔离机制（如 Temporal 的 Patching / Build ID 切流），绝不能直接硬改老流程的回放路径。

---

## 六、总结与落地建议

做生产级 AI Agent，最怕的不是“模型偶尔答错”，而是**“任务跑到一半崩了，既不知道哪些工具已经执行过，又不敢盲目重跑”**。

把执行控制权交给持久化执行引擎后，你可以非常踏实地按这个最小闭环起步：

1. **先用本地模式跑通单流程**：哪怕不接集群，先用 DBOS SQLite 或 `temporal server start-dev` 把“调一次 LLM → 等一次人工确认 → 调一次带幂等键的工具”跑通；
2. **主动拔电测试一次**：在等待审批或第 2 步完成瞬间直接 `kill -9` 杀掉 Worker，再重启确认第 1 步 LLM 没有被重复调用；
3. **接好观测与成本门禁**：将工作流 ID 串接进 OpenTelemetry / Langfuse，把重试次数、挂起时长和单流程总 Token 消费纳管进日常告警。

---

### 延伸阅读

- [2026 AI 编程代理沙箱隔离实战：从 Seatbelt / Bubblewrap、Docker Sandboxes 到 Firecracker / E2B](/posts/ai-agent-sandbox-guide-2026/)
- [2026 AI Agent 可观测性与评估闭环实战：OpenTelemetry GenAI + Langfuse v4 + Promptfoo](/posts/ai-observability-otel-langfuse-2026/)
- [2026 一库搞定 AI 混合检索实战：PostgreSQL 19 + pgvector 1.0 + BM25（pg_textsearch / ParadeDB）与 RRF 融合](/posts/postgres-hybrid-search-rag-2026/)
- [给 AI 装上“手和眼”：2026 MCP Server 与 Agent Skills 从零配置实战指南](/posts/mcp-and-skills-guide/)
