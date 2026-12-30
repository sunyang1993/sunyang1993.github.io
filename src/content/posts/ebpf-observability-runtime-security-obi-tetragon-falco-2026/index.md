---
title: "2026 eBPF 零侵入可观测性与运行时安全实战：OBI v1.0、Grafana Beyla v3.47、Cilium v1.20、Tetragon v1.8 与 Falco v0.45 深度选型"
published: 2026-12-30T09:00:57+08:00
description: "告别给每个微服务逐个埋 SDK、网络丢包靠猜、以及容器被入侵后才收到告警的被动运维：基于 2026 年 12 月最新稳定生态（OpenTelemetry eBPF Instrumentation v1.0.0、Grafana Beyla v3.47.0、Cilium v1.20.6、Tetragon v1.8.0 与 Falco v0.45.2），用 4 张中文图解拆透三层内核态参考架构、OBI 与 Beyla 分工、检测告警 vs 内核强阻断（含 sopath 虚拟热补丁）与复盘 2026 真实 CVE 后的五条生产红线。"
image: "./cover.webp"
tags: ["eBPF", "OpenTelemetry", "Tetragon", "Falco", "Cilium"]
category: 系统架构
draft: false
---

在多语言微服务和 AI Agent 沙箱并存的集群里，平台团队几乎都会撞上同一堵墙：**业务语言五花八门（Go / Java / Python / Node.js / Rust），想补齐调用链、看清跨服务 L7 流量、再把容器越权与供应链反弹 shell 拦在内核门外**——如果全部靠业务侧逐个接入 SDK、Sidecar 和用户态 agent，落地周期往往动辄数月，性能损耗和配置漂移还会让 SRE 头疼不已。

站在 **2026 年 12 月 30 日**，Linux 内核态 **eBPF** 生态在“零侵入可观测性”与“运行时安全”两条主线上同时跨过了分水岭：

1. **OpenTelemetry eBPF Instrumentation（OBI）`v1.0.0`**（2026-10-30 GA，Apache 2.0）：由 Grafana Labs 捐赠 **Beyla** 核心代码演化而来的 CNCF / OTel 上游标准项目。无需修改源码或重编译，直接在内核/协议层自动生成 HTTP/HTTPS、gRPC、SQL、Redis、Kafka 等 **RED 指标与分布式追踪**，并支持 W3C `traceparent` 上下文传播；
2. **Grafana Beyla `v3.47.0`**（2026-12-18 发布，Apache 2.0）：作为 OBI 的下游发行版，把 OBI 当作 Go 核心依赖引入，并在其上封装了 `BEYLA_` / `beyla_` 配置习惯、原生 Go 命名空间推断、更完善的 Rust 默认支持以及面向 Grafana Cloud / Alloy 的开箱仪表盘联动；
3. **Cilium `v1.20.6` & Hubble**（2026 年 12 月中旬补丁，Apache 2.0）：围绕 Linux `5.10+` 基线和 CO-RE / BTF，在 XDP / TC / Socket 层承担 L3/L4/L7 数据面转发、`kube-proxy` 替代以及基于身份（Identity-Aware）的 Hubble 实时网络流可观测；
4. **Cilium Tetragon `v1.8.0`**（2026-11-11 发布，Apache 2.0）：该项目史上最大版本（**1,260+ 次提交、566 个 PR、50+ 位贡献者**），把“内核态安全观测”推向真正的**状态化策略（Stateful Policies）**、**命令行参数精准过滤（`matchCmdArgs`）**、**调用栈筛选 uprobe（`matchUserCallers`）**，甚至支持在满足新内核条件下通过 **`Override + sopath` 做不停机用户态函数虚拟热补丁**；
5. **Falco `v0.45.2`**（2026-10-29 发布，Apache 2.0）：经典 CNCF 运行时“安全摄像头”。值得特别注意的是，**Falco `v0.44.0`（2026-05-26）已彻底移除旧版 `ebpf` 探针、gVisor 引擎以及直连 gRPC 输出/服务端**，全量转向 **`modern_ebpf`** 探针；`v0.45.x` 进一步加入规则原始字节匹配（raw byte matching）、重载状态端点、可抢占内核改进及针对可疑容器 GPU 活动的检测规则，`v0.45.2` 则同步内置了 **OpenSSL 3.5.9 LTS** 与更新的 CA 信任库。

