---
title: 2026 AI Agent 可观测性与评估闭环实战：OpenTelemetry GenAI + Langfuse v4 + Promptfoo
published: 2026-12-25T17:02:00+08:00
description: "告别 AI Agent 上线后的“黑盒排障”与提示词“改一处坏一片”：用 4 张图解与可直接复制的配置模板，带你打通 OpenTelemetry GenAI 语义规范（含 gen_ai.provider.name 迁移）、Langfuse v4（ClickHouse 25.12+）MIT 自托管部署、Promptfoo 内置 4318 OTLP 轨迹断言与 GitHub Actions PR 回归门禁。"
image: "./cover.webp"
tags: ["OpenTelemetry", "Langfuse", "Promptfoo", "LLM可观测性", "工程效率"]
category: 工程效率
draft: false
---

当 AI 应用从“单轮聊天框”演进到“多步规划 + RAG 检索 + MCP 工具调用”的 Agent 之后，传统 APM 监控很快就会集体失灵：接口 HTTP 状态码明明是 `200 OK`，耗时也只有 2.8 秒，但用户却收到了一段**调用错工具、编造订单号、或者白白烧掉三倍 Token 的答复**。更头疼的是，开发团队改完一行 System Prompt 或切换了模型版本，全靠人工随手测两句“感觉还行”就敢上线，结果把上周修好的边界场景又悄悄打回原形。

要解决这两个痛点，2026 年工程界的共识已经非常清晰：**用 OpenTelemetry GenAI 语义规范统一埋点，用 Langfuse v4 承接生产级追踪与样本沉淀，再用 Promptfoo 把线上真实轨迹变成 PR 合并前的自动化回归门禁。**

这篇实战指南配上 **4 张架构与速查图解** 和**可直接复制运行的命令、Docker Compose 与 CI 模板**，带你从零搭起一套零厂商锁定、可落地的 AI 可观测性与评估闭环。

---

## 一、全局架构：为什么单靠日志或单一平台都不够？

先看完整的数据与反馈闭环。传统后端监控关注“服务有没有挂”，而 AI Agent 可观测性还要额外回答三个问题：**模型当时看到了什么、中间调用了哪些工具、每次改动有没有变差**。

![AI Agent 可观测性与评估闭环全景：OpenTelemetry GenAI、Langfuse v4 与 Promptfoo 协同飞轮](./01-otel-genai-architecture.webp)

整条链路拆成四个解耦阶段，每一层都可以独立替换而不绑定单一厂商：

1. **统一埋点（OpenTelemetry GenAI）**：在应用、Agent 框架与 MCP 工具侧发出标准 OTLP Span，用 `gen_ai.*` 语义字段记录模型、操作类型、Token 消耗与耗时；
2. **网关治理（OTel Collector）**：在收集层统一兼容旧字段名称、执行 PII 敏感信息脱敏、按需采样，避免把生产隐私和超大文本直接砸进后端存储；
3. **生产观测（Langfuse v4）**：以 MIT 协议开源自托管，用 ClickHouse 25.12+ 宽表承载高吞吐追踪、Token 成本归因、提示词版本管理与用户反馈评分；
4. **回归门禁（Promptfoo + GitHub Actions）**：在每次 PR 修改提示词、模型参数或工具定义时，自动运行轨迹级断言并把评估报告回帖到 PR，拦住能力退化。

> [!TIP]
> 如果你的 Agent 已经接入了外部工具或沙箱执行环境，可以把本文的追踪方案与前两篇直接衔接：在 [给 AI 装上“手和眼”：2026 MCP Server 与 Agent Skills 从零配置实战指南](/posts/mcp-and-skills-guide/) 的工具调用外层包一层 OTel Span，就能一眼看清耗时卡在模型推理还是工具 I/O；在 [2026 AI 编程代理沙箱隔离实战](/posts/ai-agent-sandbox-guide-2026/) 的微虚拟机中，把 OTLP 出口作为白名单放行即可集中审计所有代理行为。

