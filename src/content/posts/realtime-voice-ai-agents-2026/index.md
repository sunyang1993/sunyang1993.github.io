---
title: 2026 实时语音 AI Agent 架构实战：LiveKit Agents、Pipecat、Smart Turn v3 与中文开源 STT/TTS 全链路选型
published: 2026-12-27T12:00:55+08:00
description: "告别“说完等三秒、停顿就抢话、打断还自言自语”：基于 2026 年 12 月最新开源生态（livekit-agents 1.9.7、pipecat-ai 1.x、Silero VAD v6.3、Smart Turn v3、Qwen3-ASR / Qwen3-TTS、Fun-CosyVoice3-0.5B、Kokoro-82M v1.1-zh 与 Parakeet TDT v3），用 4 张中文图解拆透 500–800ms 流式延迟预算、编排框架双雄对比、双工打断（Barge-in）状态机与生产上线五条红线。"
image: "./cover.webp"
tags: ["语音Agent", "LiveKit", "Pipecat", "Qwen3-TTS", "系统架构"]
category: 系统架构
draft: false
---

给文字聊天框接上一套 STT 和 TTS，并不等于做出了**能用的实时语音 AI Agent**。真正在生产环境上线电话客服、车载助手或语音结对工具时，工程师往往会在第一周就撞上四个经典噩梦：

- **延迟像打越洋卫星电话**：串行链路把“等静音 + 等转写 + 等 LLM 吐完 + 等整段合成”叠在一起，端到端轻松突破 2.5 秒，用户以为掉线了；
- **轮次判断（Turn Detection）永远慢半拍或爱抢话**：用户思考时停顿 600ms，纯能量 VAD 就急着插嘴；等真说完时，系统又傻等 1.5 秒；
- **双工打断（Barge-in）烂尾**：用户开口打断后，客户端还在播旧缓冲，或者服务端没把“真正播出去的半句话”回写上下文，下一轮模型彻底精神分裂；
- **中文与商用许可证暗坑**：盲目照搬英文社区推荐的 STT 模型才发现不支持中文，或者忽略权重许可证导致无法商用交付。

到了 **2026 年底**，开源语音栈终于跨过了“玩具 Demo”阶段。本文将基于截至 **2026 年 12 月**核验的稳定开源版本，用 **4 张中文图解**、可直接落地的 Python 最小模板与避坑清单，带你完整搭通一套**端到端延迟压在 500–800ms 以内**的实时语音 AI Agent 架构。

---

## 一、全链路流式架构与 500–800ms 延迟预算

自然人类对话的轮换间隔平均只有约 **200ms**；一旦语音助手的“张嘴到听见（Mouth-to-Ear）”延迟超过 **1 秒**，对话就会出现明显的卡顿感。想要压进 **500–800ms** 目标区间，第一条铁律是：**彻底抛弃 HTTP 请求-响应串行思维，改用全双工流式并发图。**

![2026 实时语音 AI Agent 全链路流式架构与 500–800ms 延迟预算拆解](./01-voice-agent-pipeline-latency.webp)

下面这张预算表，列出了生产环境 P50 / P95 目标下的各阶段开销拆解（核心技巧在于让 STT 识别与用户说话**重叠执行**，让 TTS 合成与 LLM 生成**逐句流水线并行**）：

| 流水线阶段 | 目标延迟预算 | 关键实现与提速杠杆 |
| --- | --- | --- |
| **网络与媒体传输** | **30–50 ms** | WebRTC（UDP/Opus）或长连接 WSS，严禁走短连接 HTTP；边缘节点就近部署 |
| **VAD + 语义判停** | **100–200 ms** | **Silero VAD v6.3** 切分人声，叠加 **Smart Turn v3** 或上下文判停模型，避免死等长静音 |
| **流式 STT（识别）** | **50–100 ms**（重叠） | 在用户说话期间持续推理增量音频块；停顿确认时直接吐出最终文本 |
| **LLM 首字延迟（TTFT）** | **150–300 ms** | 轻快小模型 / 推理引擎前缀缓存（Prefix Caching）+ 严格约束语音口语化长度 |
| **流式 TTS 首包（TTFB）** | **100–200 ms** | 首包极低的流式合成模型（如 Qwen3-TTS ~97ms、CosyVoice 3 ~150ms），按短句/标点即时送入 |
| **合计端到端延迟** | **500–800 ms** | 相比传统串行链路（2400ms+）提速 **3–4 倍** |

