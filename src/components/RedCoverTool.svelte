<script lang="ts">
import { onMount } from "svelte";

type PreviewTab = "open" | "bubble" | "detail";
type PendantStyle = "none" | "lantern" | "ingot" | "cloud";

interface CheckItem {
	label: string;
	status: "pass" | "warn" | "fail" | "idle";
	detail: string;
}

interface PromptPreset {
	id: string;
	title: string;
	tag: string;
	tools: string;
	previewGradient: string;
	prompt: string;
}

const TARGET_W = 957;
const TARGET_H = 1278;
const MAX_KB = 500;

const promptPresets: PromptPreset[] = [
	{
		id: "lacquer",
		title: "国潮非遗朱红烫金漆器",
		tag: "过审率最高",
		tools: "即梦 / Midjourney / Nano Banana",
		previewGradient: "from-[#8f1116] via-[#c81d25] to-[#4a0709]",
		prompt:
			"Chinese New Year red packet cover illustration, traditional vermilion lacquerware texture with delicate embossed gold foil auspicious clouds and crane silhouette in the center, clean negative space at top 25% and bottom 28% for UI overlay, no text, no watermark, no circular button, luxury minimalist composition, vertical 3:4 aspect ratio, ultra detailed --ar 3:4",
	},
	{
		id: "pixar-cat",
		title: "3D 盲盒绒毛招财福猫",
		tag: "爆款易传播",
		tools: "Midjourney v6 / 可灵 / Flux",
		previewGradient: "from-[#b91c1c] via-[#ea580c] to-[#7c2d12]",
		prompt:
			"Cute 3D Pixar blind-box style fluffy fortune cat holding a tiny golden persimmon, centered composition, warm festive crimson silk backdrop with soft bokeh golden lanterns, generous clean space at top and bottom margins, zero text, no letters, no watermark, studio rim lighting, C4D Octane render --ar 3:4",
	},
	{
		id: "cyber-fortune",
		title: "赛博霓虹程序员无 Bug 符",
		tag: "技术圈最爱",
		tools: "Midjourney / DALL·E / Nano Banana",
		previewGradient: "from-[#0f172a] via-[#4c1d95] to-[#991b1b]",
		prompt:
			"Futuristic neo-Chinese cyberpunk red envelope cover, glowing holographic gold circuit patterns forming traditional cloud motifs on deep obsidian and crimson glass, clean centered focal emblem, uncluttered top and bottom safe zones, no text, no watermark, sleek neon rim light --ar 3:4",
	},
	{
		id: "song-ink",
		title: "宋代极简山水鎏金留白",
		tag: "高级质感",
		tools: "即梦 / Midjourney",
		previewGradient: "from-[#7f1d1d] via-[#92400e] to-[#292524]",
		prompt:
			"Song Dynasty minimalist Chinese painting aesthetic for red packet cover, subtle cinnabar red rice paper texture, distant misty ink mountains with fine gold leaf accents in the middle third, expansive clean top and bottom space, serene zen luxury, no calligraphy, no text, no seal stamp --ar 3:4",
	},
];

let fileInput: HTMLInputElement | null = null;
let imageUrl = $state<string>("");
let fileName = $state<string>("");
let fileType = $state<string>("");
let fileSizeBytes = $state<number>(0);
let imgWidth = $state<number>(0);
let imgHeight = $state<number>(0);
let isDragging = $state<boolean>(false);

// 预览与交互状态
let activeTab = $state<PreviewTab>("open");
let showSafeZone = $state<boolean>(false);
let pendantStyle = $state<PendantStyle>("lantern");
let senderName = $state<string>("AI价值内容服务");
let blessingText = $state<string>("恭喜发财，大吉大利");
let brandTail = $state<string>("AI价值内容服务");

// 拆红包动画状态
let isOpening = $state<boolean>(false);
let openedAmount = $state<string>("88.88");
let tiltX = $state<number>(0);
let tiltY = $state<number>(0);

// 所见即所得构图微调（缩放 & 平移）
let zoom = $state<number>(100);
let offsetXPercent = $state<number>(0);
let offsetYPercent = $state<number>(0);

// 导出 & 复制反馈
let isProcessing = $state<boolean>(false);
let isExportingPoster = $state<boolean>(false);
let exportMessage = $state<string>("");
let exportError = $state<string>("");
let copiedPromptId = $state<string>("");

// AI 证明材料表单
let coverTitle = $state<string>("春晖");
let creatorName = $state<string>("AI价值内容服务");
let aiToolName = $state<string>("Midjourney / 即梦 AI / Nano Banana");
let aiPrompt = $state<string>(promptPresets[0].prompt);
let editProcess = $state<string>(
	"1. 使用上述 AI 绘画工具通过原创提示词生成初稿；\n2. 使用本工具进行 957×1278 像素安全区构图微调、画质压缩与实机遮挡核验；\n3. 确认画面不含任何第三方商标、明星肖像及受版权保护的商业 IP 元素。",
);
let docDate = $state<string>(new Date().toISOString().slice(0, 10));

const checks = $derived.by<CheckItem[]>(() => {
	if (!imageUrl) {
		return [
			{
				label: "图片格式（PNG / JPG）",
				status: "idle",
				detail: "等待上传封面图",
			},
			{
				label: `尺寸规范（${TARGET_W} × ${TARGET_H} px）`,
				status: "idle",
				detail: "官方要求精确 957 × 1278 像素（3:4）",
			},
			{
				label: `文件体积（≤ ${MAX_KB} KB）`,
				status: "idle",
				detail: "超出 500 KB 会被微信开放平台直接拦截",
			},
			{
				label: "画面比例与安全区",
				status: "idle",
				detail: "可拖动下方构图微调滑块，避开头像与「開」字按钮",
			},
		];
	}

	const sizeKb = fileSizeBytes / 1024;
	const isFormatOk =
		fileType === "image/png" ||
		fileType === "image/jpeg" ||
		/\.(png|jpe?g)$/i.test(fileName);
	const isExactDim = imgWidth === TARGET_W && imgHeight === TARGET_H;
	const isLargeEnough = imgWidth >= TARGET_W && imgHeight >= TARGET_H;
	const ratio = imgHeight > 0 ? imgWidth / imgHeight : 0;
	const targetRatio = TARGET_W / TARGET_H;
	const ratioDiff = Math.abs(ratio - targetRatio);

	return [
		{
			label: "图片格式（PNG / JPG）",
			status: isFormatOk ? "pass" : "fail",
			detail: isFormatOk
				? `当前格式：${fileType || "PNG/JPG"}，符合平台要求`
				: `当前格式 ${fileType || "未知"} 不支持，导出合规版时会自动转为 JPG`,
		},
		{
			label: `尺寸规范（${TARGET_W} × ${TARGET_H} px）`,
			status: isExactDim ? "pass" : isLargeEnough ? "warn" : "fail",
			detail: isExactDim
				? `完美匹配 ${imgWidth} × ${imgHeight} px`
				: isLargeEnough
					? `当前 ${imgWidth} × ${imgHeight} px，点击一键导出即可按当前构图精准输出 957×1278`
					: `当前 ${imgWidth} × ${imgHeight} px（偏小），建议换更高清原图避免模糊`,
		},
		{
			label: `文件体积（≤ ${MAX_KB} KB）`,
			status: sizeKb <= MAX_KB ? "pass" : "fail",
			detail:
				sizeKb <= MAX_KB
					? `当前 ${sizeKb.toFixed(1)} KB，符合 ≤ 500 KB 限制`
					: `当前 ${sizeKb.toFixed(1)} KB（超标 ${(sizeKb - MAX_KB).toFixed(1)} KB），一键压缩可精准压至 490 KB 内`,
		},
		{
			label: "画面比例与安全区",
			status: ratioDiff < 0.03 ? "pass" : "warn",
			detail:
				ratioDiff < 0.03
					? `宽高比 ${ratio.toFixed(3)}，完美贴合 3:4；点击右侧「開」字可测试真实拆包动效`
					: `宽高比 ${ratio.toFixed(3)} 与 3:4 有偏差，可用下方缩放/平移微调居中构图`,
		},
	];
});

