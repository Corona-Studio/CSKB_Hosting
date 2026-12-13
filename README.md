# CSKB_Hosting [![Deploy](https://github.com/Corona-Studio/CSKB_Hosting/actions/workflows/deploy.yml/badge.svg)](https://github.com/Corona-Studio/CSKB_Hosting/actions/workflows/deploy.yml)

日冕知识库（Corona Studio Knowledge Base）静态站点宿主工程，基于 **Astro 7**、**Tailwind CSS v4**、**Pagefind** 与 **Marathon 设计系统** 构建，支持一键部署至 **Cloudflare Pages**、GitHub Pages 与 Vercel。

## 环境要求

- Node.js `>= 22.12.0`（推荐 `24.x`）
- `pnpm` `12.x`（项目通过 `packageManager` 声明版本）

```bash
corepack enable
git submodule update --init --recursive
pnpm install
```

## 常用命令

| 命令                               | 说明                                                            |
| ---------------------------------- | --------------------------------------------------------------- |
| `pnpm dev` / `pnpm docs:dev`       | 启动 Astro 本地开发服务器                                       |
| `pnpm build` / `pnpm docs:build`   | 执行纯静态构建 (`dist/`) 并生成 Pagefind 全文检索索引           |
| `pnpm preview` / `pnpm docs:serve` | 使用 Astro 预览本地构建产物                                     |
| `pnpm cf:dev`                      | 使用 Wrangler 在本地模拟 Cloudflare Pages 运行环境              |
| `pnpm cf:deploy`                   | 将 `dist/` 直接发布至 Cloudflare Pages                          |
| `pnpm quality`                     | 运行格式检查、Astro/TS 类型检查、Oxlint、单元测试与完整静态构建 |

## 部署到 Cloudflare Pages

### 方式一：Cloudflare Pages Git 集成

1. 在 Cloudflare Dashboard 中新建 Pages 项目并关联 `Corona-Studio/CSKB_Hosting`（确保开启 Git submodules 拉取，`docs` 子模块使用公共 HTTPS 地址）。
2. 构建配置：
   - **Build command**: `pnpm build`
   - **Build output directory**: `dist`
   - **Environment variables**: `NODE_VERSION = 24`
3. 站点内置 `public/_headers`、`public/_redirects`、`404.html`（兼容旧 `.html` 路由自动重定向）与 `wrangler.jsonc`（`pages_build_output_dir: ./dist`）。

### 方式二：GitHub Actions（`.github/workflows/cloudflare-pages.yml`）

在仓库 Secrets 中配置 `CLOUDFLARE_API_TOKEN` 与 `CLOUDFLARE_ACCOUNT_ID`，并设置仓库变量 `CF_PAGES_ENABLED = true`（可选 `CF_PAGES_PROJECT`，默认 `cskb`）即可在推送 `master` 时自动发布至 Cloudflare Pages。

## 目录结构

```text
CSKB_Hosting/
├── docs/                   # Git 子模块 (Corona-Studio/docs)
│   ├── content/            # 多语言 Markdown 文档 (zhCN / enUS / zhTW / ruRU)
│   ├── meta/               # 框架无关 JSON 元数据 (locales / navigation / team / links)
│   └── public/             # 文档图片、字体等静态资源
├── public/                 # 宿主静态资源 (_headers / _redirects / CNAME / assets)
├── src/
│   ├── components/         # Marathon 页面与文档工作台组件
│   ├── integrations/       # docs/public 挂载集成
│   ├── layouts/            # 公共布局与反 FOUC / ClientRouter 逻辑
│   ├── lib/                # 文档索引、导航树、Git 更新时间与跨语言路由解析
│   ├── pages/              # 静态路由、404、sitemap 与 llms.txt 端点
│   ├── plugins/            # 自定义 Remark / Rehype 文档增强插件
│   ├── scripts/            # WebGL 背景、Command Palette 搜索与页面交互控制器
│   └── styles/             # Marathon 主题令牌、全局与排版样式
├── astro.config.mjs        # Astro 静态配置
└── wrangler.jsonc          # Cloudflare Pages 配置
```
