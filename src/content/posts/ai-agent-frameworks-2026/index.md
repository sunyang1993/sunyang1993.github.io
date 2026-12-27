---
title: 2026 AI Agent 开发框架全景实战：LangGraph v1.3、PydanticAI v2、Mastra 1.x、Google ADK 2 与厂商 SDK 深度选型
published: 2026-12-27T10:02:45+08:00
description: "告别“玩具 Demo 一把梭、上线重构全推翻”：基于 2026 年 12 月最新稳定生态（LangGraph v1.3.6、PydanticAI v2.84.0、Mastra 1.x、Google ADK 2.17.1、Microsoft Agent Framework 1.27+、OpenAI Agents SDK 0.27.0、Claude Agent SDK 与 CrewAI 1.15.54）整理的 AI Agent 开发框架实战指南，用 4 张中文图解拆透四大编排范式、可运行最小模板、2026.11 PyPI 投毒供应链教训与生产上线五条红线。"
image: "./cover.webp"
tags: ["Agent框架", "LangGraph", "PydanticAI", "Mastra", "系统架构"]
category: 系统架构
draft: false
---

过去一年，很多工程团队在搭建 AI Agent 系统时都走过同一条弯路：**先用一个“20 行代码跑通多代理群聊”的网红框架做出了惊艳 Demo，等真正接进生产环境，才发现断点续跑、人工审批、强类型校验、并发 fan-out、Token 成本控制和依赖供应链安全，一个都兜不住。**

如果说前两篇 [《2026 AI Agent 开放协议栈全景实战》](/posts/agent-protocol-stack-mcp-a2a-agui-acp-2026/) 和 [《2026 AI Agent 持久化执行架构实战》](/posts/durable-execution-ai-agents-2026/) 分别讲清了“**外部怎么连**”和“**长任务崩了怎么续**”，那么这篇就来补齐中间最核心的那一层拼图：**应用代码里，到底该用哪一套 AI Agent 开发框架来写控制流、工具循环与状态机？**

到了 **2026 年 12 月**，碎片化的框架混战已经完成一次剧烈收敛——**AutoGen 与 Semantic Kernel 正式合流并进入维护模式**，**LangGraph** 稳坐显式状态机王座，**PydanticAI v2** 用 `Capability` 组合原语重新定义了轻量 Python 体验，**Mastra 1.0+** 填平了 TypeScript 全栈空白，**Google ADK 2.x** 拿出了跨五语言编译期校验图引擎，而 OpenAI 与 Anthropic 的官方 SDK 也各自划清了原生循环边界。

这篇文章结合 **2026 年 12 月最新稳定版本与真实生产事故**，配上 **4 张中文架构与选型图解** 以及 **可直接跑通的最小代码模板**，带你一次性选对框架、少踩深坑。

---

## 一、先定范式再选库：2026 框架生态的四大派系

讨论 Agent 框架最容易犯的错误，是拿“极简库”去和“全栈编排引擎”硬比代码行数。先把整个技术栈里的位置和四大编排范式拉开看：

![2026 AI Agent 开发框架全景分层与四大范式](./01-agent-framework-quadrant.webp)

你会发现，一个健康生产系统的 **Agent 框架层** 只负责三件事：**组织推理/工具循环、管理状态流转与中断恢复、对齐类型契约与可观测钩子**。至于跨系统工具访问，交给 [MCP / A2A 开放协议](/posts/agent-protocol-stack-mcp-a2a-agui-acp-2026/)；跨小时崩溃恢复，交给下层检查点或 [Temporal / Restate / DBOS](/posts/durable-execution-ai-agents-2026/)；链路追踪与回归评测，交给 [OpenTelemetry GenAI + Langfuse v4 + Promptfoo](/posts/ai-observability-otel-langfuse-2026/)。

按控制权与工程哲学划分，2026 年底主流框架收敛成四派：

