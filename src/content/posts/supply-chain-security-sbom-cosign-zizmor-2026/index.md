---
title: 2026 软件供应链安全与 CI/CD 加固实战：Trivy 投毒之后，Syft/Grype、OSV-Scanner v2.8、Cosign v3.1 与 zizmor v1.33 深度选型
published: 2026-12-29T14:00:56+08:00
description: "2026 年接连爆发 Trivy（CVE-2026-33634）、Axios npm、LiteLLM v1.107.0 与 Shai-Hulud 蠕虫等供应链大案，连安全扫描器自己都被投毒。本文基于 2026 年 12 月最新稳定生态（Trivy v0.77.0、Syft v1.58.0 + Grype v0.124.0、OSV-Scanner v2.8.1、Sigstore Cosign v3.1.7 与 zizmor v1.33.1），用 4 张中文图解拆透四层纵深防线、依赖冷却期配置、SHA 锁死与 Keyless 无密钥验签实战，以及生产 CI/CD 五条安全红线。"
image: "./cover.webp"
tags: ["供应链安全", "SBOM", "Cosign", "zizmor", "OSV-Scanner"]
category: 工程效率
draft: false
---

过去很长一段时间，团队理解的“软件供应链安全”基本等同于一句话：**在 CI 里挂一个 `trivy-action@v0.x`，扫出高危 CVE 再修。** 但 **2026 年接连发生的四起标志性供应链大案**，把这套“单点扫描器 + 浮动标签”的旧范式彻底击穿了：

1. **安全扫描器本身被投毒（`CVE-2026-33634`，2026 年 3 月 19 日）**：因前序凭据轮换未原子化完成，攻击者强推篡改了 `aquasecurity/trivy-action` 77 个历史 Tag 中的 76 个、替换了 `aquasecurity/setup-trivy` 的全部版本 Tag，并发布被植入窃密载荷的 Trivy `v0.69.4`（随后在 3 月 22 日短暂出现恶意 Docker Hub 镜像 `v0.69.5` / `v0.69.6`）。恶意代码在漏洞扫描**还没启动前**就直接从 CI 内存抓取云密钥、SSH 私钥与 GitHub Secrets；
2. **亿级周下载包遭账号接管（Axios npm，2026 年 3 月 30 日）**：维护者账号邮箱被篡改后，恶意版本 `1.14.1` 与 `0.30.4` 注入 `plain-crypto-js@4.2.1`，借助 `postinstall` 钩子投递跨平台木马并自删痕迹；
3. **自传播蠕虫席卷双生态（Shai-Hulud / Hades，2026 年中）**：窃取 npm / PyPI / GitHub Token 后自动向受害者名下其余包发布投毒版本，并借 Python `.pth` 启动钩子在安装瞬间拉起多阶段载荷；
4. **合法发布流水线被重定向劫持（LiteLLM `v1.107.0`，2026 年 10 月 21 日）**：攻击者借助泄露的 GitHub CLI OAuth Token 将合法发布工作流指向高仿仓 `Berri-AI/litellm`（真实仓库为 `BerriAI/litellm`），让正规 CI 自动构建、签发带 `cook.pth` / `sitecustomize` 启动钩子的投毒包与镜像，PyPI 在不到 2 小时内紧急下架。

> [!WARNING]
> **先自查你的仓库是否踩过历史暴露窗口**：
> 如果你的 CI/CD 在 **2026 年 3 月 19 日至 22 日** 调用过 `aquasecurity/trivy-action`（Tag `0.0.1`–`0.34.2`）、`aquasecurity/setup-trivy`（`0.2.0`–`0.2.6`）或拉取过 Trivy `v0.69.4`，务必**立即轮换该流水线可见的全部 Secrets、云密钥与 Registry Token**，并排查账号下是否出现异常公开仓库 `tpcp-docs`。若曾安装过 `axios@1.14.1` / `0.30.4` 或 `litellm@1.107.0`，同样按主机与凭据已失陷处理。

在展开具体架构前，建议结合站内这几篇上下游专题一起阅读：

