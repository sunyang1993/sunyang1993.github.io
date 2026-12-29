---
title: "2026 自建开源 AI 工作台与知识库平台实战：Open WebUI v0.14、LibreChat v0.8.9、LobeHub v2.3 与 RAGFlow v1.1 深度选型"
published: 2026-12-29T18:00:56+08:00
description: "告别按人头付费的 SaaS 套壳订阅、聊天记录散落各处与老架构 CVE 裸奔：基于 2026 年 12 月最新稳定生态（Open WebUI v0.14.0/v0.14.1、LibreChat v0.8.9、LobeHub v2.3.12 与 RAGFlow v1.1.0），用 4 张中文图解拆透四层参考架构、Hono / Go + NATS + Kvrocks 架构大换血、许可证白标红线、可运行部署模板，以及复盘 2026 年真实 CVE 后的五条生产安全红线。"
image: "./cover.webp"
tags: ["AI工作台", "Open WebUI", "LibreChat", "LobeHub", "RAGFlow"]
category: 开源项目
draft: false
---

很多团队一旦开始全员使用大模型，第一个冒出来的需求往往不是写多复杂的 Agent 框架，而是**“先给大家搭一个统一、私密、能接内部知识库和 MCP 工具的 AI 聊天工作台”**——既省掉每人每月 20 美元到 200 美元不等的零散订阅账单，又能把模型 Key、对话审计与企业文档留在自己可控的环境里。

站在 **2026 年 12 月 29 日**，开源自建 AI 工作台与私有知识库赛道已经彻底告别“简单 ChatGPT 套壳”的草莽阶段，四大主力项目在 2026 年下半年同时完成了架构级进化：

1. **Open WebUI `v0.14.0` / `v0.14.1`**（2026-12）：从个人聊天前端跃升为团队级多标签工作台（继承 `v0.13` 的 Open Terminal 与 Tether 桌面连接），正式引入 **Teams 团队共享空间**、**可编程 Python / Webhook 自动化**（仅在数据变化时才触发模型调用以省 Token）、**内置 MCP Server** 以及 **Saved Artifacts / Shared Canvases**；
2. **LibreChat `v0.8.9`**（2026-11/12，**MIT 协议**）：自 **2025 年 11 月被 ClickHouse 收购**后，成为开源 **Agentic Data Stack** 的核心对话门面（ClickHouse 内部数据助手 DWAINE 即基于此运行）。`v0.8.8`–`v0.8.9` 补齐了 **Chat Projects**、**Agent Channels（Slack / Discord）**、**Marketplace**、中断/审批式 Agent 控制、**Passkey 与 2FA** 以及 GUI 管理后台；
3. **LobeHub（原 LobeChat）`v2.3.12`**（2026-12-26）：仓库从 `lobehub/lobe-chat` 全面升级为 `lobehub/lobehub`。12 月底的 `v2.3` 分支完成了一项极具魄力的重构——**彻底移除 Next.js，改由轻量高性能的 Hono 服务器原生托管**，并内置 `/mcp` MCP Server 端点、统一知识库/文档入口、个人记忆 CRUD 与远程设备协同审批；
4. **RAGFlow `v1.1.0`**（2026-12-07，`v1.0.0` GA 于 2026-11-06）：InfiniFlow 用 **Go 语言重写了 RAGFlow 核心后端**，把消息队列从 Redis 换成 **NATS**、缓存与检查点迁到 **Kvrocks**，并在 `v1.1.0` 推出**单进程容器模式**（`bin/ragflow_server` 聚合 Admin / API / Ingestor / Syncer / Chatter + 内嵌 Nginx），同时集成 **PaddleOCR-VL-1.8** 与知识编译（Wiki / 图谱 / 脑图）。