> [!TIP]
> 如果你打算私有化部署中间层的 LLM 来进一步压低 TTFT，建议搭配阅读 [2026 本地与私有大模型推理引擎选型实战](/posts/llm-inference-engines-2026/)（重点关注 vLLM / SGLang 前缀缓存与 KV Cache 量化）。而在上线后追踪每一轮语音对话的 VAD / STT / LLM / TTS 分段耗时时，可复用 [2026 AI Agent 可观测性与评估闭环实战](/posts/ai-observability-otel-langfuse-2026/) 中的 OpenTelemetry 链路方案。

此外，在架构层面别忘了区分两条路线：

1. **级联流式管线（Cascaded: VAD + STT → LLM → TTS）**：模块解耦、可控性强、工具调用与审计清晰、可自由混搭中文开源模型，是当前**绝大多数生产业务（客服、政务、垂直工具）的首选**；
2. **原生端到端语音大模型（Speech-to-Speech Realtime）**：省去中间文本往返，情绪与副语言（笑声、叹气、语调）极强，但成本更高、提示词约束和合规审计相对更难。例如 `livekit-agents v1.9.5` 起已新增 Meta Muse Realtime Voice 等原生语音模型接入，支持按场景混合选型。

---

## 二、编排框架双雄：LiveKit Agents v1.9 vs Pipecat 1.x

决定好架构后，开发者最常纠结的问题是：**该选 LiveKit Agents 还是 Pipecat？** 两者都是 2026 年最成熟的开源实时语音编排框架，但设计哲学完全不同。

![LiveKit Agents v1.9 与 Pipecat 1.x 核心架构对比与组合打法](./02-livekit-vs-pipecat-arch.webp)

用一张表把核心选型维度一次拉齐：

| 对比维度 | LiveKit Agents（`livekit-agents 1.9.7`） | Pipecat（`pipecat-ai 1.x`） |
| --- | --- | --- |
| **核心抽象** | 房间 / 参与者 / `AgentSession`（可编程参与者） | 可组合的 Frame 处理器流水线（Pipeline） |
| **传输层绑定** | 原生绑定 LiveKit WebRTC SFU 与内置 SIP 电话中继 | 传输无关：Daily、WebSockets、Twilio 或 **LiveKit** |
| **开发语言** | Python 与 Node.js 双栈支持 | 纯 Python 为主（兼容 Python 3.11–3.14） |
| **状态与流程编排** | 会话状态机、多 Agent 交接（Handoff）、热转人工 | 内置 **Pipecat Flows**（已随 1.0 并入 `pipecat.flows`） |
| **生态与客户端** | 配套 JS / React / iOS / Android 官方全端 SDK | 集成 150+ AI 服务适配器与社区 UI 组件 |
| **开源许可证** | **Apache 2.0** | **BSD-2-Clause** |
| **最适合场景** | 需要自建/托管 WebRTC + SIP 电话线、全端 SDK、省心开箱即用 | 需要像素级帧控制、深度定制音频链路、频繁切换云/本地模型厂商 |

> [!IMPORTANT]
> **LiveKit 与 Pipecat 并不是二选一的互斥关系！** 生产团队里非常流行的一种黄金组合是：**底层媒体传输与 SIP 电话网交给 LiveKit（WebRTC SFU），上层 AI 处理流水线使用 Pipecat + `LiveKitTransport` + `LocalSmartTurnAnalyzerV3`**。既拿到 LiveKit 工业级的抗丢包与弱网 NAT 穿透，又保留 Pipecat 极致的帧级可扩展性。

如果你正在设计多 Agent 协同、前端 UI 事件推送或工具调用边界，也可以对照 [2026 AI Agent 开放协议栈全景实战](/posts/agent-protocol-stack-mcp-a2a-agui-acp-2026/)，理清实时音频通道之外的 MCP 工具接入与状态事件协议分工。

---

## 三、快速上手：三套可直接落地的最小 Python 模板

### 3.1 方案 A：LiveKit Agents v1.9.x 最小会话与原生轮次检测

自 `livekit-agents` 1.8.12+ 起，端到端轮次检测已直接收敛到内置的 `inference.TurnDetector()` 与 `TurnHandlingOptions`，无需再单独挂载旧版文本判停插件。注意将 `.env.local` 中的占位符替换为你自己的自托管或云端凭证：

```bash
# 建议使用 uv 管理 Python 依赖（兼容 Python 3.11+）
uv add "livekit-agents>=1.9.7" "livekit-plugins-silero" python-dotenv
```

