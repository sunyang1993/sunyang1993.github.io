---
title: "2026 基础设施即代码（IaC）选型与安全实战：OpenTofu v1.13、Terragrunt 1.2、Crossplane v2.5 与 Pulumi v3.283 深度对比"
published: 2026-12-29T15:05:51+08:00
description: "告别敏感信息明文躺进 tfstate、多环境 HCL 复制粘贴与跨平台选型踩坑：基于 2026 年 12 月最新稳定版本（OpenTofu v1.13.13、Terraform 1.17.3、Terragrunt 1.2 / 1.3.0-rc1、Crossplane v2.5.0 与 Pulumi v3.283.0），用 4 张中文图解拆透三大 IaC 范式、Ephemeral + OpenBao 双层零泄漏状态防线、可运行配置模板，以及复盘 CVE-2026-156109 与 CVE-2026-104193 后的五条生产安全红线。"
image: "./cover.webp"
tags: ["IaC", "OpenTofu", "Terragrunt", "Crossplane", "Pulumi"]
category: 系统架构
draft: false
---

过去很长一段时间，聊到基础设施即代码（IaC），团队的默认答案只有一句话：**“写几份 Terraform，把 `tfstate` 丢到 S3 里。”** 但到了 **2026 年底**，这套旧公式已经在许可合规、账单模型、秘密保护与平台自助化四个维度同时松动：

1. **许可与账单重塑**：HashiCorp 并入 IBM Automation 体系后，Terraform 自 `1.6.0` 起执行的 **BSL 1.1** 协议持续限制竞品托管服务，IBM HCP Terraform 的 **RUM（Resources Under Management，托管资源数）** 计费模型让中大型团队对资源数膨胀格外敏感；
2. **开源生态全面成熟**：**OpenTofu**（MPL-2.0，CNCF Sandbox）已在 `v1.13` 稳定承接原生 State/Plan 客户端加密与 `ephemeral` / `*_wo` 零落盘机制，**Terragrunt** 在 2026 年迈过 `1.0` 大关并于 `1.2` 将 Stacks 正式推向 GA；
3. **平台边界外移**：**Crossplane v2.5**（Apache 2.0，CNCF 毕业）将 XR/MR 默认改为命名空间化并移除了别扭的 Claims 层，让“Kubernetes 原生控制面 + 持续防漂移调谐”真正进入实用阶段；
4. **漏洞敲响警钟**：2026 年底接连披露的 **OpenTofu `CVE-2026-156109`（CVSS 9.0）** 与 **Terragrunt `CVE-2026-104193`（CVSS 7.7）** 再次证明：**IaC 引擎本身持有云账号最高权限，一旦工具版本滞后或状态明文落盘，攻击面远高于普通业务代码。**

> [!WARNING]
> **先核查你当前流水线里的 IaC 版本是否命中高危漏洞**：
> - **OpenTofu `CVE-2026-156109`（CVSS 9.0）**：SSH 跳板机（communicator）错误使用目标主机密钥构建跳板客户端逻辑，导致 `bastion_host_key` 校验可被绕过，存在中间人截获 provisioner 命令与上传文件的风险。**请立即升至 `v1.12.13+` 或 `v1.13.11+`（建议跟进 `v1.13.13`）。**
> - **Terragrunt `CVE-2026-104193`（CVSS 7.7）**：低于 `v1.1.1` 的版本在处理 Git 模块 `?ref=` 参数时存在命令注入漏洞，可导致以运行用户身份执行任意本地命令。**请立刻升至 `v1.1.1+`（推荐 `v1.2` 稳定线）。**

在展开实战前，建议把这篇基础设施编排指南和站内几篇上下游专题串联阅读：

