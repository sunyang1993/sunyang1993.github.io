---
title: "2026 Git 原生 API 工程全链路实战：OpenAPI 3.2、TypeSpec 1.18、Scalar、Bruno v4.4、Hurl v8.1 与 k6 v2.4 深度选型"
published: 2026-12-30T13:04:22+08:00
description: "告别云端集合锁定以及文档、联调、回归与压测四套孤岛：基于 2026 年 12 月最新稳定生态（OpenAPI 3.2.0、TypeSpec 1.18.1、Scalar v1.89、Bruno v4.4.0、Hurl v8.1.0、Schemathesis 4.36.5 与 Grafana k6 v2.4.0），用 4 张中文图解拆透契约优先建模、SSE 流式校验、本地 YAML 调试、CI 属性模糊测试与 OpenTelemetry 压测门禁全链路落地。"
image: "./cover.webp"
tags: ["API工程", "OpenAPI", "Bruno", "Hurl", "k6"]
category: 工程效率
draft: false
---

在日常研发里，最容易悄悄腐烂的工程资产，往往不是核心业务代码，而是**散落在各个工具里的 API 定义与测试用例**：设计文档停留在半年前的 Wiki，前端在云端 Postman 集合里手动改着字段，后端在 Swagger 注释里漏写了一半响应码，而 CI 流水线里跑的回归脚本又和联调集合完全脱节。一旦引入 AI 编程代理并行改接口，这种“多份事实源”的漂移会在一周之内把联调效率拖垮。

站在 **2026 年 12 月**，**Git 原生（Git-Native）API 工程栈**已经足够成熟，完全可以用一个代码仓库 + PR Review 闭环，替代笨重的云端 SaaS 孤岛：

1. **OpenAPI `3.2.0`**（2025 年 9 月定稿，2026 年主流稳定标准）：在保持向后兼容 3.1 的前提下，正式纳入 **`QUERY` 安全带体查询方法**、`itemSchema` **SSE/JSONL 流式分片建模**、`in: querystring` 整体参数校验、层级 `tags`（`parent` / `kind`）、顶层 `$self` 以及 OAuth 2.0 设备授权流；
2. **TypeSpec（`@typespec/compiler 1.18.1`，2026-12 发布）**：用类 TypeScript 的简洁契约语法描述模型与接口，经 `tsp compile` 一次性编译出 OpenAPI 3.x/3.2、JSON Schema 与多语言脚手架，告别手写数千行易错 YAML；
3. **Scalar（`@scalar/api-reference v1.89.0`，MIT 开源）**：新一代交互式 API 文档与参考门户，原生解析 OpenAPI 3.0 / 3.1 / 3.2（含 `in: querystring`），体验远超老旧的 Swagger UI；
4. **Bruno `v4.4.0`**（2026-11-24 发布，核心桌面端与 CLI **MIT 开源**）：从 v4.0 起将开放规范 **OpenCollection YAML（`.yml`）** 设为默认格式，旧版 `.bru` 宣布进入弃用期（兼容性维护计划持续至 2028 年 1 月）；`v4.4.0` 更进一步支持**直连工作区 OpenAPI 文件并双向同步**（保留现有自定义值）、集合级鉴权配置以及 `oneOf`/`anyOf`/`allOf`/`not` 组合 Schema 导入；
5. **Hurl `v8.1.0`**（2026-10-27 发布，Rust 编写）：`v8.0.0`（2026-04-24）全面切换至 **RFC 9535** 标准 JSONPath、将变量环境变量从 `HURL_foo` 重构为显式的 `HURL_VARIABLE_foo`，并将 `--ignore-asserts` 更名为 `--no-assert`；`v8.1.0` 新增 XDG 全局配置文件支持（`$XDG_CONFIG_HOME/hurl/config`）；
6. **Schemathesis `4.36.5`**（2026 年 12 月 PyPI 稳定版）：基于属性测试（Property-Based Testing）直接读取 OpenAPI 3.2 生成边界/异常输入，原生支持 **SSE `itemSchema` 逐事件校验（`ST108`）**、层级标签过滤与 `st replay` 精准复现；
7. **Grafana k6 `v2.4.0`**（2026-11-12 发布）：继 `v2.0.0`（2026-05-11）完成大刀阔斧的模块路径与 CLI 清理后，`v2.4.0` 正式将内置 `influxdb` 与 `experimental-prometheus-rw` 输出标记为废弃（计划在 **k6 v3** 移除），全面转向原生 **`-o opentelemetry`** 指标导出。

