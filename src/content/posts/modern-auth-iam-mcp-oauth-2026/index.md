---
title: 2026 开源身份认证与 MCP OAuth 2.1 实战：Better Auth v1.7、authentik 2026.11、Keycloak 26.8、Zitadel v4 与 Logto 深度选型
published: 2026-12-28T13:01:04+08:00
description: "告别自写脆弱 JWT、静态 API Key 裸奔与 IdP 选型踩坑：基于 2026 年 12 月最新稳定生态（Better Auth v1.7.32、authentik 2026.11、Keycloak 26.8.4、Zitadel v4.20.3 与 Logto v1.47.0），用 4 张中文图解拆透三层身份架构谱系、MCP OAuth 2.1（RFC 9728 + CIMD + RFC 8707）完整授权流、authentik 后量子 ML-DSA 实操，以及复盘 Keycloak 26.8 系列真实 CVE 后的五条生产安全红线。"
image: "./cover.webp"
tags: ["身份认证", "BetterAuth", "authentik", "Keycloak", "OAuth2.1"]
category: 系统架构
draft: false
---

过去很长一段时间，团队做身份认证只有两极选择：要么把 Clerk / Auth0 按 MAU 账单交到肉疼，要么咬牙起一台吃内存的 Keycloak 却连 SAML 与 OIDC 回调都理不清。到了 **2026 年 12 月**，AI Agent 与远程 MCP Server 的爆发又加了一道新考题——**不能再把长期有效的静态 API Key 塞进客户端配置了**，AI 代理需要像真人一样走标准委托授权、最小权限与即时吊销。

站在 2026 年底，开源身份认证（Auth & IAM）生态已经清晰分化出三个成熟赛道，并且迎来了一批关键里程碑：

- **2026 年 MCP 授权规范（`2026-07-28`）**：正式确立 **OAuth 2.1 + RFC 9728（受保护资源元数据）+ CIMD（Client ID Metadata Documents，替代已弃用的动态客户端注册 DCR）+ RFC 8707（Resource Indicators）**，把远程 MCP Server 严格定义为资源服务器；
- **Better Auth `v1.7.32`**（MIT，`v1.8.0-beta` 同步演进中）：推出独立的 **`@better-auth/mcp`** 与 **`@better-auth/cimd`** 插件，直接让 TypeScript 全栈应用原生成为符合 `mcp-2026-07-28` 规范的授权服务器，同时内置 Passkeys、SCIM 与 DPoP；
- **authentik `2026.11`**（MIT）：继 `2025.10` 彻底移除 Redis 依赖后，又在 `2026.11` 率先落地**后量子密码学（PQC）**——原生支持 **ML-DSA-44 / 65 / 87** 证书与 OAuth2 / OIDC 令牌签名、WebAuthn ML-DSA Passkeys 就绪，以及 `X25519MLKEM768` 混合 TLS 密钥交换，并提供 `distroless` 精简镜像；
- **Keycloak `26.8.4`**（Apache 2.0）：Quarkus 原生架构继续稳坐企业级 SAML / OIDC 联邦与 Token Exchange 头把交椅，但 `26.8.x` 补丁周期密集修复了 **CVE-2026-117691（CVSS 9.1）** 等多项高危绕过，敲响了“不升级即高危”的警钟；
- **Zitadel `v4.20.3`**（AGPL-3.0 核心）与 **Logto `v1.47.0`**（MPL-2.0）：前者用 Go + 解耦 Next.js **Login V2** 打磨 API-first 多租户体验，后者则以开发者友好的 OAuth 2.1、RFC 9068 JWT、原生 Passkeys 与 MCP 接入体验成为 SaaS 团队的热门平替。

这篇文章与博客里三篇基础设施指南前后衔接：