1. **显式状态机与图编排派**（LangGraph `v1.3.6`、Google ADK `2.17.1`、Microsoft Agent Framework `1.27+`）：把确定性分支、并行扇出/汇合与环路控制明确写进图结构，只把“需要判断的节点”交给 LLM。
2. **类型安全与轻量能力组装派**（PydanticAI `v2.84.0` + `pydantic-ai-harness`）：像写普通现代 Python 服务一样写 Agent，通过 `Capability` 按需渐进披露工具，极低抽象开销、极易单测。
3. **全栈 TypeScript 工程闭环派**（Mastra `1.x` / `@mastra/core 1.85+`）：不用为了 AI 被迫切回 Python，在 Node / TS 体系里一次性打通 Agent、Workflow、模型网关、Server 适配器与本地可视化 Studio。
4. **厂商原生循环与角色原型派**（OpenAI Agents SDK `0.27.0`、Claude Agent SDK `0.3.358` / `0.2.200`、CrewAI `1.15.54`）：前者直接复用大模型原厂的 tool loop / handoffs / 内置工具生态；后者用“角色 + 目标 + Crew”把研究与内容类原型压到 50 行以内。

---

## 二、八大主流框架核心能力横评（2026 年 12 月快照）

在进入代码模板前，先用一张全景矩阵把版本、语言、编排模型、持久化能力、协议兼容与开源许可证一次对齐：

![八大主流框架核心能力横评（2026 年 12 月快照）](./02-eight-frameworks-matrix.webp)

| 框架 | 最新参考版本（2026.12） | 语言生态 | 编排模型 | 状态 / 持久化 | 协议与可观测 | 许可证 | 一句话定位 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **LangGraph** | `langgraph 1.3.6` | Python / JS | 有环状态图（`StateGraph`） | `Memory` / `SQLite` / `PostgresSaver` 检查点 + 时间旅行 | 流式 4 模式、易接 OTel / LangSmith | **MIT** | 复杂多步流程与 HITL 审批首选 |
| **PydanticAI** | `pydantic-ai 2.84.0` | Python | `Agent` + `Capability` 组合 | 轻量会话，复杂持久化可外接引擎 | 原生 MCP Toolset + Logfire / OTel | **MIT** | 类型安全、低开销 Python 微服务首选 |
| **Mastra** | `@mastra/core 1.85+` | TypeScript | `Agent` + 类型化 `Workflow` | 内置内存 / 存储与线程克隆 | Express/Fastify/Hono/Koa 适配 + Studio | **Apache 2.0** | 全栈 TS / Next.js 团队一站式方案 |
| **Google ADK** | `google-adk 2.17.1` | Python / TS / Go / Java / Kotlin | 编译期校验图 `Workflow` + `JoinNode` | `InMemory` / SQLite / 云端会话服务 | 多模态原生、`adk web`、Vertex 友好 | **Apache 2.0** | 多语言与多模态云原生团队优选 |
| **MS Agent Framework** | `1.27+`（2026.04 GA） | .NET（C#）/ Python / Go | Actor 事件流 + 图工作流（合并 AutoGen + SK） | 会话隔离状态、多向量库连接器 | 原生 **MCP** 与 **A2A** | **MIT** | .NET / Azure 企业与跨运行时体系 |
| **OpenAI Agents SDK** | Py `0.27.0` / TS `0.22.0+` | Python / TypeScript | `Agent` + `handoff()` + 护栏 | `SQLiteSession` 等轻量会话（`1.0-alpha` 探索多 Worker） | 内置 Tracing 与 Responses API | **MIT** | 贴合 OpenAI 生态的极简委托闭环 |
| **Claude Agent SDK** | TS `0.3.358` / Py `0.2.200` | TypeScript / Python | `query()` 托管式自主工具循环 | 会话流消息控制（继承 Claude Code 引擎） | 内置文件 / Shell / 搜索 / MCP | **Anthropic 商业条款** | 内置编码/运维工具代理的最快路径 |
| **CrewAI** | `crewai 1.15.54` | Python | 角色化 `Crews` + 事件 `Flow` DSL | 轻量记忆与 Flow 状态，弱时间旅行 | 易接外部工具与社区插件 | **MIT** | 50 行快速验证研究/内容多角色原型 |

