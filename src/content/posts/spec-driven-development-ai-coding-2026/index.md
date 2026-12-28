---
title: 2026 AI 编程规范驱动开发（SDD）实战：GitHub Spec Kit v1.5、OpenSpec v2.4、BMAD v7 与 Kiro 深度选型
published: 2026-12-28T09:00:55+08:00
description: "告别 Vibe Coding 失控、需求口头漂移与老仓库返工：基于 2026 年 12 月最新生态（GitHub Spec Kit v1.5.x、OpenSpec v2.4.2、BMAD Method v7.3 与 AWS Kiro）整理的规范驱动开发（SDD）实战指南，用 4 张中文图解拆透三层成熟度模型、绿地 vs 存量（Brownfield）双轨目录、EARS 无歧义需求语法、OpenSpec v2 迁移 Skills 变化与 Thoughtworks 警示的五条落地红线。"
image: "./cover.webp"
tags: ["SDD", "SpecKit", "OpenSpec", "BMAD", "AI编程"]
category: 工程效率
draft: false
---

用 AI 编程工具写原型很爽，但只要项目超过 3 个模块，几乎每个团队都会撞上同一堵墙：**对话窗口拉长到第 20 轮，模型开始忘记一开始约定的边界条件、偷偷改坏存量接口、顺手塞进一个没人批准的依赖库。** 到最后，人工审 Diff 和返工的时间，甚至超过了手写代码。

到了 **2026 年 12 月**，AI 编程社区已经给出了比“把 Prompt 写更长”更工程化的答案——**规范驱动开发（Spec-Driven Development，简称 SDD）**。它把版本化的 Markdown 规范变成人与 Agent 共同遵守的单一事实源（Single Source of Truth），让需求、架构、任务拆解与验收闭环全部留在 Git 仓库里。

这篇文章会衔接博客之前的三篇基础设施实战：
- 在终端选型上，配合 [AI 编程终端三剑客实战（Claude Code / Codex CLI / Gemini CLI）](/posts/ai-coding-cli-comparison/)，SDD 让同一份规范文件可以跨不同 CLI 无缝接力；
- 在代码检索与防上下文爆炸上，搭配 [2026 AI 编程上下文工程与代码检索实战](/posts/ai-code-context-engineering-2026/)，规范负责“**改什么与不准改什么**”，检索引擎负责“**精准定位哪里**”；
- 在扩展格式上，正如 [2026 MCP Server 与 Agent Skills 从零配置实战指南](/posts/mcp-and-skills-guide/) 所讲，2026 年下半年 **OpenSpec v2** 与 **BMAD Method v7** 已全面迁移到开放的 `.agents/skills/` 体系。

> [!IMPORTANT]
> **注意版本时间线（避免照抄 2025 旧教程踩坑）**：2026 年底 SDD 生态经历了两轮大洗牌——**OpenSpec v2.0.0（2026 年 11 月）正式移除了旧版 `/opsx:*` 斜杠命令**，改为 `.agents/skills/` 技能路由；**BMAD Method v6 已冻结在 v6.12.4**，最新 **v7.x** 彻底重构为项目本地 `_bmad/` 目录与开放 Agent Skills 架构。下文命令全部按 **2026 年 12 月最新稳定版本**编写。

---

## 一、为什么“只靠聊天”撑不住真实工程？

如果把 AI 编程按工程纪律分层，大概会经历三个阶段：

1. **Vibe Coding（聊到哪算哪）**：需求散落在聊天记录里，关掉会话后决策背景永久丢失；
2. **上下文约束（静态规则文件）**：仓库里放一份 `AGENTS.md` 或 `CLAUDE.md`，告诉 AI 技术栈、目录结构与代码风格，但**无法追踪单次需求从提出到验收的状态变化**；
3. **规范驱动开发（SDD）**：除了长期有效的人格/架构规则（Constitution / `AGENTS.md`），每次改动还配一份结构化规范（需求、设计、任务、验收标准），代码生成只是任务列表的执行副产物。

