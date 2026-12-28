---
title: 2026 开源 AI 工作流与自动化平台实战：n8n v3、Dify v1.21、Windmill、Kestra v2 与 Activepieces 深度选型
published: 2026-12-28T14:00:56+08:00
description: "告别“把 n8n 当数据管道”“拿 Dify 搭 SaaS 踩许可红线”与自建实例裸奔：基于 2026 年 12 月最新稳定版本（n8n v3.7.6、Dify CE v1.21.1、Windmill v1.921.x、Kestra v2.1.1 / v2.0.16 LTS 与 Activepieces v0.95.0），用 4 张中文图解拆透四大编排范式、双向 MCP 架构、许可证多租户边界、可直接跑通的部署配置，以及复盘 CVE-2026-21858 与 CVE-2026-42235 后的五条生产安全红线。"
image: "./cover.webp"
tags: ["AI工作流", "n8n", "Dify", "Windmill", "Kestra"]
category: 开源项目
draft: false
---

在团队开始落地 AI 自动化时，最常见的翻车不是大模型不够聪明，而是**选错了编排底座**：有人硬用可视化低代码工具跑上百 GB 的 ETL 批处理，结果内存炸穿；有人拿 Dify 或 n8n 社区版直接给外部付费租户提供“自助建工作流”SaaS，上线前才发现撞上许可证红线；也有人在 `n8n` 开放了公网 Webhook 和 MCP Server 后，忘了隔离执行器与钉死版本标签，直接沦为自动化扫描器的靶子。

站在 **2026 年 12 月**，开源与源码可见（Source-available）的 AI 工作流与自动化生态已经完成了一轮剧烈洗牌，五大主力平台各自划清了清晰的技术边界：

- **n8n `v3.7.6`**（2026-12-24 发布；`v3.8.x` 演进中，`v2.x` 进入维护期）：正式迈入 Docker-only 的 `3.x` 时代，内置 **Task Runners 外部沙箱容器（`n8nio/runners`）**、Agent 版本历史与原生 MCP Server Trigger，但 **`CVE-2026-21858`（CVSS 10.0）** 与 **`CVE-2026-42235`** 也敲响了自建安全警钟；
- **Dify CE `v1.21.1`**（区分于企业版 **`v3.14.x`**，后者基于 CE `1.20.0` 构建）：打通 **Claude Code / Codex + MCP 细粒度授权**、画布 **Point and Talk** 自然语言改图，并把 Web 前端从 Next.js 重构为 **Vite + React Router + Hono** SPA，修复 Celery Redis 内存泄漏；
- **Windmill `v1.921.x`**：以 **Python / TypeScript / Go / Rust / Bash / SQL 脚本** 为一等公民，单靠 **PostgreSQL** 承担状态与分布式队列，脚本输入 JSON Schema 自动变成 AI Agent 工具，支持挂起释放 Worker 的人工审批（HITL）和 `wmill` Git 同步；
- **Kestra `v2.1.1`（及 `v2.0.16 LTS`）**：**Apache 2.0** 纯开源声明式 YAML 编排器，`2.0` 彻底解耦控制面与数据面（Workers 仅需单条出站 gRPC 流即可跨云运行），`2.1` 上线原生 **MCP Server（`/api/v1/mcp`）** 与 AI Copilot 确认 Diff，运行时基线要求 **Java 25+**；
- **Activepieces `v0.95.0`**：社区版核心与 TypeScript Pieces 框架均为 **MIT 协议**，760+ 现成连接器可一键以统一 MCP Server（`/mcp` 与 `/mcp/platform`）暴露给外部 AI 客户端，是最适合非技术业务团队与可嵌入商业化场景的开源 Zapier 平替。

如果你还在搭配上层 Agent 框架、底层持久化执行或文档知识库，建议把本文和站内三篇专题串起来看：

- 代码优先的 Agent SDK 与状态图选型，见 [2026 AI Agent 开发框架全景实战](/posts/ai-agent-frameworks-2026/)；
- 面向远程 MCP Server 的 OAuth 2.1 + CIMD 委托授权规范，见 [2026 开源身份认证与 MCP OAuth 2.1 实战](/posts/modern-auth-iam-mcp-oauth-2026/)；
- 复杂 PDF、扫描件与表格解析（以及与 RAGFlow 互补），见 [2026 开源文档解析与 PDF 转 Markdown 实战](/posts/doc-parsing-docling-mineru-paddleocr-2026/)。

