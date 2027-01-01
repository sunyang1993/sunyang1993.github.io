---
title: "2026 JS/TS 运行时洗牌与选型实战：Deno 并入 Cloudflare 之后，Node.js 26 LTS、Bun 1.5、workerd 与 LLRT 深度对比"
published: 2027-01-01T10:00:59+08:00
description: "2026 年是 JavaScript/TypeScript 运行时十年来最剧烈的一次重新洗牌：Anthropic 接手后的 Bun 1.4/1.5 完成 Rust 核心重写与 AOT 原生编译，Cloudflare 于 10 月 9 日正式吸纳 Deno 团队并将 celld 并入 workerd，Node.js 则在 26 LTS（v26.15.1）后彻底终结奇偶年双轨发版。本文用 4 张中文图解、可直接跑通的命令模板以及复盘 CVE-2026-111497（Node2Shell）与 CVE-2026-24910 后的五条安全红线，帮你一次性敲定 2027 年的运行时选型与迁移路线。"
image: "./cover.webp"
tags: ["JavaScript", "Node.js", "Bun", "workerd", "Deno"]
category: 开源项目
draft: false
---

过去五年聊起服务端 JavaScript / TypeScript 运行时，大家习惯把格局简化为“Node.js 守江山、Deno 主打安全、Bun 主打极致速度”的**三足鼎立**。但站在 **2027 年开年**回头复盘 2026 年，这个旧剧本已经被彻底改写：

- **Anthropic 收购 Bun（2025 年 12 月）后的爆发年**：Bun 在 2026 年 8 月发布 **Bun 1.4**，将核心代码从 Zig 全面重写为 **Rust**；12 月 18 日又发布 **Bun 1.5.0**，交出可直接把 JS/TS 及 `node_modules` 编成原生机器码的 **AOT 编译器 `bun compile`**，以及内置的 `bun check` / `bun lint` / `bun fmt` 工具链；
- **Cloudflare 正式吸纳 Deno 团队（2026 年 10 月 9 日）**：Ryan Dahl 与 Bert Belder 携整个 Deno 团队加入 Cloudflare，目标是将 Deno 开源的自托管实现 **`celld`** 并入 **`workerd`**（`v1.20261227.1`），让 Workers + Durable Objects 真正实现一等公民级自托管。同时，独立 **Deno 运行时（最新 `v2.9.10`）** 进入**为期一年的月度维护期**，**Deno Deploy** 将在 6 个月内下线，而 **JSR** 与 `rusty_v8` 迁入 Cloudflare 基础设施继续运营；
- **Node.js 终结十年“奇偶年双轨发版”（2026 年 10 月）**：**Node.js 26 `v26.15.1` LTS（*Lithium*）** 成为旧模式下最后一个双数 LTS（默认开启原生 `Temporal` API 与 TypeScript 类型剥离）；而于 10 月 29 日进入 Alpha 的 **Node.js 27** 成为新规下首个**年度单一主版本、全版本均进 LTS（36 个月）**的里程碑。

如果你已经在 [2026 前端工程工具链大一统实战](/posts/vite-plus-frontend-toolchain-2026/) 里理顺了构建与 lint 工具链，或者在 [2026 AI 编程代理沙箱隔离实战](/posts/ai-agent-sandbox-guide-2026/) 里搭好了代理隔离环境，那么本文解决的就是更底层的问题：**2027 年新开服务、CLI 工具、边缘函数与存量 Deno Deploy 项目，到底该押注哪一套 JS/TS 运行时？如何兼顾性能、生态兼容与供应链安全？**