- MCP 与 A2A 等协议层的整体职责边界，见 [2026 AI Agent 开放协议栈全景实战](/posts/agent-protocol-stack-mcp-a2a-agui-acp-2026/)；
- 本地开发期 `.env` 零明文代理与后量子密钥演进，见 [2026 开发者与 AI Agent 零泄漏密钥管理实战](/posts/secrets-management-openbao-infisical-sops-fnox-varlock-2026/)；
- 在自有 VPS 上用容器托管 IdP、配置反向代理与 TLS，可对照 [2026 自建 PaaS 与容器部署栈实战](/posts/self-hosted-paas-coolify-dokploy-kamal-uncloud-2026/)。

> [!TIP]
> **赶时间同学的一句话选型结论**：
> - **TypeScript / Next.js / Cloudflare Workers 全栈新项目，不想多维护一套 IdP**：直接上 **Better Auth `v1.7.32`**（需要对接 AI 客户端就挂 `@better-auth/mcp` + `@better-auth/cimd`）；
> - **中小团队 SaaS，想要接近 Auth0 / Clerk 的多租户 + RBAC + MCP 体验且避开 AGPL**：选 **Logto `v1.47.0`**（MPL-2.0，单机无需 Redis）；
> - **API-first 多租户、强审计与自定义登录页（接受 AGPL-3.0 或购买商业许可）**：选 **Zitadel `v4.20.3`**（Go + Login V2）；
> - **自建统一门户 SSO、反向代理前置认证与后量子尝鲜**：选 **authentik `2026.11`**（MIT，已彻底移除 Redis）；
> - **政企/大型内网复杂 SAML 联邦、LDAP/AD 桥接与标准合规**：选 **Keycloak `26.8.4`**（Apache 2.0，务必锁定最新补丁版）。

---

## 一、别再混为一谈：2026 开源身份认证的三层架构谱系

很多团队选型翻车的根源，是**拿“嵌入式认证库”和“独立集中式 IdP”硬比功能表**。其实在系统架构上，应该先判断自己需要的是**库（Library）**、**面向应用的 OIDC 服务**，还是**覆盖整家公司的统一身份底座（Enterprise IdP）**。

![2026 开源身份认证与 IAM 三层架构谱系图](./01-iam-architecture-spectrum.webp)

这三层的核心边界非常清楚：

1. **嵌入式应用认证层（Better Auth `v1.7.32`）**：代码直接跑在你的应用进程与数据库里，没有额外常驻容器，也没有跨网络令牌 introspection 开销。适合单一全栈产品，或希望快速给自有 API 挂上 OAuth 2.1 + MCP 授权能力的产品团队。
2. **多租户 OIDC 平台层（Logto `v1.47.0` / Zitadel `v4.20.3`）**：独立部署的现代身份服务，原生围绕 **Organization（多租户）+ RBAC + API Resource + Passkeys + 现代化 API** 设计，把“给多个 Web、Mobile、CLI 和 AI Agent 发令牌”做成开箱即用。
3. **自建统一 IdP 与企业联邦层（authentik `2026.11` / Keycloak `26.8.4`）**：不仅服务自研业务，还要接管公司里几十个老旧自建应用（通过反向代理 Outpost、LDAP、RADIUS 或 SAML），承担上游企业目录（Entra ID / Okta / AD）的 Broker 联邦与合规审计。

> [!NOTE]
> **为什么 2026 年不再建议从零手写 JWT 登录？**
> 一旦涉及 Passkeys（WebAuthn）、OAuth 2.1 PKCE、Refresh Token 轮换与重放检测、Back-channel Logout、SCIM 离职回收以及 MCP 资源绑定，手写实现不仅边际收益为零，还会不断暴露 CSRF、跨端会话 fixation 和签名算法降级漏洞。选一个活跃维护的开源底座，比维护自家“祖传 auth.js”省心十倍。

---

## 二、核心重头戏：2026 MCP OAuth 2.1 + CIMD 完整授权流