> [!TIP]
> **赶时间同学的一句话选型结论**：
> - **内部业务自动化、SaaS API 粘合剂 + 快速挂 AI 节点**：选 **n8n `v3.7.6`**（务必配齐 `n8nio/runners` 外部容器，且确认不触碰 SUL 多租户红线）；
> - **LLM 提示词工程、知识库对话流、Prompt 调优与团队协同画布**：选 **Dify CE `v1.21.1`**（单租户/内部使用免费，对外多租户 SaaS 需书面授权）；
> - **研发与平台工程团队，想把现有脚本秒变内部工具 + AI 工作流 + GitOps**：选 **Windmill `v1.921.x`**（只需维护 PostgreSQL，核心 AGPLv3）；
> - **数据/基础设施/跨云管道，要求声明式 YAML、3,000+ 插件与纯 Apache 2.0**：选 **Kestra `v2.1.1` / `v2.0.16 LTS`**（提前升级 Java 25 环境）；
> - **面向运营/市场团队的无代码自动化，或想用 MIT 核心构建可嵌入商业产品**：选 **Activepieces `v0.95.0`**（零 SaaS 许可包袱）。

---

## 一、先画清边界：四大编排范式与 RAGFlow 的真实定位

选型最忌讳把“所有带画布和 AI 节点的开源项目”扔进一张表里打分。从工程架构看，2026 年的自动化与 AI 编排平台其实分布在**四个完全不同的象限**：

![2026 开源 AI 工作流四大编排范式与五平台光谱图](./01-workflow-four-quadrants.webp)

1. **视觉连接器驱动（iPaaS / Trigger-Action）**：代表是 **n8n** 与 **Activepieces**。强项是海量 SaaS 触发器、Webhook 生态与“非研发也能拖拽联调”，短板是重计算、强类型测试与大仓库 Git 协作。
2. **LLM 应用与知识画布（Prompt / Workflow Studio）**：代表是 **Dify**。强项是 Prompt 版本化、模型供应商切换、RAG 切片检索可视化、对话流与画布协作（如 `v1.21` 新增的 Point and Talk 语音/文字改图）。
3. **代码优先脚本与内部工具（Code-First Ops）**：代表是 **Windmill**。把 Python / TypeScript / Go / Bash / SQL 函数当作最小调度单元，天然支持依赖锁定、本地 IDE 开发、PR Review 和自动生成操作表单。
4. **声明式管道编排器（YAML-First Data & Infra）**：代表是 **Kestra**。像写 Kubernetes 清单一样用 YAML 描述 DAG、回填、重试、资产血缘与事件触发，把 dbt、Kafka、Spark、Terraform 统统纳入统一调度平面。

> [!NOTE]
> **顺手澄清一个常见误区：RAGFlow `v1.1.0` 算不算同类竞品？**
> 不算。**RAGFlow** 在 `2026-11` 的 `v1.0.0` 将后端整体重写为 **Go**（镜像体积与冷启动大幅缩减），并在 `2026-12` 的 `v1.1.0` 推出全新 UI、单进程独立模式以及对 `PaddleOCR-VL-1.8` 等新模型的原生支持。它的核心定位是**深度文档理解与 Agentic RAG 检索引擎**，最佳实践是把它当作**下游知识库服务**，通过 API 或 MCP 挂接进 n8n、Dify 或 Windmill 的工作流中，而不是拿它替代通用的 SaaS/运维编排。

同时，如果你在写的是**需要强类型代码控制的长周期分布式工作流**（例如带幂等补偿的金融交易或数小时异步审批），则应该下沉到代码级持久化引擎，可以参考 [2026 AI Agent 持久化执行架构实战](/posts/durable-execution-ai-agents-2026/)。

---

## 二、2026 关键拐点：五大平台全部转向“双向 MCP”

2025 年大家还在给工作流平台塞“OpenAI 函数调用节点”；到了 **2026 年底，五大平台无一例外都把 MCP（Model Context Protocol）变成了双向一等公民**：

- **向下（MCP Client）**：工作流里的 AI Agent 节点直接挂载外部可流式 HTTP（Streamable HTTP）MCP Server，动态继承工具清单，告别为每个第三方 API 手写 HTTP Request 节点；
- **向上（MCP Server）**：工作流平台自身暴露标准 MCP 端点，让 **Claude Code、Codex、Cursor** 等外部 AI 代理直接把已审批的工作流当作工具调用，甚至受控地读写/调试流程定义。

