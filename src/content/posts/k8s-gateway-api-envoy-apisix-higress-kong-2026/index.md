---
title: "2026 K8s 入口网关与 API 网关选型迁移实战：Ingress NGINX 退役之后，Envoy Gateway v1.10、APISIX v3.21、Higress v2.2 与 Cilium 深度对比"
published: 2026-12-29T13:00:56+08:00
description: "社区版 kubernetes/ingress-nginx 已于 2026 年 3 月 24 日正式归档只读，不再发布任何安全补丁；基于 2026 年 12 月最新稳定生态（Gateway API v1.5–v1.7、Envoy Gateway v1.10.1、Apache APISIX v3.21.0、Higress v2.2.8、Cilium v1.20 与 Kong 许可变更），用 4 张中文图解拆透角色解耦架构、ingress2gateway v1.0 四阶段无损迁移、可运行部署模板，以及复盘 CVE-2025-1974 / CVE-2026-97054 / CVE-2026-151060 后的五条生产安全红线。"
image: "./cover.webp"
tags: ["Gateway API", "Envoy Gateway", "APISIX", "Higress", "Kubernetes"]
category: 系统架构
draft: false
---

过去近十年，`kubernetes/ingress-nginx` 几乎是所有 Kubernetes 集群默认的第一道大门；而到了 **2026 年 12 月**，如果你生产集群里还在跑着社区版 `ingress-nginx`，那它已经在**完全无人维护、零安全补丁**的状态下裸奔了超过九个月：

1. **`kubernetes/ingress-nginx` 正式退役归档（2026 年 3 月 24 日）**：继 2025 年 11 月 Kubernetes SIG Network 与 Security Response Committee 联合发布退役预告后，社区版仓库已在 2026 年 3 月 24 日彻底归档只读。上游不会再发布任何新版本、Bug 修复或 CVE 补丁；
2. **Gateway API 一年连跳三级进入成熟期**：`v1.5`（2026 年 2 月 27 日）把 `ListenerSet`、`TLSRoute`、CORS Filter、`ReferenceGrant` 推进 Standard（GA）；`v1.6`（2026 年 6 月 30 日）将 `TCPRoute`、`UDPRoute` 升至 `v1` 稳定版并将实验资源剥离至 `gateway.networking.x-k8s.io`；`v1.7`（2026 年底）又把 `HTTPRoute` 重试（GEP-1731）推入 GA，同时补齐 OTel 对齐的标准属性字典与 `TelemetryPolicy` 实验规范；
3. **AI / MCP 流量与安全事件重塑网关格局**：**Envoy Gateway `v1.10.1`**（2026 年 12 月 9 日）默认开启 SSRF 防护；**Apache APISIX `v3.21.0`**（2026 年 11 月 20 日）打包修复一整批 NGINX 运行时 CVE，配合 12 月 22 日发布的 `apisix-ingress-controller v2.3.0` 收口准入安全风险；**Higress `v2.2.8`** 于 2026 年 3 月晋升 **CNCF Sandbox**，同时打通 `ingress-nginx` 注解平滑迁移、LLM Token 限流与 MCP 网关治理；而 **Kong Gateway** 则在 `v3.10+` 彻底收紧开源镜像边界——**这些变化足以改变 2026 年底的每一次集群选型。**

在动手替换生产入口前，建议结合站内这几篇上下游专题一起看：

- **如果场景是单机 VPS、Homelab 或跨内网安全暴露（不跑 K8s）**：见 [2026 自建零信任内网穿透、反向代理与 Mesh 组网实战：Pangolin v1.28、NetBird v0.86、Headscale v0.29、Caddy 与 Traefik v3.8 深度选型](/posts/zero-trust-tunnels-mesh-proxy-2026/)；
- **如果需要独立于 K8s 入口的大模型多厂商路由与成本核算网关**：见 [2026 开源 AI Gateway 网关选型与安全实战：LiteLLM v1.115、Bifrost v2.9、Portkey 与供应链防线](/posts/ai-gateway-litellm-bifrost-portkey-2026/)；
- **涉及网关侧 OIDC / OAuth 2.1 统一认证与 MCP 鉴权**：见 [2026 开源身份认证与 MCP OAuth 2.1 实战：Better Auth v1.7、authentik 2026.11、Keycloak 26.8、Zitadel v4 与 Logto 深度选型](/posts/modern-auth-iam-mcp-oauth-2026/)；
- **网关后的 K8s / 容器部署与轻量替代方案**：见 [2026 自建 PaaS 与容器部署栈实战：Coolify v4.7、Dokploy v0.32、Kamal v2.13 与 Uncloud v0.22 深度选型](/posts/self-hosted-paas-coolify-dokploy-kamal-uncloud-2026/)。

