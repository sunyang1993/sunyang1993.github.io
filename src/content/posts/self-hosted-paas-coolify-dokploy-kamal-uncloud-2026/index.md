---
title: 2026 自建 PaaS 与容器部署栈实战：Coolify v4.7、Dokploy v0.32、Kamal v2.13 与 Uncloud v0.22 深度选型
published: 2026-12-27T18:00:57+08:00
description: "告别云端 PaaS 席位费、构建分钟账单与“一不小心暴露数据库端口”：基于 2026 年 12 月最新稳定版本（Coolify v4.7.13、Dokploy v0.32.0、Kamal v2.13.0、Uncloud v0.22.0 与 Railpack v0.46.2）整理的自建 PaaS 实战指南，用 4 张中文图解拆透四套架构边界、Railpack 替代 Nixpacks 的构建管线、可直接复制的配置模板，以及复盘真实 CVE 教训后的五条生产安全红线。"
image: "./cover.webp"
tags: ["自建PaaS", "Coolify", "Dokploy", "Kamal", "Uncloud"]
category: 开源项目
draft: false
---

独立开发者和小团队只要项目超过 3 个，很快就会算一笔现实的账：**把前后端、Worker、PostgreSQL 和 Redis 塞进商业云 PaaS，月账单动辄从免费档一路蹿升到 USD 20–100+；可如果全靠手工 SSH 敲 `docker compose` + 配 Nginx 证书，每次发版又像走钢丝。**

到了 **2026 年 12 月**，开源自建 PaaS 与轻量部署工具已经进化得非常清晰——不再是“只有笨重 Kubernetes 才配谈多机编排”的时代，主流方案收敛成了风格鲜明的四大流派：

- 如果你还没有准备好低成本机器，可以先参考 [2026 Google Cloud 免费 VPS 零扣费实战手册](/posts/gcp-vps-relay-manual/) 搞定干净的 Linux 主机和基础防火墙；
- 应用顺利跑起来后，日志、指标与链路追踪可以直接接入 [2026 自建可观测性栈实战](/posts/self-hosted-observability-stack-2026/)；
- 而本文聚焦**部署与编排中间层**，用 2026 年底最新稳定版本一次讲透 **Coolify `v4.7.13`、Dokploy `v0.32.0`、Kamal `v2.13.0` 与 Uncloud `v0.22.0`**，顺带拆解 **Railpack `v0.46.2`** 如何接替进入维护模式的 Nixpacks。

> [!TIP]
> **给赶时间同学的一句话选型结论**：
> - **想要最成熟的 Web 控制台 + 一键数据库/模板生态 + 纯 Apache 2.0**：选 **Coolify `v4.7.13`**；
> - **想要现代 v2 界面 + 原生 Docker Swarm 扩展 + 内置 MCP 供 AI 代理调用**：选 **Dokploy `v0.32.0`**（留意企业模块双协议）；
> - **讨厌在服务器上常驻面板，只想从本地/CI 零停机发布容器**：选 **Kamal `v2.13.0`**（MIT，零控制面开销）；
> - **想用标准 Docker Compose 跨多台裸机/云 VPS 自动组 WireGuard 网格**：选 **Uncloud `v0.22.0`**（Apache 2.0，去中心化）。

---

## 一、四大自建 PaaS 架构拓扑全景对比

选错部署工具最痛的代价，往往不是“少了一个按钮”，而是**控制平面模型和你的运维习惯拧着来**。有的把状态存进中心 PostgreSQL，有的干脆完全不要常驻控制面，还有的让每台节点通过 WireGuard 点对点同步状态。

![2026 四大自建 PaaS 架构拓扑对比](./01-four-paas-architecture.webp)

先把四套方案在 **2026 年 12 月** 的关键参数拉齐到同一张表：