- **密钥底座与 OpenBao 集成**：[2026 开发者与 AI Agent 零泄漏密钥管理实战：OpenBao v2.7、Infisical、SOPS + age v1.4、fnox 与 Varlock 深度选型](/posts/secrets-management-openbao-infisical-sops-fnox-varlock-2026/)；
- **CI/CD 供应链锁 SHA 与漏洞门禁**：[2026 软件供应链安全与 CI/CD 加固实战：Trivy 投毒之后，Syft/Grype、OSV-Scanner v2.8、Cosign v3.1 与 zizmor v1.33 深度选型](/posts/supply-chain-security-sbom-cosign-zizmor-2026/)；
- **执行流水线与第三方 Runner 选型**：[2026 现代开源 CI/CD 与构建流水线实战：Dagger v1.0、Forgejo Actions、Woodpecker CI v3.20 与第三方 Runner 深度选型](/posts/ci-cd-dagger-forgejo-woodpecker-runners-2026/)；
- **K8s 集群内入口网关与路由接管**：[2026 K8s 入口网关与 API 网关选型迁移实战：Ingress NGINX 退役之后，Envoy Gateway v1.10、APISIX v3.21、Higress v2.2 与 Cilium 深度对比](/posts/k8s-gateway-api-envoy-apisix-higress-kong-2026/)。

> [!TIP]
> **赶时间的一句话选型结论**：
> - **默认底座组合**：**`OpenTofu v1.13.x` + `Terragrunt v1.2.x`**（MPL-2.0 / MIT 彻底无许可包袱，原生状态加密 + Ephemeral 零落盘，管好云账户、VPC、RDS、IAM 与 K8s 集群底座）；
> - **研发强类型 / 平台内嵌**：**`Pulumi v3.283.0`**（Apache 2.0 核心，用 TS / Python / Go 写基础设施并做原生单元测试，Automation API 直接嵌进自研平台后端）；
> - **K8s 自助式平台（IDP）**：在 OpenTofu 建好集群底座后，上层叠加 **`Crossplane v2.5.0`**（无独立 State 文件、持续 Reconcile 防漂移，业务团队直接在自己 Namespace 下申请数据库/队列/对象存储）。

---

## 一、三大 IaC 范式与状态模型：别拿一把锤子砸所有钉子

2026 年的 IaC 争论早已不是“谁更好”，而是**不同抽象层级各自该用哪种状态模型**。下图对比了声明式 HCL、通用语言编程与 Kubernetes 控制面三种主流范式的工作流、优势与天然短板：

![2026 IaC 架构三大范式与状态模型对比](./01-iac-architecture-paradigms-2026.webp)

拆开来看，三种范式的本质差异在于**“谁负责记住当前世界长什么样，以及何时修正偏差”**：

1. **范式 A · 声明式 HCL + 显式 State（OpenTofu / Terraform / Terragrunt）**：通过 `plan` 与 `apply` 批处理驱动云 API，并把资源拓扑序列化到远端 State 文件。优点是**确定性强、变更计划易于人工 Review、Provider 生态最全**；缺点是超大单体 State 会变慢且锁争用频繁，如果有人偷偷在控制台手改安全组，不跑定期巡检就不会自动发现。
2. **范式 B · 通用语言编程 + 显式 State（Pulumi）**：把基础设施建模成 TypeScript、Python、Go、C# 或 Java 对象，既能复用常规语言的条件/循环/抽象，又能用 Jest / pytest 写出真正的单元测试。它的杀手锏是 **Automation API**，允许平台后端服务像调 SDK 一样按需创建和销毁隔离栈；缺点是如果团队缺乏评审规范，很容易把简单的资源声明写成难以阅读的“过度抽象框架”。
3. **范式 C · K8s 控制面持续调谐（Crossplane）**：彻底抛弃外部 `tfstate` 文件，把每一项云资源映射为 Kubernetes 自定义资源（CR），由集群内的 Controller 死循环做 `Reconcile`（发现实际状态与 YAML 期望不符立刻拉齐）。它极其适合搭建内部开发者平台（IDP），但**不能解决“鸡生蛋”问题**——你依然需要先用 OpenTofu 或类似工具把承载 Crossplane 的底座集群与网络拉起来。

> [!IMPORTANT]
> **2026 年最稳妥的分层共识**：
> 不要试图用 Crossplane 去管理底座 VPC、主 K8s 集群和根 IAM，也不要逼业务研发在每次申请 Redis 时去提一份复杂的 HCL PR。把 **L1/L2 静态底座交给 OpenTofu + Terragrunt**，把 **L3 业务高频自助资源与 Day-2 运维交给 Crossplane v2.5**，两者各自守住最擅长的边界。

---

## 二、2026 主流 IaC 工具版本基线与许可账本

下表和图解对齐了五大核心工具及配套执行层（TACOS）在 **2026 年 12 月**的真实稳定版本、协议归属、核心亮点与升级红线：