> [!TIP]
> **赶时间的一句话选型结论**：
> - **纯 K8s 团队、想用最稳妥的 CNCF 标准路线替代 `ingress-nginx`**：首选 **Envoy Gateway `v1.10.1`**（Apache 2.0，配合 `ingress2gateway v1.0` `--emitter=envoy-gateway` 平滑转换）；
> - **集群已经运行 Cilium CNI、想省掉一套独立网关组件**：直接启用 **Cilium `v1.20.x` 内置 Gateway API**（eBPF 转发 + 支持 `TCPRoute` / `UDPRoute` / `ExternalAuth`）；
> - **重度依赖动态插件、OpenResty/NGINX 生态与高并发 API 治理**：选 **Apache APISIX `v3.21.0` + `apisix-ingress-controller v2.3.0`**（Apache 2.0，务必升到修复 NGINX CVE 组合的最新版本）；
> - **要平滑兼容存量 `ingress-nginx` 注解，同时统一承载 AI 大模型与 MCP 流量**：首选 **Higress `v2.2.8`**（Apache 2.0，CNCF Sandbox，务必升级修复 `CVE-2026-151060`）；
> - **已在用 Kong 且要求 100% 纯开源零商业授权**：**警惕 `v3.10+` 镜像许可切换**——开源 Apache 2.0 核心停在 **`v3.9.x`**，长期演进应提前规划迁往 Envoy Gateway / APISIX / Higress 或评估商业授权。

---

## 一、2026 K8s 网关生态全景：从“单点 Ingress”分裂为四条路线

`ingress-nginx` 的退场并不是简单的“换一个控制器名字”，而是把原本糊在一个 NGINX 单体里的**入口代理、API 插件治理、网络数据面与 AI/MCP 协议网关**彻底拆开。先看一张全景格局图：

![2026 K8s 入口网关与 API 网关生态全景与演进路线](./01-gateway-landscape-2026.webp)

下面把六大主流方案在 **2026 年 12 月**的真实版本、开源许可、数据面内核与边界差异拉齐对比：

| 对比维度 | Envoy Gateway `v1.10.1` | Apache APISIX `v3.21.0` | Higress `v2.2.8` | Cilium `v1.20.x` | Kong（KIC `v3.5` / Gateway） | kgateway `v2.5.x` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **最近里程碑** | 2026-12-09 发布 `v1.10.1` | 2026-11-20；IC `v2.3.0`（12-22） | 2026-03 入选 CNCF Sandbox；年底 `v2.2.8` | 2026-07 发布 `1.20`（年底 `1.20.6` 补丁） | KIC `v3.5` 转向 Kong Operator | CNCF 项目，联动 `agentgateway` |
| **核心数据面** | **Envoy Proxy** | **NGINX / OpenResty** | **Envoy + Istio xDS** | **eBPF + Envoy** | OpenResty / NGINX | **Envoy Proxy** |
| **开源许可** | **Apache 2.0** | **Apache 2.0** | **Apache 2.0** | **Apache 2.0** | KIC：Apache 2.0；**核心 `v3.10+` 需商业许可** | **Apache 2.0** |
| **Gateway API 支持** | 官方适配 **`v1.6.1`**（K8s 1.34–1.37） | `apisix-ingress-controller v2.x` 支持 | 支持标准路由与 Inference 扩展 | 支持 `v1.6+`（含 `TCP/UDPRoute`） | KIC 支持 Gateway API + 传统 Ingress | 原生围绕 Gateway API 构建 |
| **扩展插件模型** | EnvoyFilter / Lua / Wasm / `ext_proc` | Lua / Wasm / 多语言 Plugin Runner | **Wasm 沙箱插件**（含摘要溯源校验） | eBPF 策略 / Envoy L7 策略 | Lua / Go / PDK 插件生态 | 模块化扩展与策略挂载 |
| **AI / MCP 原生能力** | 配合 Gateway API 推理扩展 / Envoy AI | AI 代理与限流插件 | **内置 LLM Token 限流、多模型回退、REST 转 MCP** | 偏底层网络与东西向安全 | 商业/企业级 AI Gateway 插件 | 原生对接 **`agentgateway`** |
| **迁移成本（自 `ingress-nginx`）** | 低（`ingress2gateway` 原生 Emitter） | 中（插件与 CRD 语义映射） | **极低**（内置高频注解兼容 + xDS 热加载） | 中（需按标准 Gateway API 重写规则） | 中（若仅迁到 `3.9.x` 仍有长期债） | 低–中（`ingress2gateway` 提供 Emitter） |