在早期远程 MCP 演示里，大家习惯直接在配置里硬编码 `Authorization: Bearer sk-...`。一旦把 MCP Server 暴露给团队或多租户 SaaS，这种做法立刻带来三个致命问题：**权限过宽（一把钥匙能调全部工具）、无法按工具域吊销、凭证易在日志或配置备份中泄漏**。

2026 年的 **MCP 授权规范（`2026-07-28`）** 把远程 MCP Server 彻底拉回了标准的 **OAuth 2.1** 轨道——并且**弃用了曾带来大量安全隐患的动态客户端注册（DCR，RFC 7591）**，改用更干净的 **CIMD（Client ID Metadata Documents）**。

![MCP OAuth 2.1（2026-07-28）+ RFC 9728 + CIMD + RFC 8707 授权时序图](./02-mcp-oauth21-cimd-flow.webp)

整条链路依赖四块“承重墙”规范协同工作：

| 规范组件 | 作用边界 | 解决了什么真实痛点 |
| :--- | :--- | :--- |
| **RFC 9728**（受保护资源元数据） | MCP Server 首次返回 `401` 时在 `WWW-Authenticate` 附带 `resource_metadata` URL（或 `/.well-known/oauth-protected-resource`） | 让客户端无需硬编码就能自动发现该 MCP Server 信任哪个 Authorization Server 及支持哪些 Scope |
| **CIMD**（Client ID Metadata Documents） | 客户端直接用一个 **HTTPS URL** 作为 `client_id`，授权服务器运行时拉取该 URL 的静态 JSON 元数据校验来源 | 彻底替代易被垃圾注册/滥用的 DCR（RFC 7591），实现免预注册、可溯源的去中心化客户端识别 |
| **OAuth 2.1 + PKCE（S256）** | 强制授权码 + `S256` 挑战码，禁止隐式流与明文密码流；高敏工具可选配合 **DPoP** 防令牌被窃后重放 | 堵死重定向劫持与本地代理窃取 `access_token` 后的横向重放风险 |
| **RFC 8707**（Resource Indicators） | 授权与换票时显式携带 `resource=https://api.example.com/mcp`，将令牌 `aud` 严格绑定到目标 MCP Server | 杜绝“拿 A 服务的 Token 糊弄 B 服务”（Confused Deputy / Token Passthrough 漏洞） |

如果某个破坏性 MCP 工具（例如生产发布、财务审批）需要二次强认证，还可以在 `401`/`403` 响应中叠加 **RFC 9470（Step-Up Authentication Challenge）**，要求客户端提示用户完成近期 MFA 或 Passkey 确认（校验 `max_age` / `acr_values`）后再放行。

---

## 三、五大开源认证栈横向对比：授权、依赖与 2026 关键能力

将五个方案放在同一张工程矩阵里，能一眼看清运维代价与演进边界：