> [!TIP]
> **赶时间的 30 秒选型结论**：
> - **不想手写庞杂 YAML，还要给 AI Agent 一份精准契约**：先上 **TypeSpec `1.18.1`** 生成 **OpenAPI `3.2.0`**，用 **Scalar `v1.89`** 托管静态交互文档；
> - **团队日常联调替代云端 Postman**：用 **Bruno `v4.4.0`** 的 OpenCollection YAML 模式，随代码仓提交并在工作区直连同步 OpenAPI；
> - **PR 必过端到端链路断言**：用 **Hurl `v8.1.0`**（单二进制、零运行时依赖、毫秒级启动）；
> - **提前防 500、字段类型漂移与流式 SSE 脏载荷**：叠加 **Schemathesis `4.36.5`**（`uvx schemathesis run` 一行即跑）；
> - **上线前吞吐与延迟阈值门禁**：用 **Grafana k6 `v2.4.0`**，并一步到位切换至 `-o opentelemetry`。

这篇实战指南可以和站内三篇互补文章串联阅读，构成完整的工程闭环：

- **规范驱动开发与 AI 代理协同**：[2026 AI 编程规范驱动开发（SDD）实战：GitHub Spec Kit v1.5、OpenSpec v2.4、BMAD v7 与 Kiro 深度选型](/posts/spec-driven-development-ai-coding-2026/)；
- **将契约、回归与压测接入流水线**：[2026 现代开源 CI/CD 与构建流水线实战：Dagger v1.0、Forgejo Actions、Woodpecker CI v3.20 与第三方 Runner 深度选型](/posts/ci-cd-dagger-forgejo-woodpecker-runners-2026/)；
- **承接 k6 OpenTelemetry 压测指标与链路排障**：[2026 自建可观测性栈实战：OpenTelemetry + Grafana Alloy、VictoriaLogs、SigNoz、OpenObserve 与 ClickStack 深度选型](/posts/self-hosted-observability-stack-2026/)。

---

## 一、全链路参考架构：用单一 Git 仓库终结四套孤岛

真正好维护的 API 工程体系，核心原则只有一条：**所有资产都是纯文本、都跟业务代码同库或同节奏版本化、都经过 PR Review 与自动化门禁校验**。

![2026 Git 原生 API 工程全链路架构](./01-git-native-api-lifecycle.webp)

按上面 6 个阶段落地时，推荐在仓库中采用如下极简目录布局：

```text
my-service/
├── api/
│   ├── main.tsp                 # TypeSpec 契约源文件（唯一人工编辑入口）
│   └── tspconfig.yaml           # OpenAPI 产物配置
├── dist/
│   └── openapi.yaml             # tsp compile 自动生成（CI 校验无未提交 diff）
├── docs/
│   └── index.html               # Scalar v1.89 静态文档页（托管于 Pages 或内网 Nginx）
├── collections/
│   ├── opencollection.yml       # Bruno v4.4 OpenCollection 根清单
│   └── logs/
│       └── stream-search.yml    # 可与 dist/openapi.yaml 同步的请求用例
└── tests/
    ├── smoke.hurl               # Hurl v8.1 端到端链路冒烟
    └── load.js                  # Grafana k6 v2.4 压测脚本（OTel 输出）
```

这样做带来的直接收益非常现实：