---

## 二、OpenTelemetry GenAI 语义规范：一次 Agent 调用长什么样？

2026 年最大的规范变化之一，是 OpenTelemetry 把生成式 AI 语义规范从核心仓库独立到了 `open-telemetry/semantic-conventions-genai`，以便更快跟进 Agent 工作流、工具调用与 MCP 协议演进。

来看一次典型的多步 Agent 请求在分布式追踪瀑布图里的真实形态：

![一次多步 AI Agent 请求的 OpenTelemetry Span 瀑布图与核心语义字段速查](./02-genai-span-hierarchy.webp)

### 1. 必知属性与 2026 弃用迁移清单

如果你正在翻阅旧教程或老代码库，务必核对下面这张字段映射表，避免看板和告警查空：

| 语义维度 | 推荐字段（最新规范） | 说明与常见值 | 避坑提示 |
| --- | --- | --- | --- |
| **模型供应商** | `gen_ai.provider.name` | 如 `openai`、`anthropic`、`gemini` | **`gen_ai.system` 已弃用**（自 v1.37 起迁移）；若上游 SDK 混发，可在 Collector 用 `attributes` 处理器统一归一 |
| **操作类型** | `gen_ai.operation.name` | `chat`、`text_completion`、`embeddings` 等 | 用于区分推理、向量化与工具步骤，驱动多维聚合指标 |
| **模型标识** | `gen_ai.request.model` / `gen_ai.response.model` | 请求模型名与后端实际响应模型版本号 | 务必同时记录，便于排查服务端静默升级或路由降级 |
| **Token 消耗** | `gen_ai.usage.input_tokens` / `gen_ai.usage.output_tokens` | 整数型输入与输出 Token 数 | 成本核算与上下文窗口膨胀告警的核心依据 |
| **结束原因** | `gen_ai.response.finish_reasons` | 数组，如 `["stop"]`、`["length"]`、`["tool_calls"]` | 出现大量 `length` 说明输出被截断，是答复残缺的常见元凶 |
| **对话正文** | `gen_ai.input.messages` / `gen_ai.output.messages` | 结构化 JSON 角色与内容数组 | **默认不采集（Opt-in）**；生产环境谨慎开启，避免 PII 泄露或撑爆 Span 尺寸 |

> [!WARNING]
> **切记两点生产纪律**：第一，`gen_ai.*` 大多数属性仍处于 **Development（演进中）** 稳定级别，务必在 `requirements.txt` / `package.json` 中**锁定插桩库与 Collector 版本**，升级前先在预发环境回归看板查询；第二，不要在生产环境无脱敏地把完整用户对话写进 `gen_ai.input.messages`，默认先只采集模型名、Token、延迟和状态码，排查问题时再通过环境变量（如 `OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT`）按需在测试或抽样环境打开。

### 2. 纯 OpenTelemetry 直推 Langfuse v4（零私有 SDK 锁定）

不想在业务代码里到处绑定厂商 SDK？直接用标准 OTel Python SDK 即可把符合 `gen_ai.*` 规范的 Span 推给 Langfuse 的原生 OTLP 接口 `/api/public/otel`。

先安装最小依赖：

```bash
pip install opentelemetry-api opentelemetry-sdk opentelemetry-exporter-otlp-proto-http
```

配置标准环境变量（把 `<your-secret-key>` 和 `<your-project-id>` 替换为你自托管或云端项目里的值）：

```bash
# 本地自托管 Langfuse v4；若业务容器与 Langfuse 同机不同网络，可改为 http://host.docker.internal:3000/api/public/otel
export OTEL_EXPORTER_OTLP_ENDPOINT="http://localhost:3000/api/public/otel"
export OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer sk-lf-<your-secret-key>,langfuse-project-id=<your-project-id>,x-langfuse-ingestion-version=4"
```

发送一条规范的 GenAI Span（`trace_agent.py`）：