- **CI/CD 引擎与 Runner 隔离选型**：[2026 现代开源 CI/CD 与构建流水线实战：Dagger v1.0、Forgejo Actions、Woodpecker CI v3.20 与第三方 Runner 深度选型](/posts/ci-cd-dagger-forgejo-woodpecker-runners-2026/)；
- **开发者与 Agent 零泄漏密钥管理**：[2026 开发者与 AI Agent 零泄漏密钥管理实战：OpenBao v2.7、Infisical、SOPS + age v1.4、fnox 与 Varlock 深度选型](/posts/secrets-management-openbao-infisical-sops-fnox-varlock-2026/)；
- **LiteLLM 投毒案例与网关侧验签实践**：[2026 开源 AI Gateway 网关选型与安全实战：LiteLLM v1.115、Bifrost v2.9、Portkey 与供应链防线](/posts/ai-gateway-litellm-bifrost-portkey-2026/)；
- **现代包管理器原生生态**：[2026 Python 工程工具链大一统实战：Astral 全家桶 uv + Ruff + ty 1.0](/posts/astral-python-toolchain-2026/) 与 [2026 前端工程工具链大一统实战：Vite 8 + Rolldown + Oxc + Vite+ 1.0](/posts/vite-plus-frontend-toolchain-2026/)。

> [!TIP]
> **赶时间的一句话落地方案**：
> - **今天就做（1 小时）**：全仓把所有第三方 GitHub Actions 从 `@v*` / `@main` 切换为 **40 位完整 Commit SHA**，并给 `pnpm` / `npm` / `uv` 开启 **1–7 天依赖冷却期**；
> - **PR 与 CI 门禁组合**：**`zizmor v1.33.1`**（审计 GitHub Actions 工作流本身）+ **`OSV-Scanner v2.8.1`**（Lockfile 漏洞扫描与 `fix` 最小升级路径）；
> - **镜像与 SBOM 组合**：**`Syft v1.58.0` + `Grype v0.124.0`**（SBOM 生成与漏洞扫描解耦，务必升级至 DB v6）；若继续用 **`Trivy v0.77.0`**，其 Action 必须升级至 `v0.35.0+`（推荐带 `v` 前缀的 `v0.36.0+`）并锁死 SHA；
> - **发布与准入验签**：**`Sigstore Cosign v3.1.7`**（Keyless OIDC 无密钥签名 + SBOM Attestation + Trusted Root 验签），部署端只放行不可变 `@sha256:...` Digest。

---

## 一、复盘 2026：为什么“只扫 CVE”已经防不住供应链攻击

2026 年的供应链攻击有一个极其鲜明的共同点：**攻击者不再费力挖一个 0-day 内存漏洞，而是直接潜入“你最信任的那条自动化链路”。** 下图拆解了四起真实案件的攻击链路与传统防线的失效点：

![2026 软件供应链四起代表性攻击链路复盘](./01-supply-chain-threat-landscape-2026.webp)

把这四起事件放在一起看，传统“只在构建完跑一次漏洞扫描”的做法有四个致命盲区：

1. **盲区一：漏洞库滞后于零时投毒。** 恶意包从发布到被社区发现、下架、录入 CVE/OSV，通常有 **2–24 小时窗口**；如果团队追求“永远追最新 minor/patch”，CI 会在毒药刚上架的第一分钟就替攻击者完成投递。
2. **盲区二：工作流引用了可变标签（Mutable Tags）。** `uses: org/action@v1` 看似锁了主版本，本质上只是指向一个可被强推覆盖的 Git 指针。Trivy 事件已经证明，**哪怕是最知名的安全厂商，一旦维护者 Token 未原子轮换，76 个历史 Tag 也能在一瞬间集体变节。**
3. **盲区三：安装期脚本与启动钩子绕过代码审查。** npm 的 `postinstall` 与 Python 的 `.pth` / `sitecustomize` 会在**甚至没有 `import` 该库**时就直接执行代码，把环境变量、SSH 密钥和本地凭据一扫而空。
4. **盲区四：扫描、构建与发布没有加密溯源闭环。** 如果构建产物缺少可验证的签名与 SBOM 证明（Attestation），哪怕仓库源码完全干净，镜像仓库或上游发布流程被掉包（如 LiteLLM 高仿仓劫持），下游部署依然会照单全收。

---

## 二、2026 CI/CD 供应链四层纵深防御架构

面对“投毒前移到信任链最上游”的现实，单靠换一款扫描器解决不了问题。工程上更稳妥的做法是搭起**四层互相兜底的纵深防线**：

![2026 CI/CD 供应链四层纵深防御架构](./02-four-layer-defense-architecture-2026.webp)

每一层只解决一个明确边界，互不替代：