> [!TIP]
> **给赶时间同学的一句话结论**：
> - **企业后端 API / 长驻微服务 / 最大生态稳健性**：锁定 **Node.js 26 LTS（`v26.15.1`+）**，2027 年 4 月后关注新周期的 **Node.js 27**；
> - **AI Agent CLI、桌面端伴生脚本、单文件二进制分发**：首选 **Bun 1.5.0（`bun compile` AOT 编译）**，Claude Code 实测内存与 CPU 开销双降约 40%，但**长驻高吞吐 Web 服务仍建议对比 JIT 模式再决定是否启用 AOT**；
> - **边缘计算 / 多租户隔离 / 原生 Durable Objects**：全面转向 **Cloudflare `workerd`**（关注 `celld` 合并后的自托管能力），存量 **Deno Deploy** 项目尽快制定 6 个月内迁出计划；
> - **AWS Lambda 超低冷启动事件函数**：评估 **AWS LLRT**（Rust + QuickJS）；想围观下一代 JS 编译极限，可以追踪 **Porffor Alpha（`alpha-32`）**。

---

## 一、2026 洗牌时间线与四大阵营光谱

先用一张全景图把 2026 年发生的关键并购、架构重写与发版制度变革串起来——看懂背后的商业动机，才能避免把生产系统押在即将停止演进的分支上。

![2026 JS/TS 运行时重大洗牌时间线与四大阵营光谱](./01-runtime-consolidation-timeline-2026.webp)

过去“独立创业公司靠开源运行时卖云托管（Deno Deploy / Oven 托管）”的商业模型，在 2026 年明显跑出了两条新路径：

1. **被 AI 编程巨头收编，为 Agent CLI 与原生工具链输血**：Anthropic 收购 Bun 的直接驱动力正是年化营收破十亿美元级的 **Claude Code**——它需要把庞大的 TypeScript 代理客户端打成无需用户预装 Node.js 的单文件原生可执行程序，同时压榨冷启动时间与驻留内存；
2. **与边缘云底座合流，让 Web 标准 Isolate 真正可自托管**：Cloudflare 一直拥有强大的边缘运行时 `workerd`，但团队长期缺少开箱即用的多机自托管方案。吸收 Deno 团队与 `celld` 后，Workers / Durable Objects 编程模型既能跑在 Cloudflare 全球网络，也有望通过 `workerd` 落地私有云与 Kubernetes；
3. **基金会中立引擎走向可预测治理**：Node.js 取消了过去“单数版本半年 EOL、偶数版本才进 LTS”的混乱历史，从 Node.js 27 起每年 4 月发一个大版本，所有大版本统一走完 **6 个月 Alpha → 6 个月 Current → 30 个月 Active LTS**（总计 36 个月，不再拆分受限的 Maintenance 阶段）。

> [!NOTE]
> 至于此前由 Wasmer 推动的 **WinterJS**（SpiderMonkey + Rust），其主仓库已于 2026 年初归档为只读状态。不过它力推的 **WinterCG / WinterTC** Web 标准 API 规范已经深深融入 `workerd`、Bun、Deno 与 Node.js 的 `fetch` / Streams / `Temporal` 体系之中。

---

## 二、六款主流与新兴运行时全景能力矩阵

选型不能只看跑分海报，还要核对开源协议、Node API 兼容度、默认安全边界与维护前景。下面这张矩阵整理了截至 2026 年底各路方案的真实状态：

![2026 六款 JS/TS 运行时能力、协议与安全模型全景矩阵](./02-runtime-capability-security-matrix.webp)