```python
from opentelemetry import trace
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter

resource = Resource.create({"service.name": "order-assistant-agent"})
provider = TracerProvider(resource=resource)
provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
trace.set_tracer_provider(provider)

tracer = trace.get_tracer("order-assistant")

with tracer.start_as_current_span("chat gpt-4o-mini", kind=trace.SpanKind.CLIENT) as span:
    span.set_attribute("gen_ai.operation.name", "chat")
    span.set_attribute("gen_ai.provider.name", "openai")
    span.set_attribute("gen_ai.request.model", "gpt-4o-mini")
    span.set_attribute("gen_ai.response.model", "gpt-4o-mini")
    span.set_attribute("gen_ai.usage.input_tokens", 142)
    span.set_attribute("gen_ai.usage.output_tokens", 87)
    span.set_attribute("gen_ai.response.finish_reasons", ["stop"])
    # 此处执行真实模型推理或调用本地 vLLM / SGLang / Ollama
    span.set_status(trace.StatusCode.OK)

# 脚本退出前确保批处理队列刷盘完成
provider.shutdown()
```

如果你在业务里自建了私有推理服务（例如按 [2026 本地与私有大模型推理引擎选型实战](/posts/llm-inference-engines-2026/) 部署了 `vLLM` 或 `SGLang`），只需把 `gen_ai.provider.name` 填成对应标识并上报真实 `request/response.model` 与 Token 计数，就能把**云端 API 与本地私有模型的延迟、吞吐和成本放进同一张面板对比**。

---

## 三、Langfuse v4 MIT 自托管实战（Docker Compose 7 服务）

在所有开源 LLM 可观测性平台中，**Langfuse** 最大的优势是核心代码采用 **MIT 许可证**，自托管没有席位或追踪量收费门槛（对比托管云版：Core 约 **USD 29 / 月**起、Pro 约 **USD 199 / 月**起并按数据量阶梯计费，高频 Agent 项目自托管往往更划算）。

到了 **v4**，Langfuse 完成了一次面向高吞吐的底层架构升级——转向**以 Observation 为中心的不可变 ClickHouse 宽表模型**，大幅减少了查询时的 Join 与去重开销。

![Langfuse v4 自托管架构与数据流：Docker Compose 7 服务分工与 9000 端口避坑](./03-langfuse-v4-selfhost-stack.webp)

### 1. 官方 Docker Compose 一键拉起

```bash
# 1. 拉取官方仓库（生产环境建议 checkout 到具体 v4.x.x release tag）
git clone https://github.com/langfuse/langfuse.git
cd langfuse

# 2. 复制环境变量模板并生成强随机密钥
cp .env.example .env
openssl rand -hex 32   # 分别填入 SALT 与 ENCRYPTION_KEY 等密钥项
openssl rand -hex 32   # 填入 NEXTAUTH_SECRET

# 3. 启动全栈 7 个容器（Web、Worker、AI Gateway、Postgres、ClickHouse、Redis、MinIO）
docker compose up -d

# 4. 检查健康状态
docker compose ps
```

打开 `http://localhost:3000` 完成初始化账号、创建项目并生成 API Key 后，把 `sk-lf-...` 和 `project_id` 填回上一节的环境变量即可看到 Tracing 入库。

> [!IMPORTANT]
> **Langfuse v4 自托管必须核对的三项硬件/版本约束**：
> 1. **ClickHouse 最低版本要求为 `25.12`**（v3 时代为 `24.3`）：v4 强依赖 ClickHouse 25.12+ 的轻量更新、原生 JSON 类型与全文检索能力，升级老集群前务必先升 ClickHouse；
> 2. **警惕 `9000` 端口冲突**：ClickHouse 原生客户端与 MinIO API 默认都倾向监听 `9000`。本地或单机映射宿主机端口时务必错开（例如 ClickHouse 映射 `9001:9000`，MinIO 使用 `--address ":9002"` 并同步修改 `LANGFUSE_S3_EVENT_UPLOAD_ENDPOINT` 与 `CLICKHOUSE_MIGRATION_URL`）；
> 3. **宿主机挂载权限与 SDK 配套**：ClickHouse 容器通常以 UID `101` 运行，若使用本地目录挂载请提前 `chown -R 101:101 clickhouse-data clickhouse-logs`；若同时使用官方 SDK，请升级到与 v4 服务端配套的 **Python SDK v4** / **JS/TS SDK v5**，OTLP 直推务必带上 `x-langfuse-ingestion-version=4` 请求头。

