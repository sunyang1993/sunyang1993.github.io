---
title: 2026 Google Cloud 免费 VPS 零扣费实战手册：从防反薅申请、服务器初始化到链式落地中转
published: 2026-12-25T16:40:00+08:00
description: "结合 X 社区最新避坑经验与 Google Cloud Always Free 官方计费规则整理的完整操作手册：重点拆解零扣费参数白名单（区域/e2-micro/Standard 磁盘/Standard 200GB 网络层/预算告警与 SKU 巡检），并一步步带你完成 Linux 初始化、WireGuard 部署与 Clash 链式独享落地中转。"
image: "./cover.webp"
tags: ["Google Cloud", "免费VPS", "防扣费", "WireGuard", "链式代理"]
category: 系统架构
draft: false
---

在 X（Twitter）和各大开发者社区里，**Google Cloud（GCP）的 `e2-micro` 永久免费（Always Free）云服务器** 一直是公认最香的个人独享小鸡之一——特别是对于需要稳定固定美国出口来配合 [Claude](/posts/claude-full-guide/)、[ChatGPT](/posts/chatgpt-full-guide/)、[Gemini](/posts/gemini-full-guide/) 的用户，拥有一台**只属于你 1 个人的免费独享落地节点**，既能彻底告别万人机场 IP 导致的降智与连坐封号，还能顺手托管轻量脚本或做远程运维跳板。

**但 GCP 也是全网「最容易从白嫖变反薅」的云厂商。**

无数新手在 X 上血泪吐槽：明明冲着「永久免费」去开的服务器，结果刚用一个月信用卡就被扣了几十甚至上百美元——**几乎 99% 的意外扣费，都是建机时漏改了 2 个默认勾选参数（默认平衡型 SSD 硬盘 + 默认 Premium 高级网络层）或者忘了设预算告警！**

这篇完整操作手册会**把「死守零扣费、杜绝任何意外收费」放在第一位**，配齐 **4 张清晰图解**，手把手带你走完 **「防反薅申请与建机白名单 → 四道零扣费安全锁 → Linux 服务器初始化加固 → WireGuard + Clash 链式落地中转 → 账单巡检与排障」** 全链路。

---

## 一、重中之重：Google Cloud 永久免费参数白名单（错 1 项就扣费！）

在点「创建虚拟机」之前，请把下面这张白名单当成铁律逐项核对——**Google Cloud 控制台默认帮你勾选的几个选项恰恰是收费项**，千万别一路直接点「创建」！

![Google Cloud 免费 VPS（e2-micro）防扣费参数白名单](./01-gcp-free-tier-whitelist.webp)

### 必须逐字照抄的 6 条免费铁律

| 配置项 | 唯一免费白名单（照着改） | 控制台默认暗坑（不改必收费！） |
| :--- | :--- | :--- |
| **1. 区域（Region）** | 仅限三大美国区：**`us-west1`（俄勒冈，离亚洲最近推荐）**、`us-central1`（爱荷华）、`us-east1`（南卡罗来纳） | 选东京、新加坡、香港、台湾等任何亚洲或其他区域 **100% 收费** |
| **2. 机器类型（Machine）** | 系列选 **`E2`** → 机型选 **`e2-micro`**（2 共享 vCPU、1 GB 内存），全月仅跑 **1 台** | 误选 `e2-small` 或同时跑 2 台累加时长超当月总小时数直接扣计算费 |
| **3. 启动磁盘（Boot Disk）** | 磁盘类型必须手动改为 **`Standard persistent disk`（标准永久磁盘）**，容量 **≤ 30 GB**，系统选 **Debian 12 / Ubuntu 24.04 LTS** | **头号暗坑！** 控制台默认是 **`Balanced persistent disk`（平衡盘，收费！）**；另外严禁选 SSD、超 30 GB、Windows/RHEL 收费镜像或开启自动快照 |
| **4. 网络层级（Network Tier）** | 展开「网络 → 网络接口」，把网络服务层级手动改为 **`Standard`（标准层）**，**仅启用 IPv4** | **二号巨坑！** 默认 **`Premium`（高级层）** 免费流量仅 **1 GB/月** 且**不含中国大陆与澳大利亚**，直连分分钟爆账单；改 **`Standard` 标准层** 后，该区域自带 **200 GB/月免费出站流量**（不支持 IPv6，勿勾） |
| **5. 外部 IP（External IP）** | 使用随实例分配的 **`Ephemeral`（临时外部 IPv4）** 挂在运行中实例上 | 切勿额外申请不绑定的**静态外部 IP（Static IP）**——闲置未挂载的静态 IP 按小时扣费 |
| **6. 附加监控与日志** | 建机页取消勾选 **Ops Agent / 额外监控采集**，不建快照计划，不开 Cloud NAT / 负载均衡器 | 额外日志写入、磁盘快照、负载均衡器全部不在 Always Free 免费范围内 |

