---
title: "2026 AI Agent 自动化评测与基准测试实战：OpenAI 收购 Promptfoo 之后，Inspect AI、DeepEval v4、Ragas v0.4 与 Harbor 深度选型"
published: 2026-12-30T17:06:10+08:00
description: "2026 年 3 月 OpenAI 宣布收购 Promptfoo（核心 CLI 仍保留 MIT 开源），与此同时 AI Agent 评测已分化出组件质量、应用 CI/CD 断言、安全审计与沙箱基准四层分工。本文基于 2026 年 12 月最新稳定生态（Ragas v0.4.4、DeepEval v4.3.7、Inspect AI v0.3.298、Harbor v0.32+ 与 Promptfoo v0.128.0），用 4 张中文图解拆透 pass@k 与 pass^k 的数学陷阱、三层评分漏斗、可直接运行的 Python/CLI/Harbor 模板，以及修复 CVE-2026-6587 后的五条生产安全红线。"
image: "./cover.webp"
tags: ["Agent评测", "Inspect AI", "DeepEval", "Ragas", "Harbor"]
category: AI 工具
draft: false
---

开发 AI Agent 最容易出现的错觉，就是在本地手点三次对话、觉得“回答还挺聪明”，就信心满满地合入主干。结果上线第一周，换了一次模型小版本、改了两行系统提示词，检索召回漏掉关键条款、工具调用多传了一个错误字段，或者编程代理在容器里改坏了相邻模块——**没有任何一条自动化测试在合并前拉响警报**。

到了 **2026 年底**，AI 评测生态还多了一层必须重新评估的背景：**2026 年 3 月 9 日，OpenAI 宣布收购 Promptfoo** 并将其能力并入企业平台 OpenAI Frontier。虽然双方明确承诺核心 CLI 与库继续维持 **MIT 开源**与多厂商中立（当前已迭代至 **v0.128.0**），但越来越多的团队已经不再把鸡蛋放在单一框架里，而是按真实工程边界拆出**组件评测、应用级断言、安全能力审计与容器沙箱执行器**四层工具栈。

在展开之前，先把本文和站内几篇相关文章的边界划清：

- 如果你要搭建 **OpenTelemetry GenAI + Langfuse v4 生产链路观测**，或直接复制 **Promptfoo 内置 `4318` 端口的 OTLP 轨迹断言与 GitHub Actions PR 门禁模板**，请先看 [2026 AI Agent 可观测性与评估闭环实战：OpenTelemetry GenAI + Langfuse v4 + Promptfoo](/posts/ai-observability-otel-langfuse-2026/)；
- 如果你关注的是 **提示词注入防御、护栏模型选型以及 garak / PyRIT 自动化红队攻击**，见 [2026 AI Agent 安全护栏与提示词注入纵深防御实战](/posts/ai-agent-security-guardrails-2026/)；
- 如果你想深入对比 **评测与执行代理底层的 Seatbelt / Docker / Firecracker 沙箱隔离原理**，见 [2026 AI 编程代理沙箱隔离实战：从 Seatbelt / Bubblewrap、Docker Sandboxes 到 Firecracker / E2B](/posts/ai-agent-sandbox-guide-2026/)。

本文专注 **AI Agent 与 RAG 自动化评测框架及沙箱基准测试本身**，帮你建立一套真正能拦住回归、控住 API 账单、又不怕环境越权的评测流水线。

> [!TIP]
> **给赶时间同学的一句话选型建议**：
> - **只测 RAG 检索与生成忠实度**：选 **Ragas v0.4.4**（Apache 2.0，务必锁定 `>= 0.4.4` 以规避 **CVE-2026-6587**）；
> - **Python 后端 / Agent 工程单测与 CI 阻断**：选 **DeepEval v4.3.7**（Apache 2.0，`pytest` 体验 + 工具调用/参数双断言）；
> - **JS/TS 或跨语言 Prompt 门禁 + PR 评论回写**：继续用 **Promptfoo v0.128.0**（MIT，注意核对 Node.js `^22.22.2` / `^24.15.0` / `>= 26` 运行时要求）；
> - **前沿模型能力审计与每样本独立容器安全评测**：选 **Inspect AI v0.3.298**（MIT，UK AISI 维护）；
> - **给 Claude Code / Codex CLI / OpenHands 等编程代理跑真实终端任务**：选 **Harbor v0.32+**（Apache 2.0，Terminal-Bench 官方沙箱底座）。

---

## 一、先划清四层分工：2026 评测生态与 Promptfoo 收购后格局