| 维度 | Node.js 26 LTS | Bun 1.5.0 | Deno 2.9.10 | Cloudflare `workerd` | AWS LLRT | Porffor（Alpha） |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **最新版本（2026 底）** | `v26.15.1`（*Lithium*） | `v1.5.0`（12 月 18 日） | `v2.9.10`（12 月 22 日） | `v1.20261227.1` | 持续迭代（实验态） | `alpha-32`（12 月 30 日） |
| **开源协议** | MIT | MIT（静态链 JSC 含 LGPL-2） | MIT | Apache-2.0 | Apache-2.0 | MIT |
| **核心引擎 / 实现语言** | V8 + C++ / libuv | JavaScriptCore + **Rust** | V8（`rusty_v8`）+ Rust | V8 Isolate + C++ | QuickJS + Rust | 自研 IR → **C / 机器码** |
| **默认权限模型** | 全开放（可选 `--permission`） | 全开放（无内置沙箱） | **默认零权限（`--allow-*`）** | Isolate 强隔离 + 能力绑定 | 无内置细粒度权限 | 无运行时沙箱 |
| **原生 TypeScript** | 默认类型剥离（忽略 `tsconfig`） | 原生执行 + `bun check` | 原生执行（完整类型检查） | 通过构建器预处理 | 需预先打包/转译 | 实验性 JS/TS AOT |
| **2026 关键特性** | 原生 `Temporal`、年度 LTS 新政 | `bun compile`、`bun lint/fmt`、HTTP/2 | `deno desktop`、多锁文件迁移 | `celld` 合并路线、`Temporal`、gRPC | Lambda 超低冷启动 + SDK 预打包 | 8 月发布 Alpha，>97% Test262 |
| **长期维护展望** | 🟢 极高（OpenJS 维护至 2029-04） | 🟢 极高（Anthropic 战略底座） | 🟡 维护期 1 年，Deploy 将下线 | 🟢 极高（Cloudflare 核心底座） | 🟡 实验项目（聚焦 Lambda） | 🔴 早期探索（暂不适合生产） |

---

## 三、三类执行架构的本质差异：JIT、AOT 与 Isolate

为什么 `bun compile` 能让 Claude Code 省掉约 40% 内存，却未必能让高并发 Express 服务跑得更快？答案藏在三类底层执行模型里。

![2026 JS/TS 运行时三大执行架构对比：JIT vs AOT vs Isolate](./03-execution-models-jit-aot-isolate.webp)

### 1. 传统 JIT（Node.js 26 / Deno 2.9 / Bun 默认模式）

引擎在运行时先解析字节码并解释执行，热点函数再交给多层 JIT 编译器生成高度优化的机器码：

- **优势**：长驻 Web 服务预热完成后，多态内联缓存（Inline Cache）与逃逸分析能榨出极高稳态吞吐；
- **代价**：启动阶段要解析脚本、分配 JIT 堆、编译热点代码，导致 **CLI 工具、短生命周期 Serverless 函数与批量并发子进程** 的冷启动和常驻内存偏高。

### 2. AOT 预编译原生二进制（Bun 1.5 `bun compile` / Porffor）

在构建期就把 JS/TS 代码及依赖直接编译成目标平台机器码（Bun 1.5 同时保留运行时桥接层以覆盖动态 JS 特性；Porffor 则激进到完全抛弃解释器与 JIT，通过自研 IR 编译为 C/机器码）：

- **优势**：跳过启动时的语法解析与 JIT 预热，单文件零依赖直接分发，非常适合 **AI Agent CLI、本地 DevOps 工具、短任务容器**。根据 Bun 1.5 官方基准，Claude Code 切换 AOT 后实现**内存与 CPU 开销均下降约 40%、启动提速约 20%、产物体积缩小约 22%**；
- **代价**：由于无法在运行期依据真实参数类型做激进的推测性优化，官方同样提醒：**Express / Fastify 等长驻高 QPS 服务端在预热后可能出现轻微吞吐回落**。因此服务端是否开 AOT，务必拿自身压测结果拍板。

### 3. V8 Isolate / 极简 QuickJS（Cloudflare `workerd` / AWS LLRT）

牺牲一部分完整 Node.js 兼容包袱，换取毫秒级冷启动与极低单实例开销：

- **优势**：单个 OS 进程内可安全托管成百上千个相互隔离的 `workerd` V8 Isolate，天然适合**边缘路由、多租户插件沙箱与面向 AI 生成代码的安全执行层**；AWS LLRT 则通过 Rust + QuickJS + 预打包 SDK v3 将 Lambda 账单与冷启动压到极低；
- **代价**：不能随意加载原生 C++ Node Addon，生态依赖必须优先选择纯 JS/Web 标准库。

