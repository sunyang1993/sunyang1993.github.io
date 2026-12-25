---
title: 给 AI 装上“手和眼”：2026 MCP Server 与 Agent Skills 从零配置实战指南
published: 2026-12-25T09:42:00+08:00
description: "一次讲透 2026 年 AI 编程代理最核心的两大扩展体系：用 4 张图解分清 MCP Server 与 Agent Skills（SKILL.md 开放标准）的边界、渐进披露省 Token 原理、Claude Code / Codex CLI / Gemini CLI 配置命令速查，以及生产级只读与最小权限安全红线。"
image: "./cover.webp"
tags: ["MCP", "Agent Skills", "Claude Code", "Codex", "工程效率"]
category: 工程效率
draft: false
---

装完 **Claude Code、OpenAI Codex CLI、Gemini CLI** 之后，很多开发者很快会遇到两个新瓶颈：

- **AI 看不见外部现场**：每次排查线上 Bug 或页面样式问题，还是得自己切去浏览器复制 Console 报错、去数据库工具手动查表再贴回终端；
- **AI 记不住团队套路**：同样的发布前检查、代码审查标准、接口文档写法，每次开新对话都要复制一大段提示词反复叮嘱，上下文越塞越长，回复还越来越慢。

2026 年，工程界已经用一套清晰的组合拳彻底解决了这两个痛点——**MCP Server（Model Context Protocol）** 负责给 AI 接上操作外部世界的「手和眼」，**Agent Skills（`SKILL.md` 开放标准）** 负责给 AI 装上可复用、低开销的「方法论大脑」。

这篇文章配上 **4 张图解**，从概念分界、渐进披露省额度原理、三大 CLI 实操命令到生产安全红线，带你 15 分钟从零配齐这套现代化扩展体系。

---

## 一、先分清边界：MCP Server 和 Agent Skills 到底有什么区别？

很多人一开始容易把两者混为一谈，甚至纠结「有了 Skills 还要不要 MCP？」。其实它们压根不是替代关系，而是上下层黄金搭档：

![一张图分清 MCP Server 与 Agent Skills：不是替代，而是黄金搭档](./01-mcp-vs-skills-architecture.webp)

用最直白的工程类比来记：

- **MCP Server ＝ 外部能力的「插座和驱动程序」**：通过标准化的客户端-服务端协议（本地 `stdio` 进程或远程 HTTP 端点），把浏览器调试器、数据库、GitHub、文档库、监控系统封装成可调用的工具函数与数据资源。
- **Agent Skills（`SKILL.md`）＝ 资深工程师的「岗位操作手册（SOP）」**：由 Anthropic 发起、现已在 `agentskills.io` 及 Agentic AI Foundation（AAIF）开放标准化的轻量目录结构，用 Markdown + 可选脚本告诉 AI「遇到这类任务时按什么步骤查、避开哪些坑、验收标准是什么」。
- **组合威力**：**Skill 管流程与边界，MCP 管真实动手**。比如「前端性能排查 Skill」规定先测核心指标、再抓慢请求、最后复测验证，而真正在浏览器里跑抓包与截图的动作则交给 Chrome DevTools MCP 去执行。

---

## 二、为什么 2026 年都在推「渐进披露」？告别上下文爆炸

早期的 MCP 玩法有一个非常隐蔽的性能杀手：**上下文膨胀（Context Bloat）**。

如果你一口气给终端挂上 5 个重型 MCP Server（比如 GitHub + 数据库 + 浏览器 + 飞书/Slack + 监控），每个 Server 暴露二三十个工具，加起来上百个 JSON Schema 参数定义会在**每一轮对话开场前就被硬塞进提示词**——不仅每轮白烧几千甚至上万 Token，还会严重分散模型注意力，导致「工具越装越多、AI 反而变笨」。

2026 年 **Agent Skills** 以及新一代 **Skills Over MCP / 懒加载 MCP** 之所以成为共识，核心就是引入了**三段式渐进披露（Progressive Disclosure）**：

![为什么 2026 年都在推渐进披露？省掉 80% 无效上下文消耗](./02-progressive-disclosure-flow.webp)

1. **阶段 1 · 轻量发现（Discovery）**：启动时只加载每个 Skill 的 `name` 和一句话 `description`（单个技能约 100 Token），哪怕本地装了三四十个技能也几乎零负担。
2. **阶段 2 · 精准激活（Activation）**：只有当你的需求真正命中某个领域（例如「帮我查下数据库表结构」或「做一次发布前代码审查」），Agent 才去读取对应 `SKILL.md` 的完整正文。
3. **阶段 3 · 按需执行（Execution）**：执行到具体步骤时，再按 `SKILL.md` 指引去读特定 `references/` 参考文档、跑确定性校验脚本或懒加载对应 MCP 工具 Schema。

> [!TIP]
> **工程选型经验法则**：
> - 本地已经装好成熟 CLI 工具的场景（例如 `git`、`gh`、`pnpm`、`docker`），**优先写一个轻量 `SKILL.md` 直接教 AI 调 CLI**，零常驻进程开销、零 Schema 膨胀；
> - 需要长连接状态（如浏览器会话调试）、细粒度权限网关、或对接远程 OAuth SaaS API 时，再用 **MCP Server** 封装最顺手。

---

## 三、动手配置：三大 CLI 接入 MCP + 5 分钟写你的第一个 Skill

无论你主力用的是 Claude Code、Codex CLI 还是 Gemini CLI，2026 年三家的 MCP 配置语法与开放 Skill 目录结构已经高度收敛：

![三大 AI CLI 配置 MCP 命令速查与标准 Skill 目录模板](./03-three-cli-mcp-setup.webp)

### 1. 三大 AI CLI 接入常用 MCP 命令速查