> [!CAUTION]
> **关于「新用户送 300 美元（90 天试用金）」的最大认知陷阱！**
> 很多新手在前 90 天试用期里点错了硬盘（Balanced）或网络层（Premium），因为费用全从 **USD 300 赠金**里悄悄扣掉了，自己看信用卡没扣款，就以为配对了——**结果第 91 天升级为正式结算账号后，下一秒就开始扣真钱！**
>
> **正确姿势**：在建机后第 2–3 天（还在试用期内），就去 `结算 → 报告 → 按 SKU 分组` 核对每一条计费项，**确保不靠 300 美元赠金、单靠 Always Free 促销抵消后的净费用就是 `USD 0.00`**！

---

## 二、先立「四道零扣费安全锁」（建机当天必做！）

在正式部署任何服务之前，先把防扣费防线焊死，彻底消除后顾之忧：

### 安全锁 1：立刻创建 USD 1 邮件预算警报

1. 登录 [Google Cloud Console](https://console.cloud.google.com/)，顶部搜索并进入 **结算（Billing）→ 预算和警报（Budgets & alerts）**。
2. 点击 **创建预算（Create budget）**：
   - **名称**：`Zero-Bill-Guard`；
   - **范围**：勾选你的项目、全部服务与全部 SKU；
   - **目标金额**：选「指定金额」，填 **`1`**（USD 1，甚至可填 `0.5`）；
   - **警报阈值**：设为 **`10%`**（USD 0.1）、**`50%`**（USD 0.5）、**`90%`**、**`100%`**；
   - 勾选 **通过电子邮件向结算管理员发送警报**。
3. **效果**：哪怕某天误触了某个几美分的收费项，当天就会收到邮件预警，马上就能止损。

### 安全锁 2：核对 90 天试用期到期与「停机 vs 升级」规则

- 新账号的 **USD 300 免费试用** 90 天结束后，默认会暂停付费权限以防自动扣费（但免费实例也会随之停机）；
- 如果你已经按上文核对完所有 SKU、确认 100% 落在 Always Free 白名单内并设好了 `USD 1` 预算警报，点击 **升级（Upgrade）** 后免费 `e2-micro` 会继续无中断免费运行；
- **如果只打算短期体验、完全不想留任何风险**：试用结束前直接把 VM 实例与磁盘删除并关闭结算账号关联即可。

### 安全锁 3：建机页逐项核对实操路径（手把手点选）

进入 **Compute Engine → 虚拟机实例 → 创建实例**：

1. **名称**：如 `my-free-vps`；
2. **区域（Region）**：选 `us-west1 (Oregon)`，可用区任选（如 `us-west1-b`）；
3. **机器配置**：选 **E2** → 机器类型点下拉选 **`e2-micro`**；
4. **启动磁盘**：点 **更改（Change）** → 操作系统选 **Debian 12** 或 **Ubuntu 24.04 LTS** → 启动磁盘类型一定改成 **标准永久性磁盘（Standard persistent disk）** → 大小填 **30 GB**（留足空间但绝不超过 30 GB）→ 点选择；
5. **可观测性（Observability）**：确认不勾选额外收费监控代理；
6. **网络（Networking）**：展开 **网络接口（Network interfaces）** → 点默认网卡编辑 → **网络服务层级（Network Service Tier）** 从 `高级（Premium）` 改为 **`标准（Standard）`** → IP 栈保持 **仅 IPv4** → 外部 IPv4 选 **临时（Ephemeral）** → 点完成；
7. 核对右侧月度预估面板确认仅包含 `e2-micro` + `Standard PD` + `Standard Tier` 后，点击 **创建**！

### 安全锁 4：给这台 VPS 装本地流量表（后文一步安装）

记住一个核心数字：**Standard 网络层免费出站额度为 200 GB/月**，我们给自己画一条更安全的个人红线——**每月实际出站死守 150 GB 以内**，配合后文的精细分流，日常用作 AI 独享落地每月往往只跑 3–15 GB，离扣费红线差着十几倍余量！

---

## 三、服务器拿到手后：5 步初始化与安全加固

实例启动后，点击控制台列表右侧的 **SSH** 按钮即可在浏览器直接进入终端，然后按顺序做完下面 5 步基础加固：

![拿到免费 VPS 后必做的 5 步初始化与安全加固流水线](./02-vps-init-hardening-flow.webp)

### 步骤 1：更新系统并配置本地 SSH 密钥登录

```bash
sudo apt update && sudo apt upgrade -y
sudo timedatectl set-timezone Asia/Shanghai
```

如果习惯在自己电脑终端直连，可先在本机生成密钥 `ssh-keygen -t ed25519`，再把 `~/.ssh/id_ed25519.pub` 粘贴到 GCP 控制台的 **Compute Engine → 元数据 → SSH 密钥** 中，以后即可直接 `ssh -i ~/.ssh/id_ed25519 <username>@<YOUR_GCP_PUBLIC_IP>` 登录，全程免密码防爆破。

### 步骤 2：1 GB 内存必加 2 GB Swap（防 OOM 卡死）

`e2-micro` 只有 1 GB 物理内存，运行系统更新或装包时容易内存不足假死，强烈建议加一个 2 GB Swap 文件：

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee -a /etc/sysctl.conf
sudo sysctl -p
free -h
```

### 步骤 3：开启内核 BBR 加速 + IPv4 流量转发

开启 Google 自家的 **BBR 拥塞控制**（改善美西高延迟链路速度），并顺手为后面的 WireGuard 转发开启 `ip_forward`：

```bash
cat <<'EOF' | sudo tee /etc/sysctl.d/99-vps-relay.conf
net.core.default_qdisc = fq
net.ipv4.tcp_congestion_control = bbr
net.ipv4.ip_forward = 1
EOF

sudo sysctl --system
sysctl net.ipv4.tcp_congestion_control net.ipv4.ip_forward
```

确认输出 `bbr` 与 `1` 即生效。

### 步骤 4：配置 GCP VPC 防火墙与本机 UFW（最小暴露面）

1. 在 GCP 控制台进入 **VPC 网络 → 防火墙 → 创建防火墙规则**：
   - **名称**：`allow-wireguard-udp`
   - **流量方向**：入站（Ingress）
   - **目标**：网络中的所有实例（或指定目标标记如 `wg-relay`）
   - **来源 IPv4 范围**：`0.0.0.0/0`
   - **协议和端口**：仅勾选 **UDP**，填 **`51820`**（也可自定义高位端口减少扫描）
2. 在 VPS 内部启用 `ufw` 仅放行 SSH 和 WireGuard 端口：

```bash
sudo apt install -y ufw
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp
sudo ufw allow 51820/udp
sudo ufw --force enable
sudo ufw status
```

### 步骤 5：安装 `vnstat` 实时盯紧月出站流量

```bash
sudo apt install -y vnstat
sudo systemctl enable --now vnstat

# 以后随时查看当月累计出站流量（重点看 tx 列，远低于 200 GiB 即 0 费用）
vnstat -m
```

---

## 四、把免费 VPS 变成「独享中转 / 链式落地」完整实操

为什么 X 社区老手不建议直接拿美西免费 VPS 裸连刷所有网页，而是推崇 **「高速前置 + GCP 独享落地（链式代理）」**？看懂下面这张流量分流架构图就彻底明白了：

![黄金架构：高速前置 + GCP 独享落地（链式代理）与精细分流](./03-chain-proxy-architecture.webp)

这套架构同时拿下了 **3 个最大收益 + 1 个防收费红利**：

1. **AI / 高风控业务独享纯净美国 IP**：Claude、ChatGPT、Gemini 等站点永远只看到你 1 个人的固定美西 IP，不跟万人机场混用，大幅降低降智和连坐封号风险；
2. **晚高峰速度稳、不掉包**：跨境拥堵段走低延迟高速前置节点，最后一跳再加密接入你的 GCP 独享落地；
3. **国内网站 100% 直连 + 大流量不占 VPS 额度**：微信/淘宝/国内站全部直连，YouTube 4K 和大文件下载走普通前置，**只有 AI 和高敏目标站走 GCP 独享落地**，既快又把 GCP 每月出站流量压到极低（轻松控制在 10 GB 以内，100% 稳守免费线！）；
4. **独立直连兜底**：额外保留一个不带前置的独立 WireGuard 选项，万一前置节点临时维护，1 秒手动切到独立直连应急。

### 1. 服务端：5 分钟部署开源 WireGuard（超轻省内存）

WireGuard 运行在 Linux 内核态，在 1 GB 内存的 `e2-micro` 上常驻几乎不吃资源，而且 **Clash Verge Rev（Mihomo 内核）原生支持，本地电脑甚至不用装 WireGuard 客户端**！

在你的 GCP VPS 上依次执行：

```bash
# 1. 安装 WireGuard 与 iptables
sudo apt install -y wireguard iptables

# 2. 生成服务端与客户端密钥对（严格权限 600）
umask 077
wg genkey | tee server_private.key | wg pubkey > server_public.key
wg genkey | tee client_private.key | wg pubkey > client_public.key

# 3. 查看生成的 4 个密钥和默认公网网卡名（通常为 ens4）
ip route show default
cat server_private.key server_public.key client_private.key client_public.key
```

> [!IMPORTANT]
> 请把上面输出的默认网卡名（常见是 `ens4` 或 `eth0`）和 4 把密钥妥善记录在本地密码管理器中，**切勿上传到任何公开仓库或截图发到网上**。

接着创建 WireGuard 服务端配置 `/etc/wireguard/wg0.conf`（把 `<...>` 替换为你刚生成的真实值，把 `ens4` 替换为上面查到的实际网卡名）：

```ini
[Interface]
Address = 10.66.66.1/24
ListenPort = 51820
PrivateKey = <SERVER_PRIVATE_KEY>
PostUp = iptables -A FORWARD -i wg0 -j ACCEPT; iptables -t nat -A POSTROUTING -o ens4 -j MASQUERADE
PostDown = iptables -D FORWARD -i wg0 -j ACCEPT; iptables -t nat -D POSTROUTING -o ens4 -j MASQUERADE

[Peer]
PublicKey = <CLIENT_PUBLIC_KEY>
AllowedIPs = 10.66.66.2/32
```

启动并设为开机自启：

```bash
sudo chmod 600 /etc/wireguard/wg0.conf
sudo systemctl enable --now wg-quick@wg0
sudo wg show
```

看到 `interface: wg0` 和监听端口 `51820` 即服务端就绪！

### 2. 客户端：在 Clash Verge Rev（Mihomo 内核）配置链式落地 + 精细分流

在 **Clash Verge Rev** 中新建或编辑你的 Profile 配置（推荐用 `proxy-providers` 动态拉取前置订阅，这样前置节点变更会自动更新、不会因硬编码单节点失效而断网）：

```yaml
mixed-port: 7897
allow-lan: false
mode: rule
ipv6: false                  # 配合 GCP Standard 层纯 IPv4，关掉 IPv6 防 DNS 拖慢与泄漏
tcp-concurrent: true         # 并发建连显著提升体感速度

dns:
  enable: true
  enhanced-mode: fake-ip
  default-nameserver: [223.5.5.5, 119.29.29.29]
  nameserver:
    - https://doh.pub/dns-query
    - https://dns.alidns.com/dns-query
  fallback:
    - https://1.1.1.1/dns-query
    - https://8.8.8.8/dns-query

# 动态拉取你的高速前置订阅（每小时直连更新）
proxy-providers:
  front-sub:
    type: http
    url: "<YOUR_SUBSCRIPTION_URL>"
    path: ./providers/front-sub.yaml
    interval: 3600
    health-check:
      enable: true
      url: https://www.gstatic.com/generate_204
      interval: 300

proxies:
  # ① 链式独享落地节点：经由「前置高速组」转发进入你的 GCP WireGuard
  - name: "GCP-独享落地(链式)"
    type: wireguard
    server: "<YOUR_GCP_PUBLIC_IP>"
    port: 51820
    ip: 10.66.66.2
    private-key: "<CLIENT_PRIVATE_KEY>"
    public-key: "<SERVER_PUBLIC_KEY>"
    mtu: 1280                # 关键：避免多层封装导致分片丢包
    udp: true
    dialer-proxy: "前置高速组"

  # ② 应急直连节点（不走前置）：万一前置挂了，手动切过来仍能单独救急
  - name: "GCP-独享直连(应急)"
    type: wireguard
    server: "<YOUR_GCP_PUBLIC_IP>"
    port: 51820
    ip: 10.66.66.2
    private-key: "<CLIENT_PRIVATE_KEY>"
    public-key: "<SERVER_PUBLIC_KEY>"
    mtu: 1280
    udp: true

proxy-groups:
  # 前置高速组：自动优选美西/日本等低延迟节点（支持 UDP 转发）
  - name: "前置高速组"
    type: url-test
    use: [front-sub]
    filter: "(?i)(美国|美西|日本|新加坡|US|JP|SG)"
    url: https://www.gstatic.com/generate_204
    interval: 300
    tolerance: 50

  # AI 专属高纯净出口组（默认走链式独享落地，可手动一键切应急直连）
  - name: "AI-独享落地"
    type: select
    proxies:
      - "GCP-独享落地(链式)"
      - "GCP-独享直连(应急)"
      - "前置高速组"

  # 普通海外流量（看视频/下大包不经过 GCP，省出站流量！）
  - name: "日常海外"
    type: select
    proxies:
      - "前置高速组"
      - "GCP-独享落地(链式)"
      - "GCP-独享直连(应急)"

rules:
  # 1. 本地内网与国内站点 100% 直连，绝不影响国内网速
  - DOMAIN-SUFFIX,local,DIRECT
  - IP-CIDR,127.0.0.0/8,DIRECT,no-resolve
  - IP-CIDR,10.0.0.0/8,DIRECT,no-resolve
  - IP-CIDR,192.168.0.0/16,DIRECT,no-resolve
  - GEOSITE,cn,DIRECT
  - GEOIP,CN,DIRECT,no-resolve

  # 2. 高风控 AI 域名精准锁定 GCP 独享落地（既防封又极省 VPS 流量）
  - DOMAIN-SUFFIX,anthropic.com,AI-独享落地
  - DOMAIN-SUFFIX,claude.ai,AI-独享落地
  - DOMAIN-SUFFIX,openai.com,AI-独享落地
  - DOMAIN-SUFFIX,chatgpt.com,AI-独享落地
  - DOMAIN-SUFFIX,oaistatic.com,AI-独享落地
  - DOMAIN-SUFFIX,oaiusercontent.com,AI-独享落地
  - DOMAIN-SUFFIX,gemini.google.com,AI-独享落地
  - DOMAIN-SUFFIX,aistudio.google.com,AI-独享落地
  - DOMAIN-SUFFIX,generativelanguage.googleapis.com,AI-独享落地

  # 3. 其余海外流量默认走前置高速组（不浪费 GCP 免费额度）
  - MATCH,日常海外
```

### 3. 三步验收：确认出口已切到你的独享 IP 且国内直连正常

开启 Clash Verge Rev（如果还要跑 Claude Code / Codex CLI，顺手打开 **TUN 模式**），终端执行 3 条命令验收：

```bash
# 1. 检查普通海外出口（应为前置高速节点 IP）
curl -s https://ipinfo.io/json

# 2. 检查走 AI-独享落地 的规则（可临时把 ipinfo.io 加入规则或将主组切到 GCP-独享落地 测试）
# 输出的 ip 必须严格等于你的 <YOUR_GCP_PUBLIC_IP>，且 country 为 US

# 3. 在 VPS 上实时确认 WireGuard 已有握手与流量
sudo wg show
```

看到 `latest handshake: xx seconds ago` 与递增的 `transfer`，并且国内网站打开飞快、AI 页面完全不再频繁弹盾或降智，就彻底跑通了！

---

## 五、防反薅账单巡检与高频排障速查

最后把日常最容易遇到的 4 类排障问题和 **永久零扣费 4 道安全锁** 整理成一张速查卡，建议直接收藏：

![零扣费防反薅巡检与链式落地 4 大高频排障速查表](./04-billing-and-troubleshooting.webp)

### 每月 1 分钟「零扣费账单自检 SOP」

1. **打开 `GCP 控制台 → 结算（Billing）→ 报告（Reports）`**；
2. 将右侧面板的 **分组依据（Group by）** 改为 **`SKU`**，勾选 **折扣（Discounts）与促销（Promotions）**；
3. 核对下方表格最右侧的 **净支出（Subtotal / Net）**：
   - `E2 Instance Core / RAM running in Americas` → 应被 Always Free 折扣 100% 抵消为 `USD 0.00`；
   - `Storage PD Capacity`（Standard 盘 ≤ 30 GB）→ 应抵消为 `USD 0.00`；
   - `Network Internet Egress ... Standard Tier`（≤ 200 GB）→ 应抵消为 `USD 0.00`；
   - **一旦发现任何一项 SKU 出现正数费用**（最常见：`Balanced PD`、`Snapshot`、`Unused Static IP`、`Premium Tier Egress`），顺着该 SKU 名称立刻找到对应资源整改或删除！
4. 在 VPS 终端执行一次 `vnstat -m`，确认当月 `tx` 出站总量远低于 `200 GiB`。

---

## 总结与系列连读

用好 Google Cloud 永久免费 `e2-micro` 的秘诀其实只有两句话：**建机时死守「三大美国区 + `e2-micro` + `Standard` 磁盘 + `Standard` 200GB 网络层 + 零附加付费项」白名单，上线后配合「`USD 1` 预算警报 + SKU 巡检 + 分流控流量」**。把这台零成本小鸡做成 AI 专属链式独享落地，既稳又安全，性价比直接拉满。

搭配这套独享出口，可以无缝连读前面的 AI 上手与工程提效系列：

- [2026 Claude 保姆级全流程指南：注册防封、美区订阅、Claude Code 安装与误封退款自救](/posts/claude-full-guide/)
- [2026 ChatGPT 保姆级全流程指南：下载安装、注册避坑、合规订阅与防封自查](/posts/chatgpt-full-guide/)
- [2026 Google Gemini 保姆级全流程指南：下载安装、账号锁区、Google AI 订阅与避坑自查](/posts/gemini-full-guide/)
- [AI 编程终端三剑客实战：Claude Code vs Codex CLI vs Gemini CLI 全面对比与分工](/posts/ai-coding-cli-comparison/)