![2026 四大 SDD 规范驱动开发工具全景对比](./01-sdd-four-tools-overview.webp)

### 2026 年 12 月四大主流方案速览

| 工具 / 框架 | 最新版本（2026-12） | 开源协议 / 收费 | 核心哲学 | 规则与产物目录 | Agent / IDE 绑定 | 最适合场景 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **GitHub Spec Kit** | `v1.5.0` / `v1.5.1` | MIT 开源免费 | 结构化 CLI + 完整校验闭环 | `.specify/` + `specs/<NNN>/` | 无（适配 40+ 助手） | 绿地新项目、新功能全流程规范化 |
| **OpenSpec** | `v2.4.2` | MIT 开源免费 | 轻量增量变更（Delta Spec） | `openspec/specs/` + `openspec/changes/` + `.agents/skills/` | 无（适配 30+ 助手） | 存量老仓库（Brownfield）渐进演进 |
| **BMAD Method** | `v7.3.x`（v6 冻结于 `v6.12.4`） | MIT 开源免费 | 多角色敏捷仿真 + EARS 追溯 | `_bmad/` + 分层 TOML + Skills | 无（基于 Agent Skills） | 复杂大型系统、多角色架构评审 |
| **AWS Kiro** | IDE + CLI 统一版 | 商业订阅（Free 50 额度；Pro USD 20/月） | 编辑器原生强约束三阶段 | `.kiro/specs/`（requirements/bugfix/design/tasks） | 绑定 Kiro IDE / CLI | 想开箱即用、不想折腾散装模板的团队 |

> [!TIP]
> **关于 AWS Kiro 2026 定价说明**：Kiro 免费档提供每月 50 credits 供试用；付费档分为 Pro（USD 20/月，约 1,000 credits）、Pro+（USD 40/月，约 2,000 credits）、Pro Max（USD 100/月，约 5,000 credits）与 Power（USD 200/月，约 10,000 credits）。完整生成规范比普通 Vibe 对话消耗更多额度，超额部分可按量购买（规范请求约 USD 0.20/次，普通对话约 USD 0.04/次）。

---

## 二、核心理论：Thoughtworks 三层成熟度与双轨目录

Thoughtworks 首席架构师 Birgitta Böckeler 在 Martin Fowler 博客对 SDD 的系统拆解中，把“规范到底管多深”划分为三个成熟度等级：

- **Spec-first（规范先行）**：动手写代码前先针对当前任务写一份规范，辅助 AI 一次做对；任务合入后规范就完成使命。**绝大多数团队的第一站应该停在这里**，成本最低、回报最快。
- **Spec-anchored（规范锚定）**：规范留在仓库中长期维护，后续每次迭代同步更新规范与代码，让规范成为系统的“活文档”。适合核心业务模块与对外 API 契约。
- **Spec-as-source（规范即源码）**：人类只编辑结构化规范，底层代码 100% 由 AI 重新生成，类似早期 MDA（模型驱动架构）的 AI 复活版。**2026 年在复杂生产系统里仍风险极高**——一旦生成结果有微妙偏差，你很难定位是规范歧义还是模型漂移。

![绿地新项目 vs 存量老仓库双轨目录与三层成熟度](./02-greenfield-vs-brownfield-layout.webp)

### 绿地 vs 存量（Brownfield）：选错目录就会制造垃圾文档

很多团队第一次用 SDD 失败，不是工具不好用，而是**把绿地模板硬塞进了十年老仓库**：

- **绿地（Greenfield）或独立新服务**：非常适合 **GitHub Spec Kit** 的“全局宪法 + 编号功能目录”结构。`.specify/` 存工具脚本与模板，产品需求独立落在 `specs/001-auth-system/` 中，工具升级不会污染业务规范。
- **存量老仓库（Brownfield）**：千万不要让 AI 扫描整个老仓库“逆向生成一份大而全的总规范”——大模型会漏掉隐式契约和历史兼容分支，给你一种虚假的安全感。更稳妥的做法是采用 **OpenSpec v2** 的**变更驱动（Change-driven）增量模型**：只为本次改动在 `openspec/changes/<change-name>/` 里记录 **Added / Modified / Removed** 差异，验收完成后再归档并合入 `openspec/specs/`。