const overallPassed = $derived(
	imageUrl !== "" && checks.every((c) => c.status === "pass"),
);

function resetCrop() {
	zoom = 100;
	offsetXPercent = 0;
	offsetYPercent = 0;
}

function handleFile(file: File) {
	if (!file || !file.type.startsWith("image/")) {
		exportError = "请上传图片文件（PNG / JPG / WebP）。";
		return;
	}
	exportError = "";
	exportMessage = "";
	fileName = file.name;
	fileType = file.type;
	fileSizeBytes = file.size;
	resetCrop();

	const reader = new FileReader();
	reader.onload = (e) => {
		const dataUrl = String(e.target?.result || "");
		const img = new Image();
		img.onload = () => {
			imgWidth = img.naturalWidth;
			imgHeight = img.naturalHeight;
			imageUrl = dataUrl;
		};
		img.src = dataUrl;
	};
	reader.readAsDataURL(file);
}

function onFileChange(event: Event) {
	const target = event.target as HTMLInputElement;
	const file = target.files?.[0];
	if (file) handleFile(file);
}

function onDrop(event: DragEvent) {
	event.preventDefault();
	isDragging = false;
	const file = event.dataTransfer?.files?.[0];
	if (file) handleFile(file);
}

function triggerOpenPacket() {
	if (isOpening) return;
	isOpening = true;
	const amounts = ["88.88", "168.00", "202.70", "66.66", "188.88"];
	openedAmount = amounts[Math.floor(Math.random() * amounts.length)];
	setTimeout(() => {
		isOpening = false;
		activeTab = "detail";
	}, 720);
}

function onCardMouseMove(e: MouseEvent) {
	const el = e.currentTarget as HTMLElement;
	const rect = el.getBoundingClientRect();
	const x = (e.clientX - rect.left) / rect.width - 0.5;
	const y = (e.clientY - rect.top) / rect.height - 0.5;
	tiltY = x * 12;
	tiltX = -y * 12;
}

function onCardMouseLeave() {
	tiltX = 0;
	tiltY = 0;
}

async function copyPrompt(preset: PromptPreset) {
	try {
		await navigator.clipboard.writeText(preset.prompt);
		copiedPromptId = preset.id;
		setTimeout(() => {
			if (copiedPromptId === preset.id) copiedPromptId = "";
		}, 1800);
	} catch {
		exportError = "剪贴板复制失败，请手动选中复制。";
	}
}

function applyPromptToProof(preset: PromptPreset) {
	aiPrompt = preset.prompt;
	aiToolName = preset.tools;
	exportMessage = `已将「${preset.title}」提示词自动填入下方《AI 素材来源说明》表单。`;
}

function loadDemoCover() {
	// 生成精致的新中式朱红烫金漆器示例封面（含放射金光、云纹圆环、星点与印章）
	const canvas = document.createElement("canvas");
	canvas.width = TARGET_W;
	canvas.height = TARGET_H;
	const ctx = canvas.getContext("2d");
	if (!ctx) return;

	// 1. 深朱红丝绸底色渐变
	const bg = ctx.createLinearGradient(0, 0, TARGET_W, TARGET_H);
	bg.addColorStop(0, "#9b111e");
	bg.addColorStop(0.45, "#b91c1c");
	bg.addColorStop(0.85, "#6b0f1a");
	bg.addColorStop(1, "#3b070c");
	ctx.fillStyle = bg;
	ctx.fillRect(0, 0, TARGET_W, TARGET_H);

	// 2. 放射状暖金背光
	const cx = TARGET_W / 2;
	const cy = TARGET_H * 0.47;
	const glow = ctx.createRadialGradient(cx, cy, 20, cx, cy, 460);
	glow.addColorStop(0, "rgba(254, 240, 138, 0.42)");
	glow.addColorStop(0.35, "rgba(245, 158, 11, 0.18)");
	glow.addColorStop(0.75, "rgba(180, 83, 9, 0.05)");
	glow.addColorStop(1, "rgba(0, 0, 0, 0)");
	ctx.fillStyle = glow;
	ctx.fillRect(0, 0, TARGET_W, TARGET_H);

	// 3. 放射太阳金线
	ctx.save();
	ctx.translate(cx, cy);
	for (let i = 0; i < 36; i++) {
		ctx.rotate((Math.PI * 2) / 36);
		ctx.beginPath();
		ctx.moveTo(195, 0);
		ctx.lineTo(420, 0);
		ctx.strokeStyle =
			i % 2 === 0 ? "rgba(253, 224, 71, 0.14)" : "rgba(253, 224, 71, 0.06)";
		ctx.lineWidth = i % 2 === 0 ? 2 : 1;
		ctx.stroke();
	}
	ctx.restore();

	// 4. 撒金箔粒子
	for (let i = 0; i < 65; i++) {
		const px = ((i * 197) % (TARGET_W - 80)) + 40;
		const py = ((i * 313) % (TARGET_H - 120)) + 60;
		const r = (i % 4) + 1.2;
		ctx.beginPath();
		ctx.arc(px, py, r, 0, Math.PI * 2);
		ctx.fillStyle = `rgba(254, 240, 138, ${0.18 + (i % 5) * 0.1})`;
		ctx.fill();
	}

	// 5. 新中式双层烫金回纹边框
	ctx.strokeStyle = "rgba(253, 224, 71, 0.42)";
	ctx.lineWidth = 3;
	ctx.strokeRect(32, 32, TARGET_W - 64, TARGET_H - 64);
	ctx.strokeStyle = "rgba(253, 224, 71, 0.2)";
	ctx.lineWidth = 1.5;
	ctx.strokeRect(46, 46, TARGET_W - 92, TARGET_H - 92);

	// 四角装饰角花
	const corners = [
		[46, 46, 1, 1],
		[TARGET_W - 46, 46, -1, 1],
		[46, TARGET_H - 46, 1, -1],
		[TARGET_W - 46, TARGET_H - 46, -1, -1],
	];
	ctx.strokeStyle = "rgba(254, 240, 138, 0.72)";
	ctx.lineWidth = 3;
	for (const [x, y, dx, dy] of corners) {
		ctx.beginPath();
		ctx.moveTo(x, y + dy * 28);
		ctx.lineTo(x, y);
		ctx.lineTo(x + dx * 28, y);
		ctx.stroke();
	}

	// 6. 中央多层烫金祥云同心圆徽章
	ctx.beginPath();
	ctx.arc(cx, cy, 212, 0, Math.PI * 2);
	ctx.strokeStyle = "rgba(254, 240, 138, 0.35)";
	ctx.lineWidth = 2;
	ctx.setLineDash([10, 8]);
	ctx.stroke();
	ctx.setLineDash([]);

	const badgeGrad = ctx.createRadialGradient(cx, cy - 40, 20, cx, cy, 192);
	badgeGrad.addColorStop(0, "#b91c1c");
	badgeGrad.addColorStop(1, "#5c0a0f");
	ctx.beginPath();
	ctx.arc(cx, cy, 192, 0, Math.PI * 2);
	ctx.fillStyle = badgeGrad;
	ctx.fill();
	ctx.lineWidth = 5;
	ctx.strokeStyle = "#fcd34d";
	ctx.stroke();

	ctx.beginPath();
	ctx.arc(cx, cy, 176, 0, Math.PI * 2);
	ctx.lineWidth = 1.5;
	ctx.strokeStyle = "rgba(254, 240, 138, 0.5)";
	ctx.stroke();

	// 7. 居中烫金主字与印章
	const textGrad = ctx.createLinearGradient(cx, cy - 90, cx, cy + 50);
	textGrad.addColorStop(0, "#fffbeb");
	textGrad.addColorStop(0.5, "#fde047");
	textGrad.addColorStop(1, "#d97706");
	ctx.fillStyle = textGrad;
	ctx.font = "bold 128px 'Songti SC', 'PingFang SC', serif";
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.fillText("春 晖", cx, cy - 16);

	ctx.fillStyle = "rgba(254, 240, 138, 0.88)";
	ctx.font = "600 30px 'PingFang SC', sans-serif";
	ctx.fillText("丁 未 · 新 春 纳 福", cx, cy + 78);

	// 右侧小红印章
	ctx.fillStyle = "#dc2626";
	ctx.fillRect(cx + 126, cy + 16, 36, 62);
	ctx.strokeStyle = "#fde68a";
	ctx.lineWidth = 2;
	ctx.strokeRect(cx + 126, cy + 16, 36, 62);
	ctx.fillStyle = "#fef3c7";
	ctx.font = "bold 20px serif";
	ctx.fillText("吉", cx + 144, cy + 35);
	ctx.fillText("祥", cx + 144, cy + 60);

	canvas.toBlob(
		(blob) => {
			if (!blob) return;
			const demoFile = new File([blob], "demo-chunhui-957x1278.jpg", {
				type: "image/jpeg",
			});
			handleFile(demoFile);
		},
		"image/jpeg",
		0.92,
	);
}