- **L1 依赖准入层（防零时投毒）**：依靠包管理器的原生冷却期（Release Age Cooldown）强制忽略刚发布 1–7 天的新版本，把“第一时间踩雷”变成“等全网与安全雷达先帮你排雷”。
- **L2 流水线静态加固层（防 CI 劫持）**：用 `zizmor` 在 PR 合并前离线审计 `.github/workflows/`，拦截未锁 SHA 的 Action、表达式模板注入、过宽的 `GITHUB_TOKEN` 权限以及危险触发器。
- **L3 资产盘点与漏洞扫描层（双引擎互补）**：将 **SBOM 资产清单（`Syft`）** 与 **漏洞比对（`Grype` / `OSV-Scanner` / `Trivy`）** 解耦。一旦爆发某条供应链事件，团队能在数秒内基于已归档的 SPDX/CycloneDX SBOM 反查“全公司到底哪些镜像含受影响包”，而不必重新拉起所有容器重扫。
- **L4 签名溯源与准入验签层（防产物掉包）**：借助 **Sigstore Cosign v3.1** 基于 GitHub Actions OIDC 完成 Keyless 无密钥签名与 SBOM Attestation，并在 Kubernetes 或部署脚本中强校 Digest、签名身份与 Trusted Root。

---

## 三、五大开源供应链安全工具深度选型（2026 年 12 月基线）

下表和图解拉齐了五套主力开源工具在 **2026 年 12 月**的真实稳定版本、许可协议、核心强项与 2026 年必须知晓的安全/升级节点：

![五大开源供应链安全工具定位与能力对照](./03-scanner-and-signing-tool-matrix-2026.webp)

| 工具 | 最新稳定基线（2026-12） | 语言与协议 | 核心职责 | 2026 关键升级与安全注意点 |
| :--- | :--- | :--- | :--- | :--- |
| **Trivy** (`aquasecurity/trivy`) | **`v0.77.0`**（2026-12-01） | Go · Apache 2.0 | 全能扫描器：镜像 / 文件系统 / IaC / K8s / Secret / SBOM | 2026-03-19 发生 `CVE-2026-33634`（已入 CISA KEV）；**严禁用 `v0.69.4`**，`trivy-action` 必须升至 `v0.35.0+` / `v0.36.0+`（统一 `v` 前缀）且**锁死 SHA** |
| **Syft + Grype** (`anchore/*`) | **Syft `v1.58.0`** / **Grype `v0.124.0`** | Go · Apache 2.0 | Syft 生成 SPDX / CycloneDX SBOM 与 `attest`；Grype 消费 SBOM 做漏洞匹配与 VEX 降噪 | **Grype DB Schema v5 已于 2026-03-06 正式 EOL**，`v0.88.0` 以下客户端不再收到漏洞库更新；新版支持 CSAF VEX 与 `ProvideFromReader` 内存流 |
| **OSV-Scanner** (`google/osv-scanner`) | **`v2.8.1`**（2026-12-21） | Go · Apache 2.0 | 基于 `OSV.dev` 与 `osv-scalibr` 的深度 SCA、分层镜像扫描与自动修复建议 | 内置 `osv-scanner fix` 计算最小升级路径；支持 pnpm v9 dev 依赖组与 `--x-exclude`；`v2.8.1` 修复 Apple M5 系列启动 `SIGSEGV` |
| **Cosign** (`sigstore/cosign`) | **`v3.1.7`**（2026-12-17） | Go · Apache 2.0 | OCI 镜像/制品无密钥签名、SBOM 证明与离线验签 | v3 默认启用新 Bundle、`--trusted-root`、`--signing-config`；`v3.1.7` 新增 ECDSA P-384 与 `--rekor-threshold`；**须 `>= v2.6.2` / `>= v3.0.4` 以修复 `CVE-2026-22703`** |
| **zizmor** (`zizmorcore/zizmor`) | **`v1.33.1`**（2026-11-22） | Rust · MIT | GitHub Actions / pre-commit / Dependabot 静态安全审计 | 默认根感知输入收集、数据流级模板注入分析、LSP 与 `--fix`；**避开 `1.27.0`（`CVE-2026-102289` debug 日志可能打印明文 Token，`1.28.0+` 已修）** |

> [!IMPORTANT]
> **切勿忽视 `CVE-2026-22703`（Cosign 验签绕过）**：
> 在未修补的 Cosign（`<= v2.6.1` 与 `<= v3.0.3`）中，当用户通过 `--trusted-root` 或 TUF 自动拉取根信任材料且未显式传入 `SIGSTORE_REKOR_PUBLIC_KEY` 时，特制的签名 Bundle 即使内嵌的 Rekor 透明日志条目根本不匹配目标制品的 Digest、签名或公钥，也可能通过校验。**任何依赖 Cosign 做生产准入的团队，请立刻确认二进制与 Action 版本均不低于 `v3.0.4`（建议直接跟进 `v3.1.7`）。**

