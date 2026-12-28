---
title: 2026 开发者与 AI Agent 零泄漏密钥管理实战：OpenBao v2.7、Infisical、SOPS + age v1.4、fnox 与 Varlock 深度选型
published: 2026-12-28T12:03:00+08:00
description: "告别 .env 进上下文、.claude/settings.local.json 误推 GitHub 与密钥散落失控：基于 2026 年 12 月最新稳定生态（OpenBao v2.7.4、Infisical v0.167、SOPS v3.13.3 + age v1.4.0、fnox v1.54、Varlock v1.26、Gitleaks v8.30.1 与 TruffleHog v3.101.0），用 4 张中文图解拆透四层零泄漏架构、本地 HTTPS 凭证代理、后量子密钥演进与复盘 CVE-2026-63728 后的五条安全红线。"
image: "./cover.webp"
tags: ["密钥管理", "OpenBao", "Infisical", "fnox", "Varlock"]
category: 工程效率
draft: false
---

只要开始在日常仓库里重度使用 Claude Code、Codex CLI、OpenCode 等 AI 编程代理，**传统的 `.env` 明文工作流就会瞬间变成最大安全短板**：排障时代理顺手读进上下文、执行命令点一次“不再询问”把密码写进本地配置、构建日志不经意回显 Token，一次误提交就足以让生产数据库和云账号裸奔。

站在 **2026 年 12 月底**，开源密钥管理与扫描生态刚完成一轮关键跃迁，彻底把“人管密码”推进到**“AI 零明文接触 + 后量子默认加密”**的新阶段：

- **2026 年 12 月 1 日**，现代加密工具 **`age` 发布 `v1.4.0`**，正式将**后量子混合密钥（ML-KEM-768 + X25519 / X-Wing）设为默认**，并新增 `AGE_PQC_REQUIRED` 强制策略；
- **2026 年 12 月**，**Cloudflare 宣布收购 `Varlock`（DMNO）**并承诺继续保持 **MIT 开源与厂商中立**，让 `.env.schema` 声明式配置与 `@sensitive` 脱敏规范成为前端与边缘工程的新标配；
- **2026 年 9–12 月**，Linux 基金会托管的 HashiCorp Vault 开源分支 **OpenBao 迈入 `v2.7` 系列（最新 `v2.7.4`）**，在 TLS、PKI 与 Transit 引擎全面引入 **ML-DSA / ML-KEM 后量子算法**；
- **2026 下半年**，**Infisical `v0.167.x`** 推出 **Agent Vault（托管 MCP 网关）**，而 **`mise` 作者 `jdx` 打造的 `fnox`（`v1.54.0`）** 直接内置本地 HTTPS 凭证代理与操作系统沙箱（`bwrap` / Landlock / macOS）。

这篇实战指南衔接博客此前的三篇工程底座文章：

- 工具链层面，若你已使用 `mise` 管理多语言运行时，可对照 [2026 现代化终端工作流实战](/posts/modern-terminal-stack-2026/) 无缝接入 `fnox`；
- 运行时隔离层面，命令级与微虚拟机边界原理见 [2026 AI 编程代理沙箱隔离实战](/posts/ai-agent-sandbox-guide-2026/)；
- 流水线注入层面，CI 密钥权限边界与 `pull_request_target` 防护详见 [2026 现代开源 CI/CD 与构建流水线实战](/posts/ci-cd-dagger-forgejo-woodpecker-runners-2026/)。

> [!TIP]
> **给赶时间同学的一句话选型结论**：
> - **只想立刻阻止 AI 编程代理偷看或误读 `.env`**：上 **`Varlock v1.26`（Schema + `@sensitive` 脱敏）**，配合 **`fnox v1.54`（`fnox proxy run` 占位符代理）**，零服务端运维成本；
> - **小团队 / 个人项目做 GitOps 配置入库**：选 **`SOPS v3.13.3` + `age v1.4.0`**，只加密叶子值，代码审阅 Diff 清晰且默认抗量子；
> - **中大型团队需要 Web UI、RBAC、动态密钥轮换与托管 MCP 网关**：选 **Infisical `v0.167.x`**（MIT 核心 + 可选企业版/Homelab 许可）；
> - **企业级基础设施、内部 PKI、Transit 加密服务与合规后量子演进**：选 **OpenBao `v2.7.4`**（纯 MPL-2.0，零商业许可锁）。
> - **无论选哪套，仓库提交前必挂双道防线**：**Gitleaks `v8.30.1`**（极速拦截，已修复 CVE-2026-63728）+ **TruffleHog `v3.101.0`**（活跃 API 验真）。