---

## 四、四大运行时落地实战模板

下面的命令均可在 2026 年底 / 2027 年初的真实发布版本上直接参考执行。

### 1. Node.js 26 LTS：零构建跑 TS、原生 `Temporal` 与权限加固

先确认你的环境已升至修复高危漏洞后的 `v26.15.1`（至少 `>= 26.12.1`）：

```bash
# 使用 fnm / mise 安装并验证 Node.js 26 LTS
node -v # 预期 v26.15.1 或更高

# 1. 直接运行 TypeScript（默认开启类型剥离，不读 tsconfig.json）
node ./src/worker.ts

# 2. 如果遇到旧脚本需要显式关闭类型剥离，使用 --no-strip-types
node --no-strip-types ./legacy.js

# 3. 启用内置 Permission Model（最小权限白名单）
# 注意：--allow-fs-read 不支持逗号分隔，多个路径必须重复传参
node --permission \
  --allow-net \
  --allow-fs-read=./config \
  --allow-fs-read=./data \
  --allow-fs-write=./tmp \
  ./src/worker.ts
```

一段直接验证 Node.js 26 原生 `Temporal` API（无需 `dayjs` / `luxon`）的示例：

```ts
// temporal-demo.ts（Node.js 26 默认全局可用，无需实验 flag）
const now: Temporal.ZonedDateTime = Temporal.Now.zonedDateTimeISO("Asia/Shanghai");
const deadline = now.add({ days: 7 });

console.log(`当前时间: ${now.toString()}`);
console.log(`七天后: ${deadline.toPlainDate().toString()}`);
```

> [!WARNING]
> **类型剥离 ≠ 类型检查**：Node.js 26 默认开启的类型剥离只负责擦除 `type`、`interface` 与类型标注，遇到 `enum` 或需要降级转译的语法（如带参数的 `namespace`）会直接报错，也不会执行任何静态类型校验。CI 里仍需配合 `tsc --noEmit`（或 Bun 的 `bun check` / Oxc 链路）做门禁。

### 2. Bun 1.5.0：AOT 原生编译 + 一体化 `check / lint / fmt`

Bun 1.4 完成 Rust 重写后降低了闲置 CPU 与内存占用，而 Bun 1.5.0（2026-12-18）直接把工具链也收进了单一二进制：

```bash
# 安装或升级到 Bun 1.5.0+
curl -fsSL https://bun.com/install | bash
bun upgrade
bun --version

# 1. 一条命令替代 tsc / ESLint / Prettier
bun check -i        # 增量多线程类型检查（基于 Go 移植实现）
bun lint            # 原生 linter（内置 1000+ 规则，兼容 ESLint 配置）
bun fmt             # Prettier 兼容格式化

# 2. 直接运行 Vitest 用例文件（无需单独安装 vitest）
bun test

# 3. 使用 AOT 编译器打包成原生机器码可执行文件
# --trim 自动裁剪未用到的 Node/Bun API 以缩减体积
# --explain 输出性能热点与优化建议
bun compile --trim --explain ./src/cli.ts ./dist/my-cli
./dist/my-cli --help
```

> [!IMPORTANT]
> **升级 Bun 1.5.0 的两处常见 Breaking Change**：
> 1. `Bun.serve()` 与 `bun build` **默认进入 production 模式**（若本地依赖开发态分支逻辑，请显式指定 `development: true`）；
> 2. `bun test` 中所有异步断言（`.resolves`、`.rejects`、`toThrow()`）现在**强制要求显式 `await`**，避免吞掉未捕获的失败用例。

### 3. Cloudflare `workerd` 与存量 Deno 2.9 项目的过渡策略