---

## 三、四大工具 2026 年 12 月实战速通

### 1. GitHub Spec Kit v1.5.x：最稳妥的开源通用流水线

`github/spec-kit` 在 **2026 年 12 月 9 日**发布了 `v1.5.0`（随后跟进 `v1.5.1` 补丁），最大的亮点是形成了从 **原则制定 → 澄清歧义 → 交叉审查 → 编码实现 → 偏差收敛** 的完整闭环。

**安装与初始化（推荐用 `uv` 锁定标签）：**

```bash
# 安装并锁定 v1.5.1 发布标签（也可直接 uv tool install specify-cli）
uv tool install specify-cli --from git+https://github.com/github/spec-kit.git@v1.5.1

# 检查版本与自更新
specify version
specify self check

# 在现有仓库初始化，并绑定你的编程 Agent（支持 claude / copilot / codex 等）
specify init . --here --integration claude

# 查看集成与扩展（如 git / assess 等）
specify integration list
specify extension add git
```

初始化后会生成清晰的 `.specify/`（运行基础设施）与 `specs/`（业务特性历史）双目录：

```text
my-project/
├── .specify/
│   ├── memory/constitution.md    # 不可违背的项目宪法（测试门槛、架构边界）
│   ├── scripts/                  # bash / ps / py 辅助脚本
│   ├── templates/                # spec / plan / tasks 标准模板
│   └── feature.json              # 当前激活的功能上下文
└── specs/
    └── 001-export-invoices/
        ├── spec.md               # 需求与用户故事
        ├── plan.md               # 技术选型与架构设计
        └── tasks.md              # 可勾选的执行任务清单
```

**在 Agent 对话窗口中执行 v1.5 八步工作流**（不同 Agent 前缀略有差异：GitHub Copilot / Claude 用 `/speckit-*` 或 `/speckit.*`，Codex CLI 用 `$speckit-*`）：

```text
1. /speckit-constitution  -> 写死仓库红线：禁用未经批准的新依赖、新增逻辑必须配单测
2. /speckit-specify       -> 基于自然语言生成 specs/001-xxx/spec.md
3. /speckit-clarify       -> [质量门] AI 最多抛出 5 个关键澄清问题，把模糊处写回规范
4. /speckit-plan          -> 生成技术架构、数据流与接口契约 plan.md
5. /speckit-tasks         -> 拆解为有序、可验证的 tasks.md
6. /speckit-analyze       -> [写码前只读检查] 交叉核对 spec/plan/tasks 是否矛盾或违宪
7. /speckit-implement     -> 按任务清单逐步改码与跑测试
8. /speckit-converge      -> [写码后收敛] 对比代码与规范，漏项自动补回 tasks.md 继续闭环
```

> [!TIP]
> 真正让 Spec Kit v1.5 与普通 Prompt 拉开差距的是 **`/speckit-clarify` + `/speckit-analyze` + `/speckit-converge`** 这三道闸门：前两道把幻觉和遗漏消灭在写第一行代码之前，第三道防止 Agent“声称做完了其实漏了异常分支”。

---

### 2. OpenSpec v2.4.2：存量老仓库（Brownfield）的轻量化神器

如果你接手的是一个几十万行的老仓库，不想重构目录结构，**Fission AI 的 `@fission-ai/openspec`** 是目前最顺手的选择。但一定要注意 **v2.0.0（2026 年 11 月）** 的破坏性升级：

- **旧版 `/opsx:propose`、`/opsx:apply`、`opsx:archive` 命令已彻底移除**；
- 告别了零散的 `.cursor/commands/`、`.claude/commands/` 和污染 `CLAUDE.md` 的标记块；
- 改由 **`openspec/config.yaml`** 统一管理项目规则，并把工作流注册到开放标准的 **`.agents/skills/`** 目录（也可装在全局 `~/.agents/skills/`）。