---

## 一、为什么 2026 年的 `.env` 泄漏风暴比往年更危险？

2026 年，安全研究机构 Apiiro 对 GitHub 公开仓库的专项扫描揭示了一个极易被开发者忽略的盲区：**AI 编程代理不仅会读 `.env`，还会把你亲手输入过的明文凭证写进隐藏配置里**。

最典型的翻车路径是 Claude Code 的**“Yes, and don't ask again（不再询问）”**机制：

1. 代理执行一条携带内联凭证的调试命令（如 `PGPASSWORD=... psql`、`mysql -p...` 或 `sshpass -p`）；
2. 开发者为了减少审批打扰点了“不再询问”；
3. 工具将**整条带明文密码的命令**原样固化到项目目录 `.claude/settings.local.json`；
4. 该文件默认仅写入本机全局 `~/.gitexcludes`，**而不会自动写入仓库根目录 `.gitignore`**——一旦强行 `git add -f`、跨机同步或打包容器镜像，凭证直接外泄。

Apiiro 在公开仓库中检出数万份 `.claude/settings.local.json`，其中超过 **1,100 份文件包含真实生产凭证**（数据库密码、云服务 Key、SSH 登录口令等）。更棘手的是，**通用高熵/前缀扫描器漏报了约五分之一的泄漏文件**——因为普通密码藏在常规 Shell 参数里，既没有 `AKIA...` 固定前缀，也没有极高香农熵。

![2026 开发者与 AI Agent 四层零泄漏密钥架构全景图](./01-agent-secrets-four-layers.webp)

要把这道口子彻底堵死，不能只靠“提醒大家别提交 `.env`”，而是要把密钥生命周期拆解为**四道正交防线**：

1. **契约与脱敏层（Varlock）**：Git 里只留 `.env.schema`，AI 只看得到字段名、类型约束与是否必填，永远碰不到敏感值；
2. **GitOps 密文层（SOPS + `age v1.4.0`）**：必须随仓库流转的配置文件用后量子混合密钥只加密 Value，Key 仍可 Diff 审查；
3. **运行时代理与保险库层（`fnox` / Infisical / OpenBao）**：本地代理与 MCP 网关按域名、HTTP 方法与路径动态替换占位符，服务端签发短期动态凭证并自动轮换；
4. **左移扫描与验真层（Gitleaks + TruffleHog）**：Pre-commit 与 CI 双重兜底，同时覆盖传统代码与 AI 代理隐藏配置文件。

---

## 二、五大核心工具横评：能力边界、许可协议与最新里程碑

先将 2026 年 12 月底最值得选型的六组工具（含扫描双雄）拉齐在同一张矩阵中：

| 工具 / 方案 | 最新参考版本（2026.12） | 开源协议 | 定位层级 | 关键 2026 能力亮点 | 适用场景 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`Varlock`** | `v1.26.0`（12 月初） | **MIT** | 契约与脱敏层 | `.env.schema`、`@sensitive`、`varlock load --agent` 脱敏 JSON；已被 Cloudflare 收购仍保持开源中立 | 所有 JS/TS、全栈及 Cloudflare Workers 项目 |
| **`fnox`** | `v1.54.0` | **MIT** | 编排与本地代理层 | Rust 单二进制、`fnox.toml` 多后端聚合、**`fnox proxy run` 零明文代理**、OS 沙箱与 `fnox mcp` | 个人开发者、重度 AI 编程代理与 `mise` 用户 |
| **`SOPS` + `age`** | `v3.13.3` + `v1.4.0` | **MPL-2.0** / BSD | GitOps 密文层 | `age v1.4.0` 默认后量子混合密钥（X-Wing）、按字段加密保留 YAML/JSON/ENV 结构 | 轻量自建、Kubernetes/Docker GitOps 仓库 |
| **`Infisical`** | `v0.167.x`（Core） | **MIT 核心** + `ee/` | 集中平台 + Agent 网关 | Web UI、SSE 实时推送、动态密钥轮换、**Agent Vault 托管 MCP 网关**与 `@infisical/mcp` | 中小至大型研发团队、多环境协同与 Agent 平台 |
| **`OpenBao`** | `v2.7.4` | **MPL-2.0** | 企业级保险库 / KMS | Linux 基金会托管、Vault API 兼容、**ML-DSA / ML-KEM 后量子 TLS/PKI/Transit**、Namespace 隔离 | 政企/金融合规、内部 CA/PKI 与大规模集群 |
| **`Gitleaks` / `TruffleHog`** | `v8.30.1` / `v3.101.0` | **MIT** / AGPL-3.0 | 扫描与验真防线 | Gitleaks 修复 **CVE-2026-63728** 极速拦截；TruffleHog 活跃 API 验真（`ghs_` / Twilio 等） | 全团队 Pre-commit 钩子与 CI/CD 强制门禁 |

