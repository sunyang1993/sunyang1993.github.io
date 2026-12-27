---
title: 2026 AI Agent 开放协议栈全景实战：MCP、A2A v1.0、AG-UI 1.0、A2UI 与 ACP 深度选型
published: 2026-12-27T09:00:55+08:00
description: "别再把 MCP、A2A、AG-UI、A2UI 和 ACP 混为一谈：基于 2026 年 12 月最新稳定规范（MCP 2026-07-28 无状态 core 与 MRTR、A2A v1.0.1、AG-UI 1.0、A2UI 1.0、MCP Apps 与 Zed/JetBrains ACP v1/v2），用 4 张图解拆透四大通信边界、可直接复制的协议报文与 SDK 启动模板、以及生产安全五条红线。"
image: "./cover.webp"
tags: ["MCP", "A2A", "AG-UI", "A2UI", "系统架构"]
category: 系统架构
draft: false
---

过去两年，做 AI Agent 工程的团队最头疼的不是“大模型会不会调工具”，而是**每接一个前端、IDE、子代理或外部服务，就要重新发明一套私有 JSON 协议**：聊天流用自研 SSE 事件、编辑器集成写死插件桥、多代理协作拼 HTTP 回调、工具授权靠长连接 Session 硬撑。

到了 **2026 年底**，社区终于从协议混战收敛出一套分工极其清晰的**开放协议栈**——它们不是谁取代谁的竞争关系，而是像 TCP/IP 与 HTTP 一样，各自守住一条独立边界：

- **Agent ↔ 工具与数据**：**MCP**（Model Context Protocol）已于 **2026-07-28** 完成历史性架构升级，走向**无状态核心 + 请求头路由 + MRTR 多轮续跑**，并由 Linux Foundation 旗下的中立组织 **Agentic AI Foundation（AAIF）** 治理；
- **Agent ↔ Agent（跨框架/跨组织协作）**：**A2A**（Agent2Agent Protocol）稳定在 **`v1.0.1`**（2026-05-28 发布），并在 2026 年 8 月正式成为 **AAIF Growth Stage 项目**；
- **Agent ↔ 用户前端（运行时事件流）**：**AG-UI 1.0**（2026-09-30 冻结规范）统一了 8 大事件族与状态增量同步；
- **Agent ↔ 界面渲染（生成式 UI）**：**A2UI 1.0**（2026-11-11 发布）主打**声明式原生组件**，而 **MCP Apps（SEP-1865）** 主打**`ui://` 沙箱 iframe**；
- **编辑器 / IDE ↔ 编程代理**：**ACP**（Agent Client Protocol，由 Zed 与 JetBrains 联合推进）成为编程代理领域的“LSP”，`v1` 稳定、`v2` 已于 2026 年 11 月进入 Preview。

如果你此前看过 [《给 AI 装上“手和眼”：2026 MCP Server 与 Agent Skills 从零配置实战指南》](/posts/mcp-and-skills-guide/)，这篇文章将把视角再往上拉一层：用 **4 张高清中文架构图**、**可直接跑通的报文与 SDK 片段**，以及**生产安全五条红线**，一次理清整套 2026 Agent 开放协议栈。

---

## 一、四条边界全景：先分清“谁和谁说话”

讨论 Agent 协议时，90% 的误判来自把不同边界的标准放在同一张表里硬比。先把通信拓扑拉开看：

![2026 AI Agent 开放协议栈四边界全景图](./01-agent-protocol-stack.webp)

用一张总表对齐 **2026 年 12 月**六大核心协议 / 扩展的稳定版本、治理归属与定位：