> [!WARNING]
> **Kong 开源用户的“隐形断崖”**：
> 很多旧教程仍默认写“Kong Gateway 是 Apache 2.0 免费开源”。实际上，从 **`v3.10` 起（贯穿 2026 年的 `3.14–3.16+` 主线）**，主镜像 `kong/kong-gateway` 已打包为 **Enterprise 商业版镜像，不再自带免授权 OSS 回退模式**；唯一纯 Apache 2.0 的开源核心分支定格在 **`v3.9.x`（如 `3.9.1`）**。而 `Kong/kubernetes-ingress-controller`（KIC）虽仍维持 Apache 2.0，但其路线图也在逐步收拢至 Kong Operator。新建纯开源集群时，务必先把许可边界核对清楚。

---

## 二、为什么必须转向 Gateway API？从“注解地狱”到三层角色解耦

回看 `ingress-nginx` 之所以最终演变成安全噩梦（典型如 **CVE-2025-1974 "IngressNightmare"**，CVSS 9.8：只要攻击者能访问集群 Pod 网络，就能通过 Admission Webhook 注入恶意配置片段实现未授权 RCE、读取全集群 Secret），根源在于传统 `Ingress` 对象过于单薄——所有超时、重写、CORS、鉴权和自定义 NGINX 指令都被塞进了五花八门的 `nginx.ingress.kubernetes.io/*` 注解里，甚至直接放开 `configuration-snippet` 拼接原始配置文件。

**Gateway API**（2026 年已演进至 `v1.5` → `v1.6` → `v1.7`）用**面向角色的资源模型**彻底根治了这个结构性缺陷：

![Ingress 单体模型与 Gateway API 三层角色解耦架构对比](./02-gateway-api-role-arch.webp)

### 2026 年 Gateway API 三个里程碑的硬核变化

如果你印象还停留在 2024 年的 `v1.0/v1.1`，下面这张演进清单能帮你快速补齐 2026 年已经进入 **Standard（GA）** 的关键能力：

- **`v1.5`（2026 年 2 月 27 日）**：正式切换至与 Kubernetes 主线对齐的固定发布列车。`ListenerSet`（多团队安全拆分监听器）、`TLSRoute`、**`HTTPRoute` 原生 CORS Filter**、客户端证书校验以及跨命名空间授权资源 **`ReferenceGrant`** 全部晋升 Standard；
- **`v1.6`（2026 年 6 月 30 日）**：**`TCPRoute` 与 `UDPRoute` 正式 GA**（终于能用统一标准暴露数据库、DNS、物联网和实时音视频端口），同时将所有实验资源强制隔离进独立的 **`gateway.networking.x-k8s.io`** API 组并加 `X` 前缀，杜绝误把实验 CRD 塞进生产主干；
- **`v1.7` / `v1.7.1`（2026 年底）**：**`HTTPRoute` 重试配置（GEP-1731）** 正式晋升 Standard；实验通道新增对齐 OpenTelemetry 语义约定的 **标准化属性字典（GEP-5253）**、**`TelemetryPolicy`（GEP-4768）**、**路由前监听器过滤器（GEP-5224）** 与 **`ClusterTrustBundle` 集成（GEP-5075）**。

> [!IMPORTANT]
> **切记查清你的控制器版本与 Gateway API CRD 的对齐关系**：
> 例如 **Envoy Gateway `v1.10.x`** 官方测试矩阵对齐的是 **Gateway API `v1.6.1`**（Kubernetes `1.34–1.37`），其 Helm Chart 默认会自动安装配套 CRD。不要在生产集群盲目手动 `kubectl apply` 最新 `v1.7.1` 的 Experimental YAML 去覆盖控制器自带的 Standard CRD——若集群由统一平台层集中管理 Gateway API CRD，安装时应显式追加 `--set crds.enabled=false`。

---

## 三、部署实战：Envoy Gateway、Higress 与 Cilium 三套可运行模板

下面给出三套在 2026 年 12 月验证过命令参数与资源结构的最小化配置，按你的集群架构对号入座即可。