**安装与常用终端命令（要求 Node.js >= 22.20.0）：**

```bash
# 全局安装最新稳定版（也可用 pnpm add -g @fission-ai/openspec@latest）
npm install -g @fission-ai/openspec@latest

# 初始化（默认全局安装 Skills；若想随仓库版本化，加 --scope project）
openspec init --scope project

# 日常巡检与校验
openspec version          # 查看版本与更新提示
openspec view             # 单屏交互式看板，总览活跃变更与规范
openspec list             # 列出当前未归档变更（加 --specs 查看主规范）
openspec validate         # 校验规范与变更结构是否合法
openspec doctor           # 诊断当前 OpenSpec 根目录健康度
```

**在 Agent 对话中使用 v2 Skills 跑完一次增量改动：**

```text
1. /openspec-explore        -> 摸清老仓库相关模块，不改任何业务文件
2. /openspec-propose        -> 一次生成 openspec/changes/<change>/ 下的
                               proposal.md + 增量 specs/ + design.md + tasks.md
3. [人工评审]                -> 重点删掉过度设计，补齐兼容老数据的边界条件
4. /openspec-apply-change   -> 严格按 tasks.md 分步落地代码
5. /openspec-verify-change  -> 校验代码实现是否与增量规范完全对齐
6. openspec archive <name>  -> 归档变更，自动把增量合并进主规范 openspec/specs/
```

> [!WARNING]
> **从 OpenSpec v1 升级到 v2 前先跑 `openspec doctor`**：如果团队仓库里还残留旧版 `/opsx:*` 自定义工作流文件或 `CLAUDE.md` 标记块，升级后直接运行 `openspec update` 刷新技能配置，避免 Agent 同时读取新旧两套矛盾指令。

---

### 3. BMAD Method v7.3：多角色协作与可追溯大型工程

如果你做的不是单个小功能，而是从 0 到 1 搭建带多端交互、合规要求和复杂领域边界的系统，**BMAD Method**（MIT 开源）提供了更完整的“敏捷团队仿真”。

2026 年下半年 BMAD 完成了一次关键断代：**v6 分支冻结在 `v6.12.4`**（仅修严重 Bug），最新 **v7.x（v7.3 系列）** 的核心变化包括：

- 全面迁移到开放 **Agent Skills** 格式与分层 TOML 配置，所有资产隔离在项目本地 **`_bmad/`**（个人覆盖放 `_bmad/custom/`），不再跨仓库串味，天然友好于 Git Worktree；
- 新增总协调角色（`bmad`）充当幕僚长，并把原先割裂的构建步骤合并为全能开发 Agent **Amelia**（编码 + 调试 + 测试 + 审查，支持 low / medium / high 审查强度）；
- 原生引入 **EARS 需求编号**（如 `E0X-REQ-xx`）与确定性追溯工具（`spec_lint.py`、`tickets.py trace`），方便在发布前核查每条需求是否都有对应测试。

```bash
# 环境要求：Node.js 22+、Git（强烈推荐同时装好 uv）
npx bmad-method install

# 状态查看与升级
npx bmad-method status
npx bmad-method update

# 仅在需要维护旧项目时显式锁定冻结的 v6 分支
npx bmad-method@6.12.4 install
```

---

### 4. AWS Kiro：不想拼装开源工具时的开箱即用选择

AWS Kiro（Amazon Q Developer IDE 演进后的新一代 Agentic 平台）把 SDD 直接做进了桌面编辑器（基于 Code OSS，可无缝迁移 VS Code 插件与快捷键）和原生 CLI，两边共用同一套 **`.kiro/specs/`** 目录、Steering 文件与 MCP 配置。

```bash
# 安装 Kiro CLI（macOS / Linux）
curl -fsSL https://cli.kiro.dev/install | bash
```