---

## 四、可复制的实战加固配置（四层逐步落地）

下面给出四层防线中**可直接复制到真实仓库**的最小可用配置。所有命令均可按需单层接入，不必一次性重构整条流水线。

### 1. L1：给 `pnpm`、`npm` 与 `uv` 开启依赖冷却期

2026 年三大主流包管理器都已原生支持发布冷却期，**唯一容易踩坑的是时间单位各不相同**（`pnpm` 用分钟，`npm` 用天，`uv` 用时长或 RFC 3339 时间戳）：

**`pnpm-workspace.yaml`**（`pnpm v10.16.0+` 引入，`v11+` 默认 `1440` 分钟即 1 天）：

```yaml
# 单位：分钟（10080 分钟 = 7 天）
minimumReleaseAge: 10080
minimumReleaseAgeStrict: true
# 仅在应急修复已知严重 CVE 时，精准放行单个包和版本号
minimumReleaseAgeExclude:
  - 'example-security-patch@1.2.3'
```

**`.npmrc`**（`npm v11.10.0+` 引入，注意与旧参数 `--before` 互斥）：

```ini
# 单位：天
min-release-age=7
```

应急热修时可单次覆盖，而不必修改仓库策略：

```bash
npm install --min-release-age 0 package-name@fixed-version
```

**`pyproject.toml`**（Python `uv`）：

```toml
[tool.uv]
# 支持相对时长（如 "7 days" / "24 hours" / "P7D"）或精确 RFC 3339 时间戳
exclude-newer = "7 days"
```

> [!TIP]
> **冷却期设多久最合理？** 团队内部高频迭代的依赖建议先从 **1–3 天（`1440`–`4320` 分钟）** 起步，核心生产镜像与鉴权/加密依赖拉到 **7 天**。绝大多数公开投毒事件（包括 LiteLLM `v1.107.0` 的 `< 2 小时` 下架与 Axios 恶意版本）都能被 24 小时冷却期直接挡在门外。

### 2. L2：用 `zizmor v1.33.1` 审计并修复 GitHub Actions 工作流

`zizmor` 是 Rust 编写的单二进制工具，**离线运行、秒级出结果**，非常适合同时塞进本地 pre-commit 和 CI 门禁：

```bash
# 安装最新稳定版（macOS / Homebrew 示例）
brew install zizmor

# 1) 纯离线审计当前仓库的全部工作流、Dependabot 与 pre-commit 配置
zizmor --offline --persona=regular .

# 2) 按审计师级别做深度排查（CI 可加 --min-severity=high 拦截高危合并）
zizmor --persona=auditor --format=sarif . > zizmor.sarif

# 3) 对安全可自动修复项（如补全约束或安全改写）执行自动修复
# 注意：--fix 不能与 stdin 输入模式同时使用
zizmor --fix=safe .
```

需要联网查上游 Action 元数据或钉死最新 Commit SHA 时，注意**显式锁定高版本 `zizmor`（`>= v1.28.0`，推荐 `v1.33.1`）**，并尽量避免在公开 CI 日志中开启显式 debug 级别输出（规避 `CVE-2026-102289` 的 Token 泄露历史模式）。

一份加固后的最小 GitHub Actions 工作流骨架长这样（**务必把占位符替换为经过校验的 40 位完整 Commit SHA，并用注释保留可读版本号**）：

```yaml
name: ci-supply-chain

on:
  pull_request:
  push:
    branches: [main]

# 全局默认最小权限，按 job 按需显式提权
permissions:
  contents: read

jobs:
  audit-workflows:
    runs-on: ubuntu-latest
    steps:
      # 生产中请将 <40位完整CommitSHA> 替换为经过核验的不可变提交哈希
      - uses: actions/checkout@<40位完整CommitSHA> # v4
        with:
          persist-credentials: false

      - name: Run zizmor workflow audit
        run: |
          zizmor --offline --persona=regular .
```