| 协议 / 扩展 | 通信边界 | 最新规范状态 | 治理 / 维护方 | 传输与核心模型 | 核心 SDK（2026.12） |
| --- | --- | --- | --- | --- | --- |
| **MCP** | Agent ↔ 工具 / 数据（南北向） | `2026-07-28`（无状态 Core） | Linux Foundation / **AAIF** | JSON-RPC 2.0（HTTP / stdio）+ `_meta` + `Mcp-Method` | PyPI `mcp`（v2+）；npm `@modelcontextprotocol/sdk` |
| **A2A** | Agent ↔ Agent（东西向） | `v1.0.1`（2026-05-28） | Linux Foundation / **AAIF** | `a2a.proto` 规范模型 → JSON-RPC / gRPC / REST | PyPI `a2a-sdk`（1.4.x）；npm `@a2a-js/sdk`（1.3.0） |
| **AG-UI** | Agent ↔ 前端运行时 | `1.0`（2026-09-30 冻结） | CopilotKit 及社区 | SSE / WebSocket 双向事件流（8 大事件族 / 30+ 事件） | npm `@ag-ui/core`、`@ag-ui/client`；PyPI `ag-ui-protocol` |
| **A2UI** | Agent ↔ 原生生成式 UI | `1.0`（2026-11-11） | Google 发起开放标准 | 声明式 JSON/JSONL + `catalog.json` 白名单 + 双向 RPC | TypeScript / Python / Dart 渲染器与 SDK |
| **MCP Apps** | MCP 工具 ↔ 宿主内嵌界面 | **SEP-1865** 扩展规范 | MCP / AAIF Extensions | `ui://` 资源（`text/html;profile=mcp-app`）+ `postMessage` | 随 MCP Host / Server 扩展支持（`io.modelcontextprotocol/ui`） |
| **ACP** | 编辑器 / IDE ↔ 编程代理 | `v1` 稳定 / `v2` Preview（2026.11） | Zed & JetBrains 联合维护 | JSON-RPC 2.0（多为 `stdio`）+ `session/*` | npm `@agentclientprotocol/sdk`；PyPI `agent-client-protocol` |

> [!WARNING]
> **重大缩写消歧：两个“ACP”不是一回事。**
> IBM Research 与 BeeAI 早期提出的 **Agent Communication Protocol（也简称 ACP）** 面向多代理通信，已于 **2025 年 8 月正式并入 A2A** 并停止独立演进。今天在工程语境里再提到 **ACP**，默认指的是 Zed 与 JetBrains 联合维护的 **Agent Client Protocol**（编辑器 ↔ 编程代理）。别在技术选型文档里把两者混写。

---

## 二、MCP `2026-07-28`：从“本地长连接”进化为“云原生无状态”

早期 MCP 最被人诟病的问题，是**协议层强制依赖 `initialize` / `initialized` 握手和 `Mcp-Session-Id` 粘性会话**。在个人桌面（`stdio`）场景这很顺手，但一旦部署到 Kubernetes 多副本或 API 网关后面，负载均衡、WAF 策略检查、滚动发版和 Serverless 冷启动全部变成灾难。

`2026-07-28` 规范彻底重构了核心通信模型：

![MCP 2026-07-28 无状态架构与 MRTR 多轮交互时序图](./02-mcp-stateless-mrtr-flow.webp)

### 1. 三项关键架构变化

1. **自包含请求与 `_meta` 信封**：取消强制初始化握手和协议级 Session。每个 JSON-RPC 请求都在 `params._meta` 中携带 `io.modelcontextprotocol/protocolVersion`（`"2026-07-28"`）、`io.modelcontextprotocol/clientInfo` 与 `io.modelcontextprotocol/clientCapabilities`，任何后端 Pod 都能独立处理。
2. **基于 HTTP 请求头的路由与鉴权（SEP-2243）**：通过标准头 **`Mcp-Method`**（如 `tools/call`）与 **`Mcp-Name`**（如目标工具名 `deploy_service`）暴露路由维度。网关、WAF 与限流组件**无需反序列化 JSON Body** 就能完成细粒度路由、审计与权限拦截——这与我们在 [《2026 开源 AI Gateway 网关选型与安全实战》](/posts/ai-gateway-litellm-bifrost-portkey-2026/) 中强调的网关零信任策略完美咬合。
3. **MRTR 多轮往返续跑（SEP-2322）**：没有常驻 SSE 会话后，工具执行中途需要**人工确认（Human-in-the-Loop）或补充参数**怎么办？Server 直接返回 `resultType: "input_required"`、`inputRequests` 表单 Schema 以及一个**不透明且经过加密/完整性保护的 `requestState` 令牌**；Client 收集用户确认后重新发起同名调用并原样回传 `requestState` 与 `inputResponses`，**哪怕请求被负载均衡打到另一台实例也能无缝续跑**。