![2026 主流 IaC 工具选型与版本基线矩阵](./03-iac-tool-matrix-2026.webp)

| 工具 | 最新稳定基线（2026-12） | 开源协议与治理 | 2026 关键演进 | 升级与安全注意点 |
| :--- | :--- | :--- | :--- | :--- |
| **OpenTofu** (`opentofu/opentofu`) | **`v1.13.x`**（`v1.13.0` 于 2026-09-30 发布，补丁达 `v1.13.13`） | **MPL-2.0** · CNCF Sandbox（2025-04 加入） | 与 Go 周期对齐（1.13 安全支持至 2027-08）；新增 Windows ARM64、`convert()` / `assume...` 计划期辅助函数、实验性 `-lint` 与 Symbol Libraries | 须 **`>= v1.12.13` / `>= v1.13.11`** 修复 `CVE-2026-156109`；1.13 为最后支持 32 位架构系列，移除 WinRM provisioner，macOS 最低要求升至 13 Ventura |
| **Terraform** (`hashicorp/terraform`) | **`1.17.3`**（2026-12-02） / **`1.16.7`** | **BSL 1.1**（源码可见，IBM HashiCorp；发布满 4 年后转 MPL-2.0） | `1.17` 带来 Terraform Policy GA 与 Go 1.26 构建；`1.16` 新增子模块导入与 `before_destroy` / `after_destroy` 生命周期触发；配合 Stacks 编排多组件 | **`1.14` 与 `1.15` 已分别于 2026-08 / 2026-10 EOL**；内部自用合规，但禁止用于构建与 IBM/HashiCorp 竞争的托管商业服务 |
| **Terragrunt** (`gruntwork-io/terragrunt`) | **`v1.2.x`** 稳定（2026-10 GA） / `v1.3.0-rc1` | **MIT License** · Gruntwork | `1.0`（2026-03）重写 CLI（`run` 替代 `run-all`、引入 `--filter`）；`1.2` 让 **Stacks（`terragrunt.stack.hcl`）** 与 `for_each`/`count` 动态扩展正式 GA；`1.3.0-rc1` 让未 apply 依赖返回空对象，不再抛 `"detected no outputs"` | 须 **`>= v1.1.1`** 修复 `CVE-2026-104193`（另留意 `CVE-2026-64673` ZIP 解压 DoS）；`1.2` 新引导创建的 S3 后端桶移除了旧式 `RootAccess` 策略声明 |
| **Crossplane** (`crossplane/crossplane`) | **`v2.5.0`**（季度稳定发布） | **Apache 2.0** · CNCF 毕业项目 | **v2 架构默认将 XR 与 MR 命名空间化**（废弃旧 Claims 抽象），元数据收敛到 `spec.crossplane`；可直接编排任意原生 K8s 资源；新增 **`Operations`**（`ops.crossplane.io`）与 **`Pipeline Inspector`** 调试器 | `v2.5` 增强了未用 `CompositionRevision` 垃圾回收与函数驱动删除策略；向后兼容 v1，但新平台强烈建议直接采用 `apiextensions.crossplane.io/v2` |
| **Pulumi** (`pulumi/pulumi`) | **`v3.283.0`**（2026-12） | **Apache 2.0**（核心与 SDK） | 多语言 IaC + 原生读取 Terraform State / HCL 模块；本地工作集支持 OpenTelemetry 指标；拓展 Pulumi Agents / Delivery 自动化能力 | 独立 **`pulumi/esc` CLI 仓库已在 `v0.26.0` 退役**，功能并入主仓库 `pulumi/pulumi`，统一改用 **`pulumi env`** 子命令 |

### IBM HCP Terraform 的 RUM 账单账本（为什么很多团队转向开源）

如果你正评估自托管开源栈 vs 托管商业平台，可以按 **RUM（托管资源数，按每小时峰值 Active Resources 折算）** 快速算一笔月度账单：

| 档位 | 参考单价（2026） | 若管理 1,000 个资源/月 | 若管理 5,000 个资源/月 | 核心定位 |
| :--- | :--- | :--- | :--- | :--- |
| **Free** | `USD 0` | 仅限 500 资源内（1 并发） | 不适用 | 个人学习 / 极小项目 |
| **Essentials** | 约 `USD 0.10` / 资源 / 月 | 约 `USD 100` | 约 `USD 500` | 小型成长团队 |
| **Standard** | 约 `USD 0.47` / 资源 / 月 | 约 `USD 470` | 约 `USD 2,350` | 含 Waypoint 与审计日志 |
| **Premium** | 约 `USD 0.99` / 资源 / 月 | 约 `USD 990` | 约 `USD 4,950` | 大型企业合规与治理 |