| 对比维度 | Coolify `v4.7.13`（2026-12-19） | Dokploy `v0.32.0`（2026-12） | Kamal `v2.13.0` | Uncloud `v0.22.0` |
| :--- | :--- | :--- | :--- | :--- |
| **开源协议** | Apache 2.0（自建无功能墙） | Apache 2.0 + `/proprietary`（DSAL 企业授权） | **MIT** | Apache 2.0 |
| **控制平面** | 中心化 Web 面板（SSH 管远程机） | 中心化 Web 面板 + SSH Unix Socket Agent | **无驻留控制面**（本地/CI CLI） | **去中心化**（WireGuard Mesh P2P） |
| **编排底座** | Docker Engine / Compose | Docker Swarm + PostgreSQL + Redis | Docker + `kamal-proxy v0.10.5` | Docker + Compose（`x-ports` / `x-machines`） |
| **反向代理** | Traefik（默认）/ 可切 Caddy | **Traefik `v3.8.3`** | **`kamal-proxy`**（内置零停机与 SSL） | **集群共享存储 Caddy** |
| **构建方式** | Dockerfile / Compose / Nixpacks / Railpack | Dockerfile / Compose / Buildpacks | 本地或远端 Docker Buildx + Registry | 本地或远端镜像构建 / Compose |
| **最低内存 / 推荐** | 2 GB 最低 / **4–8 GB 推荐** | 2 GB 最低（需 Swap）/ **4 GB 推荐** | 几乎零面板开销（仅代理 + 应用） | 极轻量 daemon + Caddy |
| **初始管理端口** | `8000` / `6001` / `6002`（绑域名后可关） | `3000`（绑域名后可关） | 无 Web 端口（仅 SSH + 80/443） | 无 Web 端口（仅 SSH + WireGuard + 80/443） |
| **典型杀手锏** | 模板生态最大、社区成熟、托管云可选 | v2 UI、**内置 MCP Server（OAuth）**、审计日志 | 极简配置即代码、零攻击面面板 | 多机 Compose 跨节点 HTTPS 自动路由 |

---

## 二、构建层悄悄换代：为什么 2026 年该从 Nixpacks 迁往 Railpack

过去自建 PaaS 最大的痛点之一是“不想手写 `Dockerfile` 时，全靠 **Nixpacks** 自动构建”。但到了 2026 年，Nixpacks 已经进入**维护模式**，新语言运行时更新放缓，依赖庞大 Nix Store 导致构建缓存笨重，也更容易继承底层包管理的遗留漏洞。

接棒者正是 Railway 开源的 **Railpack `v0.46.2`**（Go + Docker BuildKit），而我们在 [2026 现代化终端工作流实战](/posts/modern-terminal-stack-2026/) 中推荐过的 **`mise`**，正好就是 Railpack 底层用来锁定多语言运行时的核心引擎。

![构建层演进：Nixpacks 维护模式 vs Railpack v0.46.2](./02-railpack-vs-nixpacks-pipeline.webp)

### 本地一键体验 Railpack `v0.46.2` 与 `railpack.json` 模板

```bash
# 方式一：官方脚本安装 CLI
curl -sSL https://railpack.com/install.sh | sh

# 方式二：若本地已使用 mise（推荐，与容器内工具版本管理一致）
mise use github:railwayapp/railpack@latest

# 检查构建计划，无需先跑完整镜像构建
railpack plan .
```

在项目根目录放置一份声明式的 `railpack.json`，即可精确固定运行时版本与构建步骤：

```json
{
  "$schema": "https://schema.railpack.com",
  "packages": {
    "node": "22"
  },
  "buildAptPackages": [
    "build-essential"
  ],
  "steps": {
    "install": {
      "commands": [
        "npm ci"
      ]
    },
    "build": {
      "inputs": [
        { "step": "install" }
      ],
      "commands": [
        "npm run build"
      ]
    }
  },
  "deploy": {
    "startCommand": "node dist/index.js"
  }
}
```

> [!IMPORTANT]
> **Coolify 用户迁移 Railpack 的小坑提醒**：在早期版本中，若你在 `railpack.json` 里显式指定了 `deploy.aptPackages`，最终镜像可能缺少 `curl` 或 `wget`，导致 Coolify 的容器健康检查误报失败。Coolify `v4.7.x` 已自动为 Railpack 健康检查补齐这两个工具，同时修复了未启用 Railpack 节点在 Docker 清理时报错 `no builder coolify-railpack found` 的噪音日志。尽管如此，上线前仍建议用 `curl` 实测一次健康端点。

---

## 三、四套方案快速落地模板（可直接复制）

下面给出四套工具在 2026 年底的最小可运行安装与配置骨架，全部使用脱敏占位符，直接替换域名、IP 与仓库名即可开跑。

### 1. Coolify `v4.7.13`：全能控制台 + 托管服务一键启停

硬件基线：Ubuntu 20.04/22.04/24.04 LTS 或 Debian 11/12，至少 **2 vCPU / 2 GB 内存（生产推荐 4–8 GB）/ 30 GB 磁盘**（至少保留 20 GB 可用空间）。

```bash
# 以 root 或 sudo -i 在干净 VPS 上一键安装
curl -fsSL https://cdn.coollabs.io/coolify/install.sh | bash
```