- **前后端不再靠口头对字段**：契约变更先提 PR 改 `api/main.tsp`，评审通过后再动实现；AI 编程代理直接读 `dist/openapi.yaml` 写客户端与测试，幻觉率骤降；
- **零云端账号锁定**：本地断网也能打开 Bruno、渲染 Scalar、跑完 Hurl 冒烟；
- **变更可追溯、可回滚**：任何一条请求头、断言规则或压测阈值变更都有清晰的 `git diff` 与 commit 记录。

---

## 二、契约层：TypeSpec 1.18 + OpenAPI 3.2.0 建模实战

过去很多团队抗拒契约优先（Contract-First），原因很朴素：**直接手写几千行 OpenAPI YAML 太反人类**。而在 2026 年，用 **TypeSpec** 编写契约再编译成 **OpenAPI 3.2.0**，已经把维护成本降到了接近写 TypeScript 接口的水平。

![OpenAPI 3.2 四大关键升级与流式接口建模](./02-openapi-32-key-upgrades.webp)

### 2.1 初始化并编译 TypeSpec 项目

```bash
npm install -g @typespec/compiler@1.18.1
mkdir api-demo && cd api-demo
tsp init
```

一份极简的 `tspconfig.yaml` 示例：

```yaml
emit:
  - "@typespec/openapi3"
options:
  "@typespec/openapi3":
    emitter-output-dir: "{project-root}/dist"
    output-file: "openapi.yaml"
    file-type: "yaml"
```

在 `api/main.tsp` 中定义模型与服务接口后，执行编译即可输出标准 YAML：

```bash
tsp compile api/main.tsp --emit @typespec/openapi3
```

### 2.2 OpenAPI 3.2.0 不可错过的四个核心特性（含流式 SSE 示例）

对于 AI 应用、日志检索与复杂中后台系统，OpenAPI `3.2.0` 恰好补齐了 3.0/3.1 时代最痛的四个缺口。下面是一份可直接交给 Scalar 与 Schemathesis 校验的 OpenAPI `3.2.0` 示例，同时演示了 **`QUERY` 方法** 与 **`text/event-stream` 的 `itemSchema`**：

```yaml
openapi: 3.2.0
$self: https://api.example.com/specs/log-search.yaml
info:
  title: Real-Time Log Query API
  version: 1.0.0

tags:
  - name: observability
    description: 可观测性能力域
  - name: logs
    parent: observability
    kind: nav
    description: 日志检索与流式订阅

paths:
  /logs/stream-search:
    query:
      tags: [logs]
      summary: 使用 QUERY 方法提交复杂过滤并通过 SSE 返回日志流
      operationId: streamLogSearch
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [queryExpression, levels]
              properties:
                queryExpression:
                  type: string
                  example: "service:auth-service AND status:ERROR"
                levels:
                  type: array
                  items:
                    type: string
                    enum: [DEBUG, INFO, WARN, ERROR, FATAL]
                  example: ["ERROR", "FATAL"]
                tail:
                  type: boolean
                  default: true
      responses:
        "200":
          description: Server-Sent Events 实时日志事件流
          content:
            text/event-stream:
              itemSchema:
                type: object
                required: [eventId, timestamp, level, message]
                properties:
                  eventId:
                    type: string
                    format: uuid
                  timestamp:
                    type: string
                    format: date-time
                  level:
                    type: string
                    enum: [DEBUG, INFO, WARN, ERROR, FATAL]
                  message:
                    type: string
```

> [!IMPORTANT]
> **注意两个落地细节**：
> 1. **反向代理与客户端对 `QUERY` 方法的兼容性**：虽然 OpenAPI 3.2 已正式收录 `QUERY`，但部分老旧网关、CDN 或企业防火墙仍可能拦截非 `GET/POST/PUT/DELETE` 请求。公网接口上线前，务必用 Hurl 在真实网关路径做一次端到端探测；
> 2. **多文件 `$ref` 建议显式声明 `$self`**：配合 OpenAPI 3.2 的顶层 `$self` URI，文档门户与校验器在跨仓库拆分公共 Schema 时能彻底摆脱“相对路径解析错位”。