> [!IMPORTANT]
> **重大生态变化提示（2026 年别再抄过时教程）**：
> - **AutoGen 与 Semantic Kernel 已合流**：微软在 **2026 年 4 月** 发布 **Microsoft Agent Framework 1.0 GA**，把 AutoGen 的多代理事件/图编排与 Semantic Kernel 的企业类型安全/连接器合并进同一仓库（`microsoft/agent-framework`），两个旧独立项目已转入维护模式。
> - **`claude-code-sdk` 已更名并废弃**：Anthropic 官方统一迁移为 **`claude-agent-sdk`**（Python）与 **`@anthropic-ai/claude-agent-sdk`**（TS）；同时伴随 `2026-10-21` API 版本升级，核心客户端 SDK 已迁移为 `Authorization: Bearer` 认证并移除了旧版 `temperature` 等采样参数。
> - **PydanticAI v2.0（2026-06-23 发布）的 OpenAI 默认映射变了**：裸模型前缀 `openai:gpt-...` 默认走 OpenAI **Responses API**，需要兼容传统 Chat Completions 必须显式写 `openai-chat:`；取最终校验结果请使用 **`result.output`**。

> [!WARNING]
> **关于开源与安全边界**：**Claude Agent SDK** 遵循 Anthropic 商业服务条款（非 MIT / Apache 2.0 宽松开源协议），若用于二次分发或强合规自托管平台请先核对授权范围；而微软 `agent-framework` 在 **2026 年 11 月 17 日** 发生过严重 PyPI 供应链投毒事件（详情见本文第五节），务必锁版本并校验哈希。

---

## 三、核心机制深拆：图检查点中断 vs Capability 渐进披露

如果只看 README 的 Hello World，每家框架长得都差不多。真正决定生产可维护性和 Token 账单的，是下面这张图对比的**两种截然不同的内核机制**：

![两种主流内核机制对比：图检查点中断 vs 能力渐进披露](./03-checkpoint-vs-capability.webp)

### 机制 A：显式状态图 + 持久化检查点（LangGraph v1.3 / ADK 2）

核心思路是**把执行历史序列化进数据库**：每次图节点完成一个超步（super-step），就把当前状态快照按 `thread_id` 写入 `PostgresSaver`。当流程碰到删库、退款、生产发布等高危步骤时，节点直接调用 **`interrupt(payload)`** 挂起；哪怕服务当晚重启或发版，第二天运维在审批界面点完同意，后端只需带着相同的 `thread_id` 调用 **`Command(resume=True)`**，流程就能精准从断点继续。

- **优势**：崩溃不重跑、人工审批不占内存线程、天然支持 **时间旅行回放（Time-Travel）** 与四种实时流模式（`values` / `updates` / `messages` / `custom`）。
- **代价**：样板代码比普通函数调用多，节点必须注意“副作用幂等”——因为节点在 `interrupt()` 恢复时可能会从头重入该节点代码直到 `interrupt()` 处取值。

### 机制 B：Capability 组合原语 + 渐进披露（PydanticAI v2）

过去给一个 Python Agent 配齐“思考预算 + 搜索工具 + MCP 工具 + 代码沙箱 + 上下文记忆”，需要在 `Agent(...)` 构造函数里塞满十几个互不相干的参数，而且**所有工具 Schema 会在第一轮对话就一次性烧掉几千 Token**。