---

## 三、本地开发与 AI 代理零明文双雄：Varlock + fnox 实战

如果你明天就要把团队或个人笔记本切到“AI 代理永远读不到真实 Key”的状态，**成本最低、见效最快的组合就是 `Varlock` + `fnox`**——不需要部署任何数据库或常驻服务。

### 1. Varlock v1.26：用 `.env.schema` 取代危险的 `.env.example`

过去我们把 `.env.example` 提交进 Git，却靠开发群口口相传维护 `.env`。**Varlock 把配置契约升级为可校验、可脱敏、可接插件的 `.env.schema`**：

```ini
# .env.schema（安全提交进 Git，AI 代理可直接阅读）
# @plugin(@varlock/1password-plugin)
# ---

# @type=url
API_URL=https://api.example.com

# @required @sensitive @type=string(startsWith=sk_)
# @docs(https://docs.example.com/api-keys)
SERVICE_API_KEY=op("op://prod/service/api-key")
```

常用命令可以直接放进开发流程或 AI 代理的 `AGENTS.md` 约定里：

```bash
# 校验配置完整性并输出人类可读摘要
varlock load

# Agent 安全模式：输出 JSON 且自动对所有 @sensitive 字段脱敏
varlock load --agent

# 运行任意语言进程并安全注入解析后的环境变量（无需依赖 .env 落盘）
varlock run -- node server.js
varlock run -- python app.py

# Cloudflare Workers 场景：自动拆分普通 var 与 Encrypted Secret
varlock-wrangler dev
varlock-wrangler deploy
```

> [!IMPORTANT]
> **切记区分 `@sensitive` 的边界**：不要依赖变量名里是否包含 `KEY` 或 `TOKEN` 的模糊猜测。凡是不能进入日志、终端回显、浏览器 Bundle 或 LLM 上下文的值，必须在 `.env.schema` 中显式标注 `@sensitive`；并在构建脚本中统一走 `varlock run --` 或 `varlock-wrangler`。

### 2. fnox v1.54：给 AI 代理套上“占位符 HTTPS 凭证代理”

很多场景下，AI 编程代理不仅要“不读 `.env`”，它还确实需要调用 GitHub API、部署 API 或大模型接口。如果直接把真实 Token 放进代理进程的环境变量，一句 `env`、`printenv` 或提示词注入就能把密钥原封不动带出。

**`fnox` 的杀手锏是 `fnox proxy run`**——它把“持有凭证”和“发起请求”彻底拆开：

![fnox 本地 HTTPS 凭证代理与零明文注入时序图](./02-fnox-proxy-zero-leak-flow.webp)

先安装 `fnox`（macOS 强烈推荐用 `mise` 或官方预编译包）：

```bash
# 推荐：与 mise 同生态，macOS 下代码签名稳定，避免升级后重复弹 Keychain 授权
mise use -g fnox

# 备选：Rust Cargo 安装
cargo install fnox --locked

# 或 Homebrew（若频繁使用 macOS Keychain 提供商，优先选择 mise）
brew install fnox
```

接着在仓库根目录编写可安全入库的 **`fnox.toml`**：