| 维度 | Better Auth `v1.7.32` | authentik `2026.11` | Keycloak `26.8.4` | Zitadel `v4.20.3` | Logto `v1.47.0` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **开源协议** | **MIT** | **MIT** | **Apache 2.0** | **AGPL-3.0**（核心；SDK 多为 MIT/Apache） | **MPL-2.0** |
| **实现栈与镜像** | TypeScript（嵌入应用） | Python/Django + Go Outpost（提供 `distroless`） | Java / Quarkus | Go API + Next.js **Login V2** | Node.js / TypeScript |
| **数据库依赖** | 复用业务库（PG/MySQL/SQLite 等） | **PostgreSQL 14–18** | PG / MariaDB / MySQL / Oracle | **PostgreSQL 14–18** | **PostgreSQL 14+** |
| **缓存/集群依赖** | 无需（可选二级缓存） | **已彻底移除 Redis**（`2025.10` 起） | 内置 **Infinispan**（无需外部 Redis） | 无需（单库事件溯源架构） | 单机无需 Redis；**多副本扩展可选 Redis** |
| **建议运行内存** | 随宿主应用（极低） | 最低 2 GB，**生产推荐 4–8 GB** | 最低 1–2 GB，**生产推荐 2–4 GB JVM** | 轻量 Go + 独立 Next.js 登录容器 | 中等，容器部署友好 |
| **MCP / OAuth 2.1** | 原生 `@better-auth/mcp` + `@better-auth/cimd` | 标准 OAuth2/OIDC Provider | OAuth2/OIDC + Token Exchange | OAuth2/OIDC + DPoP/M2M | 原生 OAuth 2.1 + **RFC 9068** + DPoP + MCP 指南 |
| **Passkeys & PQC** | 内置 Passkeys 插件 | Passkeys + **ML-DSA-44/65/87 & 混合 TLS** | Passkeys + 企业级 MFA/ACR | 一等公民 Passkeys | 原生 Passkeys + 邮件/短信 MFA |
| **企业 SAML / SCIM** | 插件支持 SCIM 与 SSO 桥 | 强（Proxy/LDAP/RADIUS/SAML/SCIM） | **最强**（全协议企业联邦 + SPI） | 支持 SAML/OIDC/多租户组织 | 支持企业 SSO（SAML/OIDC）与组织 RBAC |

> [!IMPORTANT]
> **注意许可协议与商业合规边界**：
> - **Zitadel `v4`** 核心采用 **AGPL-3.0**：如果你只是内部自用一般影响有限，但若对 Zitadel 本身做定制修改并通过网络对外提供 SaaS 服务，就必须开源修改部分或购买官方商业许可；
> - **Logto**（MPL-2.0）、**authentik**（MIT）、**Better Auth**（MIT）与 **Keycloak**（Apache 2.0）在闭源商用集成上通常更少触发“传染性”担忧（仍建议以各仓库 `LICENSE` 与法务审核为准）。

---

## 四、实操模板：3 分钟跑通核心配置

下面给出三套最常用、可直接落地的最小配置模板。所有域名与密码均为占位符，切勿把真实密钥提交进 Git。

### 1. Better Auth v1.7.32：把 TS 应用变成合规 MCP 授权服务器

安装核心包、官方 MCP 插件、CIMD 伴生插件以及 Zod：

```bash
pnpm add better-auth @better-auth/mcp @better-auth/cimd @modelcontextprotocol/server zod
```

创建 `src/lib/auth.ts`。注意两个**极易踩坑的硬约束**：
1. **`jwt()` 插件是必填项**：`@better-auth/mcp` 依赖它生成稳定签名密钥并暴露 `/jwks` 供资源服务器验签；
2. **`mcp()` 会替代 `oauthProvider()`**：**不要同时注册两者**，否则路由与 Token 签发逻辑会冲突。

```typescript
import { betterAuth } from "better-auth";
import { jwt } from "better-auth/plugins";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  secret: process.env.BETTER_AUTH_SECRET,
  // 禁用通用 /token 裸端点，收口到 OAuth 2.1 / MCP 规范路径
  disabledPaths: ["/token"],
  database: {
    // 填入你的 PostgreSQL / Drizzle / Prisma 适配器配置
  },
  plugins: [
    jwt({ disableSettingJwtHeader: true }),
    mcp({
      // RFC 8707 资源绑定：签发令牌 aud 严格锁定到此 MCP 端点
      resource: "https://api.example.com/mcp",
      loginPage: "/sign-in",
      consentPage: "/consent",
    }),
    cimd({
      fetchClientMetadataResource,
      // 严格对齐 MCP 2026-07-28 授权规范
      metadataProfile: "mcp-2026-07-28",
    }),
  ],
});
```

在本地 MCP 客户端（如支持远程 HTTP 的编辑器或 `mcp-remote` 桥接器）里测试握手时，配置如下：

```json
{
  "mcpServers": {
    "my-app-mcp": {
      "command": "npx",
      "args": ["mcp-remote", "https://api.example.com/mcp"]
    }
  }
}
```