![2026 AI 工作流平台双向 MCP 拓扑与人工审批流图](./02-mcp-bidirectional-topology.webp)

以下是五个平台在 2026 年底的原生 MCP 接入要点对照：

| 平台 | 对外暴露的 MCP 服务端点 / 能力 | 反向接入外部 MCP | 鉴权与权限控制注意点 |
| :--- | :--- | :--- | :--- |
| **n8n `v3.7.6`** | 原生 `MCP Server Trigger` 节点按需暴露指定工作流 | 原生 `MCP Client Tool` 节点挂载外部工具 | 注意防范 `CVE-2026-42235` 同类动态注册 XSS；切勿对外部未授权用户暴露 |
| **Dify CE `v1.21.1`** | 原生 MCP Agent 接入，支持 Claude Code / Codex 直接构建与测试应用 | 支持挂载外部 MCP 工具与 A2A 外部 Agent | `v1.21` 支持按连接细粒度勾选 MCP Agent 可访问的资源权限 |
| **Windmill `v1.921.x`** | 内置 `/api/mcp` 端点，可暴露指定脚本或充当开发会话工具 | AI Agent 步骤直接挂载 Streamable HTTP MCP Server | 绑定 Token Scope，严格区分“仅触发生产脚本”与“允许改写/部署代码” |
| **Kestra `v2.1.1`** | 内置 `/api/v1/mcp`，支持读/改 YAML、触发/终止执行、查日志与 KV | 支持 MCP Tool Triggers 与 AI Copilot 统一工具目录 | 通过 `kestra.mcp.platform-server.tenants` 与认证方式收窄访问面 |
| **Activepieces `v0.95.0`** | 统一网关：单项目 `/mcp`、多项目 `/mcp/platform`（760+ Pieces 自动映射） | 工作流内嵌 AI Agents 可复用 MCP 与连接器工具 | 默认走浏览器 OAuth；反代严禁跨源重定向导致丢 `Authorization` 头 |

---

## 三、深度横向对比：版本、底层依赖、架构与许可证红线

很多人只看 GitHub Star 和 UI 颜值，真正上线三个月后，决定团队生死的是**运行时依赖**与**开源许可证（License）的商业边界**：

![2026 五大开源 AI 工作流平台架构依赖与许可证边界对照图](./03-license-and-stack-matrix.webp)

| 维度 | n8n `v3.7.6` | Dify CE `v1.21.1` | Windmill `v1.921.x` | Kestra `v2.1.1` / `v2.0.16 LTS` | Activepieces `v0.95.0` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **开源许可证** | **SUL**（公平源码，非 OSI） | **Modified Apache 2.0**（非纯 Apache） | **AGPLv3** 核心（另售 EE） | **Apache 2.0**（纯 OSI 开源） | **MIT**（核心与 Pieces） |
| **外部多租户 SaaS** | **禁止**（含通过 AI/MCP 间接代建） | **禁止**（1 Workspace = 1 租户，需授权） | 遵循 AGPLv3 源码披露义务 | **允许**（商业闭源集成无碍） | **允许**（MIT 无多租户限制） |
| **核心技术栈** | Node.js / TS + 外部 `n8nio/runners` | Python + **Vite/React Router/Hono** + Celery | Rust / Go 引擎 + 多语言隔离 Worker | **Java 25+**（控制面/数据面分离） | TypeScript + Node.js Pieces |
| **数据库与队列** | SQLite（仅单机）/ **PostgreSQL** + Redis（Queue 模式） | PostgreSQL + Redis + 向量库 + Sandbox | **仅 PostgreSQL**（状态 + 任务队列一体化） | H2（测试）/ PG/MySQL/EE 独立队列 | PostgreSQL + Redis |
| **GitOps / 版本管理** | UI 版本历史 + 外部导出 JSON | DSL YAML 导出/导入 | 原生 **`wmill sync push/pull`** 一流体验 | 原生 YAML DAG + Namespace Files | Flow JSON + TypeScript Piece |
| **部署门槛** | 中（`v3` 强制 Docker + 匹配 Runners） | 较高（容器栈较全，关注升级顺序） | **低**（依赖极简，单库扛起全栈） | 中（需 Docker/K8s + Java 25） | 低～中（标准 Docker Compose） |
| **2026 关键提醒** | `v3` 默认 Code 超时降至 **60s**、禁未验证社区包 | 勿混淆 CE `1.21.x` 与企业版 **`3.14.x`** | 善用 Worker Tag 隔离 `dev`/`prod` 网络 | `2.0` 起 Worker 支持仅出站 gRPC 跨云连接 | 若配 `AP_MCP_URL`，保留完整 OAuth 路径 |