```toml
[providers.op]
type = "1password"

[secrets]
GITHUB_TOKEN = { provider = "op", value = "GitHub/agent-token", env = false }

[proxy]
# 默认严格模式：没有显式匹配规则的出站域名一律阻断
egress = "strict"
# 启用 OS 级文件系统只读沙箱（Linux bwrap/Landlock，macOS 对应后端）
sandbox = true
sandbox_readable = ["~/.local/share/mise", "~/.cargo", "~/.gitconfig"]

[[proxy.rules]]
secret = "GITHUB_TOKEN"
domain = "api.github.com"
header = "authorization"
methods = ["GET", "POST", "PATCH"]
paths = ["/repos/example-org/**"]
```

启动受保护的 AI 编程代理会话：

```bash
# 预先校验代理规则（不触发密钥解密，适合 CI 自检）
fnox proxy rules

# 在凭证代理 + 文件系统沙箱下启动代理 CLI（代理进程只拿到占位符）
fnox proxy run -- claude
```

除此之外，`fnox` 还提供 **`fnox mcp`**（通过 `stdio` 暴露受控的 `get_secret`、`exec`、`request_secret` 工具）。在 `fnox proxy run` 内部拉起 `fnox mcp` 时，即便模型主动请求执行命令，真实凭证依旧停留在代理进程边界内，无法回流至对话上下文。

---

## 四、GitOps 密文层：SOPS v3.13.3 + age v1.4.0 后量子实战

如果项目只需要几个加密配置文件跟着 Git 走（比如 Docker Compose、Helm Values 或 Homelab `.env`），搭一套常驻 Vault 反而过度设计。**`SOPS` + `age` 依然是 GitOps 世界最优雅的组合**，而且在 **2026 年 12 月 1 日 `age v1.4.0` 发布后**，它默认就具备了抗“先收集后解密（Harvest Now, Decrypt Later）”的后量子能力。

```bash
# 1. 生成后量子默认密钥对（age v1.4.0 默认生成 ML-KEM-768 + X25519 混合密钥）
age-keygen -o ~/.config/sops/age/keys.txt

# 2. 在严格合规环境强制要求后量子密钥（拒绝旧式纯 X25519）
export AGE_PQC_REQUIRED=1
```

在仓库根目录创建 **`.sops.yaml`**（填入 `age-keygen` 输出的公钥）：

```yaml
creation_rules:
  # 匹配仓库内所有 *.enc.yaml / *.enc.yml 文件
  - path_regex: \.enc\.ya?ml$
    age: >-
      age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8p
```

日常创建、编辑与运行期解密（私钥绝不进仓库，CI 或服务器仅通过只读 Secret 挂载）：

```bash
# 自动打开编辑器；保存时仅加密叶子 Value，保留 Key 名方便 PR Review
sops secrets.enc.yaml

# 仅在内存或启动管道中解密，尽量避免明文落盘
sops decrypt secrets.enc.yaml > /dev/null
```

> [!TIP]
> **与 `age` 旧密钥混用的过渡提示**：升级到 `age v1.4.0` 后，遇到历史纯 X25519 密钥会触发警告提示。建议先在开发机和 CI 新建后量子接收方公钥，用 `sops updatekeys` 滚动重加密密文，再开启 `AGE_PQC_REQUIRED=1`。

---

## 五、团队与企业集中平台：Infisical v0.167 vs OpenBao v2.7.4

当团队规模扩大到多环境（dev / staging / prod）、多云、跨服务轮换密钥，甚至需要统一管理成百上千个 AI Agent 的外部工具授权时，就需要升级到集中式密钥平台。

![2026 密钥管理方案四维决策矩阵与选型路径图](./03-secrets-stack-decision-matrix.webp)

### 1. Infisical `v0.167.x`：现代研发团队与 Agent Vault 首选

Infisical 最大的优势在于**“开发体验极佳 + 原生面向 AI Agent”**。除了直观的 Web 控制台、RBAC、SSE 实时密钥推送与自动轮换（支持本地账号与第三方 API Key），它直接推出了两大 Agent 能力：

- **Agent Vault（托管 MCP 网关）**：为 AI 客户端暴露单一受控 `/mcp` 端点，当 Agent 调用 GitHub、Notion、Linear 等集成工具时，网关在代理层动态注入凭证，Agent 自身零明文持有；
- **官方 `@infisical/mcp` 服务器**：绑定 Machine Identity（如 Universal Auth）与最小权限角色，按需受控访问密钥与证书接口。