> 注：以上按公开按月单价估算，未计入企业多年期 Flex 折扣；而 **OpenTofu + 自建 `Atlantis` / `OpenTaco`（原 Digger）** 或 **Crossplane** 本身零软件授权费，只需承担少量 CI Runner 与对象存储成本。

### 配套执行层（TACOS）怎么配？

无论选择 OpenTofu 还是 Terraform，生产环境都不应该让工程师在个人笔记本上敲 `apply`。执行与协作层（TACOS）的四大常见选项如下：

- **Atlantis**（开源）：最经典的 Webhook PR 自动化工具，轻量、零软件费，适合中小团队自托管；
- **OpenTaco**（原 Digger，开源）：直接复用你现有的 GitHub Actions / GitLab CI Runner 执行 `plan`/`apply`，避免额外把云权限暴露给外部长期常驻服务器；
- **Spacelift**（商业）：Rego（OPA）策略引擎成熟，支持私有 Worker Pool 与多工具（OpenTofu / Pulumi / Ansible / K8s）统一编排；
- **env0**（商业）：主打模板治理、PR 成本估算与临时环境 TTL 自动销毁。

---

## 三、深度安全拆解：为什么 `sensitive = true` 不等于安全？

IaC 圈子里最容易酿成大祸的认知误区之一，就是以为给变量和输出加上 `sensitive = true` 就万事大吉。实际上，它**只在终端与日志输出里打了个码**——明文数据库密码、API Token 与私钥依然原封不动躺在 `terraform.tfstate` 和 `tofu plan -out=tfplan` 产物里。

![OpenTofu 零泄漏密钥与双层加密状态流水线](./02-opentofu-zero-leak-state-pipeline-2026.webp)

**OpenTofu（`v1.11+` / `v1.13`）给出了教科书级的“双层防线”**：

1. **第一层：源头零落盘（`ephemeral` 临时资源 + `*_wo` 只写属性）**
   临时资源只存在于单次 `tofu plan`/`apply` 的内存中；配合 Provider 的只写参数（如 `password_wo`），密码被直接推送给云 API，**写回 State 文件时恒为 `null`**。
2. **第二层：客户端信封加密（State & Plan Encryption + `enforced = true`）**
   对于非只写的其余基础设施敏感属性，OpenTofu 在离开本机或 Runner **之前**就用 AES-GCM 完成加密，再把密文上传至 S3/GCS。哪怕远端存储桶权限误配泄露，攻击者拿到的也只是一堆密文。

### 实战模板 1：OpenTofu + OpenBao Transit 信封加密（含 `enforced = true`）

下面配置将密钥托管权交给自建 **OpenBao**（MPL-2.0 的开源密钥引擎，部署细节见站内 [OpenBao 零泄漏密钥管理实战](/posts/secrets-management-openbao-infisical-sops-fnox-varlock-2026/)）：

```hcl
terraform {
  required_version = ">= 1.13.11" # 修复 CVE-2026-156109

  encryption {
    key_provider "openbao" "prod_bao" {
      address             = "https://openbao.example.com:8200"
      transit_engine_path = "/transit"
      key_name            = "tofu-state-key"
      token               = var.openbao_token # 由 CI OIDC 临时换取，切勿硬编码
    }

    method "aes_gcm" "state_aes" {
      keys = key_provider.openbao.prod_bao
    }

    state {
      method   = method.aes_gcm.state_aes
      enforced = true # 失败封闭：缺少加密配置时直接拒绝读写明文 State
    }

    plan {
      method   = method.aes_gcm.state_aes
      enforced = true # 同时保护 CI 中的 tfplan 临时计划文件
    }
  }
}

variable "openbao_token" {
  type      = string
  ephemeral = true # 仅内存可见，不写入状态与计划文件
}
```