> [!WARNING]
> **避开 2026 最容易踩的两颗许可证暗雷**：
> 1. **n8n 的 SUL 与 MCP/Agent 条款**：社区版允许内部业务使用，也允许代客户实施（前提是客户不能直接访问 instance 自行增改流程）。但如果你对外开放“用户输入需求 → AI Agent / MCP 自动替外部客户创建或修改 n8n 流程”，这**明确违反 SUL**，必须签商业授权。
> 2. **Dify 的 Modified Apache 2.0 限制**：除了**禁止未经书面授权运营多租户环境**（按 Workspace 隔离即视为多租户），还要求前端保留 Dify Logo 与版权标识。另外检索文档时务必认清版本号——官方博客里的 **`v3.14.x` 指的是企业版**，其底层对应的社区开源仓库（`langgenius/dify`）是 **`v1.20.x`～`v1.21.x`**。

---

## 四、开箱即跑：五大平台 2026 最小生产配置与 CLI 模板

下面给出五套可直接复制落地的配置片段（域名与密钥均采用占位符，上线前请替换为自己的真实值）。

### 1. n8n `v3.7.6`：Docker Compose + 外部 `n8nio/runners` 强制对齐

在 `n8n v3` 中，直接 `npx n8n` 的裸机模式已被正式弃用，内嵌 Task Runner（Internal Mode）也已标记弃用。**主容器与 `n8nio/runners` 必须精确锁定同一个补丁版本标签**，禁止使用 `:latest`：

```yaml
# docker-compose.yml (n8n v3.7.6 + 外部 Task Runners 隔离模板)
services:
  n8n:
    image: n8nio/n8n:3.7.6
    restart: unless-stopped
    ports:
      - "127.0.0.1:5678:5678" # 仅绑本地，强制经反向代理与 TLS 暴露
    environment:
      - N8N_ENCRYPTION_KEY=<REPLACE_WITH_OPENSSL_RAND_HEX_32>
      - N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS=true
      - N8N_RUNNERS_ENABLED=true
      - N8N_RUNNERS_MODE=external
      - N8N_RUNNERS_BROKER_LISTEN_ADDRESS=0.0.0.0
      - N8N_RUNNERS_AUTH_TOKEN=<REPLACE_WITH_RUNNER_SHARED_SECRET>
      - N8N_RUNNERS_TASK_TIMEOUT=60          # v3 默认由 300s 收紧为 60s，长任务需显式调大
      - N8N_UNVERIFIED_PACKAGES_ENABLED=false # v3 默认禁用未验证社区包
      - N8N_DEFAULT_BINARY_DATA_MODE=filesystem
    volumes:
      - n8n_data:/home/node/.n8n

  task-runners:
    image: n8nio/runners:3.7.6 # 必须与 n8n 主容器版本完全一致
    restart: unless-stopped
    depends_on:
      - n8n
    environment:
      - N8N_RUNNERS_TASK_BROKER_URI=http://n8n:5679
      - N8N_RUNNERS_AUTH_TOKEN=<REPLACE_WITH_RUNNER_SHARED_SECRET>

volumes:
  n8n_data:
```

> [!IMPORTANT]
> **从 n8n `v2` 升到 `v3` 前必做的 3 步动作**：
> 先升到 `2.39+` 打开 **Settings → Migration Report** 清空所有 *Workflow Issues* 与 *Instance Issues*；Queue 模式切流时**先停全部 Workers 再停 Main**，完整备份 PostgreSQL 与 `N8N_ENCRYPTION_KEY`，随后同步拉起同标签的 `3.x` Main、Workers 与 Runners。

### 2. Dify CE `v1.21.1`：精准切换标签与滚动升级顺序

Dify `v1.21.x` 将前端迁移为 Vite + React Router + Hono，且因底层 Graphon `0.10.0` 引入了 **`v4` Checkpoint 格式**，做滚动升级时有一条硬顺序：