> [!WARNING]
> **部署或升级前，先核查四个真实高危版本红线**：
> - **Open WebUI 低于 `v0.13.5`？** 命中 **`CVE-2026-154788`**（非成员经由群组过滤读取权限设置）、**`CVE-2026-154780`**（共享 Prompt / Skill diff 无界比对导致单 Worker DoS），更早的 `v0.12.x` 还存在日历 HTML 注入 **`CVE-2026-154784`（CVSS 7.6）**。建议直接升至 **`v0.14.0+`** 并先备份 `/app/backend/data`；
> - **LibreChat 低于 `v0.8.9`？** 历史 `v0.8` 早期版本先后曝出 MCP stdio 命令注入 RCE **`CVE-2026-22252`**（`v0.8.2-rc2` 修复）、MCP 配置泄露 `MONGO_URI` / `JWT_SECRET` **`CVE-2026-32625`**（`v0.8.4-rc1` 修复），以及 OAuth 重定向、导入 DoS 与正则回溯（**`CVE-2026-31944` / `CVE-2026-137588` / `CVE-2026-54038`**，在 `v0.8.8`–`v0.8.9` 分批修补）。请锁定 **`v0.8.9+`**；
> - **LobeHub / LobeChat 停留在 `v2.2.13` 及以下？** 命中 **`CVE-2026-59098`**（RAG 语义检索缺失用户 ID 谓词，导致跨用户知识库泄漏）、**`CVE-2026-72594`**（SVG 头像上传存储型 XSS），以及 `1.84.26–2.1.49` 的 **`CVE-2026-120315`**（`writeTempFile()` 路径穿越）。升级 `v2.3.x` 前**务必先备份 PostgreSQL**（自动执行 `0250`→`0261` 迁移）；
> - **RAGFlow 仍停在旧版 Python 架构（`0.25.x–0.27.3`）？** 命中 **`CVE-2026-119337`（CVSS 7.1）**（OpenAI 兼容接口未授权读取私有 Agent 输出）、**`CVE-2026-156860`（CVSS 7.1）**（`get_document_image()` 跨租户对象存储读取）、**`CVE-2026-49951`**（SSRF）及 **`CVE-2026-28797`**（模板/代码注入 RCE）。建议规划迁往 Go 重写后的 **`v1.1.0+`**。

动手搭环境之前，建议把这篇平台选型和站内三篇上下游基建指南串联起来看，避免在工作台里重复造轮子：

- **上游统一模型网关（管 Key / 限流 / 降级）**：[2026 开源 AI Gateway 网关选型与安全实战：LiteLLM v1.115、Bifrost v2.9、Portkey 与供应链防线](/posts/ai-gateway-litellm-bifrost-portkey-2026/)；
- **高精度文档解析层（OCR / PDF 转 Markdown）**：[2026 开源文档解析与 PDF 转 Markdown 实战：PaddleOCR-VL-1.8、MinerU 4、Docling 2.159 与 Marker v2](/posts/doc-parsing-docling-mineru-paddleocr-2026/)；
- **统一身份认证与 MCP OAuth 2.1（SSO / Passkey）**：[2026 开源身份认证与 MCP OAuth 2.1 实战：Better Auth v1.7、authentik 2026.11、Keycloak 26.8、Zitadel v4 与 Logto 深度选型](/posts/modern-auth-iam-mcp-oauth-2026/)。

> [!TIP]
> **赶时间的一句话选型结论**：
> - **50 人以内研发/产品小队，追求开箱即用、连本地 Ollama + Open Terminal + 自动化看板一把梭**：首选 **`Open WebUI v0.14.x`**（超过 50 人如需去 Logo 白标，务必先读许可证章节）；
> - **中大型团队与企业内网，重视 MIT 彻底开源、ClickHouse 数据分析、Slack/Discord 频道协同与精细 ACL**：首选 **`LibreChat v0.8.9`**；
> - **偏好极致现代 UI、轻量 Hono 后端、个人知识库与外部 Agent 通过 `/mcp` 反向调度**：选 **`LobeHub v2.3.12`**（注意不可未经授权分销商业衍生品）；
> - **核心痛点不是聊天 UI，而是复杂扫描 PDF/表格高精度切片、知识图谱编译与可溯源引用问答（Agentic RAG）**：选 **`RAGFlow v1.1.0`**，甚至可以把它当成后端知识库引擎挂载给前面的聊天门面。

---

## 一、四层解耦参考架构：别让一个聊天容器扛下所有基础设施