以开发者最常用的 **最新库文档查询（Context7）** 和 **浏览器调试（Chrome DevTools MCP）** 为例：

- **Claude Code**（个人配置存 `~/.claude.json`，团队共享可写项目根 `.mcp.json`）：

```bash
# 接入本地 stdio MCP（示例：Context7 实时文档检索）
claude mcp add context7 -- npx -y @upstash/context7-mcp

# 接入远程 Streamable HTTP MCP
claude mcp add --transport http docs https://example.com/mcp

# 查看当前已挂载的 MCP 列表
claude mcp list
```

- **OpenAI Codex CLI**（支持子命令或直接编辑 `~/.codex/config.toml`）：

```bash
# CLI 快捷添加远程 MCP
codex mcp add docs --url https://example.com/mcp
```

也可以在 `~/.codex/config.toml` 里清晰声明多个本地 stdio MCP：

```toml
[mcp_servers.chrome_devtools]
command = "npx"
args = ["-y", "chrome-devtools-mcp@latest"]
```

- **Gemini CLI**（同款命令风格）：

```bash
gemini mcp add --transport http docs https://example.com/mcp
```

### 2. 5 分钟编写你的第一个跨工具 Agent Skill

把 Skill 放到通用的 `~/.agents/skills/<skill-name>/`（或各工具对应项目级 `.claude/skills/`、`.agents/skills/`）目录下，一套目录即可跨 Claude Code、Codex、Cursor、Antigravity 等支持 `SKILL.md` 开放标准的工具复用。

以一个非常实用的 **「PR 发布前自查技能」** 为例，建好如下结构：

```text
~/.agents/skills/pr-release-check/
├── SKILL.md            # 核心元数据 + 检查 SOP
├── references/         # 详细检查项（按需读取，不占启动上下文）
└── scripts/check.sh    # 固定命令脚本（确定性执行，杜绝模型漏跑）
```

在 `SKILL.md` 中写入简洁、克制、边界清晰的指令：

```markdown
---
name: pr-release-check
description: "在提交 PR 或准备发版前运行构建、单测与破坏性变更检查。仅在用户明确要求发版前检查或提交 PR 时触发；日常单文件修改不触发。"
---

# PR 发布前自查流程

1. 先执行 `scripts/check.sh` 运行项目构建与受影响单测，保留真实退出码与关键输出。
2. 审阅 `git diff` 中是否改动了公开接口、数据结构或数据库迁移脚本，核对向后兼容性。
3. 核查变更中是否意外混入临时调试日志、硬编码密钥或被跳过的测试用例。
4. 向用户汇报简洁的风险清单与验证结果；未经明确授权，禁止自动执行 `git push` 或合并操作。
```

> [!IMPORTANT]
> **写好一个 Skill 的两个黄金细节**：
> 1. **`description` 一定要写清「何时触发」和「何时不触发」**——描述越模糊，越容易在无关任务里被误触发浪费上下文；
> 2. **把确定性检查下沉到 `scripts/`**——让脚本跑 lint、类型检查和构建，把 AI 的推理能力留给真正的语义判断与根因分析。

---

## 四、给 AI 装上“手和眼”前，必须立好的 4 条安全红线

当 AI 只能聊天时，最多只是胡说八道；一旦接上了数据库 MCP、浏览器 MCP 和本地终端脚本，**一次越权操作就可能误改真实数据或泄露凭据**。动手配置前，务必守住这 4 条生产红线：

![给 AI 装上手和眼前必须立好的 4 条安全红线](./04-security-boundaries-checklist.webp)

1. **数据库与生产系统默认只读隔离**：给排障用数据库 MCP 单独建一个 `SELECT` 只读账号；涉及 `UPDATE` / `DELETE` / 生产服务重启的操作，永远保留人工审批闸口。
2. **绝不图省事开全通配放行**：在任何自动化配置或权限清单中，**禁止使用 `mcp(*)`、`command(*)`、`write_file(*)`** 这类宽泛通配符——一旦 AI 读取的外部网页或文档里夹带了间接提示词注入（Indirect Prompt Injection），过宽权限会让风险瞬间放大。
3. **密钥永远不进 Git 仓库**：团队共享的 `.mcp.json` 只放命令模板与环境变量占位符，真实 API Token 始终留在本地环境变量或系统钥匙串里。
4. **第三方 MCP / Skill 先审计再安装**：优先选择官方维护（如 `modelcontextprotocol` 官方仓库或工具厂商直出）以及源码透明的开源包，远离要求导出浏览器密码或上传本地敏感文件的未知脚本。

---

## 下一步行动建议

不需要一开始就配十几套复杂扩展，按下面这个最小闭环今晚就能跑起来：

1. **挑 1 个高频痛点接 1 个只读 MCP**（例如文档查询 Context7 或浏览器调试 Chrome DevTools MCP）；
2. **把你最常重复粘贴给 AI 的一段团队规范抽成第 1 个 `SKILL.md`**，体验一次渐进披露的清爽；
3. 如果想看如何把这套扩展无缝放进多终端并行开发流，欢迎继续阅读同系列实战文章：

- [AI 编程终端三剑客实战：Claude Code vs Codex CLI vs Gemini CLI 全面对比与分工](/posts/ai-coding-cli-comparison/)
- [2026 三大主力 AI 终极选型指南：ChatGPT、Gemini、Claude 怎么搭配最省钱？](/posts/ai-triumvirate-guide/)
- [Orca 保姆级图文实操指南：从零安装到多 AI Agent 协同配置（小白一次跑通）](/posts/orca-guide/)
- [Orca 进阶实操指南（下）：角色 Bot、多模型选型、群聊协作与六大核心功能图解](/posts/orca-roles-models-features/)