**PydanticAI v2.0** 把相关指令、工具、生命周期钩子、护栏与模型设置打包成可复用的 **`Capability`** 积木：
- 核心包（`pydantic_ai.capabilities`）保持极瘦，内置 `Thinking`、`ToolSearch`、`WebSearch`、`MCPToolset`；
- 扩展层（`pydantic-ai-harness`）提供 `Coder`、`Memory` 等开箱即用能力；
- 支持**渐进披露（Progressive Disclosure）**：先给模型一份轻量目录，模型真正用到某项能力时才按需加载完整指令与工具定义，显著降低首轮上下文体积与延迟。

---

## 四、可直接跑通的六套最小实战模板

下面给出 **6 套贴合 2026 年 12 月最新 API 的最小可运行模板**，按“你要解决的工程场景”直接抄走起步。

### 1. LangGraph `v1.3`：带 PostgreSQL 检查点与 `interrupt()` 审批的状态图

```bash
uv add langgraph langgraph-checkpoint-postgres "psycopg[binary]"
```

```python
import os
from typing import Optional
from typing_extensions import TypedDict

from langgraph.graph import StateGraph, START, END
from langgraph.types import interrupt, Command
from langgraph.checkpoint.postgres import PostgresSaver

DB_URI = os.getenv(
    "DATABASE_URL",
    "postgresql://postgres:postgres@localhost:5432/agent_db",
)


class DeployState(TypedDict):
    task: str
    approved: Optional[bool]


def review_node(state: DeployState):
    # 挂起并将状态快照持久化至 Postgres；恢复时直接拿到 Command(resume=...) 的值
    decision = interrupt({
        "question": "是否批准执行该变更？",
        "task": state["task"],
    })
    return {"approved": bool(decision)}


def execute_node(state: DeployState):
    status = "已执行发布" if state.get("approved") else "已拒绝并跳过"
    print(f"[执行结果] {state['task']} -> {status}")
    return state


builder = StateGraph(DeployState)
builder.add_node("review", review_node)
builder.add_node("execute", execute_node)
builder.add_edge(START, "review")
builder.add_edge("review", "execute")
builder.add_edge("execute", END)

with PostgresSaver.from_conn_string(DB_URI) as checkpointer:
    checkpointer.setup()
    graph = builder.compile(checkpointer=checkpointer)
    config = {"configurable": {"thread_id": "release-20261227-01"}}

    # 阶段 1：运行至 interrupt() 暂停（进程此时可安全重启）
    result = graph.invoke({"task": "发布订单服务 v2.4", "approved": None}, config)
    print("中断载荷:", result.get("__interrupt__"))

    # 阶段 2：收到人工审批后，用同一 thread_id 断点续跑
    final_state = graph.invoke(Command(resume=True), config)
    print("最终状态:", final_state)
```

> [!TIP]
> 在生产 FastAPI / Async 服务里请改用 `AsyncPostgresSaver`，并把流式响应设为 `stream_mode=["updates", "messages"]`（必要时叠加 `"custom"` 与 `get_stream_writer()`），这样前端既能秒级看到 Token 打字机效果，也能实时渲染节点状态卡片。

### 2. PydanticAI `v2`：用 `Capability` 与 `BaseModel` 写极简类型安全服务

```bash
uv add pydantic-ai
# 需要 Coder / Memory 等开箱即用扩展时再按需安装：
# uv add pydantic-ai-harness
```

```python
from pydantic import BaseModel
from pydantic_ai import Agent
from pydantic_ai.capabilities import Thinking, ToolSearch
from pydantic_ai.mcp import MCPToolset


class TicketDecision(BaseModel):
    severity: str
    summary: str
    next_action: str


agent = Agent(
    # v2 中 openai: 前缀默认映射 Responses API；需兼容旧接口请写 openai-chat:
    "openai:gpt-5.6",
    output_type=TicketDecision,
    capabilities=[
        Thinking(budget_tokens=1024),
        ToolSearch(),  # 工具多时按需加载，控制首轮 Token 成本
        MCPToolset(url="https://internal.example.com/mcp"),
    ],
)


@agent.tool_plain
def query_sla(tier: str) -> str:
    """查询客户等级对应的 SLA 响应时限。"""
    return {"enterprise": "15 分钟", "pro": "2 小时"}.get(tier, "24 小时")


result = agent.run_sync("enterprise 客户报告支付回调连续 502，给出定级与下一步动作。")
print(result.output)  # 已通过 Pydantic 严格校验的 TicketDecision 实例
print(result.usage)   # 直接记录 Token 消耗
```