### 2.3 用 Scalar v1.89 渲染现代交互文档

只需一份静态 `docs/index.html`（或通过 `@scalar/api-reference` 集成到现有文档站），就能零后端渲染支持 OpenAPI 3.2 的交互式 API 门户：

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>API Reference</title>
  </head>
  <body>
    <script
      id="api-reference"
      data-url="./openapi.yaml"
    ></script>
    <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.89.0"></script>
  </body>
</html>
```

对于需要内网离线交付或严格禁止外部 CDN 的团队，直接安装 npm 包并随 Vite / Astro 静态构建打包即可：

```bash
npm install @scalar/api-reference@1.89.0
```

---

## 三、调试与测试三剑客：Bruno v4.4、Hurl v8.1 与 Schemathesis v4.36 怎么分工？

不少开发者常问：“有了 Bruno 还要 Hurl 吗？有了 Hurl 还要 Schemathesis 吗？”答案很简单——**三者根本不在同一维度的战场上**。

![API 调试与自动化测试三剑客分工矩阵](./03-bruno-hurl-schemathesis-matrix.webp)

### 3.1 详细能力与许可对比表

| 对比维度 | Bruno `v4.4.0` | Hurl `v8.1.0` | Schemathesis `4.36.5` |
| :--- | :--- | :--- | :--- |
| **定位** | 跨平台 GUI + CLI 协作调试（Postman 开源替代） | 纯文本 HTTP 请求链与端到端断言 CLI | 基于契约的属性测试与边界 fuzz 引擎 |
| **开源协议与收费** | 核心客户端与 CLI **MIT**；Pro **USD 6**/人·月、Ultimate **USD 11**/人·月（按年付，仅增值企业协作） | **Apache 2.0**，完全免费开源 | **MIT**（开源 CLI + 可选托管平台） |
| **文件载体** | **OpenCollection YAML**（v4.0+ 默认，旧 `.bru` 兼容至 2028-01） | `.hurl` 纯文本（2026 年已获 GitHub 原生语法识别） | 直接消费 OpenAPI 2.0/3.0/3.1/3.2、GraphQL、gRPC |
| **2026 核心新能力** | v4.4 直连工作区 OpenAPI 同步、保留已有值、集合级鉴权、组合 Schema 导入 | v8.0 严格 RFC 9535 JSONPath、`HURL_VARIABLE_*`；v8.1 XDG `config` 文件 | OpenAPI 3.2 SSE `itemSchema` 校验（`ST108`）、层级标签过滤、`st replay` |
| **最适合谁** | 前后端联调、QA 点选探索、需要可视化界面的团队 | 后端/SRE 编写 PR 必过冒烟、容器健康探测、脚本化回归 | 希望自动抓出 500 崩溃、边界参数漏洞与文档漂移的研发团队 |

### 3.2 Bruno v4.4：OpenCollection YAML 与 CLI 安全沙箱

Bruno 在 2026 年完成了两个里程碑跃迁：一是用通用 **OpenCollection YAML** 替代私有 `.bru` DSL，二是 `v4.4.0` 补上了**直连工作区 OpenAPI 规范同步**，终于把“改完接口忘了同步调试集合”的老问题从根上解掉。

集合根目录 `collections/opencollection.yml`：

```yaml
ocVersion: "1.0"
name: "Example Log API"
type: "collection"
ignore:
  - .git
  - node_modules
```

单条请求用例 `collections/users/get-user.yml`：

```yaml
ocVersion: "1.0"
name: "Get User Details"
type: "http"
seq: 1
request:
  method: GET
  url: "{{baseurl}}/users/{{userId}}"
  headers:
    - name: Authorization
      value: "Bearer {{token}}"
      enabled: true
    - name: Accept
      value: "application/json"
      enabled: true
  tests: |
    test("status code is 200", function() {
      expect(res.getStatus()).to.equal(200);
    });
    test("response contains id and email", function() {
      const data = res.getBody();
      expect(data).to.have.property("id");
      expect(data).to.have.property("email");
    });