几个立竿见影的加固习惯：
- `persist-credentials: false`：防止后续第三方步骤从 `.git/config` 读走 `GITHUB_TOKEN`；
- 绝不在 `pull_request_target` 里检出并执行外部 PR 代码；
- 若必须使用 `aquasecurity/trivy-action`，确认升级至 **`v0.35.0+`（推荐带 `v` 前缀的 `v0.36.0+`）并锁死 40 位 SHA**，且给它单独拆 job、不挂生产发布密钥。

### 3. L3：用 `Syft v1.58` + `Grype v0.124` + `OSV-Scanner v2.8` 双引擎盘点与扫描

把 SBOM 生成与漏洞扫描拆成两步，同时用 `OSV-Scanner` 覆盖源码 Lockfile 与引导式修复，是目前误报最少、迁移成本最低的组合：

```bash
IMAGE="ghcr.io/your-org/your-app@sha256:<真实镜像Digest>"

# 1) 生成标准 SPDX JSON 与 CycloneDX JSON 两份 SBOM 资产清单
syft scan "$IMAGE" -o spdx-json=sbom.spdx.json
syft scan "$IMAGE" -o cyclonedx-json=sbom.cdx.json

# 2) 使用 Grype（v0.124.0，DB Schema v6）消费已生成 SBOM，避免重复解包
# 若已有 OpenVEX 误报排除文件，可追加 --vex document.vex.json
grype sbom:sbom.cdx.json --fail-on high

# 3) 使用 OSV-Scanner v2.8.1 扫描项目 Lockfile 与依赖树
osv-scanner scan source -r .

# 4) 交互式或自动计算最小升级路径，修复已知漏洞
osv-scanner fix -M package-lock.json
```

如果团队还需要同时检查 Kubernetes YAML、Terraform/OpenTofu 与容器镜像中的 Secret，可以叠加 **Trivy `v0.77.0`**（但建议直接拉取校验过 Digest 的官方二进制/镜像，而不是依赖浮动 Tag）：

```bash
# 校验 Trivy 版本必须 >= v0.77.0（避开 v0.69.4 投毒版本）
trivy --version

# 扫描配置文件与 IaC 错误配置，不联网泄露本地源码
trivy config --severity HIGH,CRITICAL .
```

> [!WARNING]
> **Grype 老版本静默失效提醒**：
> 如果你的 CI 镜像缓存里还钉着低于 `v0.88.0` 的 Grype，由于 **DB Schema v5 已于 2026 年 3 月 6 日停止更新**，扫描结果可能停留在年初的旧漏洞库而不自知。务必在流水线里校验 `grype db status` 的更新时间。

### 4. L4：用 `Sigstore Cosign v3.1.7` 完成 Keyless 签名、SBOM 证明与验签

Cosign v3 将新版 **Sigstore Bundle 格式（`--new-bundle-format`）、`--trusted-root` 和 `--use-signing-config`** 设为默认行为，让离线验签与私有 Sigstore 实例部署干净了许多。

在拥有 `id-token: write` 权限的发布 job 中，直接对不可变 `@sha256:...` Digest 执行无密钥签名与 SBOM 证明（零长寿私钥落盘）：

```bash
IMAGE="ghcr.io/your-org/your-app@sha256:<真实镜像Digest>"

# 1) 无密钥签名（自动走 GitHub Actions OIDC -> Fulcio 短生命周期证书 -> Rekor 透明日志）
cosign sign --yes "$IMAGE"

# 2) 将前一步 Syft 生成的 CycloneDX SBOM 作为 in-toto Attestation 绑定到同一 Digest
cosign attest --yes \
  --type cyclonedx \
  --predicate sbom.cdx.json \
  "$IMAGE"

# 也可以直接用 Syft 原生子命令一步完成生成 + 无密钥 Attestation
syft attest --output cyclonedx-json "$IMAGE"
```

在部署前或 Kubernetes 准入控制器中，**同时校验签名身份、OIDC 签发方与透明日志阈值**（以下为 Cosign v3 推荐用法，需 `>= v3.0.4`，建议 `v3.1.7`）：

```bash
# 校验镜像签名（私有/离线环境追加 --trusted-root /path/to/trusted_root.json）
cosign verify \
  --certificate-identity="https://github.com/your-org/your-repo/.github/workflows/release.yml@refs/heads/main" \
  --certificate-oidc-issuer="https://token.actions.githubusercontent.com" \
  --rekor-threshold=1 \
  "$IMAGE"

# 校验附着的 CycloneDX SBOM 证明是否来自同一合法发布流水线
cosign verify-attestation \
  --type cyclonedx \
  --certificate-identity="https://github.com/your-org/your-repo/.github/workflows/release.yml@refs/heads/main" \
  --certificate-oidc-issuer="https://token.actions.githubusercontent.com" \
  "$IMAGE"
```