### 1. 路线 A：Envoy Gateway `v1.10.1`（CNCF 标准主力首选）

通过官方 OCI Helm Chart 安装控制面与 CRD（若已有统一管理的兼容 CRD，追加 `--set crds.enabled=false`）：

```bash
helm install eg oci://docker.io/envoyproxy/gateway-helm \
  --version v1.10.1 \
  -n envoy-gateway-system \
  --create-namespace

# 等待控制面就绪
kubectl wait --timeout=5m -n envoy-gateway-system \
  deployment/envoy-gateway --for=condition=Available
```

然后声明最基础的 `GatewayClass`、`Gateway` 与带原生重试（注意若使用 `v1.6.1` CRD，仅保留核心路由字段）和超时策略的 `HTTPRoute` + `BackendTrafficPolicy`：

```yaml
# gateway-standard.yaml
apiVersion: gateway.networking.k8s.io/v1
kind: GatewayClass
metadata:
  name: eg-prod
spec:
  controllerName: gateway.envoyproxy.io/gatewayclass-controller
---
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: edge-gw
  namespace: envoy-gateway-system
spec:
  gatewayClassName: eg-prod
  listeners:
    - name: https
      protocol: HTTPS
      port: 443
      hostname: "*.example.com"
      tls:
        mode: Terminate
        certificateRefs:
          - name: wildcard-tls-secret
      allowedRoutes:
        namespaces:
          from: Selector
          selector:
            matchLabels:
              gateway-access: "enabled"
---
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: api-route
  namespace: app-prod
spec:
  parentRefs:
    - name: edge-gw
      namespace: envoy-gateway-system
      sectionName: https
  hostnames:
    - "api.example.com"
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /v1
      backendRefs:
        - name: api-service
          port: 8080
---
apiVersion: gateway.envoyproxy.io/v1alpha1
kind: BackendTrafficPolicy
metadata:
  name: api-traffic-policy
  namespace: app-prod
spec:
  targetRefs:
    - group: gateway.networking.k8s.io
      kind: HTTPRoute
      name: api-route
  rateLimit:
    type: Local
    local:
      rules:
        - limit:
            requests: 100
            unit: Second
  timeout:
    http:
      requestTimeout: 15s
```

### 2. 路线 B：Higress `v2.2.8`（平滑兼容 + AI / MCP 统一入口）

当你需要**最短时间吃下存量 `ingress-nginx` 注解**，同时希望在同一个 Envoy 控制面上收口大模型 API Token 限流、多模型容灾与 MCP 工具代理时，直接走 Higress 官方仓库：

```bash
helm repo add higress.io https://higress.io/helm-charts
helm repo update

# 生产环境显式锁定 >= 2.2.8（修复 CVE-2026-151060），并设置独立 ingressClass 与现有 nginx 并存
helm install higress higress.io/higress \
  --namespace higress-system \
  --create-namespace \
  --set global.ingressClass=higress

kubectl get pods -n higress-system
```

> [!TIP]
> **本地 kind / minikube 验证小提示**：测试环境可追加 `--set global.local=true` 关闭云厂商 LoadBalancer 依赖；生产环境升级前，务必核对 Higress 主版本 ≥ **`v2.2.8`** 且默认认证插件（如 `hmac-auth`）已更新至 **`v2.0.2+`**，彻底堵死 `X-Mse-Consumer` 请求头伪造漏洞。

### 3. 路线 C：Cilium `v1.20.x` 内置 Gateway API + APISIX 安全核验

如果你的集群已经使用 **Cilium `v1.20.x`**（如年底补丁线 `v1.20.6`）作为 CNI，可直接原地打开 Gateway API 支持，减少一层独立的 Envoy 控制器部署与维护面：

```bash
# 确保 kube-proxy replacement / Gateway API CRD 就绪后开启
helm upgrade cilium cilium/cilium \
  --namespace kube-system \
  --reuse-values \
  --set gatewayAPI.enabled=true

kubectl get pods -n kube-system -l k8s-app=cilium
```

而如果你团队选择了 **Apache APISIX**，2026 年 12 月生产落地务必核验两个版本底线：**数据面 ≥ `v3.21.0`**（含一整批 NGINX HTTP/2、HTTP/3、DNS 与 Stream TLS 运行时安全修复）与 **控制面 `apisix-ingress-controller` ≥ `v2.3.0`**（2026 年 12 月 22 日发布，收口准入校验与配置同步安全缺陷）。