```

在 CI 中执行集合冒烟时，记住 Bruno CLI **自 v3.0.0 起默认启用 `--sandbox=safe` 安全沙箱**（只有确实依赖外部 npm 包或本地文件系统脚本时才显式放开 `--sandbox=developer`）：

```bash
# 在包含 opencollection.yml 的目录下执行，输出 JUnit XML 供 CI 收集
bru run --env staging --sandbox=safe \
  --env-var "token=${API_TOKEN}" \
  --reporter-junit reports/bruno-junit.xml
```

### 3.3 Hurl v8.1：Rust 级速度、RFC 9535 与 XDG 全局配置

Hurl 的魅力在于**把“请求定义 + 链式变量提取 + 响应断言”写进极度干净的纯文本 `.hurl` 文件**，非常适合放进 PR 必过检查。

如果你从 Hurl 7.x 升级到 **8.x**，务必核对三项破坏性变更：

- **JSONPath 全面切换至 RFC 9535**：查询表达式的结果语义统一返回列表/集合，老用例中假设标量直出的断言需重新验证；
- **环境变量命名收敛**：不再识别裸的 `HURL_foo`，必须显式加前缀 **`HURL_VARIABLE_foo`** 才会注入模板变量 `{{foo}}`；
- **参数清理**：`--ignore-asserts` 改为 **`--no-assert`**，废弃参数 `--interactive` 已彻底移除。

利用 **Hurl `8.1.0`** 新增的全局配置文件 `~/.config/hurl/config`（优先读取 `$XDG_CONFIG_HOME/hurl/config`），可以把团队统一的超时、重试与失败打印选项固化下来：

```text
# ~/.config/hurl/config
--verbose
--fail-with-body
--connect-timeout 10
--retry 3
--header "X-Client-Version: 8.1"
```

配合 `HURL_VARIABLE_` 注入测试凭证并运行端到端链路脚本 `tests/smoke.hurl`：

```hurl
# tests/smoke.hurl
GET https://{{env}}.api.example.com/v1/health
HTTP 200
[Asserts]
jsonpath "$.status" == "ok"

POST https://{{env}}.api.example.com/v1/items
Authorization: Bearer {{api_token}}
Content-Type: application/json
{
  "name": "smoke-item"
}
HTTP 201
[Captures]
item_id: jsonpath "$.id"

GET https://{{env}}.api.example.com/v1/items/{{item_id}}
Authorization: Bearer {{api_token}}
HTTP 200
[Asserts]
jsonpath "$.name" == "smoke-item"
```

```bash
export HURL_VARIABLE_env="staging"
export HURL_VARIABLE_api_token="replace_with_ephemeral_token"
hurl --test --report-junit reports/hurl-junit.xml tests/smoke.hurl
```

> [!WARNING]
> **切勿把真实令牌或生产凭证写进 `.hurl`、`opencollection.yml` 或 `config` 文件并提交 Git**。本地与 CI 环境变量注入建议配合密钥管理工具动态下发，具体实践可参考站内：[2026 开发者与 AI Agent 零泄漏密钥管理实战：OpenBao v2.7、Infisical、SOPS + age v1.4、fnox 与 Varlock 深度选型](/posts/secrets-management-openbao-infisical-sops-fnox-varlock-2026/)。

### 3.4 Schemathesis 4.36：自动挖掘人工用例想不到的边界 Bug

手写 Bruno/Hurl 用例几乎只覆盖“开心路径”，而 **Schemathesis `4.36.5`** 会直接根据你的 OpenAPI 3.2 契约生成成百上千组边界值、缺失字段、非法枚举与超长字符串：

```bash
# 免安装直接运行（通过 uvx）
uvx schemathesis run dist/openapi.yaml --url https://staging.api.example.com \
  --include-tag logs \
  --checks status_code_conformance,response_schema_conformance

