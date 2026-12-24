---
title: 博客写作与发布速查指南
published: 2026-12-23
description: "如何新建文章、插入图片、使用提示框与代码块，以及推送自动部署到 GitHub Pages。"
image: ""
tags: ["Fuwari", "指南"]
category: 指南
draft: false
---

这篇笔记记录日常写文章和发布博客的常用操作，后续不想公开显示时把顶部的 `draft: false` 改为 `draft: true` 即可隐藏。

## 1. 新建一篇文章

在博客目录下执行：

```bash
pnpm new-post my-first-article
```

会自动在 `src/content/posts/` 下生成带 Front-matter 模板的 Markdown 文件：

```yaml
---
title: 文章标题
published: 2026-12-24
description: '文章摘要，会显示在首页卡片上'
image: './cover.png' # 可选封面图
tags: ['标签1', '标签2']
category: 分类名
draft: false
---
```

## 2. 本地实时预览

```bash
pnpm dev
```

打开终端提示的 `http://localhost:4321/` 即可边写边看效果。

## 3. 推送即自动上线

写完保存后执行：

```bash
git add .
git commit -m "post: 新文章标题"
git push
```

GitHub Actions 会自动执行 `pnpm build`（编译静态页并生成全文搜索索引）并部署到 GitHub Pages。

## 4. 常用增强语法示例

:::tip
Fuwari 原生支持 `note`、`tip`、`important`、`warning`、`caution` 五种提示框！
:::

:::note
如果要给文章配本地图片，推荐新建同名目录（如 `src/content/posts/my-post/index.md` 和 `cover.png`），文章里直接用 `./cover.png` 引用即可。
:::