### 2. 可直接参考的 MRTR 请求 / 响应报文

**步骤 1：初始调用（无会话头，带路由头与 `_meta`）**

```http
POST /mcp HTTP/1.1
Host: api.example.com
Content-Type: application/json
Mcp-Method: tools/call
Mcp-Name: deploy
```

```json
{
  "jsonrpc": "2.0",
  "id": 42,
  "method": "tools/call",
  "params": {
    "name": "deploy",
    "arguments": { "env": "production" },
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientInfo": {
        "name": "demo-mcp-client",
        "version": "1.2.0"
      },
      "io.modelcontextprotocol/clientCapabilities": {}
    }
  }
}
```

**步骤 2：服务端中断并返回 `input_required` + 加密 `requestState`**

```json
{
  "jsonrpc": "2.0",
  "id": 42,
  "result": {
    "resultType": "input_required",
    "inputRequests": {
      "confirm": {
        "method": "elicitation/create",
        "params": {
          "message": "确认发布到生产环境吗？",
          "requestedSchema": {
            "type": "object",
            "properties": {
              "confirm": { "type": "boolean", "title": "确认发布" }
            },
            "required": ["confirm"]
          }
        }
      }
    },
    "requestState": "eyJhbGciOiJkaXIiLCJlbmMiOiJBMjU2R0NNIn0..opaqueEncryptedState"
  },
  "_meta": {
    "io.modelcontextprotocol/serverInfo": {
      "name": "deployment-mcp-server",
      "version": "2.1.0"
    }
  }
}
```

**步骤 3：客户端携带用户答复与原样 `requestState` 恢复调用**

```json
{
  "jsonrpc": "2.0",
  "id": 43,
  "method": "tools/call",
  "params": {
    "name": "deploy",
    "arguments": { "env": "production" },
    "inputResponses": { "confirm": { "confirm": true } },
    "requestState": "eyJhbGciOiJkaXIiLCJlbmMiOiJBMjU2R0NNIn0..opaqueEncryptedState",
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientInfo": {
        "name": "demo-mcp-client",
        "version": "1.2.0"
      },
      "io.modelcontextprotocol/clientCapabilities": {}
    }
  }
}
```

### 3. SDK 安装与双时代兼容开关

```bash
# Python（PyPI mcp v2.0.0+ 全面支持 2026-07-28 与 MCPServer）
uv add "mcp[cli]"

# TypeScript（按需升级最新版官方 SDK）
npm install @modelcontextprotocol/sdk
```

TypeScript 客户端兼容新旧服务端时，可显式开启自动版本协商：

```ts
import { Client } from "@modelcontextprotocol/sdk/client/index.js";

const client = new Client(
  { name: "demo-mcp-client", version: "1.2.0" },
  { versionNegotiation: { mode: "auto" } },
);
```

> [!TIP]
> **升级避坑**：如果你还在维护旧版只认 `initialize` 的内部 MCP Server，上线 `2026-07-28` 客户端时务必保留网关层或 `versionNegotiation` 的双时代协商窗口，并提前把 `Mcp-Method` / `Mcp-Name` 纳入 OpenTelemetry span 属性与 API 网关白名单。

---

## 三、A2A `v1.0.1` vs 持久化工作流，以及生成式 UI 双路线

当系统从“单个 Agent 调几个工具”升级为“多个不同团队/不同框架的 Agent 跨边界协作，并且需要向用户呈现丰富交互界面”时，就轮到 **A2A**、**AG-UI**、**A2UI** 与 **MCP Apps** 接棒了。