function drawCroppedCoverToContext(
	ctx: CanvasRenderingContext2D,
	img: HTMLImageElement,
	targetW: number,
	targetH: number,
) {
	const baseScale = Math.max(
		targetW / img.naturalWidth,
		targetH / img.naturalHeight,
	);
	const finalScale = baseScale * (zoom / 100);
	const drawW = img.naturalWidth * finalScale;
	const drawH = img.naturalHeight * finalScale;
	const offsetX = (targetW - drawW) / 2 + (offsetXPercent / 100) * targetW;
	const offsetY = (targetH - drawH) / 2 + (offsetYPercent / 100) * targetH;

	ctx.fillStyle = "#7f1d1d";
	ctx.fillRect(0, 0, targetW, targetH);
	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = "high";
	ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
}

async function exportCompliantCover() {
	if (!imageUrl) {
		exportError = "请先上传封面图片（或点击恢复示例图）。";
		return;
	}
	isProcessing = true;
	exportError = "";
	exportMessage = "";

	try {
		const img = new Image();
		img.src = imageUrl;
		await new Promise<void>((resolve, reject) => {
			img.onload = () => resolve();
			img.onerror = () => reject(new Error("图片加载失败"));
		});

		const canvas = document.createElement("canvas");
		canvas.width = TARGET_W;
		canvas.height = TARGET_H;
		const ctx = canvas.getContext("2d");
		if (!ctx) throw new Error("浏览器不支持 Canvas 导出");

		drawCroppedCoverToContext(ctx, img, TARGET_W, TARGET_H);

		let blob: Blob | null = null;
		let usedQuality = 0.92;
		for (let q = 0.94; q >= 0.45; q -= 0.04) {
			const candidate = await new Promise<Blob | null>((resolve) =>
				canvas.toBlob((b) => resolve(b), "image/jpeg", Number(q.toFixed(2))),
			);
			if (candidate) {
				blob = candidate;
				usedQuality = q;
				if (candidate.size <= 490 * 1024) break;
			}
		}

		if (!blob) throw new Error("压缩导出失败");

		const downloadUrl = URL.createObjectURL(blob);
		const a = document.createElement("a");
		const safeTitle = (coverTitle || "wechat-redcover").replace(
			/[\\/:*?"<>|]/g,
			"",
		);
		a.href = downloadUrl;
		a.download = `${safeTitle}-957x1278-提审合规版.jpg`;
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(downloadUrl), 3000);

		exportMessage = `导出成功！已按当前构图输出 ${TARGET_W}×${TARGET_H} px，体积 ${(blob.size / 1024).toFixed(1)} KB（画质 ${Math.round(usedQuality * 100)}%），可直接上传微信开放平台。`;
	} catch (err) {
		exportError =
			err instanceof Error ? err.message : "导出失败，请重试或更换图片。";
	} finally {
		isProcessing = false;
	}
}

