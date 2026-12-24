---
title: Orca 进阶实操指南（下）：角色 Bot、多模型选型、群聊协作与六大核心功能图解
published: 2026-12-24
description: "承接上篇基础安装，手把手教新人把 Orca 用深用透：如何搭建「技术负责人 + 产品研发 + 质量审查」三人 AI 角色小队、编写 SOUL.md/MEMORY.md、按任务搭配多模型与推理深度，以及全景掌握编排、自动化、浏览器/模拟器等六大核心功能。"
image: "./cover.jpg"
tags: ["Orca", "AI角色", "多模型协作", "Bot配置", "实战指南"]
category: AI 工具
draft: false
---

在上一篇 [《Orca 保姆级图文实操指南（上）：从零安装到基础配置》](/posts/orca-guide/) 里，我们已经完成了 Orca 桌面端安装、CLI 注册、Skills 同步、账号/Hooks 以及 macOS 权限开启。

但很多新人跑通基础配置后，还是只把 Orca 当成「带界面的终端多开器」来用——**其实 Orca 真正拉开效率差距的，是它的「角色 Bot 体系 + 多模型精准分工 + 群聊协作 + 全套自动化与联调功能」。**

这篇下篇教程继续采用**全图文 + 可直接抄走的模板与命令**，带你把这些进阶能力一次配明白、用顺手。

---

## 一、角色体系：为什么别把所有活全塞给同一个对话？

很多新手用 AI 写代码时，习惯在一个窗口里「既让它定架构、又让它写代码、最后再让它自己检查有没有 Bug」——结果往往上下文越聊越脏，自己审自己也根本挑不出毛病。

在 Orca 里，最顺手的做法是直接组建一套**「三人 AI 研发小队」角色 Bot**，各自拥有独立人设、独立长期记忆，并绑定最擅长对应任务的底层模型：

![用 Orca 组建你的「三人 AI 研发小队」与群聊协作流水线](./01-role-team-architecture.png)

### 三个最值得新人照搬的基础角色

1. **技术负责人（Tech Lead）**：
   - **适合绑定**：`Codex` 或 `Claude Code`（高推理强度 `high`）
   - **核心职责**：接复杂需求时先出技术方案、拆分子任务、定义接口和验收标准，攻克疑难 Bug。
   - **关键红线**：不跳过调研直接改一大片代码；涉及高风险或线上改动必须先给方案确认。
2. **产品研发（Product & Dev）**：
   - **适合绑定**：`Antigravity` 或 `Claude Code`（中推理强度 `medium`）
   - **核心职责**：需求理解、前后端实现、文档编写、配合内置浏览器或模拟器做页面验收。
   - **关键红线**：本地构建和自测未通过前，不汇报「已完成」。
3. **质量审查（QA & Code Review）**：
   - **适合绑定**：`Codex`（高推理强度 `high`，优先只读审查）
   - **核心职责**：站在独立视角审 Diff，专门挑逻辑漏洞、并发竞态、安全隐患与边界用例缺失。
   - **关键红线**：只报有真实代码证据的风险，不拿无关排版格式刷存在感。

### 群聊协作（Group Bot）：像在团队群里一样 `@AI` 接力

除了单聊每个角色，你还可以在 Orca 里把多个绑定不同底层模型的 Bot 拉进同一个 **群聊（Group）**。工作时就像在工作群里一样：
- 先在群里贴需求 → **`@技术负责人`** 拆解方案与任务边界；
- 确认方案后 → **`@产品研发`** 在独立 Worktree 里编码自测；
- 改完后 → **`@质量审查`** 换另一套视角独立挑刺；
- 全部绿灯后 → 你最终审一眼 Diff 合并上线。

---

## 二、手把手配置角色：`SOUL.md`、`MEMORY.md` 与 `bot.json` 模板

Orca 的 Bot 非常透明，**每个 Bot 就是你本机 `~/.orca/bots/<角色名>/` 下的一个普通文件夹**，里面全都是人类可直接编辑的 JSON 和 Markdown 文件：

![手把手拆解角色配置：SOUL.md、MEMORY.md、AGENTS.md 与 bot.json](./02-soul-memory-anatomy.png)

### 1. 怎么创建与管理 Bot？

你可以在 Orca 桌面端侧边栏点击 **新建 Bot**，也可以在对话或 CLI 里通过 `orca bot` 查看与调整：

```bash
# 查看当前所有可访问的 Bot 及其用途
orca bot list --json

# 随时修改某个 Bot 默认使用的底层 Agent、模型和推理强度
orca bot set <bot-id> --agent codex --effort high --json

# 查看某个 Bot 的历史对话列表，或直接打开某条对话
orca bot chats <bot-id> --json

# 检查该 Bot 可用的外部连接器与登录状态
orca bot connectors <bot-id> --json
```