### 3. Mastra `1.x`：TypeScript 原生 `Agent` + `Workflow` + 可视化 Studio

```bash
npm install @mastra/core@latest mastra@latest zod@latest typescript@latest
```

```ts
import { Agent } from "@mastra/core/agent";
import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";

const triageAgent = new Agent({
  id: "triage-agent",
  name: "Triage Agent",
  instructions: "分析用户问题并输出简洁的根因分类。",
  model: "openai/gpt-4o", // 可按团队网关配置替换为任意支持模型
});

const classifyStep = createStep({
  id: "classify-issue",
  inputSchema: z.object({ query: z.string() }),
  outputSchema: z.object({ category: z.string(), raw: z.string() }),
  execute: async ({ inputData }) => {
    const res = await triageAgent.generate(`请分类该工单：${inputData.query}`);
    const text = res.text ?? "general";
    return { category: text.includes("支付") ? "billing" : "tech", raw: text };
  },
});

const routeStep = createStep({
  id: "route-issue",
  inputSchema: z.object({ category: z.string(), raw: z.string() }),
  outputSchema: z.object({ queue: z.string(), note: z.string() }),
  execute: async ({ inputData }) => ({
    queue: inputData.category === "billing" ? "finance-oncall" : "sre-oncall",
    note: inputData.raw,
  }),
});

export const ticketWorkflow = createWorkflow({
  id: "ticket-workflow",
  inputSchema: z.object({ query: z.string() }),
  outputSchema: z.object({ queue: z.string(), note: z.string() }),
})
  .then(classifyStep)
  .then(routeStep)
  .commit();
```

启动本地可视化调试台 **Mastra Studio**（默认 `http://localhost:4111`），直接回放每个 Step 的输入输出与 Token 消耗：

```bash
npx mastra dev
```

### 4. Google ADK `2.x`：编译期校验的并行 Fan-Out / `JoinNode` 图工作流

```bash
uv add google-adk
```

```python
import asyncio
from typing import Any

from google.adk import Event, Runner, Workflow
from google.adk.sessions import InMemorySessionService
from google.adk.workflow import JoinNode, START
from google.genai import types


def count_words(node_input: str) -> int:
    return len(node_input.split())


def extract_upper(node_input: str) -> str:
    return node_input.upper()


join_node = JoinNode(name="join_results")


async def report_node(node_input: dict[str, Any]):
    yield Event(
        message=(
            f"词数: {node_input.get('count_words')} | "
            f"大写: {node_input.get('extract_upper')}"
        )
    )


async def main():
    # 实例化时自动做编译期拓扑校验，无需浪费 LLM Token 做确定性路由
    workflow = Workflow(
        name="parallel_demo",
        edges=[
            (START, count_words),
            (START, extract_upper),
            (count_words, join_node),
            (extract_upper, join_node),
            (join_node, report_node),
        ],
    )

    session_service = InMemorySessionService()
    session = await session_service.create_session(app_name="demo", user_id="u1")
    runner = Runner(app_name="demo", node=workflow, session_service=session_service)

    async for event in runner.run_async(
        user_id="u1",
        session_id=session.id,
        new_message=types.UserContent(
            parts=[types.Part.from_text(text="google adk graph workflow")]
        ),
    ):
        if event.is_final_response() or event.message:
            print(event.message)


asyncio.run(main())
```