如果你的项目还在跑 **Deno Deploy** 或基于 **Deno `v2.9.x`** 构建，别慌但也别拖——利用 Deno 2.9 完善的多锁文件兼容能力与 `workerd` 的标准 Web API 边界，可以平稳过渡：

```bash
# 现状盘点：升级至最新安全维护版 Deno v2.9.10
deno upgrade --version 2.9.10
deno audit fix      # 自动将受影响的 npm 依赖升到最近修复版本

# 若团队打算把现有 npm/pnpm/yarn/bun 项目临时切入 Deno 做权限沙箱测试
deno install        # 2.9 原生读取 npm / pnpm / yarn / bun 锁文件

# 若想体验实验性零 Electron 原生桌面壳（注意评估后续社区接手风险）
# deno desktop

# 面向未来：新建边缘/自托管 Isolate 服务直接基于 workerd / Wrangler
npm create cloudflare@latest my-worker
npx wrangler dev    # 本地直接由 workerd 驱动（支持 compatibility_date >= 2026-12-01 开启 Temporal）
```

在 `wrangler.toml` 中开启 2026 年底的新特性基线：

```toml
name = "my-worker"
main = "src/index.ts"
compatibility_date = "2026-12-01"
compatibility_flags = ["nodejs_compat"]
```

### 4. AWS LLRT（Serverless 低冷启动）与 Porffor（AOT 前沿观察）

对于大量短时触发的 AWS Lambda（如 Webhook 转发、S3 事件预处理、轻量鉴权），**LLRT**（Rust + QuickJS，Apache-2.0）常能把冷启动压到传统 Node Lambda 的几分之一；但请务必在上线前用真实依赖跑通集成测试，因为 QuickJS 对部分冷门 Node API 和重型正则表达式引擎仍有差异。而 **Porffor**（MIT，`alpha-32`）已实现超过 97% 的 Test262 一致性并完成向 C/机器码直编架构的重写，目前更适合个人实验和嵌入式极小体积脚本，**暂不建议进入核心生产路径**。

---

## 五、迁移决策树与复盘 2026 真实 CVE 的五条安全红线

2026 年的 JS/TS 运行时安全事件敲响了两次响亮的警钟——一次砸在**核心 C 依赖解码层**，一次砸在**包管理器信任白名单**。

![2027 JS/TS 运行时选型决策树与五条生产安全红线](./04-migration-decision-and-security-redlines.webp)

### 两次必须复盘的 2026 真实漏洞

1. **`CVE-2026-111497`（俗称 “Node2Shell” / “Brotli2Shell”，CVSS 9.2 高危）**：Google 开源 **Brotli** 参考解码器（`c/dec/decode.c`）出现越界写缓冲区溢出漏洞，攻击者只需发送特制 Brotli 压缩流即可触发内存破坏乃至**远程代码执行（RCE）**。虽因 Node.js 安全公告而爆火出圈，但实际上波及所有内嵌受影响 Brotli 解码器的组件（包括 Node.js、Bun、Envoy、curl 等）。Node.js 已于 **2026 年 10 月 21 日**发布修复：**`26.12.1+` / `24.22.1+` / `22.23.4+`**；
2. **`CVE-2026-24910`（Bun Trusted Dependencies 信任白名单绕过，CVSS 5.9）**：影响 Bun `< 1.3.5` 版本。恶意非 npm 来源依赖（如 `file:`、`link:`、`git:`、`github:` 协议）只要伪造与默认白名单同名的包名，就可能绕过拦截并自动执行安装期生命周期脚本（lifecycle scripts）。

如果你想进一步把依赖冷却期、SBOM 与无密钥签名接到 CI/CD 流水线，可以参考 [2026 软件供应链安全与 CI/CD 加固实战](/posts/supply-chain-security-sbom-cosign-zizmor-2026/)。