> [!WARNING]
> **看清 Open-Core 许可边界**：Infisical 的核心平台代码为 **MIT 许可**，但 `ee/` 目录下的高级企业治理功能属于专有许可（需要商业订阅或申请免费的 Homelab 许可）。如果团队要求 100% 纯开源零商业授权限制，应优先评估 OpenBao。

### 2. OpenBao `v2.7.4`：纯 MPL-2.0 保险库与后量子 PKI 底座

作为 Linux 基金会托管的 Vault 社区分支，**OpenBao `v2.7` 系列在 2026 年 9 月至 12 月补齐了极硬核的企业级能力**：

- **全面拥抱 NIST FIPS 204 后量子密码学**：在 TLS 监听器、PKI 证书引擎、证书认证与 Transit 加密引擎中原生支持 **ML-DSA（`mldsa-44`、`mldsa-65`、`mldsa-87`）** 与 **ML-KEM**；
- **注意一项已知限制**：由于 Go 标准生态对 ML-DSA OCSP 的原生支持限制，使用 ML-DSA 类型的发行方（Issuer）目前在 OCSP 能力上存在约束，上线前需按业务吊销需求选择 CRL 或传统/混合过渡方案；
- **纯开源高阶能力**：集成 Raft 存储、Namespace 密封隔离与外部 KMS/HSM 自动解封插件全部开放于 MPL-2.0 之下。

可直接跑通的 **OpenBao 本地体验 `config/openbao.hcl`**：

```hcl
ui = true

listener "tcp" {
  address     = "0.0.0.0:8200"
  # 仅限本机体验；生产环境必须置 0 并挂载正式 TLS 证书（可启用 PQC）
  tls_disable = 1
}

storage "raft" {
  path    = "/openbao/file"
  node_id = "raft_node_1"
}

api_addr      = "http://localhost:8200"
cluster_addr  = "http://127.0.0.1:8201"
disable_mlock = true
```

配套的 **`docker-compose.yml`**：

```yaml
services:
  openbao:
    image: openbao/openbao:2.7.4
    container_name: openbao-server
    restart: unless-stopped
    command: server
    ports:
      - "127.0.0.1:8200:8200"
    environment:
      BAO_ADDR: "http://127.0.0.1:8200"
    volumes:
      - ./config/openbao.hcl:/openbao/config/openbao.hcl:ro
      - openbao-data:/openbao/file
    healthcheck:
      test: ["CMD-SHELL", "bao status >/dev/null 2>&1; [ $$? -ne 1 ]"]
      interval: 30s
      timeout: 10s
      retries: 5
      start_period: 15s

volumes:
  openbao-data:
```

启动并初始化（**注意端口仅绑定 `127.0.0.1`，杜绝公网裸奔**）：

```bash
docker compose up -d
docker exec -it openbao-server bao operator init
# 按初始化输出阈值（默认 5 选 3）执行解封
docker exec -it openbao-server bao operator unseal <unseal-key-1>
docker exec -it openbao-server bao operator unseal <unseal-key-2>
docker exec -it openbao-server bao operator unseal <unseal-key-3>
```

---

## 六、复盘 CVE-2026-63728 与 AI 泄漏研究：五条生产安全红线

把工具装齐只是起点，2026 年的真实安全事件证明：**扫描器自身和代理隐藏文件同样可能成为泄密出口**。

- **CVE-2026-63728（Gitleaks 模板注入漏洞）**：低于 `8.30.1` 的 Gitleaks 若使用受外部影响或不受信任的自定义报告模板，攻击者可滥用非密闭的 **Sprig 模板函数** 读取宿主环境变量并外传 CI 凭证。**修复方式：立即升级至 `gitleaks >= v8.30.1`**，且绝不在 CI 中直接加载来自外部 PR 的报告模板。
- **TruffleHog `v3.101.0`（2026-12-22 发布）**：负责补齐 Gitleaks 的“误报与漏判”盲区，支持 GitHub App `ghs_` Token、Twilio 与 Unicode 解码后实时 API 验真；但需注意它默认走 AGPL-3.0，作为独立 CLI/CI 门禁运行最省心。

![2026 密钥管理与 AI 代理防泄漏五条生产安全红线](./04-secrets-security-redlines.webp)

以下是团队今天就能落地检查的 **5 条生产安全红线**：