> [!IMPORTANT]
> **注意 LiteLLM 案例中的“高仿仓”陷阱**：
> `--certificate-identity` 必须写死精确的 `org/repo` 与发布工作流路径，严禁使用过宽的正则通配符（例如允许任意相似组织名 `Berri.*` 或任意分支 `@refs/.*`）。同时在组织级开启仓库规则集（Rulesets）与发布环境人工审批，确保即便某一个开发者 OAuth Token 泄露，也无法单方面重定向合法发布流水线。

---

## 五、团队落地路线图与五条生产安全红线

一次性把四层全部上满往往阻力很大；按 **“Day 1 止血 → Week 1 固化 → Month 1 闭环”** 分三步推进，ROI 最高：

![团队落地路线图与五条生产安全红线](./04-ci-hardening-decision-flow-2026.webp)

### 五条绝对不能破的生产安全红线

1. **禁用一切浮动标签**：GitHub Actions 一律锁死 **40 位完整 Commit SHA**，容器镜像从构建、签名到部署一律传递 **`@sha256:...` Digest**，禁止在生产清单中出现 `:latest` 或 `@main`。
2. **绝不无条件追新零时依赖**：全部前端/Python 仓库开启 `minimumReleaseAge` / `min-release-age` / `exclude-newer` 冷却期，紧急安全补丁必须走显式单包白名单并留存 PR 审计记录。
3. **凭据轮换必须原子化完成**：一旦发生疑似泄露，不要分批慢轮换——Trivy `CVE-2026-33634` 的二次爆发正是因为首次事件后旧 Token 未同步吊销。所有云端部署优先切换为短生命周期 OIDC 联邦身份。
4. **隔离不可信输入与高权限密钥**：普通 PR / 扫描 job 一律 `permissions: contents: read` + `persist-credentials: false`，严禁把生产发版 Token 或云端写密钥暴露给第三方扫描 Action 或 `pull_request_target` 步骤。
5. **验签必须校全信任链**：升级 Cosign 至 `>= v3.0.4`（推荐 `v3.1.7`）修复 `CVE-2026-22703`，并同时锁定 Trusted Root、`--certificate-identity` 与 `--certificate-oidc-issuer`，杜绝“有签名但签错人 / 没进正确透明日志”的假通过。

---

## 参考资料与延伸阅读

- **CVE-2026-33634（Trivy 供应链事件）与官方修复**：[CVE Record: CVE-2026-33634](https://www.cve.org/CVERecord?id=CVE-2026-33634) · [GitHub: aquasecurity/trivy Releases](https://github.com/aquasecurity/trivy/releases)（`v0.77.0`）· [GitHub: aquasecurity/trivy-action](https://github.com/aquasecurity/trivy-action)
- **Anchore Syft & Grype**：[GitHub: anchore/syft Releases](https://github.com/anchore/syft/releases)（`v1.58.0`）· [GitHub: anchore/grype Releases](https://github.com/anchore/grype/releases)（`v0.124.0` 与 DB v6 迁移说明）
- **Google OSV-Scanner**：[GitHub: google/osv-scanner Releases](https://github.com/google/osv-scanner/releases)（`v2.8.1`、`osv-scalibr` 与 `fix` 命令）
- **Sigstore Cosign**：[GitHub: sigstore/cosign Releases](https://github.com/sigstore/cosign/releases)（`v3.1.7` 与 ECDSA P-384 支持）· [Cosign v3 文档与 `CVE-2026-22703` 公告](https://docs.sigstore.dev/)
- **zizmor**：[GitHub: zizmorcore/zizmor Releases](https://github.com/zizmorcore/zizmor/releases)（`v1.33.1`）· [zizmor 官方手册](https://zizmor.sh/)
- **依赖冷却期文档**：[pnpm `minimumReleaseAge`](https://pnpm.io/supply-chain-security) · [npm `min-release-age`](https://docs.npmjs.com/cli/v11/using-npm/config#min-release-age) · [uv `exclude-newer`](https://docs.astral.sh/uv/reference/settings/#exclude-newer)
- **2026 典型供应链事件分析**：[LiteLLM v1.107.0 官方安全公告](https://docs.litellm.ai/) · [Datadog Security Labs: Supply Chain Reports](https://securitylabs.datadoghq.com/)