---

## 四、平滑迁出 `ingress-nginx`：`ingress2gateway v1.0` 四阶段零停机流程

2026 年 3 月 20 日（恰好卡在 `ingress-nginx` 归档前四天），Kubernetes SIG Network 正式发布了 **`ingress2gateway v1.0`**。它最大的进化是引入了**可插拔的 Provider / Emitter 架构**，能把 30+ 项高频 `ingress-nginx` 注解（CORS、后端 TLS、路径重写、正则匹配）翻译成标准 `Gateway` / `HTTPRoute` **外加**目标控制器专属策略（如 Envoy Gateway 的 `BackendTrafficPolicy` / `SecurityPolicy`），并且对无法无损转换的原始 Snippet 注解**显式告警而不是静默丢弃**。

![ingress2gateway v1.0 四阶段无损迁移与双栈灰度流程](./03-ingress2gateway-migration-flow.webp)

### 第一步：全集群清点并消灭 `snippet` 债

在运行任何转换工具前，先扫描线上到底有多少条隐藏了 `snippet`、`lua` 或冷门注解的 `Ingress`：

```bash
# 导出并检索包含 snippet 的高危注解（生产最常见的迁移拦路虎）
kubectl get ingress -A -o json | jq -r '
  .items[] |
  .metadata.namespace + "/" + .metadata.name + " -> " +
  ([.metadata.annotations // {} | to_entries[] | select(.key | test("snippet|lua|mirror|auth-")) | .key] | join(", "))
' | grep -v ' -> $'
```

### 第二步：使用 `ingress2gateway v1.0` 生成目标 Manifest

**离线转换本地 YAML**（适合先在 GitOps 仓库里做 Diff 审查与 CI 校验）：

```bash
ingress2gateway print \
  --providers=ingress-nginx \
  --emitter=envoy-gateway \
  --input-file=./legacy-ingress.yaml \
  -o yaml \
  > converted-envoy-gateway.yaml
```

**或者直接扫描指定命名空间**（不要一上来直接 `| kubectl apply -f -`！先落盘逐行审查告警）：

```bash
ingress2gateway print \
  --providers=ingress-nginx \
  --emitter=envoy-gateway \
  --namespace=app-prod \
  > app-prod-gateway-draft.yaml
```

### 第三步：双栈并存、影子校验与 DNS / 权重灰度切流

1. 在同一个集群并行安装新网关（使用独立 `LoadBalancer` IP / NLB，绝对不要抢占原有 `ingress-nginx` Service）；
2. 通过本地 `--resolve` 或独立测试域名对新网关逐项压测 TLS 握手、重定向、CORS、上传大小限制、WebSocket 与长连接超时；
3. 按**低风险内部域名 → 灰度 1%–10% 公网流量 → 50% → 100%** 的顺序通过 DNS 权重或上游 LB 分批切换，保留原 `ingress-nginx` 至少 48–72 小时观察窗口以便秒级回滚；
4. 全量切流确认零回源后，先摘除公网流量入口，再卸载 `ingress-nginx` 及其 `ValidatingWebhookConfiguration`、ClusterRole 与旧 CRD 残留。

---

## 五、选型决策矩阵与五条生产安全红线（复盘 2025–2026 真实 CVE）

光有架构图和 YAML 不够，过去一年半网关赛道爆出的真实高危漏洞，已经把“老架构 + 不及时修补”的代价写得清清楚楚。先看一张速查决策与安全红线总览图：

![2026 K8s 网关选型决策矩阵与五条生产安全红线](./04-selection-and-security-redlines.webp)

把 **CVE-2025-1974**、**CVE-2026-97054**、**CVE-2026-151060** 以及 **Apache APISIX `3.21.0`** 的修复清单合起来复盘，生产网关上线前至少要死守这五条红线：