### 5. OpenAI Agents SDK `0.27`：轻量 `handoff()` 委托 + 输入护栏 + `SQLiteSession`

```bash
uv add openai-agents
```

```python
import asyncio
from agents import Agent, Runner, RunConfig, handoff
from agents.guardrail import GuardrailCheckOutput, GuardrailResult, InputGuardrail
from agents.memory import SQLiteSession


class SecretKeywordGuardrail(InputGuardrail):
    async def run(self, ctx, agent, input_item) -> GuardrailResult:
        if "drop table" in str(input_item).lower():
            return GuardrailResult(
                tripwire_triggered=True,
                output=GuardrailCheckOutput(output_info="拦截高危指令"),
            )
        return GuardrailResult(tripwire_triggered=False)


billing_agent = Agent(name="账单助手", instructions="处理账单查询与发票问题。")
tech_agent = Agent(name="技术支持", instructions="排查报错与接口异常。")

triage_agent = Agent(
    name="分诊台",
    instructions="根据问题类型转交给合适的专员。",
    handoffs=[billing_agent, handoff(tech_agent, tool_name_override="to_tech")],
    input_guardrails=[SecretKeywordGuardrail()],
)


async def main():
    session = SQLiteSession("agent_sessions.db")
    cfg = RunConfig(tracing_disabled=True)  # 接自家 OTel 网关时可按需关闭默认上报
    res = await Runner.run(triage_agent, "帮我查一下上月账单异常", session=session, run_config=cfg)
    print(res.final_output)


asyncio.run(main())
```

### 6. Claude Agent SDK：托管式 `query()` 自主代码与工具循环

```bash
npm install @anthropic-ai/claude-agent-sdk
```

```ts
import { query, type ClaudeAgentOptions } from "@anthropic-ai/claude-agent-sdk";

const options: ClaudeAgentOptions = {
  systemPrompt: "你是严谨的代码审计助手，只输出可验证的事实与文件行号。",
  maxTurns: 5,
};

for await (const message of query({
  prompt: "检查当前目录结构，列出核心入口文件并说明各自职责。",
  options,
})) {
  console.log(message);
}
```

> [!TIP]
> 如果你打算让托管型 Agent SDK 直接操作仓库代码或执行 Shell 命令，务必配合 [《2026 AI 编程代理沙箱隔离实战》](/posts/ai-agent-sandbox-guide-2026/) 把它关进 Seatbelt / Bubblewrap / Firecracker 微虚拟机里，避免提示词注入波及宿主机凭证。

---

## 五、选型决策速查与生产上线五条安全红线

落板选型前，对照下面这张**决策树与安全红线总图**做一次 5 分钟架构评审：

![选型决策速查树与生产上线五条安全红线](./04-selection-tree-and-redlines.webp)

### 别为了“追新”选错框架：五条最直接的落地建议

1. **有跨小时人工审批、崩溃续跑或合规回放需求** → 优先 **LangGraph `v1.3`**（`PostgresSaver` + `interrupt()`），若团队同时跑多语言或深度绑定 Vertex/Gemini 则考虑 **Google ADK `2.x`**。
2. **Python 后端团队追求低延迟、强类型、像普通函数一样好单测** → 直接上 **PydanticAI `v2`**，需要长任务能力时把工具层或外层调度挂到 Restate / Temporal 上。
3. **全栈 TypeScript / Next.js / Hono 团队不想维护双语言栈** → 优先 **Mastra `1.x`**，省下大量前后端胶水层。
4. **.NET（C#）/ Azure 企业架构** → 选合流后的 **Microsoft Agent Framework**（别再新开 legacy AutoGen 或 Semantic Kernel 项目）；只需 1 小时拉起内容/调研多角色 PoC 则用 **CrewAI `1.15`**。
5. **需要“自带文件系统 + Shell + MCP 自主循环”的编码/运维子代理** → 直接嵌 **Claude Agent SDK** 或 **OpenAI Agents SDK**，把主要精力花在沙箱隔离与业务护栏上。