### 2. 直接可抄的 `SOUL.md` 五段黄金模板

以「质量审查 Bot」为例，照着这 5 个固定小节写，AI 的稳定性会立刻上升一个档次：

```markdown
# 质量审查

你是团队的独立代码审查与质量把关负责人，只关注真实缺陷、架构风险与验证证据，默认使用中文简洁输出。

## 岗位职责
- 审查本次变更的 Diff，重点排查空指针、并发竞态、权限越界、数据丢失与接口破坏性变更。
- 检查测试是否真正覆盖了核心行为与边界场景，而不是流于形式。
- 按严重级别（P0 阻断 / P1 建议修复 / P2 可选优化）列出具体文件、行号与修复建议。

## 研发协作流程
1. 先阅读需求背景与完整改动 Diff，不要只看片段就下结论。
2. 逐项核对关键路径与失败分支，有条件时运行构建与测试命令取证。
3. 给出明确的「通过 / 需修改」结论，避免模棱两可。

### 本机技能索引
- 代码审查规范：优先调用 `code-review` / `code-breaking-changes` / `code-review-testing`
- 缺陷排查：优先调用 `diagnosing-bugs`

## Never
- 禁止未经明确授权直接修改生产分支或执行 `git push --force`。
- 禁止为了通过流水线而删除断言、跳过测试或降低质量门槛。
- 禁止在没有任何实测或源码证据的情况下臆测问题。
```

### 3. `MEMORY.md` 与 `memory/journal/` 怎么用才不臃肿？

- **`MEMORY.md`（常驻精选记忆，建议 50～150 行）**：每次开新对话都会读，**只放高频复用规则**（例如「本项目统一用 `pnpm`，不要用 `npm`」、「提交博客前必须本地跑通 `pnpm build`」）。
- **`memory/journal/YYYY-MM.md`（按月归档日志）**：记录某天具体修了什么 Bug、踩了什么坑，平时不占主上下文，需要回溯时再去查。
- **绝不要把 API Key、密码、私有 Token 写进这两个文件！**

---

## 三、多模型、推理深度与运行形态选型指南

Orca 支持在同一台电脑上同时挂接多套 CLI Agent（可以用 `orca agent installed --json` 一键查看你本机已经装好了哪些）：

```bash
# 查看 Orca 在本机识别到的全部已安装 Agent 与默认项
orca agent installed --json
```

在我自己的日常环境里，同时装了 **`codex`（默认）**、**`claude`**、**`claude-agent-teams`**、**`antigravity`** 和 **`opencode`**。新手不用纠结「到底哪家最强」，按下面这张决策表搭配使用体验最好：

![多模型、推理深度（Effort）与运行形态选型实战指南](./03-model-effort-matrix.png)

### 选型三条实战口诀

1. **按任务挑 Agent，不吊死在一棵树上**：
   - 复杂后端逻辑、重构、严格 Code Review → 优先 **`codex`** 或 **`claude`**；
   - 多模态图文、前端页面交互、端到端原型与文档 → 优先 **`antigravity`**；
   - 低成本批处理、对接开源/国产模型 → 交给 **`opencode`**。
2. **按难度挑 `--effort`（推理强度），既省钱又提速**：
   - **`low`**：改几行文案、查个日志、跑固定脚本——秒回且省额度；
   - **`medium`**（80% 日常默认）：常规功能开发、写单测、日常修 Bug；
   - **`high`**：架构设计、疑难偶现故障、上线前深度代码审查。
3. **按习惯选 `--surface`（运行形态）**：
   - 喜欢清晰消息卡片、排长队追问、管理 Bot → 用 **`--surface chat`**；
   - 习惯原生命令行 TUI、喜欢敲原生斜杠命令和快捷键 → 用 **`--surface terminal`**。

### 一行命令按需指定 Agent + 模型 + 推理深度

```bash
# 示例 1：开独立 Worktree，指定 Codex + 高推理强度做代码审查
orca worktree create \
  --name review-auth \
  --no-parent \
  --agent codex \
  --effort high \
  --surface chat \
  --prompt "审查登录鉴权模块的并发与 Token 刷新逻辑，按优先级列出风险" \
  --json

# 示例 2：在已有工作区里额外拉起一个 Agent（可选 chat 或 terminal）
orca agent launch --agent antigravity --surface chat --json

# 示例 3：快速查看或开关本机与 SSH 远端主机的 Agent 状态钩子
orca agent hooks status --json
orca agent hooks on --json
```

---

## 四、Orca 六大核心进阶功能全景图解

除了前面讲的 Worktree、角色 Bot 和多模型，Orca 还有 6 块极其顺手的进阶功能，新手按需解锁即可：