> [!WARNING]
> **上线或升级前，先核对两组 2026 真实高危 CVE 水位线**：
> - **Tetragon 低于 `v1.7.0`？** 命中 **`CVE-2026-65960`（CVSS 8.8 高危，关键功能缺少认证）**。旧版默认 Helm 部署会在 `localhost:54321` TCP 端口暴露未认证的 gRPC 管理 API，同节点的 `hostNetwork` Pod 可直接调用管理接口篡改 `TracingPolicy`。**`v1.7.0+`** 已将默认监听切换为 Unix Domain Socket（`/var/run/tetragon/tetragon.sock`），请直接部署 **`v1.8.0+`**；
> - **OBI 低于 `v0.9.0`（或同步老版本 Beyla）？** 命中 **`CVE-2026-45676`**（畸形 ELF 解析本地 DoS）、**`CVE-2026-45681`**（per-CPU 消息缓冲区回退路径信息泄漏）及 **`CVE-2026-45686`**（Memcached 文本协议解析器整数溢出 DoS）等一系列解析层漏洞。请统一锁定 **`OBI >= v1.0.0`**（或 **`Beyla >= v3.47.0`**），这些修复已全部包含在 `v0.9.0+` 中。

在规划具体组件前，建议把这篇内核层实践与站内三篇互补文章串联阅读，避免架构职责重叠：

- **上游采集后端与存储选型（OTel Collector / Alloy / VictoriaLogs / SigNoz）**：[2026 自建可观测性栈实战：OpenTelemetry + Grafana Alloy、VictoriaLogs、SigNoz、OpenObserve 与 ClickStack 深度选型](/posts/self-hosted-observability-stack-2026/)；
- **K8s 南北向入口与 L7 网关（Cilium / Envoy Gateway / APISIX / Higress）**：[2026 K8s 入口网关与 API 网关选型迁移实战：Ingress NGINX 退役之后，Envoy Gateway v1.10、APISIX v3.21、Higress v2.2 与 Cilium 深度对比](/posts/k8s-gateway-api-envoy-apisix-higress-kong-2026/)；
- **AI 编程代理与不可信代码隔离边界**：[2026 AI 编程代理沙箱隔离实战：从 Seatbelt / Bubblewrap、Docker Sandboxes 到 Firecracker / E2B](/posts/ai-agent-sandbox-guide-2026/)。

> [!TIP]
> **赶时间的一句话选型结论**：
> - **只想要零代码 HTTP/gRPC/SQL/Kafka 指标与链路，且栈里已全面拥抱 OpenTelemetry 标准**：首选 **`OBI v1.0.0`**；
> - **深度使用 Grafana Alloy / Tempo / Grafana Cloud，想要开箱仪表盘与 `BEYLA_` 变量习惯**：选 **`Grafana Beyla v3.47.0`**；
> - **要换掉笨重的 `iptables` / `kube-proxy` 并实时看懂 Pod 间 L3/L4/L7 流量拓扑**：上 **`Cilium v1.20.6` + Hubble**；
> - **需要合规审计、丰富社区检测规则、把异常系统调用告警送进 SIEM / Slack（只检测不杀进程）**：选 **`Falco v0.45.2`（`modern_ebpf`）**；
> - **需要内核级即时阻断（`SIGKILL`）、状态化进程链防控或极高敏感环境的 `sopath` 紧急热补丁**：选 **`Tetragon v1.8.0`**（很多成熟团队会同时运行“Falco 做广度审计 + Tetragon 做关键红线强阻断”）。

---

## 一、三层协同参考架构：别拿一个 eBPF 工具硬扛所有问题

不少团队刚接触 eBPF 时，很容易产生“装一个 DaemonSet 就能包打天下”的错觉。事实上，**遥测解析、网络数据面、安全审计与强制阻断**各自挂接的内核 Hook、风险模型和 CPU 预算完全不同，在生产架构里应清晰拆成三层：

![2026 Linux 内核态 eBPF 三层协同参考架构](./01-ebpf-three-layer-architecture-2026.webp)