async function exportPromoPoster() {
	if (!imageUrl) {
		exportError = "请先上传封面图片再生成宣发海报。";
		return;
	}
	isExportingPoster = true;
	exportError = "";
	exportMessage = "";

	try {
		const img = new Image();
		img.src = imageUrl;
		await new Promise<void>((resolve, reject) => {
			img.onload = () => resolve();
			img.onerror = () => reject(new Error("图片加载失败"));
		});

		const W = 1200;
		const H = 1600;
		const canvas = document.createElement("canvas");
		canvas.width = W;
		canvas.height = H;
		const ctx = canvas.getContext("2d");
		if (!ctx) throw new Error("浏览器不支持 Canvas");

		// 1. 高级暗红黑金海报背景
		const bg = ctx.createLinearGradient(0, 0, W, H);
		bg.addColorStop(0, "#1c070a");
		bg.addColorStop(0.5, "#3b0a12");
		bg.addColorStop(1, "#0f0507");
		ctx.fillStyle = bg;
		ctx.fillRect(0, 0, W, H);

		const halo = ctx.createRadialGradient(W / 2, H * 0.48, 60, W / 2, H * 0.48, 620);
		halo.addColorStop(0, "rgba(245, 158, 11, 0.25)");
		halo.addColorStop(0.6, "rgba(225, 29, 72, 0.12)");
		halo.addColorStop(1, "rgba(0, 0, 0, 0)");
		ctx.fillStyle = halo;
		ctx.fillRect(0, 0, W, H);

		// 2. 顶部大标题
		ctx.fillStyle = "#fde68a";
		ctx.font = "600 26px 'PingFang SC', sans-serif";
		ctx.textAlign = "center";
		ctx.fillText("2027 新春限定 · 微信红包封面", W / 2, 112);

		ctx.fillStyle = "#ffffff";
		ctx.font = "bold 56px 'PingFang SC', serif";
		ctx.fillText(`《${coverTitle || "新春限定"}》`, W / 2, 186);

		// 3. 中央带阴影的 1:1 拆红包卡片
		const cardW = 640;
		const cardH = Math.round((cardW * TARGET_H) / TARGET_W);
		const cardX = (W - cardW) / 2;
		const cardY = 250;

		ctx.save();
		ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
		ctx.shadowBlur = 50;
		ctx.shadowOffsetY = 28;
		ctx.beginPath();
		ctx.roundRect(cardX, cardY, cardW, cardH, 36);
		ctx.fillStyle = "#991b1b";
		ctx.fill();
		ctx.restore();

		// 裁剪绘制用户的构图封面
		ctx.save();
		ctx.beginPath();
		ctx.roundRect(cardX, cardY, cardW, cardH, 36);
		ctx.clip();

		const tempCanvas = document.createElement("canvas");
		tempCanvas.width = cardW;
		tempCanvas.height = cardH;
		const tctx = tempCanvas.getContext("2d");
		if (tctx) {
			drawCroppedCoverToContext(tctx, img, cardW, cardH);
			ctx.drawImage(tempCanvas, cardX, cardY);
		}

		// 卡片顶部渐变 + 文案
		const topGrad = ctx.createLinearGradient(0, cardY, 0, cardY + 220);
		topGrad.addColorStop(0, "rgba(0,0,0,0.48)");
		topGrad.addColorStop(1, "rgba(0,0,0,0)");
		ctx.fillStyle = topGrad;
		ctx.fillRect(cardX, cardY, cardW, 220);

		ctx.fillStyle = "#fde68a";
		ctx.font = "600 28px 'PingFang SC', sans-serif";
		ctx.textAlign = "center";
		ctx.fillText(`${senderName}的红包`, W / 2, cardY + 86);
		ctx.font = "bold 36px 'PingFang SC', sans-serif";
		ctx.fillText(blessingText, W / 2, cardY + 144);

		// 底部金色「開」按钮
		const btnY = cardY + cardH - 160;
		const btnGrad = ctx.createLinearGradient(0, btnY - 68, 0, btnY + 68);
		btnGrad.addColorStop(0, "#fae2ac");
		btnGrad.addColorStop(1, "#d49a45");
		ctx.beginPath();
		ctx.arc(W / 2, btnY, 68, 0, Math.PI * 2);
		ctx.fillStyle = btnGrad;
		ctx.fill();
		ctx.lineWidth = 4;
		ctx.strokeStyle = "#fef3c7";
		ctx.stroke();

		ctx.fillStyle = "#3f2606";
		ctx.font = "bold 56px serif";
		ctx.textBaseline = "middle";
		ctx.fillText("開", W / 2, btnY + 2);
		ctx.textBaseline = "alphabetic";
		ctx.restore();

		// 4. 底部品牌与引流角标
		ctx.fillStyle = "rgba(254, 240, 138, 0.92)";
		ctx.font = "600 28px 'PingFang SC', sans-serif";
		ctx.textAlign = "center";
		ctx.fillText(
			`关注微信公众号「${brandTail}」获取更多精选红包封面`,
			W / 2,
			1420,
		);
		ctx.fillStyle = "rgba(255, 255, 255, 0.48)";
		ctx.font = "22px monospace";
		ctx.fillText("Previewed by sunyang1993.github.io/tools/redcover/", W / 2, 1474);

		const blob = await new Promise<Blob | null>((resolve) =>
			canvas.toBlob((b) => resolve(b), "image/png"),
		);
		if (!blob) throw new Error("海报生成失败");

		const downloadUrl = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = downloadUrl;
		a.download = `${coverTitle || "redcover"}-小红书朋友圈展示海报.png`;
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(downloadUrl), 3000);

		exportMessage = "宣发展示海报（1200×1600 高清 3:4 PNG）已下载，可直接发小红书 / 朋友圈 / 公众号！";
	} catch (err) {
		exportError = err instanceof Error ? err.message : "海报导出失败。";
	} finally {
		isExportingPoster = false;
	}
}