---

## 四、Promptfoo 轨迹评估与 GitHub Actions PR 门禁

线上看得见问题（Langfuse），只能算完成了一半；另一半是**防止修好 A 又改坏 B**。

Promptfoo 最适合做 CI 侧的“轻量级守门员”。它的亮点在于**内置了 OTLP 接收器（默认 HTTP 端口 `4318`）**——跑测试时无需在 GitHub Actions Runner 里再拉起一整套 ClickHouse 或 Jaeger，就能直接把 Agent 的完整执行轨迹抓下来做断言！

### 1. 编写带轨迹断言的 `promptfooconfig.yaml`

除了传统的输出文本包含检查（`icontains`），Promptfoo 原生提供了三类专门针对 OpenTelemetry Span 的轨迹断言：

```yaml
description: "订单助手 Agent 轨迹回归测试"

tracing:
  enabled: true

prompts:
  - "你是订单客服助手。用户问题：{{question}}"

providers:
  - openai:gpt-4o-mini

defaultTest:
  assert:
    # 全局兜底：整条执行轨迹里不允许出现任何 ERROR Span
    - type: trace-error-spans
      value:
        max_count: 0

tests:
  - vars:
      question: "帮我查一下订单 ORD-20261225 的发货状态并总结物流规则"
    assert:
      # 1. 输出质量校验
      - type: icontains
        value: "ORD-20261225"

      # 2. 工具/检索调用次数校验（防止死循环调用或漏查知识库）
      - type: trace-span-count
        value:
          pattern: "retrieve_document_*"
          min: 1
          max: 3

      # 3. 性能退化门禁：匹配 Span 的 P95 耗时不超过 350 ms
      - type: trace-span-duration
        value:
          pattern: "retrieve_document_*"
          max: 350
          percentile: 95
```

本机快速体验官方 OpenTelemetry 轨迹评估样例（运行前确认本机 `4318` 端口未被其他 Collector 占用）：

```bash
# 拉取官方 OTEL 集成示例并执行轨迹评估
npx promptfoo@latest init --example integration-opentelemetry/javascript
cd integration-opentelemetry/javascript
npm install
npx promptfoo@latest eval -c promptfooconfig.trajectory.yaml --no-cache -o output.json

# 启动本地可视化面板，在每条用例的 Traces 页签查看完整 Span 树
npx promptfoo@latest view
```

### 2. 接入 GitHub Actions，自动在 PR 评论输出门禁结果

在仓库新增 `.github/workflows/prompt-eval.yml`。注意必须显式授予 `pull-requests: write`，否则 Action 无法向 PR 回写评估汇总表：

```yaml
name: "Prompt & Agent Trace Eval"

on:
  pull_request:
    paths:
      - "prompts/**"
      - "promptfooconfig.yaml"

permissions:
  pull-requests: write
  contents: read

jobs:
  evaluate:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Node.js
        uses: actions/setup-node@v6
        with:
          node-version: "24"

      - name: Cache promptfoo results
        uses: actions/cache@v4
        with:
          path: ~/.cache/promptfoo
          key: ${{ runner.os }}-promptfoo-v1
          restore-keys: |
            ${{ runner.os }}-promptfoo-

      - name: Run promptfoo evaluation
        uses: promptfoo/promptfoo-action@v1
        with:
          openai-api-key: ${{ secrets.OPENAI_API_KEY }}
          github-token: ${{ secrets.GITHUB_TOKEN }}
          config: "promptfooconfig.yaml"
          cache-path: ~/.cache/promptfoo
```