最常见的自建踩坑，是把 API Key 直接写死在聊天界面里、把本地文件全塞进单机 SQLite、再让公网直接打到容器 3000/8080 端口。一旦团队从 5 个人涨到 80 个人，切模型、接 SSO、做备份和排查泄漏都会一地鸡毛。

生产可演进的自建 AI 工作台，建议清晰拆成**四层边界**：

![2026 自建 AI 工作台四层解耦参考架构](./01-ai-workspace-four-layers-2026.webp)

1. **接入与认证层**：反向代理（Caddy / Traefik / Envoy Gateway）终结 TLS，强制仅监听内网或经过零信任隧道暴露，对接 OIDC / SAML / Passkey 统一身份源（IdP），并开启请求体大小限制与 WebSocket 超时配置；
2. **工作台与编排层**：根据主需求落位 **Open WebUI**、**LibreChat**、**LobeHub** 或 **RAGFlow**。它的核心职责是**多轮对话管理、团队空间权限（RBAC/ACL）、Artifacts/Canvas 展示、MCP 客户端编排与人工审批**，而不是亲自充当高并发计费网关；
3. **工具与知识增强层**：通过 **MCP（Streamable HTTP / SSE）** 接入内部工单、代码库、ClickHouse/SQL 查询与联网搜索（如 SearXNG）；重度文档解析（PDF、扫描件、Excel、EPUB）交给 **RAGFlow v1.1** 或独立的 **PaddleOCR-VL-1.8 / Docling** 解析流水线，并通过 S3 兼容对象存储存放原始附件；
4. **推理与数据底座层**：统一把所有云端和私有大模型（参考 [vLLM / SGLang / Ollama 推理引擎实战](/posts/llm-inference-engines-2026/)）收口在 **AI Gateway** 后面，聊天平台**只拿一枚低权限虚拟 Key**。数据库、缓存与向量索引（PostgreSQL + pgvector、MongoDB、Elasticsearch / Infinity、Kvrocks、NATS）一律独立持久化卷并纳入自动备份。

> [!IMPORTANT]
> **组合拳往往比“四选一”更香**：
> 在真实企业落地里，最稳的架构通常是 **“LibreChat / Open WebUI 做统一员工交互门面 + RAGFlow v1.1 专职复杂知识库切片与检索（通过 API/MCP 对外供数）+ AI Gateway 统一管预算与脱敏”**。这样换聊天前端不动知识库，换底层大模型不动任何业务配置。

---

## 二、2026 下半年三大架构拐点：为什么今年值得重新评估？

如果你对这四个项目的印象还停留在 2024–2025 年，那 2026 年底的版本几乎已经是另一代软件了：

![2026 四大开源 AI 工作台架构拐点对比图](./02-architecture-shifts-2026.webp)

### 1. Open WebUI `v0.13` → `v0.14`：从“Ollama 前端”进化为“团队协同电脑”

早期 Open WebUI 只是极客跑本地 Ollama 的美观网页，但在 `v0.13`（标签页工作区、Open Terminal、Tether 桌面桥接）和 12 月的 `v0.14.0` / `v0.14.1` 后，它补齐了小团队协作最缺的三块拼图：

- **Teams 团队空间**：项目文件夹、定制模型、知识库可一键分享给整个团队，并直接钉到团队首页；
- **省 Token 的可编程 Automations**：用 Python / Webhook 定时巡检数据源，**只有底层数据真的发生变化时才调大模型**，避免无效轮询烧预算；
- **内建解析与 MCP 双向能力**：原生支持 EPUB、ODT、Outlook `.msg` 文件解析，自身也能作为 MCP Server 暴露给外部代理，并在 `v0.14.1` 新增可复用 **Saved Artifacts** 与多人协作 **Shared Canvases**。

### 2. LibreChat `v0.8.9`：ClickHouse 背后的 MIT 企业级 Agent 门面

ClickHouse 在 2025 年 11 月收购 LibreChat 后，并没有把它变成闭源商业套壳，反而保持 **MIT 开源**并持续投入了企业治理和 Agentic 能力：