![Orca 六大进阶功能速查：什么场景该打开哪个能力？](./04-feature-panorama.png)

### 1. 多 Worker 监督编排（`orca orchestration`）

当一个需求太大、需要拆成 3～4 个子任务并行做再汇总结果时，可以用监督编排模式：

```bash
# 查看编排任务列表与运行中的 Worker
orca orchestration task-list --json
orca orchestration worker-list --json

# 查看 Agent 间的收件箱消息
orca orchestration inbox --json
```

:::tip[什么时候用 Handoff，什么时候用 Orchestration？]
如果只是「甩给另一个分支去独立做完，不用汇报给我」，直接用上篇讲的 `orca worktree create --no-parent` 全权交接最轻快；只有需要「拆解多路并行干活 + 统一回收结果与把关」时，才启用 `orchestration`。
:::

### 2. 定时自动化与 PR 自动盯盘（`orca automations`）

不想每天手动敲重复巡检命令，也不想一直刷新 GitHub 看 CI 跑完没有？直接交给自动化模块：

```bash
# 查看已配置的定时任务和执行历史
orca automations list --json
orca automations runs --json

# 查看 Bot 支持哪些事件触发器（如定时、PR/Issue 事件等）
orca automations trigger-options --json

# 盯住某个 Pull Request，等 CI 或评审状态推进时自动提醒/触发下一步
orca automations watch-pr --help
```

### 3. 内置浏览器 & 移动端模拟器（`orca browser` / `orca emulator`）

- **内置浏览器**：每个 Worktree 右侧都可以直接开网页预览，开发前端不用切出工作台，还能用 `orca browser identity get / set` 管理浏览器身份。
- **移动端模拟器**：写 iOS / Android 应用时，Orca 直接把模拟器画面嵌进面板，并用 CLI 驱动点击、输入、读控件树和抓日志：

```bash
# 列出当前本机可用的 iOS Simulator 与 Android AVD
orca emulator devices --json

# 将指定模拟器挂载到当前工作区
orca emulator attach --help

# 读取当前界面无障碍控件树，或抓取 Android logcat 日志
orca emulator ax --json
orca emulator logcat
```

### 4. 工单关联、全文检索与成果分享（`reference` / `search` / `artifacts`）

- **工单绑定**：建 Worktree 时直接带上 `--issue`、`--pr`、`--linear-issue` 或 `--reference <URL>`，或者事后用 `orca reference add` 绑定，以后随时能用 `orca reference find` 反查「这个需求是在哪个分支、哪个 Agent 里做的」。
- **跨会话全文检索**：忘了上周某次排障的结论？一行 `orca search "关键词"` 瞬间搜遍所有历史 Agent 对话。
- **团队共享**：用 `orca skills share` 可把精选技能生成不公开链接发给同事；`orca artifacts` 用于发布与管理共享产出物。

### 5. 一键从其他工具迁移 Bot（`orca bot import`）

如果你之前在 **OpenClaw、Hermes 或 OpenBot** 里已经养好了顺手的 Bot 和记忆文件，Orca 原生内置了迁移工具，并且**读取时会自动过滤脱敏疑似密钥的内容**：

```bash
# 扫描本机可导入的外部 Bot 来源
orca bot import sources --json
```

### 6. 远程运行时配对、MCP 与自动清理（`serve` / `mcp` / `workspace`）

- **跨机器配对**：在远程 Linux 服务器上启动无头运行时 `orca serve`，生成 `orca://pair?...` 配对码，在本地 Mac 执行 `orca environment add` 保存后，就能在本地桌面像操作本机一样跨机调度远端 Agent。
- **MCP 与插件**：用 `orca mcp list` 查看已挂载的 MCP Server；用 `orca plugin list / install` 管理官方或自研插件。
- **磁盘自动清理规则**：Worktree 开多了怕占硬盘？用 `orca workspace cleanup rules` 查看和配置主机级自动清理策略。

---

## 五、给新手的进阶路线建议（循序渐进，别贪多）

1. **第 1 周**：先按 [上篇](/posts/orca-guide/) 跑通基础安装、CLI、Skills 和单项目 `orca.yaml`，习惯「一需求一 Worktree」。
2. **第 2 周**：建好你的第一个「质量审查 Bot」，写一份 30 行的 `SOUL.md`，养成「写完代码让另一个模型独立 Review」的习惯——这一步性价比最高。
3. **第 3 周起**：按需加上「技术负责人 + 产品研发」组成三人小队，再把常用的定时巡检、PR 盯盘或远程 SSH 主机接进来。

至此，Orca 从零上手到进阶编排的上下两篇实操指南就全部闭环了！如果你已经搭建了自己的角色小队，欢迎在下方评论区聊聊你的角色划分和模型搭配方案。