首次发起连接时，你的服务端会返回 `401 Unauthorized` 与 `resource_metadata` 指向 RFC 9728 文档，客户端自动跳往 `/sign-in` 与 `/consent` 完成 PKCE 授权，全程零静态 API Key 落盘。

> [!WARNING]
> 若你从早期 Better Auth `1.7.0` 升级上来，建议直接锁定最新 `v1.7.32`（避开早期 `1.7` 关于 `account` 表 `issuer` 字段必填的迁移小坑），并在升级前先在预发库跑通 Schema 迁移与 JWT 轮换检查。

### 2. authentik 2026.11：零 Redis + Distroless + 后量子演进

authentik 从 `2025.10` 移除 Redis 后，部署拓扑清爽了许多——缓存、WebSocket、后台任务与会话全部下沉到 PostgreSQL。官方提供了与版本严格绑定的 Compose 文件下载入口：

```bash
mkdir -p ~/apps/authentik && cd ~/apps/authentik
curl -fsSL -o compose.yml https://goauthentik.io/version/2026.11/lifecycle/container/compose.yml

# 生成强密钥并写入受控 .env（不要提交进 Git）
echo "PG_PASS=$(openssl rand -base64 36 | tr -d '\n')" >> .env
echo "AUTHENTIK_SECRET_KEY=$(openssl rand -base64 60 | tr -d '\n')" >> .env
chmod 600 .env

# 校验后拉起（可选将 server 镜像切换为 2026.11.0-distroless 缩小攻击面）
docker compose config -q && docker compose up -d
```

两个只有踩过坑才知道的 `2026.11` 实战细节：

- **PostgreSQL 连接池要留足余量**：移除 Redis 后，官方文档明确提示 PostgreSQL 需要承载约 **+50% 的数据库连接数**，建议生产环境调高 `max_connections` 或在前方加 PgBouncer；
- **ML-DSA 后量子签名的边界**：`2026.11` 支持生成并存储 **ML-DSA-44 / 65 / 87** 证书，OAuth2/OIDC 令牌签名（采用 SHAKE256 哈希声明）和 Outpost 内部 mTLS 均可平滑启用——但 **Outpost 必须同步升到 `2026.11+`**；同时 **SAML 暂未启用 PQC**，因为 XML Signature / Encryption 尚未敲定 ML-DSA 的 W3C 标准 URI。切勿盲目在旧版第三方 OIDC 客户端上强开 ML-DSA，先用双轨 Provider 做兼容灰度。

### 3. Zitadel v4.20.3 / Logto v1.47.0：现代多租户快速起盘

如果你偏好 Go 性能与 API-first 多租户，可以直接拉取 **Zitadel v4** 官方 Compose 模板（已内置 Traefik 路由、PostgreSQL 与解耦的 Next.js **Login V2**）：

```bash
mkdir -p ~/apps/zitadel && cd ~/apps/zitadel
curl -fsSLO https://raw.githubusercontent.com/zitadel/zitadel/main/deploy/compose/docker-compose.yml
curl -fsSLO https://raw.githubusercontent.com/zitadel/zitadel/main/deploy/compose/.env.example
cp .env.example .env

# 替换 .env 中的数据库口令及恰好 32 字符的 ZITADEL_MASTERKEY 后启动
docker compose up -d --wait
```

> [!NOTE]
> Zitadel v4 与 v3 最大的架构差异在于 **Login V2**：登录 UI 被拆成了独立的 `ghcr.io/zitadel/zitadel-login` 容器，必须通过反向代理把 `/ui/v2/login` 精确路由过去，并用拥有 `IAM_LOGIN_CLIENT` 角色的服务账号 PAT 文件与核心 API 通信。千万别漏配这条反代路径。

而如果你想在 **Logto `v1.47.0`** 里用单机极简方式跑起来，只需 PostgreSQL 即可（`REDIS_URL` 仅在多副本水平扩容时启用）：