- **Agent Control（`v0.8.8`）**：支持运行中打断、动态纠偏、消息排队与 HITL（人工审批/反问）工具确认，并支持挂载带 `AGENTS.md` 的隔离工作区；
- **团队协同与渠道触达（`v0.8.9`）**：新增 **Chat Projects**（共享团队指令与参考资料）、**Agent Channels Beta**（直接把智能体接进 Slack / Discord 流式回复与审批）、**Marketplace** 与 Webhook 自动化；
- **面向安全团队的底子**：原生 **GUI 管理后台**、细粒度 ACL、**Passkey / 2FA**、以及公开 Agents API（OpenAPI 规范），非常适合接进 ClickHouse 等数仓做自然语言自助分析。

### 3. LobeHub `v2.3.12`：果断抛弃 Next.js，切向 Hono 轻快服务层

2026 年 12 月 26 日发布的 `v2.3.12` 是 LobeHub（原 LobeChat）历史上最重要的一次瘦身：

- **彻底移除 Next.js**：改由 **Hono** 原生承担 HTTP 服务层（开发端口 `3010`），配合 Vite 前端构建，负责 SPA 元数据注入与小 chunk 内联，内存占用、冷启动与容器部署灵活性都大幅改善；
- **内置 `/mcp` MCP Server**：通过 API Key 或 OAuth 即可让外部 Agent 直接发现并运行 LobeHub 智能体、读写 Topic、文件、消息和知识库；
- **统一体验升级**：合并知识库与文档入口、结构化个人记忆 CRUD、Go OIDC 与 Web Passkey 登录，并支持带执行审批的远程设备视图（Mac / iOS 模拟器 / Android）。

### 4. RAGFlow `v1.1.0`：Python 重写为 Go，拥抱 NATS + Kvrocks 单进程时代

过去劝退很多运维团队的不是 RAGFlow 的解析效果，而是它“Python GIL 并发瓶颈 + 一堆笨重容器 + 启动慢、吃内存”。2026 年 11–12 月的 `v1.0.0` GA 与 `v1.1.0` 直接推翻重来：

- **核心后端 Go 化**：并发文档处理与长时 Agent 循环不再受 Python GIL 拖累，镜像更小、启动更快；
- **基础设施全面换代**：消息队列从 Redis 迁移到轻量的 **NATS**，缓存与检查点迁到 Redis 协议兼容的持久 KV **Kvrocks**；
- **单进程模式上线**：`v1.1.0` 把 `Admin`、`API`、`Ingestor`、`Syncer`、`Chatter` 聚合进单个 `bin/ragflow_server` 进程（搭配内嵌 Nginx），同时内置 **PaddleOCR-VL-1.8** 与知识编译（Wiki / 图谱 / 树 / 脑图），并支持在 **Elasticsearch 8.x** 与轻量向量检索引擎 **Infinity** 之间切换。

---

## 三、选型与许可证红线矩阵：别等上线 60 人才发现踩了白标雷

技术对比之外，**开源协议（License）是 2026 年最容易被忽略的合规雷区**。四款产品里只有两款是标准 OSI 宽松开源（MIT / Apache 2.0），另外两款都带有明确的商业/品牌附加条款：

![四大开源 AI 工作台选型与许可证边界矩阵](./03-selection-license-matrix-2026.webp)