![A2A v1.0.1 三层架构与生成式 UI 双路线对比](./03-a2a-discovery-and-ui-compare.webp)

### 1. A2A `v1.0.1`：东西向 Agent 协作契约

A2A 最大的工程克制在于**分层解耦**：
- **第 1 层（规范数据模型）**：唯一权威定义写在 `a2a.proto`（Protocol Buffers）中；
- **第 2 层（抽象操作）**：`SendMessage`、`SendStreamingMessage`、`GetTask`、`ListTask`、`CancelTask`、`GetAgentCard`；
- **第 3 层（三种标准绑定）**：同一套语义无损映射为 **JSON-RPC 2.0**、**gRPC** 或 **REST（HTTP+JSON）**。

| 抽象操作 | JSON-RPC 方法 | gRPC 方法 | REST 路由 |
| --- | --- | --- | --- |
| 发送消息 | `message/send` | `SendMessage` | `POST /v1/message:send` |
| 流式消息 | `message/stream` | `SendStreamingMessage` | `POST /v1/message:stream` |
| 查询任务 | `tasks/get` | `GetTask` | `GET /v1/tasks/{id}` |
| 任务列表 | `tasks/list` | `ListTask` | `GET /v1/tasks` |
| 取消任务 | `tasks/cancel` | `CancelTask` | `POST /v1/tasks/{id}:cancel` |
| 获取扩展卡片 | `agent/getAuthenticatedExtendedCard` | `GetAgentCard` | `GET /v1/card` |

> [!IMPORTANT]
> **从 A2A 0.x 迁移到 v1.0.x 的头号破坏性变更**：顶层的 `url`、`preferredTransport` 与 `additionalInterfaces` 字段已被移除，必须改用有序数组 **`supportedInterfaces`**。同时，A2A 只负责**跨边界任务契约**，不替代你内部的崩溃恢复引擎——长跑任务内部状态仍建议交给 [Temporal v1.33 / Restate v1.8 / DBOS 3.8 等持久化执行框架](/posts/durable-execution-ai-agents-2026/)。

一份标准的 `/.well-known/agent-card.json` 最小示例：

```json
{
  "name": "research-agent",
  "description": "负责公开技术资料检索与摘要的协作代理",
  "version": "1.0.0",
  "supportedInterfaces": [
    {
      "url": "https://api.example.com/a2a/jsonrpc",
      "protocolBinding": "JSONRPC",
      "protocolVersion": "1.0"
    },
    {
      "url": "https://api.example.com/a2a/v1",
      "protocolBinding": "HTTP+JSON",
      "protocolVersion": "1.0"
    }
  ],
  "capabilities": {
    "streaming": true,
    "pushNotifications": false
  },
  "skills": [
    {
      "id": "tech-brief",
      "name": "技术简报生成",
      "description": "输入主题与时间范围，输出带来源链接的结构化摘要"
    }
  ]
}
```

```bash
# 安装 A2A SDK（2026.12 核验包名）
uv add a2a-sdk           # PyPI 1.4.x
npm install @a2a-js/sdk  # npm 1.3.0
```

### 2. AG-UI 1.0：Agent 到前端的事件总线

A2A 解决的是“后台 Agent 之间怎么派单”，前端真正需要的却是毫秒级的**文本流、工具调用进度、推理过程和局部状态差量同步**。**AG-UI 1.0**（2026-09-30 冻结规范）用传输无关的 **SSE / WebSocket JSON 事件流**，收敛出 **8 大事件族、30+ 强类型事件**：

- **Runs & Steps**：`RUN_STARTED`、`RUN_FINISHED`、`RUN_ERROR`、`STEP_STARTED`、`STEP_FINISHED`；
- **Text Messages**：`TEXT_MESSAGE_*`（增量流式文本块）；
- **Tool Calls**：`TOOL_CALL_*`（展示参数流、执行态与返回）；
- **State Sync**：`STATE_SNAPSHOT`（全量快照）与 **`STATE_DELTA`**（JSON Patch 局部增量，避免大状态刷新卡顿）；
- **其余四族**：`Reasoning`（思考轨迹）、`Activity`（侧边栏进度卡片）、`Subagents`（子代理调用视图）与 `Passthrough`（自定义扩展）。