安装完成后访问 `http://<your-server-ip>:8000` 创建管理员账号。**务必在 Settings → Configuration → Proxy 中为控制台绑定 HTTPS 域名**（默认 Traefik，可一键切为 Caddy），然后立刻在防火墙里收紧 `8000`、`6001`（实时推送）、`6002`（Web 终端）三个公网端口。

### 2. Dokploy `v0.32.0`：Swarm 编排 + 原生 MCP Server

Dokploy `v0.32.0` 是一次非常重磅的更新：**全面重绘 v2 界面、底层升级 Node.js 26 与 Traefik `v3.8.3`、远程节点改走 SSH Unix Socket 隧道上报监控、支持细粒度 Scoped API Key 与审计日志，并且内置了带 OAuth 登录的 MCP Server**，可以直接让 AI 编程代理受控查询部署状态或触发预览环境。

```bash
# 干净 Ubuntu / Debian 主机（至少 2 GB 内存 + Swap、30 GB 磁盘）
# 安装前确认 80 / 443 / 3000 未被 Nginx 或 Apache 占用
curl -sSL https://dokploy.com/install.sh | sh
```

访问 `http://<your-server-ip>:3000` 初始化管理员。如果你打算让团队协作或把 GitHub/GitLab 仓库接给 AI 代理，建议立刻做两件事：
1. 在 **Settings** 中开启 **2FA 与审计日志**，监控登录失败、Webhook 部署与权限变更；
2. 创建 **Scoped API Key**，仅授予只读状态查看或指定项目预览部署权限（注意区分 Apache 2.0 核心能力与 `/proprietary` 下的 DSAL 企业版授权模块，商业分发前先核对条款）。

### 3. Kamal `v2.13.0`：零控制面、配置即代码的极简派

不想在 VPS 上多养一个 PHP 或 Node.js 控制面板？Kamal `v2.13.0` 把一切收敛成 **一份 `config/deploy.yml` + 一个无状态 Go 代理 `kamal-proxy`**，非常适合 Rails、Go、Next.js、FastAPI 等任意容器化 Web 服务。

```yaml
# config/deploy.yml（Kamal v2.13.0 生产骨架）
service: my-app
image: my-user/my-app

servers:
  web:
    - 203.0.113.10

proxy:
  host: app.example.com
  app_port: 3000
  ssl: true
  forward_headers: true
  # 若前端还挂了 ALB 等长连接负载均衡，可按需放宽空闲超时（默认 60s）
  run:
    options:
      env:
        KAMAL_PROXY_IDLE_TIMEOUT: 120s

registry:
  server: ghcr.io
  username: my-user
  password:
    - KAMAL_REGISTRY_PASSWORD

builder:
  arch: amd64

env:
  clear:
    PORT: 3000
  secret:
    - DATABASE_URL
    - APP_SECRET_KEY

volumes:
  - "app_storage:/app/storage"

accessories:
  db:
    image: postgres:17
    host: 203.0.113.10
    # Kamal v2.13 强制显式绑定地址，拒绝裸写 "5432:5432"
    port: "127.0.0.1:5432:5432"
    env:
      secret:
        - POSTGRES_PASSWORD
    directories:
      - data:/var/lib/postgresql/data
```

配套 `.kamal/secrets`（绝不硬编码真实密码，从本地环境变量或密钥管理器动态读取）：

```sh
KAMAL_REGISTRY_PASSWORD=$KAMAL_REGISTRY_PASSWORD
DATABASE_URL=$DATABASE_URL
APP_SECRET_KEY=$APP_SECRET_KEY
POSTGRES_PASSWORD=$POSTGRES_PASSWORD
```

常用操作与升级必做命令：

```bash
# 首次初始化并部署
kamal setup

# 日常零停机发布
kamal deploy

# 升级至 Kamal v2.13 后若提示 kamal-proxy 版本过旧，先滚动重启代理到 v0.10.5+
kamal proxy reboot --rolling
```

> [!WARNING]
> **Kamal `v2.13` 两个强制破坏性校验**：
> 1. 要求 **`kamal-proxy >= v0.10.5`**（修复 `GHSA-g5gj-723m-2f9x` 与 `GHSA-g8jf-9mcc-x4f2`），旧版代理未重启前会直接阻止 `deploy`；默认超时收紧为**空闲 keep-alive 60s、请求头 10s、请求体读取 60s**。
> 2. 附属服务（`accessories`）**禁止裸写 `"5432:5432"`**，因为 Docker 默认会监听 `0.0.0.0` 暴露给公网。必须显式写明 `"127.0.0.1:5432:5432"`（推荐）或 `"0.0.0.0:5432:5432"`。