```yaml
services:
  logto:
    image: ghcr.io/logto-io/logto:1.47.0
    restart: unless-stopped
    ports:
      - "3001:3001"
      - "3002:3002"
    depends_on:
      postgres:
        condition: service_healthy
    entrypoint: ["sh", "-c", "npm run cli db seed -- --swe && npm start"]
    environment:
      - TRUST_PROXY_HEADER=1
      - DB_URL=postgres://logto:<YOUR_STRONG_PG_PASSWORD>@postgres:5432/logto
      - ENDPOINT=https://auth.example.com
      - ADMIN_ENDPOINT=https://auth-admin.example.com
      # 单机无需 Redis；多副本部署再取消注释共享缓存与限流状态
      # - REDIS_URL=redis://:<YOUR_REDIS_PASSWORD>@redis:6379
    volumes:
      - logto-connectors:/etc/logto/packages/core/connectors

  postgres:
    image: postgres:17-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: logto
      POSTGRES_PASSWORD: <YOUR_STRONG_PG_PASSWORD>
      POSTGRES_DB: logto
    volumes:
      - postgres-data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U logto -d logto"]
      interval: 10s
      timeout: 5s
      retries: 5

volumes:
  logto-connectors:
  postgres-data:
```

（同样道理，若业务确实需要 **Keycloak `26.8.4`**，请务必显式钉死补丁镜像 `quay.io/keycloak/keycloak:26.8.4`，绝不要在生产 Compose 里写 `:latest` 或停留在 `26.8.0`。）

---

## 五、五维选型决策矩阵：照着业务约束直接对号入座

![2026 五大开源身份认证栈多维选型决策矩阵](./03-iam-selection-matrix.webp)

在做最终拍板前，不妨按这四个“硬问题”逐一排除：

1. **团队里有没有全职运维？**
   - 没有：优先 **Better Auth**（零额外服务）或 **Logto 单机 + PG**；不要一上来就在 2 GB 小 VPS 上硬扛 Keycloak + 复杂 SPI 插件。
2. **是否需要保护远程 MCP Server 与 AI Agent 工具链？**
   - 是：优先看是否原生支持 **OAuth 2.1 + RFC 9728 + CIMD / RFC 8707**（Better Auth `v1.7.32`、Logto `v1.47.0` 路径最顺滑；Keycloak 可用 Token Exchange 做精细委托）。
3. **是否要接管公司内网存量 SAML / LDAP / 老系统前置认证？**
   - 是：**authentik `2026.11`**（Proxy Outpost + 零 Redis + MIT）或 **Keycloak `26.8.4`**（复杂联邦与 Quarkus 集群）。
4. **有没有闭源 SaaS 分发或后量子合规要求？**
   - 闭源分发避开 **AGPL-3.0**（除非购买商业许可）；前瞻性 PQC 试点直接关注 **authentik `2026.11`** 的 ML-DSA + `X25519MLKEM768` 双轨验证。

---

## 六、复盘 Keycloak 26.8 真实 CVE：生产上线的五条安全红线

身份系统一旦失守，等于把整座楼的总钥匙交给了攻击者。仅仅在 **Keycloak `26.8.x`** 这一条稳定线的 2026 年补丁公告里，就出现了一串极具警示意义的真实漏洞：

- **`CVE-2026-117691`（CVSS 9.1，严重）**：SAML HTTP-Redirect 绑定中，URL 百分号编码参数名（例如 **`%53AMLResponse`**）导致服务端读取了攻击者伪造的**未签名 SAML 响应**而非已签名响应，引发联邦账号接管；
- **`CVE-2026-127227`**：身份代理（Broker）后置登录标记绑定不严，未严格锁定完成上游 IdP 登录的目标用户，导致账号接管（ATO）；
- **`CVE-2026-112208`**：Organization 身份优先登录流中的残留 `SSO_AUTH` 会话备注导致 ATO；
- **`CVE-2026-105305`**：Device Authorization Grant（设备码授权流）绕过客户端配置的 `minimum.acr.value` 强制 MFA 要求；
- **`CVE-2026-110931` & `CVE-2026-110932`**：未认证单请求即可通过 SAML `AuthorityBinding` 解析死循环触发 JVM `OutOfMemoryError`，或通过主题 Gzip 缓存打满宿主机磁盘（`<= 26.8.0`）。

