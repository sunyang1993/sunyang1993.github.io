export interface AffiliateItem {
	id: string;
	name: string;
	badge: string;
	tagline: string;
	description: string;
	highlights: string[];
	ctaText: string;
	/** 替换为你申请通过后的专属 Affiliate 返佣链接 */
	url: string;
	/** 为 true 时自动附加 rel="sponsored nofollow noopener noreferrer" 并展示合规披露 */
	isAffiliate: boolean;
	icon: string;
	group: "vps" | "paas" | "bundle";
}

export interface ServiceTier {
	id: string;
	name: string;
	badge: string;
	price: string;
	priceNote: string;
	summary: string;
	recommended?: boolean;
	deliverables: string[];
	suitableFor: string;
	turnaround: string;
	ctaText: string;
	ctaUrl: string;
	external?: boolean;
}

export interface DigitalProductItem {
	name: string;
	platform: string;
	price: string;
	description: string;
	url: string;
	badge: string;
}

/**
 * 集中式变现与合规联盟配置
 * ------------------------------------------------------------
 * 后续拿到专属链接后，只需要修改本文件里的 URL，全站文章与 /services 页自动生效：
 * 1. DigitalOcean / Vultr / Hetzner / Railway：替换为你的官方 Affiliate Referral URL
 * 2. mianbaoduoUrl：替换为你的面包多创作者主页链接（审核通过后）
 * 3. bookingFormUrl：替换为你的飞书问卷 / 金数据预约表单链接
 */
export const monetizationLinks = {
	afdianUrl: "https://ifdian.net/a/sunyangai",
	mianbaoduoUrl: "https://mbd.pub/", // TODO: 替换为你的面包多创作者主页链接，例如 https://mbd.pub/o/author-xxxx
	bookingFormUrl: "https://ifdian.net/a/sunyangai", // TODO: 替换为你的飞书预约表单链接，或保持爱发电私信/赞助入口
	githubUrl: "https://github.com/sunyang1993",
	wechatAccount: "AI价值内容服务",
};

export const affiliateDisclosure =
	"透明声明：以下部分云服务或工具链接包含官方联盟推广（Affiliate）返佣，通过链接注册不会增加你的任何费用（部分平台还会赠送额外试用金），感谢支持本站持续产出开源与 AI 实战内容。";

export const affiliateItems: Record<string, AffiliateItem> = {
	digitalocean: {
		id: "digitalocean",
		name: "DigitalOcean",
		badge: "开发者首选 VPS",
		tagline: "适合部署 Coolify / Dokploy / Dify / OpenWebUI",
		description:
			"文档清晰、镜像丰富、按小时计费，非常适合快速验证开源自托管项目与个人 SaaS 后端。",
		highlights: ["新用户常见 $200 试用金", "一键 Docker / Ubuntu 镜像", "全球多区域节点稳定"],
		ctaText: "查看试用优惠",
		// TODO: 替换为你的 DigitalOcean Referral 链接
		url: "https://www.digitalocean.com/",
		isAffiliate: true,
		icon: "material-symbols:cloud-done-outline-rounded",
		group: "vps",
	},
	vultr: {
		id: "vultr",
		name: "Vultr",
		badge: "高性价比多节点",
		tagline: "全球 30+ 机房，按需开关机测试不心疼",
		description:
			"支持东京、新加坡、硅谷等丰富机房，适合部署轻量自托管服务、监控告警与海外边缘节点。",
		highlights: ["通过链接注册领 $300 试用金", "低配节点月付门槛低，支持快照", "按小时计费随时销毁"],
		ctaText: "领 $300 试用金",
		// 限时 Give $300, Get $100 链接（备用普通链接：https://www.vultr.com/?ref=9945433）
		url: "https://www.vultr.com/?ref=9945440-9J",
		isAffiliate: true,
		icon: "material-symbols:dns-outline",
		group: "vps",
	},
	railway: {
		id: "railway",
		name: "Railway",
		badge: "零运维 PaaS",
		tagline: "连 GitHub 仓库自动构建部署，省去手配 Nginx/HTTPS",
		description:
			"不想折腾 Linux 运维时的高效替代方案，内置 PostgreSQL / Redis / 定时任务与自动 SSL。",
		highlights: ["通过链接注册送 $20 试用金", "Git Push 自动部署", "内置数据库与日志面板"],
		ctaText: "领 $20 试用金起步",
		url: "https://railway.com?referralCode=zLSCLV",
		isAffiliate: true,
		icon: "material-symbols:rocket-launch-outline-rounded",
		group: "paas",
	},
	resourceBundle: {
		id: "resourceBundle",
		name: "开源神器与 AI 实战速查包",
		badge: "本站配套资料",
		tagline: "24 张高清架构图 + 一键命令手册 + 可复用配置模板",
		description:
			"把本站实测跑通的开源部署清单、AI 编程工作流与排障命令整理成开箱即用资料包，省去反复查文档的时间。",
		highlights: ["持续同步最新实战模板", "包含 Docker Compose 与排障清单", "支持微信/支付宝获取"],
		ctaText: "前往爱发电获取",
		url: monetizationLinks.afdianUrl,
		isAffiliate: false,
		icon: "fa6-solid:bolt",
		group: "bundle",
	},
};