1. **第一层：零侵入应用遥测层（OBI `v1.0` / Beyla `v3.47`）**
   利用 `uprobe`（覆盖 TLS / 运行时符号）与网络套接字探针解析明文或加密前后的协议帧，在完全不碰业务代码的前提下产出 RED 指标与 Distributed Tracing Span，统一经由 OTLP 推送到上游 OpenTelemetry Collector 或 Grafana Alloy。
   **边界提醒**：eBPF 零侵入遥测解决的是“黑盒服务 80% 的入口/出口延迟、错误率与依赖拓扑”，**它无法替代业务自定义 Span 属性**（如订单号、租户等级或 LLM Token 消耗明细）。核心服务建议采用“OBI 兜底全覆盖 + 关键业务路径保留轻量 OTel SDK”。
2. **第二层：网络流与 L7 策略层（Cilium `v1.20.6` + Hubble）**
   挂载在 XDP / TC / Socket 层的 CNI 数据面，既取代了随服务数膨胀而性能骤降的传统 `iptables`，又让 Hubble 直接按 Kubernetes 身份（而非瞬态 IP）输出 `DROP` / `FORWARDED` 流日志与 L7 依赖图。
3. **第三层：内核运行时安全层（Falco `v0.45.2` vs Tetragon `v1.8.0`）**
   从 `tracepoint`、`kprobe`、`LSM` 和目标 `uprobe` 读取进程派生、文件读写、网络连接、特权提升与 GPU 异常调用。**Falco 负责广度告警与取证**，把事件通过 ring buffer 送往用户态规则引擎再转交 Falcosidekick；**Tetragon 负责内联强管控**，过滤和决策尽量下沉到内核态完成，避免用户态来不及响应时攻击载荷早已落地。

> [!IMPORTANT]
> **先查内核基线，再谈工具选型**：
> 这五款工具在 2026 年底都围绕 **CO-RE（Compile Once – Run Everywhere）+ BTF** 交付，不再需要往生产节点装臃肿的内核头文件和 GCC 编译器。部署前先在节点上跑一遍下面的预检命令：

```bash
# 1. 检查内核版本与架构（OBI / Falco modern_ebpf >= 5.8；Cilium >= 5.10；sopath 虚拟热补丁 >= 6.18）
uname -rm

# 2. 确认内核已暴露 BTF（CO-RE 必需）
ls -lh /sys/kernel/btf/vmlinux

# 3. 确认 bpf 文件系统已挂载（Cilium / Tetragon 必需）
mount | grep '/sys/fs/bpf' || echo "MISSING: bpf filesystem not mounted"

# 4. 如为自研/定制内核，核查关键 BPF 配置项
grep -E '^CONFIG_(BPF|BPF_SYSCALL|BPF_JIT|CGROUP_BPF|BPF_EVENTS|DEBUG_INFO_BTF)=' \
  /boot/config-$(uname -r) 2>/dev/null || zgrep -E '^CONFIG_(BPF|BPF_SYSCALL|BPF_JIT|CGROUP_BPF|BPF_EVENTS|DEBUG_INFO_BTF)=' /proc/config.gz
```

如果节点仍在较老的 RHEL 8.10+ 家族（`4.18` 回移内核），OBI 和 Cilium 在满足官方回移清单时仍可运行，但 **Falco `modern_ebpf` 仍要求 5.8+**（更老内核需退回 `kmod` 内核模块模式），而 **Tetragon `sopath` 运行时函数替换则必须满足 Linux 6.18+ 与动态链接 glibc 2.34+**。

---

## 二、OBI v1.0 与 Grafana Beyla v3.47：别再以为它是两套竞争引擎

很多开发者在选型时会被 GitHub 上的两个仓库搞糊涂：既然 Grafana 已经把 Beyla 捐给 OpenTelemetry 改名成了 **OBI（`open-telemetry/opentelemetry-ebpf-instrumentation`）**，为什么 `grafana/beyla` 还在高频发版（2026 年 12 月 18 日刚发了 `v3.47.0`）？

![OBI v1.0 与 Grafana Beyla v3.47 架构关系与配置对照](./02-obi-vs-beyla-lineage-2026.webp)

本质上，**两者共享同一颗 eBPF 心脏，是“上游标准核 + 下游发行版”的关系**：`grafana/beyla` 直接把 OBI 作为 Go 依赖模块引入。核心协议解析、路由推断、上下文传播和 eBPF 探针全部沉淀在 OBI 上游，Beyla 则负责针对 Grafana 生态做包装与默认值优化。