```python
from dotenv import load_dotenv
from livekit.agents import (
    Agent,
    AgentServer,
    AgentSession,
    TurnHandlingOptions,
    inference,
)

load_dotenv(".env.local")


class VoiceAssistant(Agent):
    async def on_enter(self):
        # 会话启动后初始化上下文或播报简短欢迎语
        print("VoiceAssistant entered room and ready to listen.")


async def entrypoint(ctx):
    session = AgentSession(
        turn_handling=TurnHandlingOptions(
            # 启用内置音频语义感知轮次检测，降低因短暂停顿造成的误抢话
            turn_detection=inference.TurnDetector(),
            # 可按业务限制单轮最长时长或词数，防止背景噪声持续触发
            # user_turn_limit={"max_words": 100, "max_duration": 30.0},
        )
    )
    await session.start(ctx.room, assistant=VoiceAssistant())


if __name__ == "__main__":
    AgentServer.run(entrypoint=entrypoint)
```

> [!NOTE]
> 在升级到 `livekit-agents v1.9.x` 时，值得顺手留意两条 2026 年 12 月补丁日志里的实用变更：其一是 `v1.9.5` 加强了遥测日志中的 **PII 脱敏**；其二是 `v1.9.6` 修复了 **空 MCP allowlist 意外暴露未授权工具** 的边界问题。若你的语音 Agent 会调用 MCP 工具，务必锁定 **v1.9.7 或更高版本**。

### 3.2 方案 B：Pipecat 1.x + LiveKitTransport + Smart Turn v3

**Smart Turn v3** 是 Pipecat 生态开源的原生音频语义判停模型（`pipecat-ai/smart-turn-v3`）：基于 **Whisper Tiny 编码器骨干 + 轻量线性分类头（约 8M 参数）**，直接听原始波形的语调、呼吸与填充词（“嗯”“那个”）判断是否说完，支持 **23 种语言**，INT8 量化版在 **CPU 上推理延迟可压在 65–100ms 以内**。

```bash
uv add "pipecat-ai[livekit,openai,deepgram,cartesia,silero]" loguru python-dotenv
```

准备占位环境变量（严禁把真实 Key 提交到 Git 仓库）：

```ini
LIVEKIT_URL=wss://your-livekit-server.livekit.cloud
LIVEKIT_API_KEY=YOUR_LIVEKIT_API_KEY
LIVEKIT_API_SECRET=YOUR_LIVEKIT_API_SECRET
DEEPGRAM_API_KEY=YOUR_STT_API_KEY
OPENAI_API_KEY=YOUR_LLM_API_KEY
CARTESIA_API_KEY=YOUR_TTS_API_KEY
```

```python
import asyncio
import os
import sys
from dotenv import load_dotenv
from loguru import logger

from pipecat.audio.turn.local_smart_turn import LocalSmartTurnAnalyzerV3
from pipecat.audio.vad.silero import SileroVADAnalyzer
from pipecat.pipeline.aggregators.llm_response import (
    LLMContextAggregatorPair,
    LLMUserAggregatorParams,
)
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.runner import PipelineRunner
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.runner.livekit import configure
from pipecat.services.cartesia.tts import CartesiaTTSService
from pipecat.services.deepgram.stt import DeepgramSTTService
from pipecat.services.openai.llm import OpenAILLMService
from pipecat.transports.livekit.transport import LiveKitParams, LiveKitTransport
from pipecat.turns.user_turn_strategies import (
    TurnAnalyzerUserTurnStopStrategy,
    UserTurnStrategies,
)

load_dotenv(override=True)
logger.remove(0)
logger.add(sys.stderr, level="INFO")


async def main():
    url, token, room_name = await configure()

    transport = LiveKitTransport(
        url=url,
        token=token,
        room_name=room_name,
        params=LiveKitParams(
            audio_in_enabled=True,
            audio_out_enabled=True,
            vad_analyzer=SileroVADAnalyzer(),
        ),
    )

    # 中文私有化场景可把下方 STT/TTS 替换为自建 Qwen3-ASR / CosyVoice3 / Kokoro 适配层
    stt = DeepgramSTTService(api_key=os.environ["DEEPGRAM_API_KEY"])
    llm = OpenAILLMService(
        api_key=os.environ["OPENAI_API_KEY"],
        model="gpt-4o",
        settings=OpenAILLMService.Settings(
            system_instruction=(
                "你是一名实时语音助手。回答必须简短、自然、口语化，"
                "严禁输出 Markdown 符号、表格、项目符号或 Emoji。"
            ),
        ),
    )
    tts = CartesiaTTSService(
        api_key=os.environ["CARTESIA_API_KEY"],
        settings=CartesiaTTSService.Settings(
            voice="YOUR_VOICE_ID",
        ),
    )

    context = LLMContext()
    user_agg, assistant_agg = LLMContextAggregatorPair(
        context,
        user_params=LLMUserAggregatorParams(
            vad_analyzer=SileroVADAnalyzer(),
            user_turn_strategies=UserTurnStrategies(
                stop=[
                    TurnAnalyzerUserTurnStopStrategy(
                        turn_analyzer=LocalSmartTurnAnalyzerV3()
                    )
                ]
            ),
        ),
    )

    pipeline = Pipeline([
        transport.input(),
        stt,
        user_agg,
        llm,
        tts,
        transport.output(),
        assistant_agg,
    ])

    runner = PipelineRunner()

    @transport.event_handler("on_client_disconnected")
    async def on_client_disconnected(_transport, _client):
        await runner.cancel()

    await runner.run(pipeline)


if __name__ == "__main__":
    asyncio.run(main())
```