> [!IMPORTANT]
> **2027 年生产环境五条运行时安全红线**：
> 1. **立刻淘汰未修补 `Node2Shell` 的基础镜像**：所有生产容器必须锁到 `node:26.15.1`（最低 `26.12.1`）、`24.22.1+` 或 `22.23.4+` 的精确 Digest，不要继续用浮动 `node:20` / `node:22` 标签（`Node 25` 也早已 EOL）；
> 2. **不要把 Bun 当作安全沙箱**：Bun 以兼容性与速度为核心，**没有 Deno 风格的内置权限沙箱**；跑不可信脚本或 AI Agent 生成代码时，务必外包容器 / 微 VM（参考前文沙箱指南）；
> 3. **默认锁死包管理器的安装生命周期脚本**：无论使用 `npm`、`pnpm` 还是 `bun install`（务必 `>= 1.3.5` 修复 `CVE-2026-24910`），CI 中强制使用锁文件安装并审查 `file:` / `git:` 协议依赖；
> 4. **对 Node.js `--permission` 保持“纵深防御”而非唯一防线**：2026 年 Node.js 多次修补了权限模型路径匹配、符号链接与 Unix Domain Socket 边界绕过问题——它适合降低误操作爆炸半径，但绝不能替代容器隔离与最小权限 IAM；
> 5. **为存量 Deno Deploy 与新项目做“退场预案”**：2026 年 10 月后，**不要再把新建核心业务绑死在 Deno Deploy 托管面上**；若已在 Deno 2.x 上运行，优先利用标准 `fetch` / Web Streams 与 JSR 包保持可移植性，把迁移窗口控制在维护期内完成。

---

## 总结：2027 年最稳妥的三套组合方案

经过 2026 年的大洗牌，开发者其实**比以前更容易做决定了**——噪音变少了，边界变清楚了：

- **常规全栈与企业后端**：**Node.js 26 LTS**（稳如磐石的默认选项，等 2027 年 4 月后按新周期平滑评估 Node.js 27），开发机与 CI 配合轻量工具链提速；
- **AI Agent 工具链、本地 CLI 与高性能脚本**：**Bun 1.5.0**（用 `bun compile --trim` 打出单文件二进制，用 `bun check / lint / fmt` 砍掉一半 devDependencies）；
- **边缘无服务器、多租户插件隔离与全局低延迟 API**：**Cloudflare `workerd`**（静待 `celld` 合并落地后的完整自托管形态），辅以 **AWS LLRT** 覆盖 Lambda 极致冷启动场景。

你的主力项目目前停在 Node.js 24/26、Bun 1.5 还是 Deno 2.x？在评估 AOT 编译或迁出 Deno Deploy 时踩到过哪些坑？欢迎在评论区聊聊你的真实压测与迁移体验。

---

**参考资料**

- [Node.js 官方发布周期变更与 v26.15.1 LTS 文档](https://nodejs.org/en/about/previous-releases)
- [Node.js 安全公告与 CVE-2026-111497（Brotli）修复说明](https://nodejs.org/en/blog/vulnerability)
- [Bun Blog：Bun 1.4（Rust 重写）与 Bun 1.5（AOT `bun compile`）](https://bun.com/blog)
- [oven-sh/bun GitHub Releases（v1.5.0）](https://github.com/oven-sh/bun/releases)
- [Cloudflare Blog：Deno is joining Cloudflare（2026-10-09）](https://blog.cloudflare.com/deno-joins-cloudflare/)
- [Deno Blog：Deno is joining Cloudflare 与 2.6–2.9 发布日志](https://deno.com/blog/cloudflare)
- [cloudflare/workerd GitHub Releases](https://github.com/cloudflare/workerd/releases)
- [awslabs/llrt GitHub 仓库](https://github.com/awslabs/llrt)
- [CanadaHonk/porffor GitHub 仓库与 Alpha 发布记录](https://github.com/CanadaHonk/porffor)
- [NVD / CVE-2026-24910（Bun Trusted Dependencies）](https://www.cve.org/CVERecord?id=CVE-2026-24910)