### 1. 五项最关键的工程差异对照

| 对比维度 | OpenTelemetry eBPF Instrumentation (`v1.0.0`) | Grafana Beyla (`v3.47.0`) |
| :--- | :--- | :--- |
| **发布时间 / 协议** | 2026-10-30 GA / Apache 2.0 | 2026-12-18 / Apache 2.0 |
| **治理归属与定位** | CNCF / OpenTelemetry 上游核心仓库 | Grafana Labs 下游发行版（内嵌 OBI 为 Go 子模块） |
| **默认配置 Schema** | 主推 **Config v2**（`file_format: "1.0"` + `extensions.obi` 声明式规范；Config v1 上游已弃用） | 原生沿用 **Config v1** YAML，贴合既有 Grafana / Alloy 教程 |
| **环境变量前缀** | `OTEL_EBPF_` | `BEYLA_` |
| **非语义约定指标前缀** | `obi_`（例如 `obi_network_flow_bytes_total`） | `beyla_`（例如 `beyla_network_flow_bytes_total`） |
| **生态侧重** | 通用 OTel Collector、SigNoz、OpenObserve、OpenSearch、自建 Prometheus | Grafana Cloud Application Observability、Knowledge Graph、Grafana Alloy 开箱模板 |

### 2. OBI v1.0 协议覆盖面：哪些双向、哪些仅客户端？

上线零侵入采集前，最容易踩的预期差是“以为所有数据库和队列都同时支持服务端与客户端解析”。按 OBI `v1.0` 官方边界：

- **客户端 + 服务端双向支持**：HTTP/S、HTTP/2、gRPC、Kafka、NATS、MQTT、Memcached、SunRPC（含 NFS）、JSON-RPC，以及 **PostgreSQL（含 `pgx`）、MySQL、MSSQL、Redis**；
- **仅客户端支持（Client-Only）**：AMQP 1.0、DNS 查询、MongoDB、Couchbase（N1QL/SQL++ 与 KV 协议）、Aerospike、Elasticsearch 与 OpenSearch；
- **额外载荷与上下文能力**：支持服务端 GraphQL 与客户端 Elasticsearch 载荷可见性，并通过 W3C `traceparent` 头部及 TCP 层机制自动传播分布式追踪上下文。

### 3. 可直接落地的 OBI v1.0 Config v2 YAML 与 Helm 部署

如果你正在新建标准化 OpenTelemetry 集群，建议跳过已弃用的 Config v1，直接采用声明式 **Config v2**（注意把 `endpoint` 换成集群真实的 Collector 地址）：

```yaml
# obi-config.yaml
file_format: "1.0"
extensions:
  obi:
    version: "2.0"
    capture:
      policy:
        default_action: include
      instrumentation:
        http:
          enabled: true
        grpc:
          enabled: true
        kafka:
          enabled: true
        sql:
          enabled: true
        redis:
          enabled: true
      engine:
        # 上下文传播选项：all | headers | off
        context_propagation: all
    enrich:
      enrichers:
        kubernetes:
          enable: true
          cluster_name: "prod-cluster-01"

tracer_provider:
  processors:
    - batch:
        exporter:
          otlp_http:
            endpoint: http://otel-collector.observability.svc.cluster.local:4318
            encoding: protobuf

meter_provider:
  readers:
    - periodic:
        interval: 60000
        exporter:
          otlp_http:
            endpoint: http://otel-collector.observability.svc.cluster.local:4318
            encoding: protobuf
```

通过官方 Helm 仓库安装（也可使用 OCI 地址 `oci://ghcr.io/open-telemetry/opentelemetry-helm-charts/opentelemetry-ebpf-instrumentation`）：

```bash
# 添加 OpenTelemetry 官方 Helm 仓库
helm repo add open-telemetry https://open-telemetry.github.io/opentelemetry-helm-charts
helm repo update

# 建议通过 --version 显式锁定 >= 1.0.0 的具体 Chart 版本（先用 helm search repo 核查）
helm search repo open-telemetry/opentelemetry-ebpf-instrumentation --versions | head -n 5

# 安装到 observability 命名空间并挂载配置
helm install obi open-telemetry/opentelemetry-ebpf-instrumentation \
  --create-namespace \
  --namespace observability \
  -f helm-obi-values.yaml
```