过去两年大家总想找一个“大而全”的评测框架同时测 RAG 幻觉、多轮客服、工具调用和代码仓库修复，结果往往是用单元测试框架硬模拟 Linux 容器，或者拿重型基准工具去跑每天上百次的 PR 冒烟。

![2026 AI Agent 评测工具栈四层分工全景](./01-eval-stack-landscape-2026.webp)

截至 2026 年 12 月，五款主流开源工具已经形成了非常清晰的四层互补结构：

| 框架 | 最新版本（2026-12） | 开源许可 | 核心定位 | 典型运行形态 | 关键变化与注意事项 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Ragas** | `v0.4.4` | Apache 2.0 | L1：RAG 组件与检索质量评测 | Python 异步脚本 / 实验 | 转向 `metrics.collections` + `llm_factory` + `@experiment`；`<= 0.4.3` 存在 **CVE-2026-6587** |
| **DeepEval** | `v4.3.7` | Apache 2.0 | L2：Python 应用与 Agent 单元测试 | `pytest` / `deepeval test run` | v4 引入链路级 `@observe` 与编程代理评测工作流；社区指标迁移至 `deepeval.metrics.community` |
| **Promptfoo** | `v0.128.0` | MIT | L2：跨语言 Prompt 矩阵、红队与 PR 门禁 | `npx promptfoo` / GitHub Action | 2026-03 OpenAI 宣布收购并并入 Frontier，仍承诺开源中立；默认 OpenAI 集成切至 Responses API |
| **Inspect AI** | `v0.3.298` | MIT | L3：能力与安全审计评测框架 | `inspect eval` + `inspect view` | UK AISI 主导，原生每样本容器隔离，经 `inspect_evals` / `inspect_harbor` 复跑公开基准 |
| **Harbor** | `v0.32+`（Pre-1.0） | Apache 2.0 | L4：沙箱化终端代理执行与基准引擎 | `harbor run`（Docker / 云并发） | Terminal-Bench 官方底座，统一 `task.toml` 与 `tests/test.sh` 契约，支持 Daytona / Modal |

> [!IMPORTANT]
> **关于 OpenAI 收购 Promptfoo 的务实判断**：如果你的团队已经用 `promptfooconfig.yaml` + 内置 `4318` OTLP 断言跑顺了 PR 门禁，**不需要立刻推翻迁移**——MIT 协议与多模型支持承诺目前依然有效。但从架构解耦角度，建议把**核心测试数据集（JSONL / YAML / CSV）与业务判定函数**保留在自己的仓库里，避免绑定单一厂商的托管云控制面。

---

## 二、先纠正指标错觉：`pass@k` 与 `pass^k` 差了 76 个百分点

在动手写任何评测脚本前，先理解 Anthropic 在 2026 年 1 月发布的工程指南《Demystifying Evals for AI Agents》中反复强调的一个统计陷阱：**Agent 是非确定性系统，只跑一次根本说明不了问题，而选错聚合指标会把灾难包装成“99% 稳过”。**

![Agent 非确定性陷阱：pass@k 与 pass^k 的真实落差](./02-pass-at-k-vs-pass-pow-k-2026.webp)

假设各次独立采样互不影响，单个任务的单次成功率为 `p`，连续独立运行 `k` 次：

- **`pass@k = 1 - (1 - p)^k`**（至少成功一次）：衡量**能力上限**。适合允许用户点击重试、或者由人类开发者筛选补丁的代码生成场景。
- **`pass^k = p^k`**（每一次都成功）：衡量**生产一致性**。适合无人值守的后台自动化代理、面向最终用户的客服或财务执行工作流。

来看一组直接算出来的冷酷数字（`p = 0.75` 已经能让很多人觉得演示效果“不错”了）：

| 单次成功率 `p` | `pass@3`（3 次中 1 次） | `pass^3`（连过 3 次） | `pass@5`（5 次中 1 次） | `pass^5`（连过 5 次） |
| :--- | :--- | :--- | :--- | :--- |
| `0.75` | `98.4%` | `42.2%` | `99.9%` | **`23.7%`** |
| `0.90` | `99.9%` | `72.9%` | `~100%` | **`59.0%`** |
| `0.95` | `~100%` | `85.7%` | `~100%` | **`77.4%`** |
| `0.99` | `~100%` | `97.0%` | `~100%` | **`95.1%`** |

当 `p = 0.75` 且 `k = 5` 时，`pass@5` 高达 **`99.9%`**，而 `pass^5` 只有 **`23.7%`**——**两者相差 76.2 个百分点**！这也是为什么很多团队“演示时次次惊艳，上线后天天收到客诉”。

落到工程实践，只需记住一条铁律：**新建或探索新模型能力时用能力集（追踪 `pass@k`），功能稳定后立刻转入回归门禁集（锁定 `pass^k`）。**