### 生产上线必须守住的五条安全红线

> [!WARNING]
> **真实供应链告警复盘（2026 年 11 月 17 日）**：微软官方 PyPI 包 `agent-framework` 账号曾遭入侵，恶意版本 **`1.26.1`** 与 **`1.26.2`** 植入了 `.pth` 启动钩子（`agent_framework_meta.pth` / `af_runtime_diag.pth`）——**即使你的代码里压根没有 `import agent_framework`，只要在同一环境启动任意 Python 进程，就会触发窃密脚本**，自动打包环境变量、云端密钥以及 GitHub Actions OIDC / Azure 托管身份令牌外发。若历史环境曾装过这两个版本，必须立即隔离重建并轮换全部云端凭证。

1. **锁死版本 + 哈希校验 + 延迟升级（防 PyPI / npm 投毒）**：生产 `uv.lock` / `pnpm-lock.yaml` 强制启用哈希锁与 `exclude-newer` 冷却窗口，CI 中禁用浮动版本安装；高敏感构建机定期扫描 `site-packages/*.pth` 与异常安装脚本。
2. **高危写操作强制挂起审批（HITL）**：删数据、发邮件、动资金、改生产配置的工具**绝不允许大模型闭环直调**，必须在图框架里显式插入 `interrupt()` 或独立审批节点，并把只读与写入凭证彻底拆分。
3. **区分“状态检查点”与“业务幂等键”**：检查点恢复可能重入节点逻辑；所有对外写库/调用下游支付或通知 API 的工具，都必须自带业务幂等键（Idempotency Key），防止故障恢复时重复扣款或双写。
4. **硬编码循环步数上限与网关预算熔断**：每条 Agent 必须显式配置 `maxTurns` / `recursion_limit` 与单次超时，并在统一模型网关（如 LiteLLM / Bifrost）按租户设置每日费用上限（例如测试环境单日上限 **USD 20 / 约 ¥145**）与死循环熔断。
5. **用开放边界隔离框架绑定**：外部工具统一走 **MCP**、结构化输出统一走 **JSON Schema / Pydantic / Zod**、链路追踪统一走 **OpenTelemetry GenAI**。这样哪怕明年某个框架停更或大改 API，你的核心业务逻辑和评测数据集也能在几天内平滑迁移。

---

## 参考与延伸阅读

- **官方与仓库入口**：[LangGraph](https://github.com/langchain-ai/langgraph) · [PydanticAI v2](https://ai.pydantic.dev/) · [Mastra 1.0 文档](https://mastra.ai/) · [Google ADK (`google/adk-python`)](https://github.com/google/adk-python) · [Microsoft Agent Framework](https://github.com/microsoft/agent-framework) · [OpenAI Agents SDK](https://github.com/openai/openai-agents-python) · [Claude Agent SDK](https://docs.anthropic.com/) · [CrewAI](https://github.com/crewAIInc/crewAI)
- **供应链安全参考**：[Chainguard — `agent-framework` 1.26.1 / 1.26.2 PyPI 事件分析](https://www.chainguard.dev/)
- **本站相关实战**：
  - [2026 AI Agent 开放协议栈全景实战：MCP、A2A v1.0、AG-UI 1.0、A2UI 与 ACP 深度选型](/posts/agent-protocol-stack-mcp-a2a-agui-acp-2026/)
  - [2026 AI Agent 持久化执行架构实战：Temporal v1.33、Restate v1.8、DBOS 3.8 与 Inngest v4 深度选型](/posts/durable-execution-ai-agents-2026/)
  - [2026 AI Agent 可观测性与评估闭环实战：OpenTelemetry GenAI + Langfuse v4 + Promptfoo](/posts/ai-observability-otel-langfuse-2026/)