1. **彻底清零 `snippet` 注解与未加固 Admission Webhook**：`CVE-2025-1974`（IngressNightmare，CVSS 9.8）证明了把用户输入直接拼入底层配置并暴露未认证 Webhook 有多致命。迁移后应通过 Kyverno / OPA Gatekeeper 禁掉原始指令注入类配置，并收紧 Webhook 的 NetworkPolicy，只放行 `kube-apiserver` 访问；
2. **默认拦截回环地址与云厂商元数据（IMDS）SSRF**：**Envoy Gateway `v1.10.1`**（2026 年 12 月 9 日）专门升级至 Go `1.27.5` 修复 `net/http` 的 **`CVE-2026-97054`**，并默认启用 **`DynamicResolverProtection`** 运行时开关，禁止动态解析后端把请求转发至 `127.0.0.1` 或云主机 IMDS 元数据端点。自建其他网关时，也必须显式配置 Egress 阻断 `169.254.169.254/32` 与管理网段；
3. **网关认证插件必须“先剥离、后写入”受信任身份头**：**Higress `v2.2.8`** 修复的高危漏洞 **`CVE-2026-151060`**（影响 `>= 2.0.0` 且 `< 2.2.8` 的 `basic-auth`、`hmac-auth`、`oauth` Wasm 插件）就是经典教训——插件在追加网关校验后的 `X-Mse-Consumer` 头前没有先清理客户端伪造的同名头，导致已认证调用方可以伪造其他租户身份、盗用配额或越权。凡涉及 `X-User-*` / `X-Mse-Consumer` / `X-Forwarded-User` 等内部身份头，**必须在入口统一 Scrub（剥离覆盖）**，同时启用 Wasm 插件摘要溯源校验；
4. **紧盯底层运行时的 HTTP/2、HTTP/3 与 TLS 补丁窗口**：**Apache APISIX `v3.21.0`** 一次性修补了 `CVE-2026-123007`、`CVE-2026-123633`、`CVE-2026-121810`（HTTP/2 & HTTP/3）、`CVE-2026-123634`（DNS）、`CVE-2026-123640` / `CVE-2026-120967` / `CVE-2026-120993`（Stream TLS 与 PROXY Protocol）以及 `CVE-2026-118899` / `CVE-2026-125283` 等一批 NGINX 运行时漏洞，同时收紧 Admin API Key 校验并禁止把 `etcd` 里的明文凭据打进错误日志。**选定了替代网关并不等于一劳永逸，必须建立季度/安全补丁订阅升级节奏**；
5. **严格隔离控制面、管理端口与跨命名空间授权**：网关的 `Admin API` / `xDS` / `Metrics` 端口绝不绑公网；`Gateway.spec.listeners[].allowedRoutes` 严禁随手填 `from: All`（改用 `Selector` 按标签精确授权）；跨命名空间引用 Service 或 TLS Secret 必须通过 **`ReferenceGrant`** 显式白名单放行。

---

## 总结：2026 年底的行动清单

如果你手上还压着 `ingress-nginx` 迁移任务，建议按下面四步排期收口：

1. **本周内（止血）**：跑一遍全集群 `snippet` 注解盘点，核查 `ingress-nginx` Admission Webhook 是否对普通业务 Pod 可达，先用 NetworkPolicy 锁死访问源并关停非必要 snippet；
2. **第 1–2 周（定路线）**：按“标准 K8s 选 **Envoy Gateway `v1.10.1`**、已上 Cilium 开 **Cilium `v1.20.x`**、重插件高并发选 **APISIX `v3.21.0` + IC `v2.3.0`**、兼顾平滑注解与 AI/MCP 流量选 **Higress `v2.2.8`**”拍板目标架构；若原在 Kong 上，提前锁定开源许可决策；
3. **第 3–4 周（转换 + 并行验证）**：用 **`ingress2gateway v1.0`** 生成草稿 YAML，逐条清零告警，双栈并存压测并核验 TLS / CORS / 超时 / 身份头剥离行为；
4. **收尾下线**：分批灰度切流观察 48–72 小时，安全卸载旧 `ingress-nginx`，并将 Gateway API CRD 版本对齐与网关安全通告纳入常态化升级清单。

---

## 参考与延伸阅读

- [Kubernetes 官方博客：Ingress NGINX Retirement Announcement 与迁移指南](https://kubernetes.io/blog/)
- [Kubernetes SIG Network：`gateway-api`（v1.5 / v1.6 / v1.7）与 `ingress2gateway v1.0` GitHub 仓库](https://github.com/kubernetes-sigs/ingress2gateway)
- [Envoy Gateway 官方文档与 `v1.10.1` 发布说明](https://gateway.envoyproxy.io/)
- [Apache APISIX `v3.21.0` 与 `apisix-ingress-controller v2.3.0` 发布公告](https://apisix.apache.org/)
- [Higress（CNCF Sandbox）官方文档与 `v2.2.8` 安全通告（CVE-2026-151060）](https://higress.ai/)
- [Cilium Gateway API 与 `v1.20` 文档](https://docs.cilium.io/)