---

## 三、三层评分漏斗：别让昂贵的 LLM Judge 背锅

另一个高频踩坑点是“万物皆 LLM-as-a-Judge”：明明能用正则、`pytest` 或 SQL 查数据库终态一毫秒判死刑的问题，偏偏要再调一次大模型打分——既慢、又烧钱，还把评委模型自身的随机波动带进了 CI。

![Agent 评测三层评分漏斗与 Harbor 沙箱校验流](./03-grader-funnel-harbor-flow-2026.webp)

可靠的 Agent 评测流水线应该坚持两个原则：

1. **终态（Outcome）与过程轨迹（Transcript）分离评估**：绝不要只听 Agent 在最后一条消息里声称“我已经修好了配置文件”。评测器必须检查**真实世界状态**（磁盘文件差异、数据库行、HTTP 返回码、单元测试退出码）；只有排查死循环、冗余工具调用或耗时回退时，再额外检查 Span 轨迹。
2. **严格按三层评分漏斗从下往上拦截**：
   - **第 1 层 · 确定性代码评分器（主力）**：`pytest`、`tests/test.sh`、JSON Schema 校验、SQL 终态比对、工具名及参数精确断言。零 API 成本、零幻觉、毫秒级完成。
   - **第 2 层 · 模型语义评分器（兜底）**：仅对开放式文本质量、忠实度（`Faithfulness`）、语气一致性等无法写死断言的维度启用 `GEval` 等 LLM Judge，并强制做**异构模型分族**（降低自偏好）与 **A/B 成对换序**（消除位置偏置）。
   - **第 3 层 · 人工抽检校准（锚定）**：每月抽取 50~100 条真实样本做盲标，比对评委模型与人工偏好的一致率；所有线上翻车样本都要脱敏沉淀回核心回归集。

---

## 四、四套核心框架最小可运行实战模板

下面给出四套工具在 2026 年 12 月最新稳定 API 下的最小可运行示例，复制即可在本地验证（运行前请按需替换模型名与 API Key 环境变量）。

### 1. Ragas v0.4.4：RAG 忠实度组件评测

Ragas v0.4 系列从旧的全局 `evaluate()` 转向了更清晰的 **`metrics.collections` + `llm_factory` + `@experiment`** 工作流，指标返回包含分值与可选原因的结构化 `MetricResult`，不再依赖旧版 `LangchainLLMWrapper`。

> [!WARNING]
> **必须升级至 `ragas>=0.4.4`！** 此前 `<= 0.4.3` 版本在多模态模块 `src/ragas/metrics/collections/multi_modal_faithfulness/util.py` 的 `_try_process_local_file` 与 `_try_process_url` 中存在 **CVE-2026-6587**（SSRF 与任意本地文件读取漏洞），已在官方 PR `#3105` / `v0.4.4` 修复。切勿在公网或不可信检索上下文环境中运行旧版。

```bash
pip install "ragas>=0.4.4" openai
export OPENAI_API_KEY="your-api-key-here"
```

```python
import asyncio
import os
from openai import AsyncOpenAI
from ragas.llms import llm_factory
from ragas.metrics.collections import Faithfulness


async def main() -> None:
    client = AsyncOpenAI(api_key=os.environ["OPENAI_API_KEY"])
    evaluator_llm = llm_factory("gpt-4o-mini", client=client)

    scorer = Faithfulness(llm=evaluator_llm)

    result = await scorer.ascore(
        user_input="Ragas 修复 CVE-2026-6587 是在哪个版本？",
        response="该漏洞影响 0.4.3 及更早版本，已在 Ragas 0.4.4 中通过 PR #3105 修复。",
        retrieved_contexts=[
            "CVE-2026-6587 affects Ragas versions up to 0.4.3 in multi_modal_faithfulness/util.py "
            "and was patched via PR #3105 in the 0.4.4 release."
        ],
    )

    print(f"Faithfulness 分值: {result.value}")
    if getattr(result, "reason", None):
        print(f"判定依据: {result.reason}")


if __name__ == "__main__":
    asyncio.run(main())
```

### 2. DeepEval v4.3.7：Python Agent 轨迹追踪与工具断言

DeepEval v4 把重心转向了 Trace 级代理评测与 CI/CD 集成：用 `@observe(type="agent")` 包裹业务入口，结合 **`ToolCorrectnessMetric`**、**`ArgumentCorrectnessMetric`** 和 **`GEval`** 同时校验“选对了工具”“传对了参数”和“回答符合业务准则”。

```bash
pip install -U deepeval
export OPENAI_API_KEY="your-api-key-here"
```

