---
title: Orca 保姆级图文实操指南：从零安装到多 AI Agent 协同配置（小白一次跑通）
published: 2026-12-24
description: "结合本人真实配置经验整理的 Orca 零基础图文教程：7 步带你走完桌面端安装避坑、CLI 与 Skills 接入、多账号与状态钩子、macOS 权限开启、orca.yaml、专属 Bot 记忆库及日常并发开发闭环。"
image: "./cover.jpg"
tags: ["Orca", "实操指南", "AI编程", "Git Worktree", "新手教程"]
category: AI 工具
draft: false
---

如果你刚开始用 **Claude Code、OpenAI Codex、Antigravity / Gemini CLI** 这类命令行 AI 编程工具，大概率很快就会遇到几个让人头疼的问题：

- 一次只能在一个终端里等一个任务跑完，想同时改两个需求就得自己 `git stash`、来回切分支，一不小心就互相覆盖代码；
- 开了三四个终端窗口后，根本不知道哪个 AI 还在干活、哪个已经跑完、哪个卡在等你点确认；
- 改完前端还得自己切浏览器，改完脚本还得切桌面软件，上下文碎成一地。

**Orca**（由 StablyAI 开源，官网 [orca.dev](https://orca.dev/)，GitHub [stablyai/orca](https://github.com/stablyai/orca)）就是为了把这些零散工作流捏成一套顺手工作台的工具。

这篇文章完全按**我自己从零踩坑配通的真实经验**来写，**假设你是第一次接触 Orca 的新人小白**，跟着下面 **7 个步骤 + 4 张图解** 一步步照抄命令和点选界面，15 分钟内就能跑通一套专业级的多 AI Agent 并发开发环境。

---

## 先花 1 分钟看懂：Orca 到底在帮你干什么？

一句话总结：**把你自己从「写代码的打字员」升级成「同时指挥多个 AI 的项目经理」**。

![Orca 整体架构一览：小白 1 分钟看懂它怎么工作](./01-architecture.png)

看懂上图这 4 层，后面每一步配置你都会知道「为什么要这么配」：

1. **你（指挥官）**：只负责拆任务、派给不同的 AI、在侧边栏看 Diff 和验收，不再手忙脚乱切分支。
2. **Orca 控制面**：自动为每个任务建独立的 **Git Worktree** 目录，自动装好 **Agent Hooks 状态钩子**，帮你统一管账号、Skills 和跨 Agent 发消息。
3. **并发执行层**：你可以同时让 `Claude Code` 在分支 A 写接口、`Codex` 在分支 B 修 Bug、`Antigravity` 在分支 C 写文档，甚至直接指挥 **远程 SSH Linux 服务器**，彼此物理隔离、完全不打架。
4. **配套工具层**：自带内置浏览器、iOS/Android 模拟器、后台 Computer Use（不抢你鼠标焦点）、专属 Bot 记忆库和定时自动化。

---

## 第 1～3 步：安装桌面端、注册 CLI 与一键同步 Skills

这前三步是地基，大约只需 **3 分钟**。先看全景流程图，再逐条照做：

![第 1～3 步图解：安装 Orca、注册命令行并同步 Skills](./02-install-cli-skills.png)

### 第 1 步：安装 Orca 桌面客户端（避开最大同名坑！）

打开终端执行下面这行命令（macOS 推荐 Homebrew，支持自动检查更新）：

```bash
# 正确命令：必须带完整仓库前缀 stablyai/orca/orca
brew install --cask stablyai/orca/orca
```

:::warning[新手最高频踩坑！]
千万不要直接敲 `brew install orca`！Homebrew 官方源里裸名 `orca` 是 Plotly 的图表导出工具，跟 StablyAI Orca 毫无关系。如果已经不小心装错，先执行 `brew uninstall orca` 再跑上面那行完整命令。
:::

- **Windows / Linux 用户**：直接去 [GitHub Releases](https://github.com/stablyai/orca/releases) 下载对应系统的安装包（`.exe` / `.AppImage`）；Arch Linux 用户可用 `yay -S stably-orca-bin`。
- **后续升级（macOS）**：运行 `brew upgrade --cask stablyai/orca/orca` 或在客户端右上角直接自动更新。

### 第 2 步：注册 `orca` 命令行工具并验证连通

装好后打开桌面上的 **Orca.app**，按顺序点开：

> **Settings（设置） ▸ General（通用） ▸ Orca CLI ▸ 点击注册（Install / Register in PATH）**

注册完回到终端，敲下面两行命令验证：

```bash
# 1. 查看版本号（确认不是 Plotly，正常会输出类似 1.4.xxx）
orca --version

# 2. 检查客户端和本地运行时是否就绪
orca status --json
```

只要看到返回结果里包含 `"ok": true`、`"running": true` 以及 `"state": "ready"`，就说明桌面端和 CLI 已经完全打通！

:::note[Linux 用户特别提醒]
在 Linux 的外部终端里，命令名会自动注册为 `orca-ide`，避免和 Linux 系统自带的 GNOME Orca 屏幕阅读器（`/usr/bin/orca`）冲突。
:::

### 第 3 步：一键安装版本匹配的 Agent Skills（必做！）

很多人装完 Orca 就直接用，忽略了这一步——其实这一步才是让 **Claude Code / Codex / Antigravity 自动学会指挥 Orca** 的开关：

```bash
# 1. 看看当前版本内置了哪些官方技能
orca skills list

# 2. 一键安装到本机全局 Skills 目录
orca skills install

# 3. 核验是否已被本机各 Agent 识别
orca skills installed --json
```

装完以后，你会多出 `orca-cli`、`orchestration`、`orca-computer-use`、`orca-per-workspace-env` 等一整套技能。以后你在对话里直接说「帮我新开一个 Worktree 让 Codex 去修这个 Bug」，AI 就能自己拼出准确命令去执行。

:::tip[养成好习惯]
每次升级 Orca 桌面端后，顺手跑一次 `orca skills update`，让 Skill 文档和最新 CLI 参数保持严格一致，就不会出现 AI 调错参数的问题。
:::

---

## 第 4～5 步：接入账号/状态钩子、远程主机 & 开启 macOS 权限

地基打好后，下面这两步决定了你日常用起来到底「丝不丝滑」：

![第 4～5 步图解：接入 AI 账号/状态钩子与开启 macOS 后台控制权限](./03-accounts-hooks-macos.png)

### 第 4 步：接入 AI 账号、确认状态钩子与 SSH 远程机

#### 4.1 接入你的 AI 编程账号

Orca 支持直接识别你本机已经登录好的 **Codex（OAuth / Pro 订阅）**、**Claude Code（订阅或 API Key）**、**Antigravity**、**OpenCode** 等账号，也支持托管多个账号随时切换：

```bash
# 查看 Orca 当前识别到的所有账号与额度状态
orca account list --json

# 如果需要新增托管账号（比如工作号 + 个人号）
orca account add

# 切换新建 Agent 默认使用的账号
orca account select
```

当然，新手也可以直接在桌面端 **Settings ▸ Accounts** 里点按钮可视化登录，效果完全一样。

#### 4.2 认识自动生效的 `~/.orca/agent-hooks/`（超实用！）

你在 Orca 里启动过 Claude Code、Codex 或 Antigravity 后，Orca 会自动在 `~/.orca/agent-hooks/` 目录里写入对应钩子脚本（如 `claude-hook.sh`、`claude-statusline.sh`、`codex-hook.sh`、`antigravity-hook.sh`）。

你不需要手动去改这些脚本，只需要检查它们存在即可：

```bash
ls -la ~/.orca/agent-hooks/
```

有了它们，Orca 左侧栏就能用不同颜色状态灯实时告诉你每个任务的状态：**工作中 / 等待你确认 / 已完成**，再也不用逐个窗口翻日志。

#### 4.3 顺手打通远程 SSH 开发机（如果有 Linux 服务器）

如果你平时用 SSH 连远程开发机，Orca 会**自动读取你本机 `~/.ssh/config` 里配好的主机别名**，几乎零额外配置：

```bash
# 看看 Orca 已经发现的本机和所有 SSH 远程主机
orca host list --json
```

只要 `~/.ssh/config` 里配好了免密登录（SSH Key），在 Orca 界面里直接选对应远程主机，就能像操作本地项目一样管理远程目录和 Agent。

#### 4.4 顺手挑一套顺眼的主题（可选）

Orca 默认自带官方主题插件（如 `GitHub Themes for Orca`、`VS Code Default Themes for Orca`），可以用下面命令查看，并在 **Settings ▸ Appearance** 里一键切换界面与终端配色：

```bash
orca plugin list --json
```

---

### 第 5 步：开启 macOS 双权限（解锁后台操作不抢焦点）

如果你希望 AI 在必要时能帮你操作本地桌面软件，或者在后台读取/操作已登录的浏览器页面（而且**不抢你当前的鼠标和窗口焦点**），一定要给 Orca 开齐下面两个 macOS 系统权限：

1. 打开 macOS **系统设置（System Settings） ▸ 隐私与安全性（Privacy & Security）**；
2. 进入 **辅助功能（Accessibility）**：在列表里找到 **Orca** 并打开开关（如果没有就点左下角 `+` 从 `/Applications/Orca.app` 添加）；
3. 返回上一级，进入 **录屏与系统录音（Screen Recording）**：同样找到 **Orca** 打开开关；
4. 系统会提示「需要退出并重新打开 Orca 才能生效」，点**退出并重新打开**。

重启 Orca 后，在终端跑下面一行命令验收：

```bash
orca computer capabilities --json
```

只要看到输出里出现下面两个关键字段，就说明后台控制能力彻底就绪了：

```json
{
  "provider": "orca-computer-use-macos",
  "supports": {
    "input": { "background": true },
    "observation": { "screenshot": true }
  }
}
```

:::important[使用原则提醒]
能用普通终端命令、Git、API 或内置浏览器解决的事，永远优先走命令行；只有遇到「必须点原生软件界面」的场景，才调用 `orca computer`！并且涉及提交表单、删数据、付款等敏感动作，务必先人工确认。
:::

---

## 第 6～7 步：配置项目 `orca.yaml`、打造专属 Bot 与日常 4 步闭环

做到这里，你已经超过 80% 的用户了。接下来把**项目自动初始化**和**专属 AI Bot** 配好，日常效率会直接翻倍：

![第 6～7 步图解：项目 orca.yaml、专属 Bot 记忆库与每日 4 步工作流](./04-config-bots-workflow.png)

### 第 6 步：在你的项目根目录加上 `orca.yaml`

每次新开一个 Worktree，如果都要重新 `pnpm install` 或手动拷 `.env`，会很浪费时间。直接在你的代码仓库根目录新建一个 **`orca.yaml`**（按自己技术栈裁剪即可）：

```yaml
# 多个 Worktree 之间共享依赖和缓存目录（极速启动新分支）
worktree:
  sharedDirectories:
    - node_modules
    - .cache
    # 如果是 Java / Rust 项目，也可以按需加上 target 或 .gradle

# 每次新建 Worktree 时自动执行的初始化命令
scripts:
  setup: |
    echo "正在初始化 Worktree 环境..."
    if [ ! -f .env ] && [ -f .env.example ]; then
      cp .env.example .env
      echo "已自动复制 .env.example -> .env"
    fi

# 显示在 Orca 快捷栏里的项目一键命令
quickCommands:
  - name: "启动本地预览"
    command: "pnpm dev"
  - name: "代码检查与构建"
    command: "pnpm build"
  - name: "运行测试"
    command: "pnpm test"
```

:::tip[进阶：需要隔离云沙箱 / 临时 VM 怎么办？]
如果团队项目要求每个 Worktree 跑到独立的云沙箱（如 Vercel Sandbox / Modal / Fly）或远程容器，还可以在 `orca.yaml` 中扩展 `environmentRecipes`，配完后用 `orca vm recipe doctor` 一键检查语法和生命周期脚本有没有问题。新手起步用上面那份基础模板就足够了！
:::

---

### 第 7 步：创建你的专属 AI Bot（带长期记忆 + 群聊协作）

Orca 非常惊艳的一个隐藏玩法是 **Bots（专属数字员工 / 角色助手）**。每个创建好的 Bot 都会落盘在 **`~/.orca/bots/<你的bot名>/`** 下，目录结构极其清晰：

```text
~/.orca/bots/my-assistant/
├── bot.json            # 核心元数据：绑定底层用哪个 Agent（如 codex / antigravity）
├── SOUL.md             # 灵魂人设：定义它的角色定位、回答风格、沟通习惯
├── MEMORY.md           # 长期记忆：记录你的项目规范、个人偏好、踩过的坑
├── AGENTS.md           # 通用工作流规则与安全红线
├── CLAUDE.md           # Claude 系专属补充规则
├── memory/journal/     # 按月自动归档的上下文日志（例如 2026-12.md）
└── skills/             # 这个 Bot 独享的私有技能目录
```

**新人最推荐的 2 个实用玩法：**

1. **给高频场景建专职 Bot**：比如建一个「代码审查官 Bot」，在它的 `SOUL.md` 里写清「只挑真实 Bug、性能隐患和安全漏洞，不纠结无关代码格式」，在 `MEMORY.md` 里记下你们项目的数据库和接口规范——以后每次写完代码丢给它，不用重复贴几百字背景。
2. **多模型群聊协作**：在 Orca 里把绑定不同底层模型的 Bot（例如一个 `Codex` 负责实现、一个 `Antigravity` 负责查资料和验收）拉进同一个 Bot 群聊，你可以像在团队群里 `@同事` 一样协同指挥它们！

---

## 日常实战：新人每天照着做的 4 步黄金闭环

全部配置完成后，日常开发就只剩下面 4 个动作循环（界面点按钮和终端敲命令二选一即可）：

### ① 为新需求开独立 Worktree

在 Orca 界面点 **New Worktree**，或者直接在项目目录敲：

```bash
# 开独立分支 Worktree，并直接把需求派给 codex（也可换 claude）
orca worktree create \
  --name feat-dark-mode \
  --no-parent \
  --agent codex \
  --prompt "给设置页补充暗黑模式记忆，并补充单测验证" \
  --json
```

### ② 并发盯进度、跨 Agent 沟通

你可以马上再开第二个 Worktree 干别的事，随时一条命令全局巡检：

```bash
# 一眼看全所有 Worktree 和 Agent 的状态摘要
orca worktree ps --json
orca agent list --json

# 不切窗直接读取某个 Agent 的最新回复
orca agent read <orcaSessionId> --json

# 临时补充要求（加 --now 可即时引导当前回合）
orca agent send <orcaSessionId> "顺便检查一下移动端窄屏有没有溢出" --json
```

### ③ Diff 逐行审代码 + 内置浏览器验收

等侧边栏状态灯变绿后：
- 在 Orca 内置 **Diff 视图** 里逐行检查改动，有问题可以直接选中代码行加批注让 Agent 接着改；
- 前端项目直接点开 Orca **内置浏览器**（或 iOS/Android 模拟器）看真实渲染效果。

### ④ 合并分支并顺手清理 Worktree

代码确认无误、提交并合并后，及时清理临时 Worktree 保持磁盘清爽：

```bash
orca worktree rm <worktree-id> --json
```

---

## 新手排障速查表（遇到报错先对照这里）

| 常见现象 | 原因 | 一行解决方式 |
|---|---|---|
| 敲 `orca` 报一堆 Plotly/图形参数错误 | 装成了同名软件 `brew install orca` | `brew uninstall orca && brew install --cask stablyai/orca/orca` |
| `orca status` 提示 `runtime_unavailable` | Orca 桌面端还没启动或正在重启更新 | 先手动打开 Orca.app 等 5 秒再试 |
| AI 助手调 `orca` 时提示未知子命令 | 升级 Orca 后旧版 Skill 没同步 | 运行 `orca skills update` 刷新技能文档 |
| `orca computer` 报无权限或截不到图 | macOS 辅助功能 / 录屏未开或开完没重启 | 在「系统设置 → 隐私与安全性」开齐两项并重启 Orca |
| `orca host list` 看不到远程服务器 | 本机 `~/.ssh/config` 没配 Host 别名 | 先在 `~/.ssh/config` 配好免密登录并测通 `ssh <别名>` |
| 历史对话忘了在哪个窗口里 | 并发任务开太多找不到了 | 直接用 `orca search "关键词"` 全文搜所有历史会话 |

---

照着上面 7 步走完，你就已经拥有一套**隔离干净、状态可见、可跨机协作、还能沉淀个人记忆**的 Orca 多 Agent 开发工作台了。

:::tip[继续阅读下篇]
基础环境跑通后，推荐接着看下篇：[《Orca 进阶实操指南（下）：角色 Bot、多模型选型、群聊协作与六大核心功能图解》](/posts/orca-roles-models-features/)，手把手教你搭「技术负责人 + 产品研发 + 质量审查」三人 AI 小队和进阶自动化玩法。
:::

配置过程中如果你在某个步骤卡住了，欢迎直接在下方评论区贴出报错信息，我们一起排查！