# Python ASGI 应用可直接挂载到进程内测试，无需启动外部端口
st run dist/openapi.yaml --app project.asgi:app

# 命中失败（例如 ST108 SSE 事件载荷违反 itemSchema）后，凭 Case ID 一键复现
st replay <Case_ID>
```

---

## 四、压测与 CI 门禁：Grafana k6 v2.4 迁移指南与流水线模板

契约与功能回归都绿了，最后一道防线是**吞吐、延迟尾刺（P95/P99）与异常率门禁**。而 2026 年下半年升级 **Grafana k6** 的团队，正处在 **`v2.0 → v2.4 → v3`** 的关键迁移窗口。

![CI/CD 四道质量门禁与 k6 v2.4 迁移路线](./04-k6-v24-otel-ci-pipeline.webp)

### 4.1 升级 Grafana k6 v2.0 / v2.4 必查清单

1. **Go 扩展（xk6）模块路径变更**：`go.k6.io/k6` 已升为 **`go.k6.io/k6/v2`**，自定义扩展必须批量替换 import 并执行 `go mod tidy`；
2. **废弃命令彻底移除**：顶层 `k6 login`（改用 `k6 cloud login`）、`k6 pause` / `resume` / `scale` / `status`、`--no-summary` 与 **`externally-controlled` 执行器**已删除；位置参数 `k6 cloud script.js` 须改为显式子命令 **`k6 cloud run script.js`**；
3. **`browser_data_received` 统计口径调整**：v2.4.0 改为采用 Chrome DevTools 上报的压缩后传输体积（含重定向链），浏览器性能测试基线与阈值需重新标定；
4. **Sobek Go→JS 转换细节**：定制扩展中 `nil` 切片现映射为 `null`/`undefined` 而非空数组，如需空数组须显式返回非 nil 空切片；
5. **输出层红线预警（直指 v3 移除）**：内置 **`-o influxdb`** 与 **`-o experimental-prometheus-rw`** 在 v2.4.0 已正式标记废弃，每次启动都会打印警告——**现在新写的脚本一律直接使用 `-o opentelemetry`**。

### 4.2 原生 OpenTelemetry 压测脚本与运行命令

下面这份 `tests/load.js` 用 `constant-arrival-rate` 稳定施压（替代已移除的 `externally-controlled`），同时设置硬性 P95 与错误率阈值：

```javascript
import http from 'k6/http';
import { check } from 'k6';