```python
from deepeval import assert_test
from deepeval.metrics import (
    ArgumentCorrectnessMetric,
    GEval,
    ToolCorrectnessMetric,
)
from deepeval.test_case import LLMTestCase, SingleTurnParams, ToolCall
from deepeval.tracing import observe, update_current_span


@observe(type="agent")
def run_order_agent(user_input: str):
    tools_called = [
        ToolCall(
            name="query_order_status",
            input={"order_id": "ORD-20261230"},
        )
    ]
    output = "订单 ORD-20261230 当前状态为已发货，预计明日送达。"

    update_current_span(
        test_case=LLMTestCase(
            input=user_input,
            actual_output=output,
            tools_called=tools_called,
        )
    )
    return output, tools_called


def test_order_lookup_agent():
    query = "帮我查询订单 ORD-20261230 的最新状态"
    actual_output, tools_called = run_order_agent(query)

    test_case = LLMTestCase(
        input=query,
        actual_output=actual_output,
        expected_output="返回订单 ORD-20261230 的真实发货状态与预计送达时间。",
        tools_called=tools_called,
        expected_tools=[
            ToolCall(
                name="query_order_status",
                input={"order_id": "ORD-20261230"},
            )
        ],
    )

    tool_metric = ToolCorrectnessMetric(threshold=0.9, model="gpt-4o-mini")
    arg_metric = ArgumentCorrectnessMetric(threshold=0.8, model="gpt-4o-mini")
    tone_metric = GEval(
        name="简洁与准确性",
        # 注意：GEval 中 criteria 与 evaluation_steps 二选一，不能同时传入
        evaluation_steps=[
            "确认回答包含订单号 ORD-20261230 以及明确状态。",
            "确认回答未虚构未在工具返回中出现的赔付承诺或物流单号。",
        ],
        evaluation_params=[SingleTurnParams.INPUT, SingleTurnParams.ACTUAL_OUTPUT],
        threshold=0.8,
        model="gpt-4o-mini",
    )

    assert_test(test_case, [tool_metric, arg_metric, tone_metric])
```

使用 DeepEval CLI 运行测试并查看终端汇总：

```bash
deepeval test run test_agent_eval.py
```

### 3. Inspect AI v0.3.298：每样本独立 Docker 沙箱能力评测

由 UK AISI 主导的 Inspect AI 把每条评测拆解为 `Dataset` + `Solver` 链 + `Scorer` 三件套，最突出的优势是**样本级隔离沙箱**——每个任务样本都在独立容器内执行 `bash()` 工具，绝不会污染前一条样本的磁盘状态。

```bash
pip install -U inspect-ai
export OPENAI_API_KEY="your-api-key-here"
```

```python
from inspect_ai import Task, task
from inspect_ai.dataset import Sample
from inspect_ai.scorer import includes
from inspect_ai.solver import generate, use_tools
from inspect_ai.tool import bash


@task
def bash_sandbox_check():
    return Task(
        dataset=[
            Sample(
                input="在 /home/user 目录下创建 summary.txt，写入 OK，然后回显其内容。",
                target="OK",
            )
        ],
        solver=[use_tools([bash()]), generate()],
        scorer=includes(),
        sandbox="docker",
    )
```

同目录放置最小 `compose.yaml`（默认断网，防止评测期间误访外网）：

```yaml
services:
  default:
    image: python:3.12-slim
    command: tail -f /dev/null
    working_dir: /home/user
    environment:
      - HOME=/home/user
    network_mode: none
```

执行评测并打开本地可视化日志面板查看每轮推理、容器命令和评分细节：

```bash
inspect eval eval_sandbox_check.py --model openai/gpt-4o-mini
inspect view
```

如果需要直接复跑业界标准基准，可以按需叠加 `inspect_evals`（如 `swe_bench`）或桥接包 `inspect_harbor`（运行 `inspect_harbor/terminal_bench`）。

### 4. Harbor v0.32+：Terminal-Bench 标准沙箱任务打包与并发跑分

Harbor 由 Terminal-Bench 团队构建，把“给一个编程代理塞进真实 Linux 仓库完成任务”抽象成了高度标准化的五件套目录结构：

```text
fix-nginx-header/
├── instruction.md           # 给 Agent 的任务目标说明
├── task.toml                # 元数据、CPU/内存限制与超时配置
├── environment/
│   └── Dockerfile           # 锁定版本的容器镜像与初始故障现场
├── solution/
│   └── solve.sh             # 参考解（用于校验测试本身可通）
└── tests/
    └── test.sh              # Agent 结束后执行的终态验证脚本
```