```bash
# 安装 AG-UI SDK
npm install @ag-ui/core @ag-ui/client
# 若前端直接对接 A2A 后端，可加装桥接包
npm install @ag-ui/a2a
# Python 后端（Pydantic 事件模型与编码器）
uv add ag-ui-protocol
```

### 3. 生成式 UI 双路线：A2UI 1.0 vs MCP Apps（SEP-1865）

2026 年底，最常被问到的问题是：“既然都有 AG-UI 了，还要 A2UI 和 MCP Apps 干什么？”一句话区分：
**AG-UI 管“事件怎么流”，A2UI 与 MCP Apps 管“界面怎么安全画出来”。**

| 对比维度 | **A2UI 1.0**（2026-11-11） | **MCP Apps**（SEP-1865） |
| --- | --- | --- |
| **核心理念** | **声明式 JSON/JSONL 数据 + 组件目录（Catalog）** | **托管 HTML/JS 应用（`ui://` 资源）+ 沙箱 iframe** |
| **渲染载体** | 宿主**原生组件**（React / Flutter / SwiftUI / Compose 等） | 浏览器/桌面宿主内嵌**隔离 iframe** |
| **样式一致性** | 极高，天然复用宿主 Design System 与深浅色主题 | 中等，需自行适配主题变量，适合高度定制交互面板 |
| **安全边界** | **零任意 JS 执行**，仅允许 `catalog.json` 白名单组件与受限双向 RPC | 强制 `sandbox` 属性 + 声明式 **CSP** + 用户授权 |
| **交互与降级** | `createSurface` / `updateComponents` / `updateDataModel` + `callAgentFunction` | JSON-RPC over `postMessage`（`ui/initialize`）；不支持宿主自动降级为文本 |
| **典型场景** | 表单、审批卡片、动态报表、跨移动端原生渲染 | 地图选择器、复杂图表工作台、第三方 SaaS 内嵌小应用 |

一份最小 **A2UI 1.0** 消息流示例（注意每条消息显式声明 `"version": "1.0"`）：

```json
{"version":"1.0","createSurface":{"surfaceId":"approval-01","catalogId":"standard-v1"}}
{"version":"1.0","updateComponents":{"surfaceId":"approval-01","components":[{"id":"root","component":"Card","child":"btn-ok"},{"id":"btn-ok","component":"Button","label":"批准发布"}]}}
{"version":"1.0","updateDataModel":{"surfaceId":"approval-01","data":{"env":"production"}}}
```

而 **MCP Apps** 只需在工具元数据声明 `_meta.ui.resourceUri`，指向 `text/html;profile=mcp-app` 的 `ui://` 资源，并在服务端附上严格 CSP 白名单即可——**不支持 UI 扩展的旧终端会优雅退化为普通文本结果**。

---

## 四、ACP（Agent Client Protocol）：AI 编程代理的“LSP”

如果你用过 Zed、JetBrains 或其他现代化 IDE 接入外部编程代理（如 Claude Code、Codex CLI），你已经接触过 **ACP** 的价值：**让任意编辑器只需实现一套 JSON-RPC 2.0 协议（通常走 `stdio`），就能无缝挂载任意支持 ACP 的本地编程代理**，不必为每个工具单独写一套侧边栏插件。

- **当前版本**：`v1` 稳定可用；**`v2` Preview**（2026 年 11 月发布）进一步规范了 `session/prompt` 返回唯一 `messageId`、非阻塞消息排队与结构化工具状态追踪。
- **核心方法**：`session/new`（创建会话）、`session/prompt`（发起用户回合）、`session/update`（异步流式推送思考块、代码 diff 与工具执行进度）。
- **生态适配器**：常见本地代理已提供如 `claude-agent-acp`、`codex-acp` 等封装桥，社区同时维护 TypeScript / Python / Rust / Kotlin SDK：