export const options = {
  scenarios: {
    api_smoke_load: {
      executor: 'constant-arrival-rate',
      rate: 30,
      timeUnit: '1s',
      duration: '1m',
      preAllocatedVUs: 20,
      maxVUs: 100,
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<300'],
  },
};

export default function () {
  const baseUrl = __ENV.BASE_URL || 'https://staging.api.example.com';
  const res = http.get(`${baseUrl}/v1/health`);
  check(res, {
    'status is 200': (r) => r.status === 200,
  });
}
```

将指标直接推送至本地或集群内的 OpenTelemetry Collector（`Trend` 自动映射为 `Float64Histogram`，`Counter` 映射为 `Float64Counter`）：

```bash
K6_OTEL_GRPC_EXPORTER_INSECURE=true \
K6_OTEL_METRIC_PREFIX=k6_ \
K6_OTEL_SERVICE_NAME=api-load-test \
K6_OTEL_GRPC_EXPORTER_ENDPOINT=localhost:4317 \
k6 run --tag test-id=pr-check -o opentelemetry tests/load.js
```

### 4.3 串联四道门禁的 GitHub Actions 示例

```yaml
name: api-quality-gates
on:
  pull_request:
    branches: [main]

permissions:
  contents: read

jobs:
  contract-and-tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: "22"

      - name: Compile TypeSpec and detect OpenAPI drift
        run: |
          npm install --global @typespec/compiler@1.18.1 @usebruno/cli
          tsp compile api/main.tsp --emit @typespec/openapi3
          git diff --exit-code dist/openapi.yaml

      - name: Run Bruno OpenCollection smoke (safe sandbox)
        working-directory: collections
        env:
          API_TOKEN: ${{ secrets.STAGING_API_TOKEN }}
        run: |
          bru run --env staging --sandbox=safe \
            --env-var "token=${API_TOKEN}" \
            --reporter-junit ../reports/bruno.xml

      - name: Run Hurl end-to-end assertions
        env:
          HURL_VARIABLE_env: staging
          HURL_VARIABLE_api_token: ${{ secrets.STAGING_API_TOKEN }}
        run: |
          hurl --test --report-junit reports/hurl.xml tests/smoke.hurl

      - name: Run Schemathesis contract fuzzing
        run: |
          uvx schemathesis run dist/openapi.yaml \
            --url https://staging.api.example.com \
            --checks status_code_conformance,response_schema_conformance
```

> [!TIP]
> **渐进式落地的稳妥节奏**：不要试图在第一周把四道门禁全改成强阻断。建议第 1 周先固化 `tsp compile` + `git diff --exit-code` 与 **Hurl** 核心冒烟；第 2 周把存量 Postman 集合迁入 **Bruno v4.4 OpenCollection YAML** 并绑定工作区同步；第 3 周在每夜定时任务里打开 **Schemathesis** 清理历史契约漂移（防止直接阻塞 PR 引起团队反感）；第 4 周上线 **k6 v2.4 + OpenTelemetry** 预发基线压测。

---

## 五、五条 Git 原生 API 工程避坑红线

1. **禁止“先改代码、最后补文档”的逆向循环**：只要 PR 里没有同步更新 `api/main.tsp` 和重新生成的 `dist/openapi.yaml`，CI 的 `git diff --exit-code` 就应该直接标红拦下；
2. **禁止在 CI 默认关闭 Bruno 安全沙箱**：除非确实经过代码审计需要外部模块，一律坚持 `bru run --sandbox=safe`，防止第三方或协作集合里的预处理脚本意外越权读环境变量与磁盘；
3. **禁止拿 Hurl 7.x 的旧 CI 环境变量直接升 8.x**：迁移到 Hurl `8.x` 时第一件事是批量审计 `HURL_*` → `HURL_VARIABLE_*`、JSONPath 列表语义与 `--no-assert`，否则容易出现“脚本看似全绿、变量其实没注入”的假象；
4. **禁止把 Schemathesis 全量破坏性 POST/DELETE fuzz 指向生产库**：模糊测试会构造极端的并发与脏载荷，务必在隔离的测试库或进程内 ASGI/WSGI 沙箱运行，并显式限定非破坏性用例或开启事务回滚；
5. **禁止新项目再接入 k6 旧版 InfluxDB / 实验性 Prom RW 输出**：既然 v2.4.0 已正式发出废弃警告，所有新看板和告警规则都应基于 OpenTelemetry 指标前缀 `k6_` 构建，一次性免疫 k6 v3 的破坏性移除。

---

## 结语

回看 2026 年的 API 工程工具演进，主旋律其实非常清晰：**从“封闭云端 SaaS + 彼此割裂的单点工具”，回归到“开放标准 + 纯文本入库 + 自动化契约闭环”**。用 TypeSpec 1.18 + OpenAPI 3.2 锁定唯一事实源，用 Scalar v1.89 服务人类阅读与在线调试，用 Bruno v4.4 + Hurl v8.1 + Schemathesis 4.36 守住联调、回归与边界防线，再用 k6 v2.4 的 OpenTelemetry 数据流打通观测体系——整套组合零强锁定、对人类和 AI 编程代理同样友好，足以让一个中小型研发团队拥有大厂级的接口工程确定性。