```bash
# 拉取并切换到 Dify CE v1.21.1
cd dify/docker
docker compose stop -t -1
git fetch --tags
git checkout 1.21.1

# 确认 .env 中 MIGRATION_ENABLED=true，如自定义构建前端则改用:
# pnpm -C web run build && pnpm -C web run start
docker compose pull
docker compose up -d
```

- **滚动部署铁律**：如果多实例平滑升级，**必须先升级 workflow resume worker，回滚时最后回滚它**——否则旧版本 worker 无法解析 `v4` 暂停检查点。
- **OpenAPI 变更检查**：`v1.21` 起已发布应用的 OpenAPI 流不再输出节点/循环输入输出与 token 明细；调用未发布的工作流或对话流会直接返回 `409 app_not_published`。

### 3. Windmill `v1.921.x`：PostgreSQL 驱动 + `wmill` Git 同步

使用官方 `ghcr.io/windmill-labs/windmill` 镜像在 Docker Compose 中托管 Server、LSP 与带标签的 Worker 池后，开发团队日常基本在本地 IDE 里用 `wmill` CLI 协作：

```bash
# 安装 Windmill CLI 并初始化工作区
npm install -g windmill-cli
wmill workspace add prod https://windmill.example.com --workspace-id ops

# 本地编写带类型签名的 Python/TS 脚本（参数自动转为 AI Agent 工具 JSON Schema）
wmill sync pull
git add -A && git commit -m "feat: add ticket triage script"
# CI/CD 中推送上线，可配合 --tag 路由到隔离的 prod Worker 池
wmill sync push --yes
```

给生产 AI Agent 步骤挂工具时，建议同时开启 **Human-in-the-Loop（HITL）审批节点**：等待审批期间 Windmill 会把执行态持久化到 PostgreSQL 并**立即释放 Worker 线程**，哪怕挂起三天也不浪费一台容器的 CPU 和内存。

### 4. Kestra `v2.1.1`：一行命令拉起带原生 MCP Server 的实例

Kestra `v2.1` 将 MCP Server 直接内建进平台配置（`/api/v1/mcp`）。本地快速体验或 PoC 可以直接跑：

```bash
docker run --rm -it -p 8080:8080 \
  -e KESTRA_CONFIGURATION="
kestra:
  repository:
    type: h2
  storage:
    type: local
    local:
      base-path: /app/storage
  queue:
    type: memory
  mcp:
    platform-server:
      enabled: true
      tenants: []
" \
  -v /tmp:/tmp \
  kestra/kestra:v2.1.1 server standalone
```

> [!TIP]
> 生产部署请把 `repository` 切到 PostgreSQL、对象存储切到 S3/GCS，**并务必显式配置身份认证（`BASIC` / `API_TOKEN` / `OAUTH`）与受限 `tenants`**；如果使用 Docker 任务运行器（挂载 `/var/run/docker.sock`），只在完全可信的内网私有 Worker 上启用，防止容器逃逸扩大爆炸半径。

此外，Kestra `v2.1` 的 YAML 流程还支持把输入/输出标记为 `searchable: true`（例如订单号 `orderId`），排查故障时无需翻海量的执行 ID，直接按业务字段检索历史运行记录。

### 5. Activepieces `v0.95.0`：统一 MCP 网关与反向代理避坑

Activepieces 自建镜像（`ghcr.io/activepieces/activepieces:0.95.0`）启动后，无需为每个第三方 SaaS 单独起 MCP 进程，直接在 AI 客户端（Claude Desktop / Cursor / Cline）写入一段配置即可：

```json
{
  "mcpServers": {
    "activepieces": {
      "url": "https://automation.example.com/mcp/platform"
    }
  }
}
```

- 仅需授权单一项目时，把 URL 换成 `https://automation.example.com/mcp`；
- 如果你在 `.env` 里通过 `AP_MCP_URL=https://mcp.example.com` 拆分了独立域名，**反向代理（Caddy / Nginx / Traefik）必须原样透传以下路径且不得跨源 301/302 重定向**，否则 MCP 客户端会在重定向时主动丢弃 `Authorization` 头：`/mcp`、`/mcp/platform`、`/authorize`、`/token`、`/register`、`/revoke`、`/userinfo`、`/.well-known/oauth-*`。

---

## 五、复盘 2026 真实 CVE：自建 AI 工作流的五条生产安全红线