> [!IMPORTANT]
> **迁移存量明文 State 的正确顺序**：
> 首次开启加密前务必**先做离线加密备份**；在迁移动作中先将 `enforced` 设为 `false` 并在 `state` 块内临时配置 `fallback { method = method.unencrypted.migrate }`，执行一次 `tofu apply -refresh-only` 让远端 State 重写为密文后，**立刻移除 `fallback` 并将 `enforced` 切回 `true`**，防止后续 CI 变量丢失时静默退回明文。

如果使用公有云托管密钥，也可将 `key_provider` 直接替换为 `aws_kms`：

```hcl
key_provider "aws_kms" "prod_kms" {
  kms_key_id         = "arn:aws:kms:us-east-1:123456789012:key/mrk-example-key"
  key_spec           = "AES_256"
  region             = "us-east-1"
  encryption_context = { Environment = "production" }
}
```

### 实战模板 2：Ephemeral + Write-Only（`password_wo`）数据库无痕密码轮换

```hcl
ephemeral "random_password" "db_secret" {
  length  = 24
  special = false
}

resource "aws_db_instance" "app_pg" {
  identifier        = "app-prod-postgres"
  engine            = "postgres"
  instance_class    = "db.t3.medium"
  allocated_storage = 20
  username          = "app_admin"

  # 密码直接发往云端 API，State 文件中该字段恒为 null
  password_wo         = ephemeral.random_password.db_secret.result
  # 非敏感版本号：需要轮换密码时递增此整数（如 1 -> 2）
  password_wo_version = 1

  skip_final_snapshot = false
}
```

*(注：生产上更推荐用 `ephemeral "aws_secretsmanager_secret_version"` 或 OpenBao ephemeral 资源动态拉取托管密码，确保应用侧与数据库侧共用同一权威密钥源。)*

---

## 四、多环境与平台化实战模板（Terragrunt 1.2 / Crossplane v2.5 / Pulumi v3.283）

### 1. Terragrunt 1.2：用 `terragrunt.stack.hcl` 与新 CLI 告别目录复制粘贴

进入 **Terragrunt 1.x / 1.2** 时代后，旧的 `run-all` 命令已被更清晰的 `terragrunt run` 取代，配合 `--filter` 与正式 GA 的 **Stacks** 蓝图，只需一份栈清单就能在多环境间一致展开网络、集群与数据库单元：

```hcl
# live/prod/terragrunt.stack.hcl
locals {
  env    = "prod"
  region = "us-east-1"
}

unit "vpc" {
  source = "git::https://github.com/example-org/infra-catalog.git//units/vpc?ref=v1.4.2"
  path   = "vpc"
  values = {
    env    = local.env
    region = local.region
    cidr   = "10.20.0.0/16"
  }
}

unit "eks" {
  source = "git::https://github.com/example-org/infra-catalog.git//units/eks?ref=v1.4.2"
  path   = "eks"
  values = {
    env        = local.env
    vpc_path   = "../vpc"
    k8s_minor  = "1.34"
  }
}
```

常用运维命令（注意使用 `v1.1.1+` 以上修复 `CVE-2026-104193`）：

```bash
# 展开 Stacks 目录并仅针对 vpc 变更及其依赖做规划
terragrunt stack generate
terragrunt run --filter './live/prod/**' -- plan

# 只精准执行变更了的单元，输出结构化 JSON 供 CI 审阅
terragrunt run --filter '[origin/main...HEAD]' --report-format json -- plan
```

### 2. Crossplane v2.5：命名空间化 XRD，告别旧式 Claims

Crossplane v2 最大的减负就是**让 CompositeResourceDefinition（XRD）直接支持 `scope: Namespaced`**，业务团队直接在自己的 Namespace 内创建资源，同时还能在同一个 Composition 管道里原生编排 ConfigMap、Service 或任意 Kubernetes 对象：

```yaml
apiVersion: apiextensions.crossplane.io/v2
kind: CompositeResourceDefinition
metadata:
  name: appdatabases.platform.example.io
spec:
  scope: Namespaced # v2 默认命名空间化，不再需要额外维护 Claim 映射
  group: platform.example.io
  names:
    kind: AppDatabase
    plural: appdatabases
  versions:
    - name: v1alpha1
      served: true
      referenceable: true
      schema:
        openAPIV3Schema:
          type: object
          properties:
            spec:
              type: object
              required: ["engine", "size"]
              properties:
                engine:
                  type: string
                  enum: ["postgres"]
                size:
                  type: string
                  enum: ["small", "medium", "large"]
```