| 对比维度 | Open WebUI `v0.14.x` | LibreChat `v0.8.9` | LobeHub `v2.3.12` | RAGFlow `v1.1.0` |
| :--- | :--- | :--- | :--- | :--- |
| **核心定位** | 全能团队 AI 工作台 + 轻量自动化 | 企业多模型门面 + Agentic Data 协同 | 现代多 Agent 工作室 + 个人知识空间 | 工业级文档解析 + Agentic RAG 引擎 |
| **后端与核心依赖** | Python + SQLite/PostgreSQL（可选 PGVector/外部向量库） | Node.js + MongoDB + Meilisearch（可选）+ pgvector | **Hono** + Vite + PostgreSQL + Redis + S3/RustFS + SearXNG | **Go 单进程** + MySQL + **NATS** + **Kvrocks** + ES 8 / Infinity + MinIO |
| **开源协议** | **Open WebUI License**（BSD-3 + 第 4 条品牌条款） | **MIT License** | **LobeHub Community License**（Apache 2.0 + 附加限制） | **Apache License 2.0** |
| **商用 / 去 Logo 红线** | 30 天滚动活跃用户 **≤ 50 人**可改品牌；**超 50 人须保留 Logo/名称或买企业授权** | 彻底宽松，可内部自用、白标定制及商业二次分发（保留版权声明） | 免费用于个人、内部团队及**未修改的**多租户托管；**分发商业衍生品需单独授权** | 彻底宽松，可自由商用、修改与企业内部分发 |
| **MCP 能力亮点** | 支持客户端 + 内置 MCP Server | `librechat.yaml` 精细白名单 + `stdio` 仅限管理员 + SSE/Streamable HTTP | 内置 `/mcp` Server（API Key / OAuth）+ 桌面端本地 MCP | 面向知识库与 Agent 流程的双向工具集成 |
| **协作与认证** | Teams、Shared Canvas、OIDC/RBAC | Chat Projects、Slack/Discord 频道、Passkey/2FA、GUI 管理台 | Go OIDC、Passkey、远程设备审批 | 多数据集权限、Wiki/图谱编译、Agentic Chat |
| **升级特别提醒** | `v0.14` 含 DB 迁移与 API/工具路径重命名，**先备份数据卷** | 盯紧 `librechat.yaml` schema 版本（`1.3.18`）与 `v0.8.9` 修复 | `v2.3` 含 `0250→0261` DB 迁移，**升级前强制 `pg_dump`** | 从旧版 `v0.27.2` 升级自动迁移数据，建议灰度并行验证 |

> [!IMPORTANT]
> **法务自查三条一句话规则**：
> 1. **公司内部超 50 人且领导要求换成自家公司 Logo**：优先选 **LibreChat（MIT）** 或 **RAGFlow（Apache 2.0）**，或者直接向 Open WebUI 采购企业授权；
> 2. **打算二次开发并打包成对外 SaaS 卖给客户**：**避开 LobeHub 社区版未经授权的衍生分销**，优先基于 LibreChat / RAGFlow；
> 3. **给 20 人技术团队自用、保留原版品牌界面**：四款都可以合法免费自托管，按业务侧重直接选即可。

---

## 四、可直接落地的生产部署模板（含升级前备份命令）

下面给出四套经过核对的最小可用模板。为了安全起见，**所有 Web 端口默认绑定 `127.0.0.1` 或仅暴露给反向代理内网**，并且全部锁定了具体版本镜像标签（不要在生产使用 `:main` 或 `:latest`）。

### 1. Open WebUI `v0.14.0`：快速拉起与卷备份

```bash
# 1) 首次部署（强制绑定回环地址，由 Caddy/Traefik 负责 HTTPS 入口）
docker run -d \
  -p 127.0.0.1:3000:8080 \
  --add-host=host.docker.internal:host-gateway \
  -e WEBUI_SECRET_KEY="REPLACE_WITH_OPENSSL_RAND_HEX_32" \
  -e OPENAI_API_BASE_URL="http://host.docker.internal:4000/v1" \
  -e OPENAI_API_KEY="REPLACE_WITH_GATEWAY_VIRTUAL_KEY" \
  -e ENABLE_SIGNUP="false" \
  -v open-webui:/app/backend/data \
  --name open-webui \
  --restart unless-stopped \
  ghcr.io/open-webui/open-webui:v0.14.0

# 2) 从旧版升级到 v0.14.x 前，先停机冷备数据卷（v0.14 含 DB 结构迁移）
docker stop open-webui
docker run --rm \
  -v open-webui:/data:ro \
  -v "$(pwd)/backups":/backup \
  alpine tar czf /backup/open-webui-$(date +%Y%m%d-%H%M%S).tar.gz -C /data .
```

> 建议把 `OPENAI_API_BASE_URL` 指向你的统一 AI Gateway（而非直接填云厂商主 Key），这样一旦需要切模型或做预算配额，工作台零改动。