### 3.3 方案 C：Silero VAD v6.3 独立切段（离线/批处理预处理通用）

**Silero VAD v6.3** 对短停顿检测做了显著增强（官方基准：96–128ms 短停顿检出率从旧版 38% 提升到 **62%**），并简化了 ONNX 计算图节点，可直接被 OpenVINO、ONNX Runtime 等引擎零改造加载。离线音频预处理或自研网关可直接调用：

```python
from silero_vad import get_speech_timestamps, load_silero_vad, read_audio

model = load_silero_vad()
sampling_rate = 16000
wav = read_audio("sample_16k.wav", sampling_rate=sampling_rate)

segments = get_speech_timestamps(
    wav,
    model,
    sampling_rate=sampling_rate,
    return_seconds=True,
)
for seg in segments:
    print(f"speech: {seg['start']:.2f}s -> {seg['end']:.2f}s")
```

> [!WARNING]
> **别把上面 Pipecat 示例里的 `system_instruction` 规则当小事！** 很多开发者直接把文字聊天 Prompt 搬到语音端，结果 LLM 吐出 `**1. 首先**`、URL 链接或代码块，TTS 要么尴尬地念出“星号星号”，要么拖垮首包延迟。语音助手的 System Prompt 必须显式禁止 Markdown、表格、Emoji，并将数字、金额、日期引导为自然朗读格式（例如把“¥145”写成“一百四十五元”）。

---

## 四、2026 开源 STT / TTS / 轮次检测选型矩阵（重点核对中文与许可）

对于中文开发者和企业私有化团队而言，选型最容易踩的两大雷区是：**语言覆盖盲区**与**模型权重商用协议**。下图汇总了 2026 年底最值得纳入候选池的开源语音组件：

![2026 开源 STT、TTS 与轮次检测选型矩阵（中文支持与商用许可）](./03-open-source-stt-tts-matrix.webp)

### 4.1 语音识别（STT / ASR）横向对比

| 模型 / 工具 | 规模与特点 | 中文与方言 | 延迟 / 吞吐表现 | 许可证 |
| --- | --- | --- | --- | --- |
| **Qwen3-ASR**（0.6B / 1.7B） | 阿里开源多任务语音底座，含语种检测与时间戳，支持 vLLM 并发与流式 | **极强**：覆盖 30 种核心语言 + **22 种中文方言**（共 52 项） | 0.6B 平均 TTFT **~92 ms**；Apple Silicon 量化可达 30–36 倍实时 | **Apache 2.0** |
| **SenseVoiceSmall**（FunASR） | 兼顾 ASR、笑声/掌声声学事件与情绪识别 | **强**：普通话、粤语、英、日、韩 | 非自回归极速推理，适合高并发低延迟网关 | **FunASR 模型开源协议 v1.1**（商用需保留归属） |
| **Whisper large-v3-turbo / faster-whisper** | CTranslate2 量化生态极成熟，长音频稳定性高 | **良好**（弱于专门强化方言的国产模型） | 需搭配 Silero VAD 防静音幻觉 | **MIT** |
| **Parakeet TDT 0.6B v3**（NVIDIA） | 极致速度与低错误率，INT8 仅占约 634 MB | **不支持中文！** 仅覆盖英语等 25 种欧洲语言 | 短指令极快（<600ms 完成） | **CC BY 4.0** |