Kiro 的特点是**强约束 + 原生 Bugfix 轨道**：普通新需求走 `requirements.md`（内置 EARS 语法）→ `design.md` → `tasks.md`；修缺陷时则生成专门的 `bugfix.md`，先分析根因与回归面，再解锁改码任务。缺点也很明确：**绑定 AWS Kiro 账号与编辑器生态，且按月消耗额度**，不适合要求所有开发者保留原有 Vim / JetBrains / Claude Code 习惯的混合团队。

---

## 四、写好 AI 规范的秘密武器：EARS 无歧义需求语法

无论选用上述哪款工具，**规范写得像散文，AI 实现得就像抽盲盒**。2026 年不管是 AWS Kiro 还是 BMAD v7，都默契地收敛到了同一个经过航空与嵌入式工业验证的需求模板——**EARS（Easy Approach to Requirements Syntax）**。

![EARS 无歧义需求语法五模板与 SDD 八步闭环流水线](./03-ears-syntax-and-pipeline.webp)

### 可直接复制的 EARS 五句式模板（中文业务版）

把模糊的“支持导出且大文件不能卡死”改写成下面五类确定句式，AI 就能自动把每条需求一对一映射成单元测试用例：

```markdown
## REQ-001 导出账单 CSV（EARS 示例）

- [Ubiquitous 通用约束]
  系统 SHALL 使用 UTF-8 编码（含 BOM 以便 Excel 打开）生成导出文件，并记录导出审计日志。

- [Event-driven 事件驱动]
  WHEN 用户点击“导出本月账单”按钮，系统 SHALL 立即创建异步导出任务并返回任务 ID（HTTP 202）。

- [State-driven 状态驱动]
  WHILE 异步导出任务处于 RUNNING 状态，系统 SHALL 在前端禁用重复提交按钮并每 3 秒轮询一次进度。

- [Unwanted 异常防护]
  IF 导出数据行数超过 100,000 行 OR 查询超时超过 30 秒，THEN 系统 SHALL 中止任务、清理临时文件并返回可读错误码 `EXPORT_LIMIT_EXCEEDED`。

- [Optional 可选特性]
  WHERE 当前租户开启了“字段脱敏”开关，系统 SHALL 对手机号与邮箱列执行掩码输出。
```

> [!TIP]
> 写 `spec.md` 时顺手加两条 **“非目标（Out of Scope）”**，效果往往比多写十条需求还好——例如明确写上 `本次不改动历史账单表结构`、`本次不引入新的前端状态管理库`。大模型非常擅长在给定边界内执行，但如果不划红线，它往往会“热情过头”顺手重构半个模块。

---

## 五、Thoughtworks 警示与五条生产落地红线

SDD 不是银弹。2026 年围绕 Martin Fowler、Kent Beck 与 Thoughtworks 的多篇深度复盘，已经给盲目吹捧 SDD 的团队泼了清醒的冷水。结合实际工程踩坑，下面这张图浓缩了**选型决策树**与**五条不可逾越的落地红线**：

![2026 SDD 选型决策树与五条生产落地红线](./04-selection-matrix-and-redlines.webp)

### 复盘五条红线（上线前逐条自检）

1. **红线一：警惕“瀑布开发借尸还魂”**
   Thoughtworks 最核心的批评是：**写代码本身就是探索与发现隐藏边界的过程**。不要在动手前强行写死一份 3000 字、事无巨细的冻结规范。如果实现中途发现上游接口限制，应立刻回头修订 `spec.md`（保持 Spec 轻量可迭代），而不是让 AI 硬绕弯路去满足一条过时设计。
2. **红线二：生成代码不再是瓶颈，验证才是**
   多写两份 Markdown 并不会自动降低线上 Bug 率。**没有自动化测试、类型检查与 CI 门禁配套的 SDD，只是用“AI 写的漂亮文档”去论证“AI 写的错误代码”**。务必在 `constitution.md` 或 `AGENTS.md` 里要求每条 `REQ-*` 至少对应一个可执行测试，并在 `converge` / `verify` 阶段真实跑通命令。