```bash
# TypeScript（新版包名，替代旧的 @zed-industries/agent-client-protocol）
npm install @agentclientprotocol/sdk

# Python
uv add agent-client-protocol
```

---

## 五、选型决策矩阵与生产安全五条红线

把整套协议栈落到生产环境前，先对照下面这张**选型与安全防线总图**过一遍架构评审：

![五协议选型决策矩阵与生产安全五条红线](./04-protocol-selection-guardrails.webp)

### 实战怎么组合最克制？（不要为了上协议而上协议）

1. **个人 / 小团队工具插件**：只用 **MCP**（本地 `stdio` 或无状态 HTTP `2026-07-28`），需要可视化微组件再加 **MCP Apps**。
2. **IDE 集成外部编程代理**：直接走 **ACP**，代理自身再去连接下游 **MCP** 工具。
3. **单 Agent 对话式 Web/App 产品**：后端用任意框架（LangGraph / PydanticAI / Mastra）→ **AG-UI 1.0** 推事件流 → 表单/审批卡片走 **A2UI 1.0** → 外部系统调 **MCP**。
4. **跨团队 / 跨厂商多 Agent 平台**：在场景 3 的后端引入 **A2A `v1.0.1`** 做东西向发现与委托，并把长任务持久化状态留在内部工作流引擎里。

### 生产上线必须守住的五条安全红线

1. **防 Agent Card 投毒（A2A）**：拉取外部 `/.well-known/agent-card.json` 时，**强制校验 JWS（RFC 7515）签名与 RFC 8785 JSON 规范化摘要**，并对允许通信的域名与能力建立白名单，禁止未经验证的自动发现直接入网。
2. **路由与鉴权下沉网关（MCP）**：利用 `Mcp-Method` 与 `Mcp-Name` 请求头在 API 网关/WAF 做细粒度 RBAC、速率限制与敏感工具审计；**永远不要把高危写工具和只读查询工具绑在同一个无差别 Token 上**。
3. **保护无状态令牌完整性（MCP MRTR）**：`requestState` 必须使用 AEAD（如 AES-256-GCM）**同时加密与签名**，绑定用户身份、租户 ID、工具名与极短过期时间（TTL），严防重放攻击或跨租户状态伪造。
4. **最小权限的 UI 隔离（A2UI / MCP Apps）**：A2UI 严格锁死 `catalog.json` 组件清单与双向 RPC 的 `allowedCallers` 权限，避免大模型伪造未授权动作；MCP Apps 强制开启 iframe `sandbox` 与最小化 CSP `connect-src`，绝不放行通配符外发。
5. **消除混淆代理人（OAuth 2.0 / OAuth 2.1）**：跨 Agent 或跨工具调用链路严禁“用平台超级账号兜底代调”，必须透传或降权交换绑定终端用户作用域的短期凭证（OAuth 2.0 + PKCE / 受众限制 Token），并在网关统一记录全链路 `trace_id`。

---

## 参考与延伸阅读

- **官方规范入口**：[MCP 规范（`2026-07-28`）](https://modelcontextprotocol.io/) · [A2A 协议（`v1.0.1`）](https://a2a-protocol.org/) · [AG-UI 1.0](https://ag-ui.com/) · [A2UI 1.0](https://a2ui.org/) · [Agent Client Protocol（ACP）](https://agentclientprotocol.com/) · [AAIF 治理主页](https://aaif.io/)
- **本站相关实战**：
  - [给 AI 装上“手和眼”：2026 MCP Server 与 Agent Skills 从零配置实战指南](/posts/mcp-and-skills-guide/)
  - [2026 开源 AI Gateway 网关选型与安全实战：LiteLLM v1.115、Bifrost v2.9、Portkey 与供应链防线](/posts/ai-gateway-litellm-bifrost-portkey-2026/)
  - [2026 AI Agent 持久化执行架构实战：Temporal v1.33、Restate v1.8、DBOS 3.8 与 Inngest v4 深度选型](/posts/durable-execution-ai-agents-2026/)