export type AffiliateGroupKey = "vps" | "ai-workflow" | "self-hosted" | "default";

const groupPresets: Record<AffiliateGroupKey, string[]> = {
	vps: ["digitalocean", "vultr", "resourceBundle"],
	"self-hosted": ["digitalocean", "railway", "resourceBundle"],
	"ai-workflow": ["railway", "digitalocean", "resourceBundle"],
	default: ["digitalocean", "resourceBundle"],
};

/**
 * 根据文章 frontmatter、slug、tags、category 自动挑选最匹配的 2-3 个推荐项
 */
export function resolveAffiliateItems(params: {
	slug: string;
	tags?: string[];
	category?: string | null;
	affiliateGroup?: string;
	hideAffiliate?: boolean;
}): { items: AffiliateItem[]; group: AffiliateGroupKey } | null {
	if (params.hideAffiliate) return null;

	const explicit = params.affiliateGroup as AffiliateGroupKey | undefined;
	if (explicit && explicit in groupPresets) {
		return {
			group: explicit,
			items: groupPresets[explicit].map((id) => affiliateItems[id]).filter(Boolean),
		};
	}

	const haystack = [
		params.slug,
		params.category || "",
		...(params.tags || []),
	]
		.join(" ")
		.toLowerCase();

	if (/(vps|gcp|tunnel|proxy|gateway|k8s|nginx|infra|server)/.test(haystack)) {
		return {
			group: "vps",
			items: groupPresets.vps.map((id) => affiliateItems[id]).filter(Boolean),
		};
	}

	if (
		/(self-hosted|coolify|dokploy|minio|s3|postgres|sqlite|observability|openwebui|ragflow|dify|n8n|docker)/.test(
			haystack,
		)
	) {
		return {
			group: "self-hosted",
			items: groupPresets["self-hosted"]
				.map((id) => affiliateItems[id])
				.filter(Boolean),
		};
	}

	if (
		/(ai|agent|mcp|llm|claude|codex|gemini|chatgpt|workflow|skill|coding)/.test(
			haystack,
		)
	) {
		return {
			group: "ai-workflow",
			items: groupPresets["ai-workflow"]
				.map((id) => affiliateItems[id])
				.filter(Boolean),
		};
	}

	return {
		group: "default",
		items: groupPresets.default.map((id) => affiliateItems[id]).filter(Boolean),
	};
}