如果团队要排查函数管道渲染结果，或执行备份/滚动检查等一次性 **Day-2 运维任务**，可以在安装 Crossplane v2.5 时按需打开两个实用参数：

```bash
helm upgrade --install crossplane crossplane-stable/crossplane \
  --namespace crossplane-system --create-namespace \
  --version 2.5.0 \
  --set 'args={--enable-operations,--enable-pipeline-inspector}'
```

### 3. Pulumi v3.283：用 TypeScript 写基础设施 + `pulumi env` 管理机密

Pulumi 非常适合研发主导型团队或需要把基础设施创建逻辑内嵌到内部平台的场景。记住一个 2026 年的命令行变化：**独立的 `esc` CLI 已退役，现在统一使用 `pulumi env`**：

```bash
# 使用已并入主 CLI 的 ESC 子命令查看环境机密并初始化栈
pulumi env ls
pulumi stack init prod --secrets-provider="awskms://alias/pulumi-prod-key?region=us-east-1"
```

```typescript
// index.ts — 强类型定义并默认启用加密存储与标签治理
import * as pulumi from "@pulumi/pulumi";
import * as aws from "@pulumi/aws";

const cfg = new pulumi.Config();
const env = cfg.require("env");

const bucket = new aws.s3.Bucket("artifacts", {
  acl: "private",
  tags: { Environment: env, ManagedBy: "pulumi" },
});

export const bucketName = bucket.id;
export const secretToken = cfg.requireSecret("deployToken"); // State 中自动以 KMS 密文存储
```

---

## 五、选型决策树与五条生产安全红线

回到最现实的问题：**你的团队明天到底该怎么选、怎么分阶段落地？** 下图把“选型四问”与“四层推荐蓝图”收束在同一张决策视图里：

![生产级 IaC 分层架构与选型决策树](./04-iac-layered-adoption-roadmap-2026.webp)

### 落地必守的五条生产安全红线

不管选哪一条路线，把下面五条写进团队工程规范和 CI 门禁，能避开 90% 的重大事故：

1. **严禁开发者个人电脑直推生产 `apply`**：生产环境只允许通过受保护主分支的 PR 流水线（`OpenTaco` / `Atlantis` / OIDC 短时角色）执行，彻底取消长期静态云 AKSK。
2. **锁定 IaC 工具补丁版本下限**：用 `tenv` 或容器镜像固定 `OpenTofu >= 1.13.11`（或 `>= 1.12.13`）、`Terragrunt >= 1.2.x`（至少 `>= 1.1.1`），并配合 [zizmor v1.33](/posts/supply-chain-security-sbom-cosign-zizmor-2026/) 将所有 CI Actions 钉死 40 位完整 Commit SHA。
3. **State 与 Plan 双重强制加密 + 敏感值源头零落盘**：启用 OpenTofu `aes_gcm` 客户端加密并将 `state`、`plan` 均设为 `enforced = true`，新建数据库、API 凭证优先改用 `ephemeral` 与 `*_wo` 只写属性。
4. **模块引源必须不可变**：无论是 Terragrunt 的 `source` 还是 OpenTofu 的 `module` 块，均应锁定不可变版本 Tag 或 Commit SHA，切勿直引可变分支名，严防供应链投毒与 `?ref=` 异常输入风险。
5. **建立每日只读漂移巡检（Drift Detection）**：批处理式工具（OpenTofu / Terragrunt / Pulumi）必须配置定时只读 `plan` 任务告警控制台手改；若使用 Crossplane v2.5 管理应用资源，则应配合细粒度 RBAC 防止业务命名空间越权操作底层底座资源。

---

## 总结

2026 年的 IaC 选型已经彻底告别“一招鲜”时代：**OpenTofu v1.13** 拿下了开源许可与状态安全的天花板，**Terragrunt 1.2** 用 Stacks 填平了多环境编排鸿沟，**Crossplane v2.5** 让 K8s 控制面真正好用起来，而 **Pulumi v3.283** 为编程式平台集成提供了最顺滑的 SDK 体验。

如果你今天正准备新建一套生产基础设施仓库，最省心、可演进且零许可包袱的起点很简单：**先把 `OpenTofu v1.13.13 + OpenBao/KMS 状态加密` 的地基打牢，再按环境规模逐步引入 `Terragrunt 1.2` 与 `Crossplane v2.5`。**
