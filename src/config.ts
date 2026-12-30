import type {
	ExpressiveCodeConfig,
	LicenseConfig,
	NavBarConfig,
	ProfileConfig,
	SiteConfig,
} from "./types/config";
import { LinkPreset } from "./types/config";

export const siteConfig: SiteConfig = {
	title: "SunYang 的技术笔记",
	subtitle: "AI 编程工具、工程效率与系统架构实践",
	lang: "zh_CN",
	themeColor: {
		hue: 210, // Tech cyan-blue theme color
		fixed: false, // Allow visitors to customize hue
	},
	banner: {
		enable: false,
		src: "assets/images/banner.jpg",
		position: "center",
		credit: {
			enable: false,
			text: "",
			url: "",
		},
	},
	toc: {
		enable: true,
		depth: 3,
	},
	favicon: [],
};

export const navBarConfig: NavBarConfig = {
	links: [
		LinkPreset.Home,
		LinkPreset.Archive,
		{
			name: "红包工具",
			url: "/tools/redcover/",
		},
		{
			name: "服务",
			url: "/services/",
		},
		LinkPreset.About,
		{
			name: "GitHub",
			url: "https://github.com/sunyang1993",
			external: true,
		},
		{
			name: "爱发电",
			url: "https://ifdian.net/a/sunyangai",
			external: true,
		},
	],
};

export const profileConfig: ProfileConfig = {
	avatar: "assets/images/avatar.jpg",
	name: "SunYang",
	bio: "专注 AI 编程工作流、工程效率与系统排障实践｜已入驻爱发电（AI价值内容服务）。",
	links: [
		{
			name: "GitHub",
			icon: "fa6-brands:github",
			url: "https://github.com/sunyang1993",
		},
		{
			name: "爱发电",
			icon: "fa6-solid:bolt",
			url: "https://ifdian.net/a/sunyangai",
		},
	],
};

export const licenseConfig: LicenseConfig = {
	enable: true,
	name: "CC BY-NC-SA 4.0",
	url: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
};

export const expressiveCodeConfig: ExpressiveCodeConfig = {
	theme: "github-dark",
};