export const serviceTiers: ServiceTier[] = [
	{
		id: "self-hosted-deploy",
		name: "开源软件私有化部署",
		badge: "省心落地",
		price: "¥800 起",
		priceNote: "按单次系统复杂度报价（通常 ¥800 - ¥2,500）",
		summary:
			"帮个人或小微团队把热门开源神器稳定跑在自己的云服务器上，省去每年几千到数万元的商业 SaaS 订阅费。",
		deliverables: [
			"支持 Dify / RAGFlow / OpenWebUI / Coolify / Dokploy / NocoBase / Uptime Kuma 等主流开源项目",
			"完整配置 Docker Compose、域名解析、自动 HTTPS 证书与基础防火墙加固",
			"配置数据卷自动备份策略与基础监控告警",
			"交付可读运维手册 + 7 天远程排障支持",
		],
		suitableFor: "需要私有化知识库、内部系统或自建效率工具，但不想花几天踩坑配环境的小团队与独立开发者",
		turnaround: "1 - 3 个工作日",
		ctaText: "预约部署评估",
		ctaUrl: monetizationLinks.bookingFormUrl,
		external: true,
	},
	{
		id: "ai-automation",
		name: "AI 自动化流水线代搭",
		badge: "最受欢迎",
		price: "¥1,800 起",
		priceNote: "按工作流节点数与定制深度报价（通常 ¥1,800 - ¥5,000）",
		summary:
			"面向一人公司、技术博主与小微团队，把重复的选题抓取、资料整理、多平台草稿生成或企业知识库问答改造成半自动/全自动流水线。",
		recommended: true,
		deliverables: [
			"梳理现有业务流程，设计可落地的 AI Agent / n8n / Dify / 脚本编排方案",
			"私有部署在你自己的电脑或服务器上，数据与 API Key 完全自主可控",
			"支持对接公众号草稿排版、博客同步、飞书/钉钉通知或内部知识库检索",
			"1 对 1 远程演示交付 + 完整配置文档 + 14 天调优维护",
		],
		suitableFor: "想用 AI 真正替代每天 2-3 小时机械重复劳动的内容创作者、一人公司与中小企业主",
		turnaround: "3 - 7 个工作日",
		ctaText: "预约需求沟通",
		ctaUrl: monetizationLinks.bookingFormUrl,
		external: true,
	},
	{
		id: "tech-advisory",
		name: "架构诊断与降本顾问",
		badge: "按需定制",
		price: "¥1,200 / 次",
		priceNote: "或按月技术顾问合作（具体面议）",
		summary:
			"针对 AI 应用落地选型、云资源降本增效、CI/CD 自动化与线上排障，提供直接可执行的工程方案与代码级评审。",
		deliverables: [
			"60 - 90 分钟深度架构/排障语音或腾讯会议诊断",
			"输出书面《技术选型与落地方案 / 成本优化清单》",
			"涵盖模型路由、向量检索、自托管基础设施与可观测性最佳实践",
			"交付后 7 天内文字答疑跟进",
		],
		suitableFor: "准备上线 AI 产品、想重构研发提效链路或遇到棘手工程瓶颈的技术负责人与创业团队",
		turnaround: "预约后 48 小时内安排",
		ctaText: "联系预约时间",
		ctaUrl: monetizationLinks.bookingFormUrl,
		external: true,
	},
];

export const digitalProducts: DigitalProductItem[] = [
	{
		name: "《2026 开源效率神器与 AI 编程实战速查包》",
		platform: "爱发电",
		price: "支持即享",
		badge: "已上线",
		description:
			"包含 24 张高清架构对比图、一键部署命令手册与可复用配置模板，随博客实战文章持续更新。",
		url: monetizationLinks.afdianUrl,
	},
	{
		name: "面包多数字工具铺（一键部署脚本 / AI Skill 配置包）",
		platform: "面包多",
		price: "¥19 - ¥99",
		badge: "持续上新",
		description:
			"面向开发者与效率用户的单品工具包：热门开源 Docker Compose 避坑包、AI Coding Agent Skills 模板与实战资料。",
		url: monetizationLinks.mianbaoduoUrl,
	},
];

export const deliverySteps = [
	{
		step: "01",
		title: "明确需求与边界",
		desc: "通过预约表单或私信说明你的目标场景、现有服务器/工具条件与期望上线时间，免费做 15 分钟可行性初判。",
	},
	{
		step: "02",
		title: "确认方案与透明报价",
		desc: "输出清晰的交付清单、工期与一口价报价，无隐形加价；确认后支付 50% 启动定金开始实施。",
	},
	{
		step: "03",
		title: "私有环境实施与联调",
		desc: "全程在你自有服务器或本地环境部署联调，所有账号、密钥与业务数据 100% 归你本人所有。",
	},
	{
		step: "04",
		title: "验收交付与售后护航",
		desc: "1 对 1 演示跑通全流程并移交运维/使用文档，确认验收后付尾款，进入 7~14 天免费排障期。",
	},
];

export const serviceFaqs = [
	{
		q: "我没有服务器或不懂 Linux，可以做私有化部署吗？",
		a: "完全可以。我会先根据你的实际访问量和预算给出高性价比云主机选型建议（通常每月 30-100 元即可起步），协助你以自己的账号开通后再进行部署。",
	},
	{
		q: "AI 自动化流水线的数据和 API Key 安全吗？",
		a: "所有工作流与脚本全部运行在你自己的服务器或本机上，使用你自己的模型 API Key，不经过任何第三方中转留存。",
	},
	{
		q: "哪些类型的需求不承接？",
		a: "本站仅承接合法合规的开源软件部署、效率自动化与工程技术咨询。不承接任何违法违规、灰产爬虫、绕过平台风控/访问控制或侵权类定制需求。",
	},
];