![复盘真实 CVE 后的身份系统生产安全五条红线](./04-iam-security-redlines.webp)

把这些教训浓缩成每套 IAM 上线前必须逐项打钩的**五条生产安全红线**：

1. **协议层防编码与混淆绕过**：反向代理与 WAF 必须规范化重复/编码查询参数；能用 **OIDC / OAuth 2.1** 就绝不为新系统引入 SAML；老系统必须走 SAML 时，立即升级至修复 **`CVE-2026-117691`** 的补丁版本并禁用非必要绑定。
2. **禁用 DCR，强绑 `resource` 与 `acr`**：面向 AI Agent 的远程 MCP Server 全面转向 **CIMD + PKCE S256 + RFC 8707 `resource` 绑定**；启用设备码授权流时务必实测 `minimum.acr.value` 与 Step-Up 挑战是否真实生效，严防“旁路跳过 MFA”。
3. **Broker 登录与组织切换零状态残留**：凡涉及上游社交/企业 IdP 联邦（Broker）或多租户组织切换，升级后必须跑一轮负向回归——验证“A 账号取消/换浏览器后，能否复用残留会话链接到 B 账号”。
4. **未认证端点必须做资源隔离与限流**：给登录页、SAML XML 解析、发现文档与静态主题缓存挂上 **速率限制、请求体大小上限、容器磁盘配额与 JVM/内存硬限制**，防止一个未认证异常报文直接打挂全站认证（`CVE-2026-110931` / `110932`）。
5. **精简镜像 + 补丁订阅 + 渐进式 PQC**：优先采用 `distroless` 等最小攻击面镜像（如 authentik `2026.11.0-distroless`），把 IdP 安全通告接进日常告警流水线，**锁定补丁版本号并设置 72 小时高危 CVE 应急升级窗口**；TLS 密钥交换可先行开启 `X25519MLKEM768` 混合模式，令牌签名 ML-DSA 待下游全链路验签通过后再切主。

---

## 七、落地核对清单（上线前直接抄作业）

- [ ] **架构对齐**：确认当前属于“单应用嵌入式（Better Auth）”“多租户 OIDC（Logto/Zitadel）”还是“统一企业 IdP（authentik/Keycloak）”，不盲目上重型组件；
- [ ] **MCP 授权闭环**：验证未带 Token 访问 `/mcp` 是否返回 `401` + `WWW-Authenticate`（RFC 9728）；JWT `aud` 是否严格等于目标 `resource` URI；
- [ ] **登录与回调加固**：核对所有 `redirect_uri` 为精确白名单（禁用通配符子域），`TRUST_PROXY_HEADER` 与真实反代层级严格一致；
- [ ] **高可用与备份**：PostgreSQL 开启定时 WAL / 逻辑备份并实测异机恢复；authentik 移除 Redis 后按 **+50% 连接数** 评估 PG 连接池；
- [ ] **漏洞与限流门禁**：镜像版本显式固定到最新安全补丁（如 Keycloak `26.8.4`、authentik `2026.11`、Better Auth `1.7.32`），网关层对登录、Token 与 XML 解析端点启用限流与体大小上限。

把身份边界交给标准化协议与活跃维护的开源组件，把静态密钥从 AI 客户端里彻底请出去，你的服务安全水位和开发效率才能真正同时上一个台阶。你目前在项目或自建服务里用的是哪套 Auth / IdP？欢迎在评论区交流踩坑经历。