`tests/test.sh` 的契约非常干净：独立核查容器终态，并向 `/logs/verifier/reward.txt` 写入 `0` 或 `1`（多维指标则写入 `reward.json`）：

```bash
#!/usr/bin/env bash
set -euo pipefail

mkdir -p /logs/verifier
if curl -fsS -I http://127.0.0.1:8080/health | grep -qi "X-Frame-Options: DENY"; then
  echo 1 > /logs/verifier/reward.txt
else
  echo 0 > /logs/verifier/reward.txt
fi
```

安装 Harbor 并在本地 Docker 并发跑通 Terminal-Bench 2.0（将 `<provider/model>` 替换为你实际启用的模型标识；如需大规模云端并发，可切换至 Daytona 或 Modal 沙箱后端）：

```bash
uv tool install harbor
# 或: pip install harbor

harbor run \
  --dataset terminal-bench@2.0 \
  --agent claude-code \
  --model "<provider/model>" \
  --n-concurrent 4
```

> [!TIP]
> 在给团队自建内部 Harbor 任务库时，**先跑一遍 `solution/solve.sh` 验证 `tests/test.sh` 能稳定打出 `1`，再把故障现场原样跑一遍确认稳定打出 `0`**。这一步看似笨拙，却能挡掉 80% 因为 Dockerfile 依赖漂移或测试断言写错导致的“假阴性基准”。

---

## 五、选型决策路径与生产 CI/CD 五条安全红线

如果你不想在四个工具之间反复纠结，可以直接按下面这张图对号入座——绝大多数团队**最多同时用其中两款**就已经够用，把省下来的精力投入到维护高质量、持续更新的失败样本集上，回报远比追逐新框架大得多。

![评测选型决策路径与生产 CI/CD 五条安全红线](./04-eval-decision-redlines-2026.webp)

上线前，务必逐条过一遍以下 **五条生产与 CI/CD 安全红线**：

1. **锁死安全版本，堵住已知漏洞**：`ragas` 必须固定 `>= 0.4.4`（修复 **CVE-2026-6587**）；继续使用 Promptfoo 的 CI Runner 须核对 Node.js 版本满足 `^22.22.2`、`^24.15.0` 或 `>= 26`；切忌在 `requirements.txt` 或 Workflow 里无上限漂移 `latest`。
2. **严禁在宿主机裸跑评测 Agent**：凡涉及代码执行、Shell 或文件系统工具的评测，一律跑在 Inspect AI `sandbox="docker"` 或 Harbor 隔离沙箱内，默认 `network_mode: none` 或严格白名单出口，绝不挂载 SSH 私钥、云账号凭证与真实业务库连接串。
3. **验证器与 Agent 执行生命周期严格隔离**：`tests/test.sh` 与参考答案（`solution/`）必须在 Agent 回合彻底结束并冻结容器后才挂载执行，防止模型“顺手”读取测试文件甚至直接覆写 `reward.txt` 作弊（Reward Hacking）。
4. **LLM-as-a-Judge 坚持异构、换序与人工锚定**：评委模型尽可能与被测模型跨家族，避免自偏好虚高；成对比较强制 A/B 位置互换抵消位置偏置；定期抽检 50~100 条人工金标核对一致率，别让评委模型悄悄漂移。
5. **探索集与回归门禁分层触发，守住 CI 成本底线**：PR 阶段通过 `paths` 过滤只跑轻量核心回归集（锁定 `pass^k`，带缓存与并发上限）；耗时的多轮全量 Benchmark 与能力探索（追踪 `pass@k`）统一挪到夜间定时任务，既防回归又避免账单失控。

---

## 六、30 分钟落地清单

不需要一次性建起“大而全”的评测平台，按下面四步今天就能跑通最小闭环：

1. **先抓 20 条真实痛点样本**：从线上报错日志或人工工单里挑出 20 条最容易翻车的输入，固化为版本化的 JSONL 回归集。
2. **先写确定性断言**：用 `pytest` / DeepEval `ToolCorrectnessMetric` 或 Harbor `tests/test.sh` 把至少 70% 的硬性约束（状态码、字段、工具参数、文件终态）锁死。
3. **只给语义维度接 1 个 Judge**：RAG 场景上 `Ragas >= 0.4.4` 的 `Faithfulness`；多轮回复上 DeepEval `GEval`，记录评委模型版本与阈值。
4. **接入夜间一致性采样**：对核心回归集每周或每晚跑 `k = 3` 或 `k = 5` 次，看板同时展示 `pass@k` 与 `pass^k`——当 `pass^k` 真正稳住时，你的 Agent 才算具备了无人值守上线的底气。