### 2. LibreChat `v0.8.9`：Compose 覆盖与安全 `mcpServers` 配置

在 LibreChat 官方 `docker-compose.yml` 同级新建 `docker-compose.override.yml`，锁死 `v0.8.9` 并只读挂载配置：

```yaml
services:
  api:
    image: ghcr.io/danny-avila/librechat:v0.8.9
    ports:
      - "127.0.0.1:3080:3080"
    volumes:
      - type: bind
        source: ./librechat.yaml
        target: /app/librechat.yaml
        read_only: true
```

配套的 `librechat.yaml`（严格收敛允许访问的内网地址，避免 SSRF）：

```yaml
version: 1.3.18

mcpSettings:
  allowedAddresses:
    - "host.docker.internal:8080"
    - "mcp-gateway.internal.example:443"

mcpServers:
  # 注意：stdio 传输仅允许管理员在 librechat.yaml 中静态声明
  docs_readonly:
    type: stdio
    command: npx
    args:
      - -y
      - "@modelcontextprotocol/server-filesystem"
      - "/app/ro-docs"

  # 推荐生产采用 Streamable HTTP + 用户级变量隔离
  internal_kb:
    type: streamable-http
    url: "https://mcp-gateway.internal.example/kb/mcp"
    headers:
      X-LibreChat-User: "{{LIBRECHAT_USER_ID}}"
    customUserVars:
      KB_TOKEN:
        title: "知识库只读令牌"
        description: "用于访问本人有权限的数据集"
        sensitive: true
```

应用变更并校验启动日志：

```bash
docker compose up -d && docker compose logs -f --tail=100 api
```

### 3. LobeHub `v2.3.12`：切换 Hono 架构与强制数据库备份

LobeHub `v2.3.x` 依赖 PostgreSQL + Redis + S3 兼容存储（如 RustFS / MinIO），升级前**必须先备份 PostgreSQL**，防止 `0250` → `0261` 自动迁移中断无回退路径：

```bash
# 1) 升级前全量备份 PostgreSQL（将容器名与库名替换为你的实际值）
docker exec -t lobehub-postgres \
  pg_dump -U postgres -Fc lobehub > "lobehub-pre-v2.3-$(date +%Y%m%d).dump"

# 2) 使用官方 Compose 模板拉起/更新后检查启动迁移与 /mcp 端点连通性
docker compose pull && docker compose up -d
curl -sS -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3210/api/health
```

如果启用了内置的 `/mcp` Server 端点供外部 Agent 回调，务必在反向代理层限制来源网段，并只颁发**最小范围 OAuth / API Key**。

### 4. RAGFlow `v1.1.0`：Go 单进程模式与健康检查

```bash
# 1) 克隆仓库并锁定 v1.1.0 发布标签
git clone https://github.com/infiniflow/ragflow.git
cd ragflow && git checkout v1.1.0 && cd docker

# 2) 若使用默认的 Elasticsearch 8.x 引擎，先调高宿主机 mmap 限制
#    （若切换为 Infinity 轻量化引擎，按 docker/.env 说明调整 DOC_ENGINE）
sudo sysctl -w vm.max_map_count=262144

# 3) 修改 docker/.env 中的全部默认口令（ADMIN_DEFAULT_PASSWORD / MySQL / MinIO 等）
#    再启动 Go 单进程 + NATS + Kvrocks 编排栈
vi .env
docker compose -f docker-compose.yml up -d

# 4) 验证单进程核心服务健康状态（返回 200 即就绪）
curl -f http://localhost/api/v1/system/healthz
```

> [!TIP]
> **Elasticsearch 8 vs Infinity 怎么选？** 如果团队已有成熟 ES 运维经验或需要超大规模全文检索聚合，保留默认 Elasticsearch 8；如果只是单机/小集群快速落地私有知识库、希望少吃内存，切换 **Infinity** 会轻盈得多。

---

## 五、复盘 2026 真实 CVE：自建 AI 工作台的五条生产安全红线