> [!WARNING]
> **高亮避坑：`parakeet-tdt-0.6b-v3` 不支持中文！** 英文技术社区常把 Parakeet TDT 奉为本地 STT 之王，但它严格聚焦于 25 种欧洲语言。如果你的业务面向普通话、粤语或中英混杂（Code-switching）场景，请直接优先评估 **Qwen3-ASR-0.6B / 1.7B** 或 **SenseVoiceSmall**。

### 4.2 语音合成（TTS）横向对比

| 模型 / 工具 | 参数规模与架构 | 中文与音色能力 | 延迟 / RTF 指标 | 许可证 |
| --- | --- | --- | --- | --- |
| **Qwen3-TTS**（0.6B / 1.7B） | 双轨混合流式 + 12Hz 多码本分词器 | 支持 10 大主流语种（含中文）、**3 秒零样本克隆**与自然语言音色设计 | 端到端首包可低至 **~97 ms**（流式）；本地 4/8-bit RTF 约 0.59–0.85 | **Apache 2.0** |
| **Fun-CosyVoice3-0.5B** | 阿里 FunAudioLLM，`2512` 版内置文本归一化与拼音/音素修音 | **9 种语言 + 18+ 中文方言/口音**，支持双向流式（边输文本边出音频） | 首包延迟低至 **~150 ms**，情感与韵律表现突出 | **Apache 2.0** |
| **Kokoro-82M**（`v1.1-zh`） | 超轻量 **82M** 参数，ONNX/CoreML/C++ 易部署 | `v1.1-zh` 搭配 `misaki[zh]` 提供数十种内置中文音色（弱于大模型克隆） | CPU 上 **RTF ~0.17**（远快于实时），内存仅 170–500MB，边缘首选 | **Apache 2.0** |

**一句话选型决策树**：
- **纯 CPU / 笔记本 / 边缘盒子零显卡**：`Silero VAD v6.3` + `Smart Turn v3（ONNX INT8）` + `SenseVoiceSmall` + `Kokoro-82M v1.1-zh`；
- **单张消费级/企业 GPU，追求拟真中文对话与方言**：`Silero VAD v6.3` + `Smart Turn v3` + `Qwen3-ASR-0.6B` + `Fun-CosyVoice3-0.5B` 或 `Qwen3-TTS`；
- **纯欧洲语言出海语音客服**：可直接上 `Parakeet TDT 0.6B v3` + `Kokoro-82M v1.0`，性价比拉满。

### 4.3 自托管 vs 商业云 API 成本直观参考

为了方便团队做立项估算，下面按**单路持续通话 100 小时/月**的典型中小规模场景给出量级参考（具体单价随区域与用量阶梯波动，上线前务必核对各家最新价目表）：

| 方案路线 | 典型组件组合 | 约合月度成本量级 | 核心权衡 |
| --- | --- | --- | --- |
| **全云 API 托管** | Deepgram/云 ASR + 轻快商业 LLM + Cartesia/ElevenLabs | 约 **300–1200 美元**（或等值人民币按分钟计费） | 零运维，当天上线；但数据出境与高并发成本线性上涨 |
| **混合架构（最推荐起步）** | 托管 WebRTC（如 LiveKit）+ 自建中文 STT/TTS GPU 实例 + 商业/私有 LLM | 约 **150–500 美元**（按实例与 Token 混合核算） | 音色和识别率可控，省下最贵的 TTS 按字符账单 |
| **全私有化内网部署** | 自建 LiveKit SFU + 单卡 24GB 推理节点 + Qwen3 语音全家桶 | 约 **80–300 美元**硬件折旧/租用（并发受显存限制） | 音频不出域，满足金融/医疗/政企合规，但需自维护 TURN 与监控 |

---

## 五、双工打断（Barge-in）状态机与生产上线五条红线

Demo 能跑通“你一句我一句”不难；真正把实时语音 Agent 做得像真人一样丝滑、不出事故，全看**双工打断（Barge-in）状态机**和**生产五条红线**。

![双工打断（Barge-in）时序状态机与生产上线五条红线](./04-barge-in-state-machine.webp)

### 5.1 Barge-in 四步状态对账（别丢了“只说了一半的话”）

当助手正在说话、用户突然插嘴（比如“停一下，我说的不是那个订单！”），服务端与客户端必须按以下 4 步原子联动：