AI 工作流平台天然是企业内网的“超级凭据保险箱”——它同时握着数据库密码、邮件 SMTP、GitHub Token、飞书/钉钉 Webhook 与 LLM API Key。**一旦被打穿，损失往往不止一台机器，而是整套业务链路。**

2026 年围绕 n8n 爆发的两起典型漏洞就是最好的反面教材：

- **`CVE-2026-21858`（“Ni8mare”，CVSS 10.0）**：影响 n8n `1.65.0` 至 `< 1.121.0`。攻击者无需登录即可利用 Webhook/Form 请求的 `Content-Type` 校验绕过读取本地任意文件、伪造管理员会话，进一步实现远程接管；
- **`CVE-2026-42235`（Stored XSS）**：影响 n8n `< 1.123.32` / `< 2.17.4` / `2.18.0`。攻击者通过未鉴权的 MCP OAuth 动态客户端注册接口在 `client_name` 写入恶意载荷，待管理员授权后撤销时触发弹窗 XSS 窃取会话。

![复盘 CVE-2026-21858 与 CVE-2026-42235 后的五条生产安全红线](./04-production-hardening-redlines.webp)

落地任何一家平台到生产环境时，务必守住这五条红线：

1. **管理控制台绝不裸奔公网，Webhook 与 MCP 路径分离暴露**：控制台与编辑器放在 Tailscale / VPN 或零信任网关（如 Cloudflare Access / authentik Outpost）后；公网反代只放行必须接收外部回调的 Webhook 路由与受 OAuth 保护的 MCP 端点，并严格禁掉跨源重定向。
2. **代码执行器必须进程外隔离 + 固定补丁镜像标签**：n8n `v3` 强制外置 `n8nio/runners` 并关闭未验证社区包；Windmill 按 `dev` / `prod` 打 Worker Tag 隔离出网权限；严禁 `:latest`，每次 CVE 通告后按固定小版本滚动升级。
3. **写操作必须加 HITL 人工审批与最小权限 Token**：只读查询可以放开给 AI Agent 全自动跑，凡涉及删库、转账、群发公告、生产发版与改权动作，一律串接暂停审批节点（挂起释放 Worker）并使用只绑定当前业务域的短期 scoped token。
4. **敏感凭据外置与审计可回溯**：不要把生产长期密钥明文贴进 Prompt 或 Code 节点；配合外部 Secret Manager（见 [2026 开发者与 AI Agent 零泄漏密钥管理实战](/posts/secrets-management-openbao-infisical-sops-fnox-varlock-2026/)）按需注入，并对 n8n / Kestra / Dify 的 `ENCRYPTION_KEY` 与 PostgreSQL 定期做离线备份与恢复演练。
5. **上线前完成许可证与升级兼容性自检**：法务侧核对 SUL（n8n）/ Modified Apache 2.0（Dify）/ AGPLv3（Windmill）是否触及对外多租户 SaaS 边界；技术侧在 Staging 先跑迁移报告（n8n `Migration Report`）与 Worker 滚动顺序演练（Dify `v4` Checkpoint / Kestra Java 25）。

---

## 总结：给你的 2026 组合落地建议

现实里极少有一家平台通吃所有需求。更健康的架构通常是**“双层甚至三层轻量化组合”**：

- **小型独立开发者 / 10 人以内敏捷团队**：`Activepieces v0.95.0`（或 `n8n v3.7.6` + Runners）接 SaaS 业务事件 + `RAGFlow v1.1.0` 单进程版当文档知识库（按需启用）；
- **中大型研发驱动团队**：**`Windmill v1.921.x`** 承接内部工具、脚本自动化与受控 AI Agent + **`Dify CE v1.21.1`** 专攻客服/运营的 LLM 应用画布（如需对外多租户则切至纯 MIT 的自研代码或采购企业授权）；
- **数据工程与多云基础设施团队**：**`Kestra v2.1.1` / `v2.0.16 LTS`** 统一编排 YAML 数据管道与跨云出站 Worker，同时利用原生 `/api/v1/mcp` 给 Claude Code / Codex 提供带权限边界的运维助手能力。

如果你还没有决定第一台部署机器怎么托管这些 Docker Compose 栈，可以顺便看看 [2026 自建 PaaS 与容器部署栈实战](/posts/self-hosted-paas-coolify-dokploy-kamal-uncloud-2026/)——先把网络隔离、自动 TLS 和备份打牢，再把 AI 工作流接进你的日常生产力里。