### 4. Uncloud `v0.22.0`：多机 WireGuard Mesh + 标准 Docker Compose

如果你手头有 2–5 台不同云厂商或廉价裸机 VPS，既嫌单机不够扛，又不想维护 Kubernetes 或 Docker Swarm Raft 集群，**Uncloud `v0.22.0`** 给出了极优雅的解法：每台节点自动组成点对点 **WireGuard 网格**，使用集群共享存储的 **Caddy**（`v0.22.0` 已设默认）共享 TLS 证书与挑战令牌，业务描述依然是你最熟悉的 `compose.yaml`。

```bash
# 安装 uc CLI（macOS / Linux）
brew install psviderski/tap/uncloud
# 或使用官方安装脚本
curl -fsS https://get.uncloud.run/install.sh | sh

# 1. 初始化首台机器并加入第二台节点（自动建好 WireGuard 网格与全局 Caddy）
uc machine init root@203.0.113.10 --name prod-node-1
uc machine add root@203.0.113.11 --name prod-node-2
```

编写一份带 `x-ports` 的 `compose.yaml`（DNS `A` 记录提前指向集群节点公网 IP）：

```yaml
services:
  web:
    image: ghcr.io/my-org/my-web:latest
    restart: unless-stopped
    environment:
      - PORT=3000
    # Uncloud 扩展语法：由集群 Caddy 自动签发 HTTPS 并跨节点转发
    x-ports:
      - app.example.com:3000/https

  # 需要 UDP 直通的服务（如自建网关/VPN）继续用标准 ports
  udp-relay:
    image: ghcr.io/example/relay:latest
    ports:
      - "51820:51820/udp"
    volumes:
      - relay_data:/data
    restart: unless-stopped

volumes:
  relay_data:
```

部署与排障常用命令（`v0.22.0` 新增 `uc service update` 与 `uc image rm`）：

```bash
# 一键跨节点部署并下发 Caddy 规则
uc deploy

# 不重建容器直接更新服务参数，或跨节点清理旧镜像
uc service update web
uc image rm ghcr.io/my-org/my-web:old

# 巡检集群级 Caddy 状态、生成规则与共享证书
uc inspect caddy
uc caddy config
uc caddy cert ls
```

---

## 四、30 秒选型决策树与成本账本

不要把时间浪费在反复重装 VPS 上。直接按“有没有专职运维”“要不要跨多机”“能不能接受服务器跑面板”三个问题走完下面这张决策树，30 秒就能拍板。

![30 秒选型决策树与月成本账本](./03-decision-tree-and-costs.webp)

| 场景画像 | 首选方案 | 备选方案 | 原因与取舍 |
| :--- | :--- | :--- | :--- |
| **个人独立开发者（3–10 个小应用 + DB）** | Coolify `v4.7.13` | Dokploy `v0.32.0` | 一键模板与自动备份省心，一台 4C8G VPS 月成本仅 USD 8–15 |
| **想把运维查询/预览部署接入 AI 代理** | Dokploy `v0.32.0` | Kamal + CI | Dokploy 原生提供带 OAuth 与 Scoped Key 的 MCP Server |
| **后端工程师 / 小团队崇尚 GitOps 极简** | Kamal `v2.13.0` | Uncloud `v0.22.0` | 无面板零攻击面，所有变更都在 Git PR 与 CI 里留痕 |
| **多地域 / 多云低价 VPS 混部微服务** | Uncloud `v0.22.0` | Dokploy Swarm | WireGuard 自动组网 + 集群共享 Caddy 证书，无需维护 etcd |
| **必须严格合规 / 零企业授权争议** | Coolify / Kamal / Uncloud | — | 纯 Apache 2.0 / MIT，避开双协议边界审核 |

> [!TIP]
> **一笔实在的成本账**：商业云 PaaS 对 3–5 个带数据库、定时任务与预览分支的 Web 项目，通常落在 **USD 20–100+/月**（约 ¥145–720+）；而自建一台 2 vCPU / 4 GB 甚至 4 vCPU / 8 GB 的高性价比 VPS 通常只需 **USD 5–15/月**（约 ¥36–108），没有席位费，也不怕预览分支把构建分钟额度烧穿。代价是你必须自己守住下面的安全红线。

---

## 五、复盘 2026 真实 CVE 教训：生产安全五条红线

自建 PaaS 最大的风险不是性能不够，而是**控制面板本身往往握有宿主机 Docker Socket 或 Root SSH 权限——面板一旦被攻破，整台集群全军覆没**。2026 年下半年，Coolify、Dokploy 与 Kamal 上游都披露过真实高危漏洞，正好给我们敲响了五记警钟。