1. **代理零直读红线**：在每个仓库根目录显式将 `.env*`、`.claude/settings.local.json`、`mcp.json`（含本地 Token 版）写入 `.gitignore`，并配置代理拒绝规则禁止读取真实密钥文件；**绝对不要只依赖本机 `~/.gitexcludes`**。
2. **代理层注入红线**：让 AI 代理调用外部 API 时，优先使用 **`fnox proxy run`（`egress = "strict"`）** 或 **Infisical Agent Vault** 做域名/路径级占位符替换，绝不把高权限静态 Token 直接塞进 `env`。
3. **扫描器补盲与升级红线**：CI 与 Pre-commit 升级到 **`gitleaks v8.30.1+`**（封堵 CVE-2026-63728），并补充针对 Shell 内联凭证的自定义正则（如 `PGPASSWORD=`、`sshpass -p`、`mysql -p` 及数据库 URI），弥补通用熵检测漏报率约 20% 的盲区。
4. **先轮换后删史红线**：一旦发现密钥曾写入 `.claude/settings.local.json`、对话记录或 Git 历史，**第一动作永远是立即吊销并轮换凭证**，再清理工作区与提交历史——“删掉文件”对已经被自动化爬虫抓走的 Key 毫无意义。
5. **最小权限与后量子基线红线**：CI/CD 机器身份一律改用短期 OIDC / Universal Auth 动态签发；新生成的 GitOps 密钥统一采用 **`age v1.4.0` 后量子混合密钥**；OpenBao 容器仅监听内网/回环并配置正式 TLS，严禁将管理端口裸露在 `0.0.0.0` 公网。

---

## 七、30 分钟落地迁移清单

按风险从高到低，今天就能分四步完成升级：

| 阶段 | 耗时 | 落地动作 | 验收标准 |
| :--- | :--- | :--- | :--- |
| **第 1 步：止血** | 5 分钟 | 将 `.env*`、`.claude/settings.local.json` 补入仓库 `.gitignore`，排查历史提交与本地代理缓存 | `git check-ignore -v .claude/settings.local.json` 命中仓库规则 |
| **第 2 步：加闸** | 10 分钟 | 本地与 CI 接入 `gitleaks v8.30.1+`（含 Shell 内联凭证正则）与 `trufflehog v3.101.0` | 构造假 `PGPASSWORD=testpass123` 测试提交被准确拦截 |
| **第 3 步：脱敏** | 10 分钟 | 用 `Varlock v1.26` 建 `.env.schema` 并标明 `@sensitive`，接 `fnox proxy run` 启动代理 CLI | `varlock load --agent` 不再输出任何明文；代理 `env` 仅见占位符 |
| **第 4 步：进阶** | 按需 | GitOps 仓库切 `SOPS v3.13.3 + age v1.4.0`；团队级上 `Infisical` 或 `OpenBao v2.7.4` | 新密钥均为 PQC 默认格式，静态长效 Token 逐步清零 |

```bash
# 快速自检示例：确认仓库级忽略规则已生效，并用 gitleaks 扫描当前目录
git check-ignore -v .env .claude/settings.local.json
gitleaks version
gitleaks detect --source . --no-git
```

当你不再把“保护密钥”寄托在人类小心翼翼和代理自觉遵守提示词上，而是把它交给**契约脱敏、本地占位符代理、后量子密文与强制 CI 扫描**组成的确定性边界，团队才能真正安心地把 AI 编程代理放进日常核心研发流水线。

---

### 参考资料与官方文档

- [OpenBao 官方文档与 v2.7 发布说明（PQC ML-DSA / ML-KEM）](https://openbao.org/)
- [Infisical Agent Vault 与 `@infisical/mcp` 官方文档](https://infisical.com/docs)
- [`getsops/sops` GitHub Releases（v3.13.3）](https://github.com/getsops/sops/releases)
- [`age` Encryption v1.4.0 后量子默认发布说明](https://age-encryption.org/)
- [`jdx/fnox` 官方文档（Credential Proxy & MCP Server）](https://fnox.jdx.dev/)
- [Cloudflare 收购 Varlock 公告与 MIT 开源承诺](https://blog.cloudflare.com/)
- [NVD CVE-2026-63728（Gitleaks < 8.30.1 模板注入）](https://nvd.nist.gov/vuln/detail/CVE-2026-63728)
- [Apiiro：`.claude/settings.local.json` 公开仓库密钥泄漏专项研究](https://apiiro.com/)