function escapeHtml(str: string): string {
	return str
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

function generateProofPdfWindow() {
	const win = window.open("", "_blank", "width=900,height=1000");
	if (!win) {
		exportError = "浏览器拦截了弹窗，请允许本站弹出窗口后再点击生成 PDF。";
		return;
	}
	exportError = "";

	const imgSection = imageUrl
		? `<div class="img-box">
				<img src="${imageUrl}" alt="封面设计原图" />
				<div class="caption">附图：封面设计原图（${imgWidth || TARGET_W} × ${imgHeight || TARGET_H} px）</div>
			</div>`
		: `<div class="img-placeholder">（未在页面上传图片，你也可在上传封面图后重新生成以自动附带原图预览）</div>`;

	const html = `<!doctype html>
<html lang="zh-CN">
<head>
	<meta charset="utf-8" />
	<title>${escapeHtml(coverTitle || "红包封面")}-封面素材来源与AI生成说明</title>
	<style>
		@page { size: A4; margin: 18mm 18mm; }
		body {
			font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
			color: #111827;
			line-height: 1.75;
			font-size: 14px;
			margin: 0;
			padding: 24px 32px;
			max-width: 780px;
			margin-inline: auto;
		}
		.toolbar {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 12px;
			padding: 12px 16px;
			margin-bottom: 24px;
			border-radius: 10px;
			background: #eff6ff;
			border: 1px solid #bfdbfe;
			color: #1e40af;
			font-size: 13px;
		}
		.toolbar button {
			background: #2563eb;
			color: #fff;
			border: none;
			border-radius: 8px;
			padding: 8px 16px;
			font-weight: 600;
			cursor: pointer;
			font-size: 13px;
		}
		h1 { text-align: center; font-size: 22px; margin: 0 0 6px; letter-spacing: 0.5px; }
		.subtitle { text-align: center; color: #6b7280; font-size: 12px; margin-bottom: 24px; }
		table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
		th, td { border: 1px solid #d1d5db; padding: 10px 12px; text-align: left; vertical-align: top; }
		th { width: 150px; background: #f9fafb; font-weight: 600; color: #374151; }
		h2 { font-size: 15px; border-left: 4px solid #dc2626; padding-left: 10px; margin: 22px 0 10px; }
		.box { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px 14px; white-space: pre-wrap; }
		.img-box { text-align: center; margin: 18px 0; }
		.img-box img { max-height: 320px; border-radius: 10px; border: 1px solid #e5e7eb; box-shadow: 0 6px 18px rgba(0,0,0,0.08); }
		.caption { font-size: 12px; color: #6b7280; margin-top: 6px; }
		.img-placeholder { border: 1px dashed #d1d5db; padding: 16px; text-align: center; color: #6b7280; font-size: 12px; border-radius: 8px; }
		.sign { margin-top: 32px; display: flex; justify-content: flex-end; }
		.sign-inner { text-align: right; line-height: 2; }
		@media print { .toolbar { display: none !important; } body { padding: 0; } }
	</style>
</head>
<body>
	<div class="toolbar">
		<span>提示：点击右侧按钮 → 在打印弹窗目标打印机中选择 <strong>「另存为 PDF」</strong> 即可保存上传至微信开放平台。</span>
		<button onclick="window.print()">保存为 PDF / 打印</button>
	</div>
	<h1>微信红包封面素材来源与 AI 辅助创作说明</h1>
	<div class="subtitle">用于微信红包封面开放平台原创性与素材版权合规审核证明</div>
	<table>
		<tr><th>封面作品名称</th><td>${escapeHtml(coverTitle || "-")}</td></tr>
		<tr><th>定制主体 / 账号</th><td>${escapeHtml(creatorName || "-")}</td></tr>
		<tr><th>辅助创作工具</th><td>${escapeHtml(aiToolName || "-")}</td></tr>
		<tr><th>提交日期</th><td>${escapeHtml(docDate || "-")}</td></tr>
	</table>
	<h2>一、AI 创作提示词（Prompt）记录</h2>
	<div class="box">${escapeHtml(aiPrompt || "-")}</div>
	<h2>二、创作过程与后期二次加工说明</h2>
	<div class="box">${escapeHtml(editProcess || "-")}</div>
	<h2>三、封面原图样本</h2>
	${imgSection}
	<h2>四、原创性与合规声明</h2>
	<div class="box">本人/本主体郑重声明：
1. 上述微信红包封面素材系本人使用合法合规 AI 创作工具自主构思提示词生成，并经人工二次设计加工完成，不存在盗用、临摹、搬运他人作品的情形。
2. 画面内容严格遵守《微信红包封面开放平台定制规范》，不包含任何未经授权的第三方商业 IP、影视动漫形象、明星肖像、品牌商标及违规敏感信息。
3. 如因素材版权归属产生任何争议，由定制主体独立承担全部法律与平台责任。</div>
	<div class="sign">
		<div class="sign-inner">
			<div>声明主体：<strong>${escapeHtml(creatorName || "-")}</strong></div>
			<div>声明日期：${escapeHtml(docDate || "-")}</div>
		</div>
	</div>
</body>
</html>`;

	win.document.open();
	win.document.write(html);
	win.document.close();
}

onMount(() => {
	loadDemoCover();
});
</script>

<div class="flex flex-col gap-6 w-full">
	<!-- Top Grid: Left Upload, Crop & Health Check; Right Interactive iPhone 3D Preview -->
	<div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
		<!-- Left Column -->
		<div class="lg:col-span-7 flex flex-col gap-5">
			<!-- Step 01: Upload + WYSIWYG Framing -->
			<div class="card-base p-5 sm:p-6">
				<div class="flex flex-wrap items-center justify-between gap-2 mb-3.5">
					<div>
						<div class="font-mono text-[0.7rem] uppercase tracking-widest text-[var(--primary)] font-semibold">
							Step 01 · Upload &amp; Framing
						</div>
						<h2 class="text-base sm:text-lg font-bold text-90 mt-0.5">
							上传封面图 &amp; 可视化安全区构图微调
						</h2>
					</div>
					<button
						type="button"
						onclick={loadDemoCover}
						class="text-xs font-medium px-3 py-1.5 rounded-lg bg-[var(--surface-subtle)] hover:bg-[var(--primary-soft)] text-75 hover:text-[var(--primary)] border border-[var(--card-border)] transition-colors"
					>
						恢复示例图
					</button>
				</div>

				<div
					role="button"
					tabindex="0"
					ondragover={(e) => {
						e.preventDefault();
						isDragging = true;
					}}
					ondragleave={() => (isDragging = false)}
					ondrop={onDrop}
					onclick={() => fileInput?.click()}
					onkeydown={(e) => {
						if (e.key === "Enter" || e.key === " ") fileInput?.click();
					}}
					class:list={[
						"rounded-2xl border-2 border-dashed p-5 text-center cursor-pointer transition-all",
						isDragging
							? "border-[var(--primary)] bg-[var(--primary-soft)]/50"
							: "border-[var(--card-border)] bg-[var(--surface-subtle)] hover:border-[var(--primary)]",
					]}
				>
					<input
						bind:this={fileInput}
						type="file"
						accept="image/png,image/jpeg,image/webp"
						onchange={onFileChange}
						class="hidden"
					/>
					<div class="text-sm font-semibold text-90">
						点击选择图片，或直接拖拽 AI 封面原图到这里
					</div>
					<p class="text-xs text-50 mt-1">
						纯本地处理零上传 · 支持 PNG / JPG / WebP · 目标 957×1278 px（≤ 500 KB）
					</p>
					{#if fileName}
						<div class="mt-2.5 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-mono text-75">
							<span class="truncate max-w-[200px]">{fileName}</span>
							<span class="text-30">·</span>
							<span>{imgWidth}×{imgHeight}</span>
							<span class="text-30">·</span>
							<span>{(fileSizeBytes / 1024).toFixed(1)} KB</span>
						</div>
					{/if}
				</div>

				<!-- WYSIWYG Crop & Zoom Controls -->
				<div class="mt-4 rounded-xl border border-[var(--card-border)] bg-[var(--surface-subtle)] p-3.5">
					<div class="flex items-center justify-between mb-2.5">
						<span class="text-xs font-semibold text-90">所见即所得构图微调（导出时自动生效）</span>
						<button
							type="button"
							onclick={resetCrop}
							class="text-[0.7rem] text-[var(--primary)] hover:underline"
						>
							重置构图
						</button>
					</div>
					<div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
						<label class="block">
							<div class="flex justify-between text-[0.7rem] text-50 mb-1">
								<span>缩放比例</span>
								<span class="font-mono text-75">{zoom}%</span>
							</div>
							<input
								type="range"
								min="100"
								max="180"
								step="1"
								bind:value={zoom}
								class="w-full accent-[var(--primary)]"
							/>
						</label>
						<label class="block">
							<div class="flex justify-between text-[0.7rem] text-50 mb-1">
								<span>左右平移</span>
								<span class="font-mono text-75">{offsetXPercent}%</span>
							</div>
							<input
								type="range"
								min="-30"
								max="30"
								step="1"
								bind:value={offsetXPercent}
								class="w-full accent-[var(--primary)]"
							/>
						</label>
						<label class="block">
							<div class="flex justify-between text-[0.7rem] text-50 mb-1">
								<span>上下平移</span>
								<span class="font-mono text-75">{offsetYPercent}%</span>
							</div>
							<input
								type="range"
								min="-30"
								max="30"
								step="1"
								bind:value={offsetYPercent}
								class="w-full accent-[var(--primary)]"
							/>
						</label>
					</div>
				</div>

				<!-- Preview Text & Pendant Customization -->
				<div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3.5">
					<label class="block">
						<span class="block text-xs font-medium text-75 mb-1">发红包昵称</span>
						<input
							type="text"
							bind:value={senderName}
							class="w-full h-9 px-3 rounded-xl text-xs bg-[var(--surface-subtle)] border border-[var(--card-border)] text-90 focus:outline-none focus:border-[var(--primary)]"
						/>
					</label>
					<label class="block">
						<span class="block text-xs font-medium text-75 mb-1">祝福语</span>
						<input
							type="text"
							bind:value={blessingText}
							class="w-full h-9 px-3 rounded-xl text-xs bg-[var(--surface-subtle)] border border-[var(--card-border)] text-90 focus:outline-none focus:border-[var(--primary)]"
						/>
					</label>
					<label class="block">
						<span class="block text-xs font-medium text-75 mb-1">破框挂件效果</span>
						<select
							bind:value={pendantStyle}
							class="w-full h-9 px-2.5 rounded-xl text-xs bg-[var(--surface-subtle)] border border-[var(--card-border)] text-90 focus:outline-none focus:border-[var(--primary)]"
						>
							<option value="lantern">🏮 新春宫灯流苏</option>
							<option value="ingot">✨ 金元宝招财</option>
							<option value="cloud">☁️ 烫金祥云浮雕</option>
							<option value="none">关闭挂件</option>
						</select>
					</label>
				</div>
			</div>

			<!-- Step 02: Hard Checks & Dual Export -->
			<div class="card-base p-5 sm:p-6">
				<div class="flex flex-wrap items-center justify-between gap-2 mb-4">
					<div>
						<div class="font-mono text-[0.7rem] uppercase tracking-widest text-[var(--primary)] font-semibold">
							Step 02 · Pre-Flight &amp; Export
						</div>
						<h2 class="text-base sm:text-lg font-bold text-90 mt-0.5">
							微信提审硬指标体检 &amp; 一键出图
						</h2>
					</div>
					{#if imageUrl}
						<span
							class:list={[
								"text-xs font-mono font-semibold px-2.5 py-1 rounded-full whitespace-nowrap",
								overallPassed
									? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
									: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
							]}
						>
							{overallPassed ? "✓ 全部硬指标通过" : "⚠ 建议一键压缩修正"}
						</span>
					{/if}
				</div>

				<div class="space-y-2.5">
					{#each checks as item}
						<div class="flex items-start justify-between gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--surface-subtle)] px-3.5 py-2.5">
							<div class="min-w-0">
								<div class="text-xs sm:text-sm font-semibold text-90">{item.label}</div>
								<div class="text-xs text-50 mt-0.5">{item.detail}</div>
							</div>
							<span
								class:list={[
									"shrink-0 whitespace-nowrap text-[0.7rem] font-mono font-semibold px-2 py-0.5 rounded-md mt-0.5",
									item.status === "pass" && "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
									item.status === "warn" && "bg-amber-500/15 text-amber-600 dark:text-amber-400",
									item.status === "fail" && "bg-rose-500/15 text-rose-600 dark:text-rose-400",
									item.status === "idle" && "bg-slate-500/10 text-50",
								]}
							>
								{item.status === "pass"
									? "通过"
									: item.status === "warn"
										? "提醒"
										: item.status === "fail"
											? "不合规"
											: "待检测"}
							</span>
						</div>
					{/each}
				</div>

				<div class="mt-4 flex flex-wrap items-center gap-2.5">
					<button
						type="button"
						disabled={isProcessing || !imageUrl}
						onclick={exportCompliantCover}
						class="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-[var(--primary)] text-white text-xs sm:text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-all active:scale-[0.98]"
					>
						<span>{isProcessing ? "正在裁切压缩..." : "导出 957×1278 合规提审图 (<500KB)"}</span>
					</button>
					<button
						type="button"
						disabled={isExportingPoster || !imageUrl}
						onclick={exportPromoPoster}
						class="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-gradient-to-r from-rose-600 to-amber-600 text-white text-xs sm:text-sm font-semibold hover:opacity-95 disabled:opacity-50 shadow-sm transition-all active:scale-[0.98]"
					>
						<span>{isExportingPoster ? "正在生成海报..." : "✨ 一键生成小红书/朋友圈炫耀海报"}</span>
					</button>
				</div>

				{#if exportMessage}
					<div class="mt-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
						{exportMessage}
					</div>
				{/if}
				{#if exportError}
					<div class="mt-3 rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
						{exportError}
					</div>
				{/if}
			</div>
		</div>

		<!-- Right Column: Interactive 3D iPhone Stage -->
		<div class="lg:col-span-5 card-base p-5 sm:p-6">
			<div class="flex flex-wrap items-center justify-between gap-2 mb-3.5">
				<div>
					<div class="font-mono text-[0.7rem] uppercase tracking-widest text-[var(--primary)] font-semibold">
						Interactive 3D Stage
					</div>
					<h2 class="text-base font-bold text-90 mt-0.5">真机互动预览（可点「開」拆包）</h2>
				</div>
				<label class="inline-flex items-center gap-1.5 text-xs text-75 cursor-pointer select-none">
					<input
						type="checkbox"
						bind:checked={showSafeZone}
						class="rounded accent-[var(--primary)]"
					/>
					<span>安全区标尺</span>
				</label>
			</div>

			<!-- Preview Tabs -->
			<div class="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--surface-subtle)] border border-[var(--card-border)] mb-4">
				<button
					type="button"
					onclick={() => (activeTab = "open")}
					class:list={[
						"h-8 rounded-lg text-xs font-semibold transition-all",
						activeTab === "open"
							? "bg-[var(--card-bg)] text-[var(--primary)] shadow-sm"
							: "text-50 hover:text-90",
					]}
				>
					拆红包页
				</button>
				<button
					type="button"
					onclick={() => (activeTab = "bubble")}
					class:list={[
						"h-8 rounded-lg text-xs font-semibold transition-all",
						activeTab === "bubble"
							? "bg-[var(--card-bg)] text-[var(--primary)] shadow-sm"
							: "text-50 hover:text-90",
					]}
				>
					聊天气泡
				</button>
				<button
					type="button"
					onclick={() => (activeTab = "detail")}
					class:list={[
						"h-8 rounded-lg text-xs font-semibold transition-all",
						activeTab === "detail"
							? "bg-[var(--card-bg)] text-[var(--primary)] shadow-sm"
							: "text-50 hover:text-90",
					]}
				>
					拆开详情页
				</button>
			</div>

			<!-- iPhone Frame Stage -->
			<div class="flex flex-col items-center justify-center rounded-2xl bg-gradient-to-b from-[#0b1120] via-[#130b14] to-[#0b1120] p-5 min-h-[500px] relative overflow-hidden">
				<!-- Ambient Festive Glow -->
				<div
					class="absolute inset-0 pointer-events-none"
					style="background: radial-gradient(55% 55% at 50% 45%, rgba(245, 158, 11, 0.18), transparent 72%);"
				></div>

				<!-- iPhone Shell -->
				<div class="relative z-10 w-[296px] rounded-[38px] bg-[#0a0a0c] p-2.5 shadow-[0_28px_60px_rgba(0,0,0,0.7)] ring-1 ring-white/15">
					<!-- Dynamic Island -->
					<div class="mx-auto mb-2 w-20 h-4 rounded-full bg-black ring-1 ring-white/10"></div>

					<div class="rounded-[28px] overflow-hidden bg-[#18181b] min-h-[430px] flex items-center justify-center relative p-3">
						{#if activeTab === "open"}
							<!-- 3D Tilt Interactive Red Packet -->
							<div
								role="presentation"
								onmousemove={onCardMouseMove}
								onmouseleave={onCardMouseLeave}
								class="relative w-[252px] aspect-[957/1278] transition-transform duration-150 ease-out"
								style={`transform: perspective(900px) rotateX(${tiltX}deg) rotateY(${tiltY}deg);`}
							>
								<!-- 顶部破框异形挂件（超出红包上沿的视觉亮点） -->
								{#if pendantStyle !== "none"}
									<div class="absolute -top-5 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 text-[#5c1608] text-[11px] font-bold shadow-[0_8px_20px_rgba(245,158,11,0.45)] border border-yellow-100 whitespace-nowrap">
										{#if pendantStyle === "lantern"}
											<span>🏮</span><span>2027 新春限定</span><span>🏮</span>
										{:else if pendantStyle === "ingot"}
											<span>✨</span><span>暴富纳福 · 破框挂件</span><span>✨</span>
										{:else}
											<span>☁️</span><span>祥云瑞气 · 破框挂件</span><span>☁️</span>
										{/if}
									</div>
								{/if}

								<div class="relative w-full h-full rounded-2xl overflow-hidden shadow-[0_20px_42px_rgba(0,0,0,0.65)] bg-[#991b1b] select-none ring-1 ring-amber-300/30">
									{#if imageUrl}
										<img
											src={imageUrl}
											alt="拆红包页预览"
											class="absolute inset-0 w-full h-full object-cover transition-transform duration-100"
											style={`transform: scale(${zoom / 100}) translate(${offsetXPercent}%, ${offsetYPercent}%);`}
										/>
									{/if}

									<!-- 顶部/底部可读渐变 -->
									<div class="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/50 via-black/15 to-transparent pointer-events-none"></div>
									<div class="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/55 via-black/15 to-transparent pointer-events-none"></div>

									<!-- 安全区标尺（不再遮挡文字） -->
									{#if showSafeZone}
										<div class="absolute inset-x-3 top-4 h-[76px] border border-dashed border-amber-300/90 bg-amber-400/10 rounded-lg pointer-events-none">
											<span class="absolute -top-2.5 left-2 text-[9px] font-mono text-amber-200 bg-black/80 px-1.5 py-0.5 rounded">顶部头像安全区</span>
										</div>
										<div class="absolute left-1/2 -translate-x-1/2 bottom-[42px] w-[74px] h-[74px] rounded-full border-2 border-dashed border-rose-400/95 bg-rose-500/15 pointer-events-none"></div>
									{/if}

									<!-- 发红包人信息 -->
									<div class="relative z-10 pt-7 px-4 text-center text-[#fde68a]">
										<div class="inline-flex items-center justify-center gap-1.5">
											<span class="w-5 h-5 rounded-[4px] bg-[#fde68a] text-[#991b1b] text-[11px] font-bold inline-flex items-center justify-center shadow">
												{senderName.slice(0, 1) || "A"}
											</span>
											<span class="text-xs font-medium drop-shadow">{senderName}的红包</span>
										</div>
										<div class="mt-2 text-[14px] font-semibold tracking-wide drop-shadow">
											{blessingText}
										</div>
									</div>

									<!-- 可点击拆开的金色「開」字按钮 -->
									<button
										type="button"
										onclick={triggerOpenPacket}
										title="点击体验拆红包动画"
										class:list={[
											"absolute left-1/2 -translate-x-1/2 bottom-11 z-20 w-[64px] h-[64px] rounded-full bg-gradient-to-b from-[#fae2ac] to-[#d49a45] shadow-[0_8px_22px_rgba(0,0,0,0.45)] border-2 border-[#fef3c7] flex items-center justify-center cursor-pointer hover:scale-105 active:scale-95 transition-transform",
											isOpening && "coin-spin",
										]}
									>
										<span class="text-[26px] font-serif font-bold text-[#3f2606] leading-none">開</span>
									</button>

									<div class="absolute inset-x-0 bottom-3 z-10 text-center text-[10px] text-[#fde68a]/85 drop-shadow">
										{brandTail} · 微信红包封面
									</div>
								</div>
							</div>
						{:else if activeTab === "bubble"}
							<!-- 微信聊天界面气泡预览 -->
							<div class="w-full rounded-2xl bg-[#ededed] p-3.5 shadow-inner min-h-[380px] flex flex-col justify-center">
								<div class="text-center text-[10px] text-neutral-400 mb-3">除夕 20:00</div>
								<div class="flex items-start justify-end gap-2">
									<div
										role="button"
										tabindex="0"
										onclick={() => (activeTab = "open")}
										onkeydown={(e) => e.key === "Enter" && (activeTab = "open")}
										class="w-[205px] rounded-lg overflow-hidden shadow-sm cursor-pointer hover:opacity-95 transition-opacity"
									>
										<div class="relative h-[70px] bg-[#d9534f] overflow-hidden flex items-center px-3 gap-2.5">
											{#if imageUrl}
												<img
													src={imageUrl}
													alt="气泡预览"
													class="absolute inset-0 w-full h-full object-cover object-center opacity-90"
													style={`transform: scale(${zoom / 100}) translate(${offsetXPercent}%, ${offsetYPercent}%);`}
												/>
											{/if}
											<div class="absolute inset-0 bg-gradient-to-r from-[#b91c1c]/85 via-[#b91c1c]/40 to-transparent"></div>
											<div class="relative z-10 w-7 h-9 rounded bg-[#f59e0b] border border-[#fde68a] flex items-center justify-center shrink-0 shadow">
												<span class="w-3 h-3 rounded-full bg-[#fef08a]"></span>
											</div>
											<div class="relative z-10 min-w-0 text-white">
												<div class="text-xs font-medium truncate drop-shadow">{blessingText}</div>
												<div class="text-[10px] text-white/85 mt-0.5">点击拆开</div>
											</div>
										</div>
										<div class="bg-white px-2.5 py-1.5 text-[10px] text-neutral-400 flex items-center justify-between">
											<span>微信红包</span>
											<span class="truncate max-w-[100px]">{brandTail}</span>
										</div>
									</div>
									<div class="w-8 h-8 rounded bg-sky-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
										{senderName.slice(0, 1) || "S"}
									</div>
								</div>
							</div>
						{:else}
							<!-- 拆开后的红包详情页 -->
							<div class="w-full rounded-2xl overflow-hidden bg-white shadow-xl text-neutral-800 min-h-[380px] flex flex-col justify-between">
								<div>
									<div class="relative h-32 bg-[#b91c1c] overflow-hidden">
										{#if imageUrl}
											<img
												src={imageUrl}
												alt="详情页顶图预览"
												class="w-full h-full object-cover object-top"
												style={`transform: scale(${zoom / 100}) translate(${offsetXPercent}%, ${offsetYPercent}%);`}
											/>
										{/if}
										<div class="absolute inset-x-0 -bottom-5 h-10 bg-white rounded-t-[100%]"></div>
									</div>
									<div class="px-4 pt-2 text-center">
										<div class="inline-flex items-center gap-1.5 text-sm font-bold text-neutral-900">
											<span class="w-5 h-5 rounded bg-red-600 text-white text-[10px] inline-flex items-center justify-center">
												{senderName.slice(0, 1) || "A"}
											</span>
											<span>{senderName}的红包</span>
										</div>
										<div class="text-xs text-neutral-400 mt-1">{blessingText}</div>
										<div class="mt-4 font-serif text-4xl font-bold text-[#c6934b] tabular-nums">
											{openedAmount} <span class="text-xs font-sans font-normal">元</span>
										</div>
										<div class="mt-1.5 text-[11px] text-[#c6934b]">已存入零钱，可直接消费 &gt;</div>
									</div>
								</div>
								<div class="p-4 text-center">
									<button
										type="button"
										onclick={() => (activeTab = "open")}
										class="text-xs font-semibold px-4 py-1.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-colors"
									>
										↺ 再拆一次体验动画
									</button>
								</div>
							</div>
						{/if}
					</div>
				</div>

				<div class="relative z-10 mt-3 text-[11px] text-amber-200/80 font-mono">
					👆 移动鼠标看 3D 视差 · 点击金色「開」字体验真实拆红包
				</div>
			</div>
		</div>
	</div>

	<!-- Highlight Section: High-Pass AI Prompt Studio -->
	<div class="card-base p-5 sm:p-6">
		<div class="flex flex-wrap items-center justify-between gap-2 mb-4">
			<div>
				<div class="font-mono text-[0.7rem] uppercase tracking-widest text-[var(--primary)] font-semibold">
					Bonus · High-Pass Prompt Studio
				</div>
				<h2 class="text-base sm:text-lg font-bold text-90 mt-0.5">
					2027 高过审率 AI 红包封面提示词工坊（一键复制 / 自动填表）
				</h2>
				<p class="text-xs text-50 mt-0.5">
					已内置「3:4 竖构图 + 上下安全区留白 + 无假按钮/无文字水印」避坑约束，直接丢给即梦 / Midjourney / Nano Banana 出图。
				</p>
			</div>
		</div>

		<div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
			{#each promptPresets as preset}
				<div class="rounded-2xl border border-[var(--card-border)] bg-[var(--surface-subtle)] p-4 flex flex-col justify-between">
					<div>
						<div class="flex items-center justify-between gap-2 mb-2">
							<div class="flex items-center gap-2">
								<span class={`w-3.5 h-3.5 rounded-full bg-gradient-to-br ${preset.previewGradient} ring-1 ring-black/10`}></span>
								<span class="font-bold text-sm text-90">{preset.title}</span>
							</div>
							<span class="shrink-0 whitespace-nowrap text-[0.68rem] font-mono px-2 py-0.5 rounded bg-[var(--primary-soft)] text-[var(--primary)] font-medium">
								{preset.tag}
							</span>
						</div>
						<div class="text-[0.7rem] font-mono text-50 mb-2">适配：{preset.tools}</div>
						<p class="text-xs text-75 leading-relaxed font-mono bg-[var(--card-bg)] border border-[var(--card-border)] rounded-xl p-2.5 line-clamp-3">
							{preset.prompt}
						</p>
					</div>
					<div class="mt-3 flex items-center gap-2">
						<button
							type="button"
							onclick={() => copyPrompt(preset)}
							class="flex-1 h-8 rounded-lg text-xs font-semibold bg-[var(--primary)] text-white hover:opacity-90 transition-opacity"
						>
							{copiedPromptId === preset.id ? "✓ 已复制 Prompt" : "复制提示词"}
						</button>
						<button
							type="button"
							onclick={() => applyPromptToProof(preset)}
							class="h-8 px-3 rounded-lg text-xs font-medium bg-[var(--card-bg)] hover:bg-[var(--primary-soft)] text-75 hover:text-[var(--primary)] border border-[var(--card-border)] transition-colors"
						>
							填入下方证明
						</button>
					</div>
				</div>
			{/each}
		</div>
	</div>

	<!-- Step 03: AI Material & Copyright Proof PDF Generator -->
	<div class="card-base p-5 sm:p-6">
		<div class="mb-4">
			<div class="font-mono text-[0.7rem] uppercase tracking-widest text-[var(--primary)] font-semibold">
				Step 03 · Proof Document
			</div>
			<h2 class="text-base sm:text-lg font-bold text-90 mt-0.5">
				《封面素材来源与 AI 生成说明》一键生成 A4 PDF
			</h2>
			<p class="text-xs text-50 mt-0.5">
				提审 AI 封面经常需要提交原创与素材来源证明，填完一键生成规范 A4 文档（自动附带你的封面原图）。
			</p>
		</div>

		<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
			<label class="block">
				<span class="block text-xs font-medium text-75 mb-1">封面作品名称</span>
				<input
					type="text"
					bind:value={coverTitle}
					class="w-full h-9 px-3 rounded-xl text-xs sm:text-sm bg-[var(--surface-subtle)] border border-[var(--card-border)] text-90 focus:outline-none focus:border-[var(--primary)]"
				/>
			</label>
			<label class="block">
				<span class="block text-xs font-medium text-75 mb-1">定制主体 / 公众号名称</span>
				<input
					type="text"
					bind:value={creatorName}
					class="w-full h-9 px-3 rounded-xl text-xs sm:text-sm bg-[var(--surface-subtle)] border border-[var(--card-border)] text-90 focus:outline-none focus:border-[var(--primary)]"
				/>
			</label>
			<label class="block">
				<span class="block text-xs font-medium text-75 mb-1">使用的 AI 工具 / 模型</span>
				<input
					type="text"
					bind:value={aiToolName}
					class="w-full h-9 px-3 rounded-xl text-xs sm:text-sm bg-[var(--surface-subtle)] border border-[var(--card-border)] text-90 focus:outline-none focus:border-[var(--primary)]"
				/>
			</label>
			<label class="block">
				<span class="block text-xs font-medium text-75 mb-1">声明日期</span>
				<input
					type="date"
					bind:value={docDate}
					class="w-full h-9 px-3 rounded-xl text-xs sm:text-sm bg-[var(--surface-subtle)] border border-[var(--card-border)] text-90 focus:outline-none focus:border-[var(--primary)]"
				/>
			</label>
			<label class="block md:col-span-2">
				<span class="block text-xs font-medium text-75 mb-1">AI 生成提示词（Prompt）</span>
				<textarea
					rows="2"
					bind:value={aiPrompt}
					class="w-full p-3 rounded-xl text-xs sm:text-sm bg-[var(--surface-subtle)] border border-[var(--card-border)] text-90 focus:outline-none focus:border-[var(--primary)]"
				></textarea>
			</label>
			<label class="block md:col-span-2">
				<span class="block text-xs font-medium text-75 mb-1">创作与人工二次修改过程说明</span>
				<textarea
					rows="3"
					bind:value={editProcess}
					class="w-full p-3 rounded-xl text-xs sm:text-sm bg-[var(--surface-subtle)] border border-[var(--card-border)] text-90 focus:outline-none focus:border-[var(--primary)]"
				></textarea>
			</label>
		</div>

		<div class="mt-4 flex flex-wrap items-center gap-3">
			<button
				type="button"
				onclick={generateProofPdfWindow}
				class="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl bg-[var(--primary)] text-white text-sm font-semibold hover:opacity-90 transition-all active:scale-[0.98]"
			>
				<span>生成《AI 素材来源说明》并另存为 PDF</span>
			</button>
			<span class="text-xs text-50">
				完全在本地浏览器生成，不收集任何提示词或原图数据。
			</span>
		</div>
	</div>
</div>

<style>
	.coin-spin {
		animation: coin-flip 0.7s cubic-bezier(0.4, 0, 0.2, 1) forwards;
	}

	@keyframes coin-flip {
		0% {
			transform: translateX(-50%) rotateY(0deg) scale(1);
		}
		50% {
			transform: translateX(-50%) rotateY(540deg) scale(1.16);
		}
		100% {
			transform: translateX(-50%) rotateY(1080deg) scale(0.92);
		}
	}
</style>