> [!TIP]
> 也可以通过环境变量 `PROMPTFOO_OTEL_ENDPOINT`、`OTEL_EXPORTER_OTLP_HEADERS` 与 `PROMPTFOO_OTEL_SERVICE_NAME`，把 CI 跑完的评估轨迹同步转发到你的 Langfuse 或 Grafana Tempo，形成“本地 + CI + 生产”三端统一的 `traceparent` 串联视图。同时建议给 PR 工作流配上精准的 `paths` 过滤和缓存，只在实际改动提示词或 Agent 逻辑时触发，控制 API 费用。

---

## 五、2026 开源 LLM 可观测性工具怎么选？

Langfuse 并不是唯一答案。把目前最主流的四款开源方案放进同一张决策视图，按团队基因和当前瓶颈选型即可：

![2026 开源 LLM 可观测性与评估工具选型矩阵：Langfuse、Arize Phoenix、OpenLIT 与 MLflow](./04-observability-tool-selection.webp)

一句话选型速记：

- **产品研发团队、要“开箱即用 + MIT 自由自托管”**：首选 **Langfuse v4**（追踪、Prompt 版本管理、用户会话、数据集与评分一体）；
- **算法与 RAG 专项团队、重检索召回与 Embedding 漂移**：选 **Arize Phoenix**（OpenInference + OTel 生态，本地 Notebook 调试体验极佳；但上线前留意其 Elastic 2.0 商业限制条款）；
- **基础设施/运维驱动、已有 Prometheus + Grafana + Collector**：选 **OpenLIT**（Apache 2.0，纯 OTel 原生零代码自动插桩，不新增孤岛存储）；
- **重度使用 Databricks / 传统 ML 实验管理**：选 **MLflow**（Apache 2.0，经典模型注册与新一代 Agent 追踪统一收口）；
- **CI 自动化回归与红队安全扫描**：无论上面选哪一家，都可以直接正交叠加 **Promptfoo**，把“上线后救火”提前到“PR 合并前拦阻”。

---

## 六、上线前 5 项落地自查清单

照着下面五条逐项勾选，一两天就能在团队里跑起第一版可靠闭环：

- [ ] **字段规范已对齐**：所有新插桩统一使用 `gen_ai.provider.name`、`gen_ai.operation.name`、`gen_ai.usage.*`，不再新增已弃用的 `gen_ai.system`，且已在依赖文件中锁版；
- [ ] **敏感正文默认关闭**：生产 Span 默认不采集明文提示词与用户回复；若因排障必须开启，已经过 OTel Collector 脱敏且限定访问权限；
- [ ] **自托管依赖已核验**：Langfuse v4 实例已升级至 ClickHouse ≥ `25.12`，错开 ClickHouse/MinIO 的 `9000` 端口并固定了挂载目录 UID `101` 权限；
- [ ] **OTLP 请求头已校验**：纯 OTel 上报已配置 `Authorization=Bearer sk-lf-...`、`langfuse-project-id` 与 `x-langfuse-ingestion-version=4`，并在 UI 中看到真实嵌套 Span；
- [ ] **PR 门禁已跑通**：仓库已接入带 `paths` 过滤与缓存的 `promptfoo-action@v1`，至少覆盖一条 `trace-error-spans`、`trace-span-count` 与 `trace-span-duration` 断言。

当你把“**生产可观测（Langfuse）+ 协议不锁定（OTel GenAI）+ CI 自动化护栏（Promptfoo）**”这三块拼图接在一起，每次升级模型、改写 Prompt 或新增 MCP 工具就不再是盲盒开奖——每一分 Token 花在哪、每一步耗时卡在哪、有没有偷偷退化，全部有据可查。