3. **红线三：拒绝老仓库“全量逆向建档”**
   对于 5 年以上的 Brownfield 系统，先用 **OpenSpec v2** 只锚定“本次变更的增量 + 局部特征测试（Characterization Test）”。随着每次需求与修 Bug 逐步归档，规范覆盖面自然生长，既不浪费 Token，也不会产出满是幻觉的“全站假架构图”。
4. **红线四：保持 `AGENTS.md` 精简（控制上下文税）**
   很多人把 SDD 当借口，把所有历史规范全文塞进 `AGENTS.md`，结果每次对话白白烧掉数万 Token，还稀释了关键指令注意力。正确分层是：**`AGENTS.md` 只放高频不变的构建命令、目录地图与禁用红线（建议 < 150 行）**；具体某次功能的 `spec.md` / `design.md` 按任务按需加载。
5. **红线五：人审“规范 Diff”优先于盲审“千行代码 Diff”**
   SDD 最大的 ROI 在于左移评审：花 5 分钟在 `proposal.md` / `plan.md` 阶段纠正一个字段语义或幂等设计，远比等 AI 改完 25 个文件后再逐行返工省力 10 倍。同时别忘了把 `specs/` 或 `openspec/changes/` **和代码放在同一个 PR 里提交与审查**，确保事实源永不分叉。

---

## 六、30 分钟最小可行落地清单（本周就能抄作业）

如果你现在就想在手头项目试跑 SDD，不要一上来就上最重的多角色套件，按这 4 步最小化起步：

1. **先选对轨道**：
   - 全新仓库 / 独立微服务 → 装 `GitHub Spec Kit v1.5.1`；
   - 现有业务老仓库 → 装 `OpenSpec v2.4.2`（加 `--scope project` 随 Git 同步）；
   - 重度多角色绿地架构 → 再考虑 `BMAD Method v7.3`；
   - 个人或团队全员愿意统一 IDE → 试用 `AWS Kiro` Free 档（50 credits/月）。
2. **写好 100 行内的 `AGENTS.md` / `constitution.md`**：只写构建/测试命令、不可修改的核心契约、禁用清单（如“禁止关闭类型检查”、“禁止绕过鉴权中间件”）。
3. **挑一个中等复杂度需求试水**：完整走一遍 **澄清（Clarify）→ EARS 写 5 条需求 + 2 条 Out of Scope → 人工审 Plan → 按 Task 执行 → 跑测试收敛**。
4. **复盘并沉淀规则**：如果 AI 在这个任务里踩了一个可复用的坑（例如数据库方言或缓存失效规则），把它浓缩成 **1 句话**回写到 `constitution.md` 或沉淀为一条团队 Skill，而不是把整个聊天记录贴进去。

> [!TIP]
> **进阶组合拳**：把 SDD 和 Git 工作树（或 Jujutsu 工作区）结合，让每个并发的 AI Coding Agent 领走一个独立的 `specs/00X/` 或 `openspec/changes/<name>/` 文件夹在各自工作区推进，既不会互改代码，也方便你用一份 PR 同时审阅“意图 + 实现 + 测试证据”。

---

## 参考与延伸阅读

- [GitHub Spec Kit（github/spec-kit）](https://github.com/github/spec-kit) — MIT 开源，2026-12 最新 `v1.5.x`
- [OpenSpec（Fission-AI/OpenSpec）](https://github.com/Fission-AI/OpenSpec) — MIT 开源，2026-12 最新 `v2.4.2`（Skills 迁移文档见 [openspec.dev](https://openspec.dev/)）
- [BMAD Method（bmad-code-org/BMAD-METHOD）](https://github.com/bmad-code-org/BMAD-METHOD) — MIT 开源，2026-12 最新 `v7.3.x`（v6 冻结于 `v6.12.4`）
- [AWS Kiro 官方文档与定价](https://kiro.dev/) — 统一 IDE 与 CLI 规范驱动平台
- [Understanding Spec-Driven-Development: Kiro, spec-kit, and Tessl（Martin Fowler / Birgitta Böckeler）](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html) — SDD 三层成熟度与批判性视角