1. **客户端本地 VAD + 回声消除（AEC）触发**：确认是真实人声而非扬声器漏回麦克风的回声；
2. **立即静音并清空播放缓冲**：客户端毫秒级丢弃未播放的音频队列，同时经由 WebRTC DataChannel 或 WSS 上行发送 `barge_in` / `clear_queue` 控制帧；
3. **服务端中止下游流并做状态对账**：立即取消正在进行的 TTS 合成和 LLM Token 流；**最关键的一步**是记录真正已播送给用户的 `text_spoken` 与被丢弃的 `text_remaining`，只把 `text_spoken` 写入对话历史！否则下一轮模型会误以为自己已经把后半段话完整交代过了；
4. **重置为监听态**：把刚捕获的用户新语音无缝送回 VAD + STT 流，整个切换过程必须在 **100ms 级别**完成。

### 5.2 生产上线五条硬红线

1. **强制开启 AEC（回声消除）与 NS（降噪）防自激**：免提/外放场景下没有硬件或 WebRTC AEC，AI 自己的声音会反灌进麦克风，把自己无限打断到死循环；
2. **音视频与转写日志 PII 脱敏**：语音对话天然包含手机号、姓名、身份证号与声纹特征。默认**关闭全量原始录音落盘**，转写日志接入脱敏中间件（或启用框架内置 PII 屏蔽开关），明确告知用户正在与 AI 通话及录音留存策略；
3. **严格房间鉴权、SIP 白名单与防盗刷配额**：LiveKit Room Token 必须由服务端短时签发并限制最小权限（仅允许发布/订阅指定轨道），SIP 外呼网关严格配置目标号段白名单、单会话最大时长（如 15 分钟）与并发上限，避免被刷爆语音账单；
4. **打断防误触退避（Min Interrupt Words / Duration）**：不要一检测到 50ms 的咳嗽或“嗯”就立刻掐断助手；结合最小持续时间阈值与“假打断恢复（False-Interruption Recovery）”，允许短噪音后平滑续播；
5. **慢工具调用异步化，绝不阻塞音频心跳**：查库、调用外部接口耗时一旦超过 500ms，不要让用户对着死寂等 5 秒。在业务工具外包一层异步占位反馈（如先播报“好的，我帮您查一下”并支持期间被取消），避免超时触发重连。

---

## 六、上线前自查清单

在把你的语音 AI Agent 推向真实用户前，按下面 6 项逐一勾选验证：

- [ ] **P50 / P95 延迟实测**：采集从用户尾音结束到客户端播放首帧音频的真实 Mouth-to-Ear 耗时，P50 ≤ 700ms、P95 ≤ 1.2s。
- [ ] **弱网与外放实测**：在 4G 抖动和笔记本/手机外放场景各测试 10 轮打断，确认零自激回声、零音频爆音。
- [ ] **中文专有名词与数字朗读测试**：覆盖金额、电话号码、版本号、日期和中英混杂术语，确认 TTS 无“读出星号/Markdown 语法”。
- [ ] **打断上下文对账验证**：在助手说到一半时强行打断追问“刚才你说到哪了？”，确认 LLM 历史只保留了已播报文本。
- [ ] **许可证与依赖锁定**：确认 STT/TTS 模型权重及编排库（如 `livekit-agents >= 1.9.7`）符合项目商用条款，并锁定版本号。
- [ ] **熔断与转人工兜底**：当连续 2 轮 STT 置信度过低、TTS 故障或用户连说“转人工”时，平滑触发 SIP 热转接或文本降级。

---

## 总结

2026 年做实时语音 AI Agent，拼的早已不是“接了哪家神秘闭源接口”，而是**全链路流式并发工程、中文开源语音底座的精准组合，以及双工打断与安全边界的细节打磨**：

- 追求**开箱即用 + 原生 WebRTC/SIP + 全端 SDK**：直接上 **LiveKit Agents v1.9.7**；
- 追求**帧级深度定制 + 多厂商秒切**：首选 **Pipecat 1.x**，生产传输层直接复用 **`LiveKitTransport`**；
- 中文场景认准 **Silero VAD v6.3 + Smart Turn v3 + Qwen3-ASR / SenseVoiceSmall + Qwen3-TTS / Fun-CosyVoice3 / Kokoro-82M v1.1-zh**，切记绕开不支持中文的 Parakeet TDT v3。

如果你打算把语音 Agent 落到实际项目里，不妨从本地跑通 `Silero VAD v6.3 + Smart Turn v3` 的最小闭环开始，再一步步接上流式 TTS 和监控埋点——把端到端延迟真正压进 **800ms** 的那一刻，人机语音交互的质变感会非常震撼。