> [!TIP]
> **别忘了给高基数路径配置聚合与采样**：
> 在开启全局 `default_action: include` 前，先在测试或单个低风险命名空间灰度验证，确认 URL 路由归一化（避免把 `/orders/91827364` 当成独立指标序列打爆时序库）以及 OTLP Collector 的内存背压配置无误，再逐步扩大覆盖面。

---

## 三、检测告警 vs 内核强阻断：Falco v0.45 与 Tetragon v1.8 怎么选？

很多安全复盘文章里都会出现同一句话：“明明装了运行时监控，为什么还是被攻击者拉下了木马、扫了一圈内网密钥？”答案往往出在**检测与阻断的时序差**上：

![检测告警 vs 内核强阻断：Falco v0.45 vs Tetragon v1.8 对比](./03-detect-vs-enforce-tetragon-falco-2026.webp)

### 1. Falco `v0.45.2`：“先记录取证，再异步告警”的广度摄像头

Falco 的核心优势是**极度成熟的规则生态、极低的业务误杀风险与对 SIEM/SOC 的友好对接**。它的工作流是：内核探针（`modern_ebpf`）通过 ring buffer 异步把系统调用事件送入用户态 Falco 引擎，匹配 YAML 规则后推送给 Falcosidekick（Slack / 飞书 / Webhook / Kafka / Prometheus 等）。

**缺点同样直白**：由于规则匹配和告警投递发生在用户态异步路径，哪怕只有几毫秒到几百毫秒延迟，攻击脚本的 `curl | sh` 或短命反弹 shell 往往已经执行完毕。

**2026 升级关键坑点（必看）**：Falco `v0.44.0`（2026-05-26）已正式移除以下三项旧组件：
- 旧版 `ebpf` 探针（`engine.kind=ebpf`）——**全部切到 `modern_ebpf`**（老于 5.8 的内核只能回退 `kmod`）；
- gVisor 引擎支持；
- 直连 gRPC 输出与服务端——告警分发统一收口到 **Falcosidekick** 或 HTTP/Stdout/Syslog 输出通道。

```bash
# 添加 Falco 官方 Helm 仓库
helm repo add falcosecurity https://falcosecurity.github.io/charts
helm repo update

# 以 modern_ebpf 模式安装，并启用 K8s 元数据采集与 Falcosidekick
cat <<'EOF' > falco-values.yaml
driver:
  kind: modern_ebpf

collectors:
  kubernetes:
    enabled: true

falcosidekick:
  enabled: true
EOF

helm install falco falcosecurity/falco \
  --create-namespace \
  --namespace falco \
  -f falco-values.yaml
```

### 2. Tetragon `v1.8.0`：把判定与止血压进 Linux 内核

和 Falco 不同，Tetragon 通过 `TracingPolicy`（CRD）把过滤条件（进程、参数、文件路径、命名空间、Pod 标签、调用栈）直接编译并加载进内核 eBPF 程序里。命中瞬间即可在**同步内核路径**中触发 `Sigkill`、`Override` 等强执行动作——**攻击进程甚至来不及返回用户态执行下一条指令**。

2026 年 11 月 11 日发布的 **`Tetragon v1.8.0`** 带来了四项非常值得工程团队落地的重磅能力：

- **Stateful Policies（状态化策略）**：允许 eBPF Hook 之间携带状态（支持按需调优 `state-scoped-map-size` 等选项），例如先标记“某个进程读取了敏感凭证或来自异常入口”，再在它后续尝试发起外连或派生 shell 时升级处置——大幅降低单一系统调用规则的误报率；
- **`matchCmdArgs` 命令行参数过滤**：在内核侧精准匹配进程的命令行参数（按参数位置 `index` 与 `Equal` / `NotEqual` 等运算符），比单纯靠可执行文件路径精准得多；
- **`matchUserCallers` 调用栈筛选 uprobe**：仅当目标函数出现在指定用户态调用栈中时才触发 uprobe，显著削减热点函数挂钩的 CPU 开销；
- **Uprobe 运行时函数替换（`Override + sopath` 虚拟热补丁）**：面对来不及重启的高危零日漏洞，可将目标二进制中带漏洞的函数调用无缝重定向至外部 `.so` 中的修复符号，无需重启进程也不中断活跃连接。

