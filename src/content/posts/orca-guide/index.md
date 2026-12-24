---
title: Orca 完全上手指南：多 AI Agent 编排 IDE 的核心理念、安装与实战配置
published: 2026-12-24
description: "深入介绍 StablyAI 开源的 AI 原生编排工作台 Orca：从 Git Worktree 多 Agent 并发隔离、orca.yaml 项目配置、CLI 与 Skills 接入，到后台 Computer Use 的完整实战教程。"
image: "./cover.jpg"
tags: ["Orca", "AI编程", "Git Worktree", "CLI", "效率工具"]
category: AI 工具
draft: false
---

用过 Claude Code、OpenAI Codex、Gemini CLI 等命令行编程 Agent 的开发者，很快都会遇到同一个瓶颈：**单个终端串行跑任务太慢，但同时开四五个终端跑不同需求，很快就会互相覆盖分支、弄乱工作区，还得在一堆窗口里手动盯进度、看 Diff、切浏览器验收。**

**Orca**（由 StablyAI 开源，官网 [orca.dev](https://orca.dev/)，仓库 [stablyai/orca](https://github.com/stablyai/orca)）正是为解决这个问题而生的 **AI Agent 编排 IDE / 工作台**。它不绑定某一家模型厂商，而是把 **Git Worktree 隔离、多 Agent 并发调度、内置浏览器/移动端模拟器、后台 Computer Use 和统一 CLI 控制面** 整合进了同一个桌面工作台里。

这篇教程结合日常实测（基于 `orca 1.4.x`），系统梳理 Orca 的定位、安装避坑、`orca.yaml` 配置与高频 CLI 实战用法。

---

## 一、Orca 是什么？解决了哪些真实痛点？

传统 IDE 是围绕「人在单个目录里手写代码」设计的，而 Orca 的底层抽象是 **「人作为指挥官，同时编排多个 Agent 在各自隔离的工作区里并行交付」**：

| 日常痛点 | 传统做法 | Orca 的解法 |
|---|---|---|
| 多任务并行互相踩文件 | 手动 `git stash` / 来回切分支或手工 `git worktree` | **一任务一 Worktree**：一键拉起隔离目录与分支，并发跑多个 Claude / Codex / Gemini 互不冲突 |
| 切换工具成本高 | 终端、IDE、浏览器、模拟器散落各处 | **工作区一体化**：每个 Worktree 自带终端、Diff 审查、内置浏览器与 iOS/Android 模拟器面板 |
| Agent 之间无法协作 | 人工复制上下文粘贴到另一个窗口 | **原生 `orca` CLI 编排**：支持跨 Worktree 派发（Handoff）、跨 Agent 发消息、读取会话记录与等待结果 |
| 需要操作本地原生桌面软件 | 只能自己手动点或写脆弱的坐标脚本 | **后台 Computer Use（`orca computer`）**：基于系统无障碍树在后台读取/操作应用窗口，尽量不抢占前台焦点 |
| 跨机器 / 云沙箱开发 | 手工配 SSH、装环境、传文件 | **`orca serve` + `environmentRecipes`**：支持远程环境配对和按 Worktree 自动拉起一次性 VM/容器沙箱 |

---

## 二、安装与初始化配置

### 1. 安装桌面客户端

#### macOS（推荐使用 Homebrew）

```bash
# 安装正式版
brew install --cask stablyai/orca/orca

# 后续升级
brew upgrade --cask stablyai/orca/orca
```

:::warning[安装避坑]
在 macOS 上务必使用完整的 Cask 路径 `stablyai/orca/orca`，不要直接运行 `brew install orca`——Homebrew 默认的裸名 `orca` 是 Plotly 的图表导出工具，与 StablyAI Orca 无关。
:::

#### Linux 与 Windows

- **Arch Linux (AUR)**：`yay -S stably-orca-bin`
- **Windows / Linux AppImage / macOS 安装包**：直接从 [GitHub Releases](https://github.com/stablyai/orca/releases) 下载对应平台版本。

---

### 2. 启用并验证 `orca` CLI

`orca` 命令行工具随桌面客户端内置，但需要先注册到系统 `PATH`：

1. 打开 Orca 桌面应用；
2. 进入 **Settings → General → Orca CLI**，点击注册命令行工具；
3. 打开终端验证版本和运行状态：

```bash
orca --version
orca status --json
```

当 `orca status --json` 正常返回应用和运行时就绪状态时，说明 CLI 已经打通。

:::note[Linux 命令名提示]
在 Linux 的非 Orca 托管终端中，CLI 默认注册为 `orca-ide`（不要直接调用裸命令 `orca`，避免误触系统自带的 GNOME Orca 屏幕阅读器 `/usr/bin/orca`）。在 Orca 自己拉起的终端里，系统会自动导出环境变量 `ORCA_CLI_COMMAND` 指向正确可执行文件。
:::

---

### 3. 安装版本匹配的 Agent Skills（强烈推荐）

Orca 内置了一套与当前客户端版本严格对齐的 **Skills 指南**，安装后，你的 Claude Code、Codex、Antigravity 等 Agent 就能准确识别并调用 Orca 的 Worktree、编排、浏览器、模拟器和 Computer Use 能力：

```bash
# 查看当前版本内置的所有 Skill
orca skills list

# 一键安装到本机全局 Agent Skills 目录
orca skills install

# 每次升级 Orca 后，同步刷新 Skill 避免参数漂移
orca skills update
```

你也可以随时在终端里按需查阅任意一份 Skill 的完整 Markdown 指南（注意不要加 `--json`，以便保持可读的 Markdown 排版）：

```bash
orca skills get orca-cli
orca skills get computer-use
orca skills get orca-per-workspace-env
```

常见内置 Skill 一览：

- `orca-cli`：Worktree 管理、终端控制、Agent 交接与会话通信、内置浏览器
- `orchestration`：多 Worker 监督编排、任务 DAG 与跨 Agent 评审
- `orca-computer-use`：通过 `orca computer` 后台驱动本地桌面应用与外部浏览器
- `orca-emulator` / `orca-emulator-android`：驱动 iOS Simulator 与 Android 模拟器
- `orca-per-workspace-env`：配置按 Worktree 按需创建的云沙箱 / VM / SSH 运行环境
- `orca-jira` / `orca-linear`：直接关联与流转 Jira / Linear 工单
- `orca-plugin-authoring`：开发自定义 Orca 主题、侧边栏面板和事件钩子插件

---

## 三、项目级核心配置：`orca.yaml`

当你在一个中大型仓库里频繁开多个 Worktree 并发跑 Agent 时，最大的痛点往往是：**每新建一个 Worktree，都要重新 `pnpm install` / `mvn compile`，既慢又占磁盘。**

在仓库根目录创建一个 **`orca.yaml`** 即可把这些重复动作彻底自动化：

```yaml
# 1. 在多个 Git Worktree 之间共享重型依赖或缓存目录，节省磁盘和初始化时间
worktree:
  sharedDirectories:
    - node_modules
    - .cache
    - target

# 2. 每次创建 Worktree 后自动执行的初始化脚本（例如生成 .env、校验依赖）
scripts:
  setup: |
    echo "Initializing worktree..."
    if [ ! -f .env ] && [ -f .env.example ]; then
      cp .env.example .env
    fi

# 3. 绑定在工作台里的项目级快捷命令
quickCommands:
  - name: "启动本地开发"
    command: "pnpm dev"
  - name: "运行全量测试"
    command: "pnpm test"
  - name: "类型检查与构建"
    command: "pnpm check && pnpm build"
```

### 进阶：按 Worktree 分配云沙箱 / 远程 VM（`environmentRecipes`）

如果项目需要把每个 Worktree 跑到独立的远程容器、Vercel Sandbox、Fly / Modal 沙箱或指定 SSH 开发机上，可以在 `orca.yaml` 里声明 `environmentRecipes`，并利用内置诊断命令校验配置是否合法：

```bash
# 校验 orca.yaml 中的环境配方配置
orca vm recipe doctor

# 检查当前运行环境是否满足 Agent 执行要求
orca vm env doctor
```

:::tip[安全建议]
不要把 API Key、SSH 私钥或云账号 Token 硬编码进 `orca.yaml` 或提交到 Git 仓库。远程环境的认证凭证应通过镜像登录态、环境变量或密钥管理机制注入。
:::

---

## 四、高频实战工作流与命令速查

### 1. 并行开发与 Worktree 派发（Handoff）

在当前项目目录下，一条命令就能拉起独立分支的 Worktree 并自动启动指定 Agent 执行任务：

```bash
# 创建独立 Worktree 并派发给指定 Agent（例如 codex / claude）
orca worktree create \
  --name feat-search-index \
  --no-parent \
  --agent codex \
  --prompt "实现博客中文搜索高亮并补齐单元测试" \
  --json

# 查看当前项目下所有 Worktree 状态与编排摘要
orca worktree list --json
orca worktree ps --json

# 任务合并完成后清理 Worktree
orca worktree rm <worktree-id> --json
```

### 2. 跨 Agent 协同：查看输出、发消息与全文检索

每个运行在 Orca 里的对话或终端 Agent 都有唯一的会话 ID（`orcaSessionId`），无需切窗肉眼盯屏：

```bash
# 列出当前主机下所有活跃或已完成的 Agent 会话
orca agent list --json

# 读取指定 Agent 的最新回复/对话记录（不抢焦点、不拉起已休眠进程）
orca agent read <orcaSessionId> --json

# 给运行中的对话 Agent 追加指令（加 --now 可即时插队引导）
orca agent send <orcaSessionId> "请顺便检查移动端断点样式" --json

# 等待某次请求对应的回合执行完毕
orca agent wait <requestId> --timeout 180 --json

# 全文搜索过往所有 Agent 会话记录，快速翻找历史排障结论
orca search "pagefind"
```

### 3. 后台 Computer Use（`orca computer`）

当某个任务必须操作本地原生桌面应用（或已登录状态的外部浏览器窗口），且没有现成 CLI/API 时，可以用 `orca computer` 基于系统无障碍树在后台精准操作：

```bash
# 第一步：检查当前系统的 Computer Use 能力与权限就绪状态
orca computer capabilities --json

# 第二步：列出可操作的应用与窗口
orca computer list-apps --json
orca computer list-windows --app com.google.Chrome --json

# 第三步：只读获取目标窗口的无障碍元素树（加 --no-screenshot 更省开销）
orca computer get-app-state --app com.google.Chrome --no-screenshot --json

# 按关键词快速过滤大窗口里的指定控件
orca computer get-app-state --app com.apple.finder --query Downloads --json

# 按元素索引执行点击（索引以最新一次快照返回为准）
orca computer click --app com.google.Chrome --element-index 42 --json
```

:::important[macOS 权限提醒]
首次在 macOS 上使用 `orca computer` 时，需要在 **系统设置 → 隐私与安全性** 中分别为 Orca 开启 **辅助功能（Accessibility）** 和 **录屏与系统录音（Screen Recording）** 权限，否则无法读取窗口控件树或截取窗口状态。
:::

### 4. 多账号管理、MCP、插件与定时自动化

除了核心编码流，Orca 周边生态也全部可以通过同一套 CLI 管理：

```bash
# 托管多套 Agent 账号并切换默认启动账号
orca account list
orca account select

# 查看已配置的 MCP Server 列表
orca mcp list

# 管理本地或远程配对的 Orca 运行时（跨机协作）
orca serve                     # 在远程开发机启动无头 Orca Runtime
orca environment list          # 查看已配对的远程运行环境

# 创建与管理定时自动化任务
orca automations list
orca automations runs

# 插件查看与管理
orca plugin list
```

---

## 五、日常使用最佳实践（少走弯路）

1. **能用 CLI / API 解决的，不要动用 Computer Use**：文件读写、Git、构建测试、HTTP 接口直接走普通命令或 `orca-cli` 最快最稳；只有真正需要操作本地 GUI 窗口时再上 `orca computer`。
2. **明确区分「全权交接」与「监督编排」**：如果只是把一个独立子需求甩给另一个分支的 Agent 去干，直接 `orca worktree create --no-parent` 交接即可；只有需要并行拆解并汇总多路结果时，才启用 `orchestration` 监督模式。
3. **升级客户端后顺手刷新 Skills**：`brew upgrade --cask stablyai/orca/orca` 之后执行一次 `orca skills update`，可以确保所有 AI 助手拿到最新的命令契约。
4. **善用 `--json` 标志**：手工排查看人类可读文本，交给脚本或 AI Agent 驱动时一律加 `--json`（只有 `orca skills get` 保持不加 `--json` 以输出标准 Markdown）。

---

如果你也在用 Orca 或正在搭建自己的多 Agent 并发开发工作流，欢迎在下方评论区分享你的 `orca.yaml` 配置和踩坑经验！