![2026 自建 PaaS 生产安全五条红线](./04-production-security-redlines.webp)

### 2026 必须核对的安全基线清单

1. **红线 1：管理端口绝不对公网裸奔**
   - Coolify 绑好 HTTPS 域名后，立即在云安全组/UFW 封禁公网对 `8000`、`6001`、`6002` 的访问；Dokploy 同样关闭公网 `3000`。SSH 仅允许密钥登录，能套 WireGuard 内网或 IP 白名单更稳。
2. **红线 2：紧盯运行时与命令注入 CVE，把升级变成例行动作**
   - **Coolify PHP2Shell（`CVE-2026-109618` / `CVE-2026-109619`，CVSS 9.2）**：因底层 PHP 运行时 OOM 状态损坏与残留全局状态引发 RCE，影响所有未打补丁的 v4 实例。Coolify 已向各小版本回溯修复（`v4.0.1`、`v4.1.3`、`v4.2.1`、`v4.3.24`、`v4.4.7+`）。旧分支用户可直接执行官方热修脚本（仅重建 Coolify 容器，不中断业务）：
     ```bash
     curl -fsSL https://cdn.coollabs.io/coolify/patch.sh | sudo bash
     ```
     同时应升级到 `v4.7.13` 以覆盖此前披露的 SSRF（`CVE-2026-122261`）、OAuth 劫持（`CVE-2026-53775`）与跨团队授权（`CVE-2026-48740`）修复。
   - **Dokploy**：必须确保实例 **`>= v0.31.1`**（推荐直接升至 `v0.32.0`），修复 `generateApplyPatchesCommand()` 的路径遍历/命令注入（`CVE-2026-159640`，`v0.31.0` 修复）以及数据库密码修改时的危险字符校验绕过（`CVE-2026-129987`，`v0.31.1` 修复）。
3. **红线 3：代理与数据库端口坚持“显式回环绑定”**
   - Kamal 用户升级到 `v2.13.0` 后第一时间跑 `kamal proxy reboot --rolling` 升至 `kamal-proxy v0.10.5+`；所有 PostgreSQL / MySQL / Redis 容器严禁裸映射 `5432:5432` 或 `6379:6379`，统一绑定 `127.0.0.1` 或走私有 Docker / WireGuard 网络。
4. **红线 4：密钥、镜像仓口令与构建日志全面脱敏**
   - 严禁把 `.env` 或 Registry Token 提交进 Git；Kamal `v2.13` 已改为通过受限权限文件配合 `docker login --password-stdin` 传密，避免命令行进程列表泄密。在 Coolify 导出构建/运行日志时确认处于开启环境变量掩码的最新版本。
5. **红线 5：AI / MCP 接入与多环境隔离遵循最小权限**
   - 启用 Dokploy `v0.32.0` 的内置 MCP Server 或 API Key 时，务必使用 Scoped 权限、打开全量审计日志与 2FA，且不要把生产数据库所在节点直接当成不受信任代码的高并发构建机。

> [!IMPORTANT]
> **别忘了备份验证**：无论选 Coolify 自动 S3 备份、Dokploy 定时库备份，还是自行在 Kamal/Uncloud 上跑 `pg_dump` 传对象存储，**每月至少在临时容器里演练一次真实恢复**。没验证过的备份，等同于没有备份。

---

## 六、总结与落地路线图

如果你正准备在年底或新年把项目从昂贵的云端 PaaS 迁回可控的 VPS，推荐按这三步稳妥推进：

1. **先做小范围试点**：拿一台非核心业务测试机，按决策树选定 1 套工具跑通域名、HTTPS、健康检查和回滚；如果业务刚起步且追求极简维护，**Coolify `v4.7.13`（带面板）** 和 **Kamal `v2.13.0`（纯 CLI）** 是最不容易后悔的两个起点。
2. **统一构建与观测标准**：新项目优先使用 `Dockerfile` 或 `railpack.json`（配 `mise` 锁版本），告别停更的 Nixpacks；随后挂上 OTel / Alloy 采集端，把容器与业务指标并入你的 [自建可观测性栈](/posts/self-hosted-observability-stack-2026/)。
3. **固定安全巡检节奏**：把防火墙端口核查、数据库 `127.0.0.1` 绑定校验、PaaS 安全补丁升级与 S3 备份恢复演练写成月度清单——**省下来的钱是实打实的，而把控制面板守稳，才是自建基础设施真正的护城河。**