下面是一份直接参考 `Tetragon v1.8` 官方规范的 `sopath` 虚拟热补丁示例（生产中使用时请务必替换为真实 SHA-256 摘要和验证过的补丁库路径）：

```yaml
apiVersion: cilium.io/v1alpha1
kind: TracingPolicy
metadata:
  name: uprobe-override-sopath-example
spec:
  uprobes:
    - path: /opt/authsvc/authsvc
      symbols:
        - is_authorized
      binaryDigests:
        - sha256:749b9d8023e8b8a6190a5106f3e7bbbb9cb54f59b37dd4edba1bbdd58c00fbaa
      selectors:
        - matchActions:
            # 将 vulnerable 函数调用直接重定向至补丁库中的安全实现
            - action: Override
              argNewSymbol: is_authorized_patched
              sopath: /opt/authsvc/patches/fix-auth.so
```

安装与验证 Tetragon（官方 Helm 与 Cilium 共用 `https://helm.cilium.io` 仓库）：

```bash
helm repo add cilium https://helm.cilium.io
helm repo update

helm install tetragon cilium/tetragon \
  --namespace kube-system

kubectl rollout status ds/tetragon -n kube-system
```

> [!WARNING]
> **启用 `Override + sopath` 必须守住三条硬约束**：
> 1. **环境门槛极高**：要求 **Linux 内核 6.18+** 且目标程序**动态链接 glibc 2.34+**，静态编译的 Go / musl 二进制并不适用；
> 2. **函数签名必须 100% 一致**：Tetragon 运行时无法校验参数类型与 ABI 签名，只要签名错位就会直接导致目标业务进程崩溃；
> 3. **它是“止血贴”，不是永久修复**：务必用 `binaryDigests` 锁死目标二进制 SHA-256，并在补丁生效后立即排期构建并滚动替换正式容器镜像。

---

## 四、五款核心工具全景对比矩阵（2026 年 12 月基线）

把五款工具放进同一张选型表，就能一目了然看清各自的不可替代边界：

| 维度 | OBI `v1.0.0` | Grafana Beyla `v3.47.0` | Cilium `v1.20.6` + Hubble | Tetragon `v1.8.0` | Falco `v0.45.2` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **核心职责** | 零侵入应用 RED + Traces | Grafana 生态零侵入遥测发行版 | CNI 数据面、网络策略、流日志 | 运行时安全观测 + 内核强阻断 | 系统调用异常检测与合规审计 |
| **最新代表版本 / 日期** | `v1.0.0`（2026-10-30） | `v3.47.0`（2026-12-18） | `v1.20.6`（2026-12 中旬） | `v1.8.0`（2026-11-11） | `v0.45.2`（2026-10-29） |
| **开源协议** | Apache 2.0 | Apache 2.0 | Apache 2.0 | Apache 2.0 | Apache 2.0 |
| **最低内核基线** | `5.8+`（RHEL 4.18+ 回移） | `5.8+`（RHEL 4.18+ 回移） | `5.10+`（RHEL 8.10+ `4.18`） | `5.10+` 推荐（`sopath` 需 `6.18+`） | `modern_ebpf` 需 `5.8+`（更低用 `kmod`） |
| **拦截能力** | 无（纯遥测） | 无（纯遥测） | L3/L4/L7 网络丢包与策略 | **支持同步 `SIGKILL` / `Override`** | 无（纯检测告警） |
| **典型必升安全水位** | `>= v0.9.0`（修 45676/81/86） | 跟进对应上游 OBI 修复版 | 跟进 `v1.20.x` 安全补丁 | **`>= v1.7.0`**（修 `CVE-2026-65960`） | **`>= v0.45.2`**（OpenSSL 3.5.9） |
| **最佳搭配组合** | + OTel Collector / SigNoz | + Grafana Alloy / Tempo | + Envoy / Gateway API | + Falco（审计）或独立强管控 | + Falcosidekick + SIEM |

---

## 五、生产上线五条红线：别让“内核利器”变成“集群炸弹”

eBPF 运行在操作系统最核心的特权上下文里，哪怕程序本身通过了内核校验器（Verifier），错误的配置、过宽的挂载面或老版本管理接口同样会把风险放大到整台宿主机。上线前建议逐条过完这五道关：