过去一年针对这四款项目的安全漏洞有个非常明显的共性：**真正致命的洞很少出在“聊天框 UI”，几乎全集中在 MCP 子进程、跨租户知识库检索、文件上传渲染与未加固默认配置**。把这五条红线写进上线清单，能挡掉 90% 的真实事故：

![复盘 2026 真实 CVE 后的五条生产安全红线](./04-security-redlines-2026.webp)

1. **红线 1：锁死 MCP `stdio` 与出网目标白名单**
   复盘 LibreChat `CVE-2026-22252`（stdio 命令注入 RCE）与 `CVE-2026-32625`（MCP 泄露核心环境变量），以及 RAGFlow `CVE-2026-49951`（SSRF）：**绝不向普通用户开放自定义 `stdio` 命令入口**；远程 MCP 一律走 `Streamable HTTP` + `mcpSettings.allowedAddresses` 白名单，并在容器网络层封禁云元数据地址 `169.254.169.254` 与无关内网段。
2. **红线 2：跨租户知识库与对象存储强制双重校验**
   复盘 LobeHub `CVE-2026-59098`（向量检索漏掉 `userId` 条件）与 RAGFlow `CVE-2026-156860` / `CVE-2026-119337`（跨租户读图片/读私有 Agent 输出）：**升级到最新修复版只是底线**；多部门共享同一实例时，用独立的 Bucket Prefix / 独立数据集严格隔离，并定期用两个低权限测试账号做“互相猜 ID 越权回归测试”。
3. **红线 3：封堵危险文件渲染与 SVG 存储型 XSS**
   复盘 LobeHub `CVE-2026-72594`（SVG 头像 XSS）、Open WebUI `CVE-2026-154784`（日历 HTML 注入）与 `CVE-2026-120315`（临时文件写路径穿越）：对用户上传与 Artifacts 预览**强制配置独立沙箱子域名 + `Content-Security-Policy` + `X-Content-Type-Options: nosniff`**，头像上传禁止直出未净化的原始 SVG。
4. **红线 4：把每次小版本升级当成“数据库变更”来演练**
   2026 年底四大项目几乎同步推进了底层重构（Open WebUI `v0.14` 改结构与路径、LobeHub `v2.3` 跨 `0250→0261` 迁移、RAGFlow `v1.0/v1.1` 换 Go + NATS + Kvrocks）：**禁用自动追新（Watchtower 直追 `latest`）**，固定镜像 Tag，每次升级前在预发环境用真实备份跑一遍迁移与回滚演练。
5. **红线 5：零公网裸端口 + 强制 SSO/Passkey/2FA + 虚拟 Key 隔离**
   所有管理端口（数据库、NATS、Kvrocks、ES、MinIO）只放内部 Docker 网络；对外统一经反代 + SSO / Passkey / 2FA 保护并关闭公开注册（`ENABLE_SIGNUP=false`）；工作台只持有 **AI Gateway 下发的限额虚拟 Key**，绝不把厂商根 Key 或 `JWT_SECRET` 暴露给插件、MCP 或终端沙箱。

---

## 总结：按阶段落地，而不是一次到位

对于绝大多数个人开发者和中小团队，最稳妥的落地路径其实只有三步：

1. **第 1 天（验证期）**：用 **Open WebUI `v0.14.0`** 或 **LibreChat `v0.8.9`** 绑本地回环地址拉起单机原型，上游接好 AI Gateway 虚拟 Key 和内部 SSO，关闭公开注册；
2. **第 1 周（知识库强化）**：当发现普通切块答不准扫描 PDF、财报表格和复杂手册时，引入 **RAGFlow `v1.1.0`**（Go 单进程 + NATS + Kvrocks），让它专职文档解析、知识图谱编译与可溯源检索；
3. **上线前（加固期）**：逐条核对本文五条安全红线（特别是 MCP 白名单、双低权账号越权自测、独立子域 CSP 与定时冷备），并把版本升级节奏固化到月度维护窗口。

如果你正在同时评估自建 AI Gateway 或内部身份中心，可以接着对照前文关联的三篇专题文章一起落地，把整个私有 AI 平台一次搭成可长期演进的生产底座。