![2026 eBPF 生产上线五条安全与性能红线](./04-ebpf-production-guardrails-2026.webp)

1. **红线一：先过内核与 BTF 预检，拒绝混用已淘汰驱动**
   在所有目标节点批量验证 `uname -rm`、`/sys/kernel/btf/vmlinux` 与 `/sys/fs/bpf`；Falco 一律显式设置 `driver.kind=modern_ebpf`（避免旧配置残留 `ebpf` 导致升级直接失败）。
2. **红线二：严禁暴露未认证的 TCP gRPC 控制面**
   复盘 Tetragon **`CVE-2026-65960`（CVSS 8.8）**：任何带策略下发能力的 DaemonSet 管理接口都应仅监听权限收紧的 **Unix Domain Socket**（如 `/var/run/tetragon/tetragon.sock`），严禁绑定 `0.0.0.0` 或可被 `hostNetwork` Pod 触达的本地 TCP 端口。同时配合 Kubernetes RBAC 与 `PodSecurity` 严格收敛哪些命名空间允许运行特权探针。
3. **红线三：锁定 2026 年底安全修复水位，定期重检镜像**
   不要在 Helm 里留空版本直接抓漂移 tag，也不要运行停留在漏洞线的存量 DaemonSet：锁定 **OBI `>= v1.0.0`**、**Beyla `>= v3.47.0`**、**Tetragon `>= v1.8.0`**、**Falco `>= v0.45.2`**（内置 OpenSSL 3.5.9 LTS），并在 CI 中纳入 SBOM 与漏洞扫描（可参考站内 [2026 软件供应链安全与 CI/CD 加固实战](/posts/supply-chain-security-sbom-cosign-zizmor-2026/)）。
4. **红线四：小流量灰度 + 调用栈/命名空间收敛，防 uprobe CPU 风暴**
   不要一上来对全集群热点函数（如底层分配器、高频 TLS/序列化函数）无条件挂 uprobe，也不要一上来直接给 Tetragon 全集群开 `Sigkill`。正确节奏是：**先只读观测（`Post` / Audit）运行 1–2 周 → 用 `matchWorkloads` / `matchCmdArgs` / `matchUserCallers` 收敛范围并核验 CPU/内存开销 → 再对高置信度红线（如业务容器禁止拉起反弹 shell 或篡改凭证文件）分命名空间开启阻断**。
5. **红线五：给 `sopath` 虚拟热补丁设双人审批与到期销毁机制**
   `Override + sopath` 虽能在零停机下紧急止血，但它绕过了常规镜像构建与发布链路。任何热补丁都必须：**① 锁定 `binaryDigests`（SHA-256）；② 经过灰度节点压测确认 ABI 签名 100% 一致；③ 记录补丁工单与过期时间，正式镜像发版后立即删除对应 `TracingPolicy`**。

---

## 六、一张 30 秒落地路线图：从今天开始怎么装最稳？

如果你的团队还没上 eBPF，建议按**风险最低、回报最快**的顺序分三阶段推进，不要一次性大换血：

- **第 1 周（零风险拿可见性）**：在测试集群与低风险业务命名空间部署 **OBI `v1.0.0`**（或已有 Grafana 栈选 **Beyla `v3.47.0`**），直连 OTel Collector 拿到全语言 RED 指标与依赖拓扑；
- **第 2–4 周（铺开广度审计）**：部署 **Falco `v0.45.2`（`modern_ebpf`）** + Falcosidekick，结合默认规则与容器 GPU/提权规则观察两周误报基线，把噪音规则通过自定义覆盖文件调静；
- **第 2 个月起（收口网络与核心阻断）**：在新集群或迁移窗口引入 **Cilium `v1.20.6` + Hubble** 替换旧 CNI；在关键生产命名空间叠加 **Tetragon `v1.8.0`**，先以 Audit 跑通 `matchCmdArgs` 与状态化策略，再对极少数高置信度攻击路径启用 `Sigkill`。

这样做完，业务开发一行代码不用改，SRE 就同时拿到了**全栈调用链、L7 流量真相、容器异常取证与内核级强止血防线**。你目前生产环境在用哪一套 eBPF 组合，或者踩过哪些内核版本与误报坑？欢迎留言交流。
