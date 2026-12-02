# 数字探险岛 · NumberLogicQuest

5–7 岁数字逻辑学习平台：400 道图文互动题，手机优先的单页应用，带进度保存；支持 A4 打印练习卷。
部署结构照抄脊柱锻炼项目（Resumetraining）：GitHub 同步 + GitHub Actions
部署到 Cloudflare（Worker + D1 数据库），同时可部署到 GitHub Pages。

## 功能

- **首页**：大标题“数字探险岛”、10 个模块卡片（带进度星星）、今日任务、总进度环
- **做题页**：一次一题，大图大按钮；答对有星星 + 鼓励动画（纯 CSS，无音效文件）；
答错不扣分、给提示可再试；支持“家长提示”按钮
- **家长页**：400 题清单（答对/答错/未做/星星）、各模块正确率、按最弱模块给学习建议
- **打印练习**：首页“🖨️ 打印练习卷（A4）”入口，可按模块选、切换练习卷/答案卷两种模式，调用 window.print()；另有独立打印清单（见下）
- **进度保存**：优先 localStorage（key：`number-logic-quest-progress-v1`），同时尝试同步到
Worker `/api/progress`（D1）；无后端或请求失败时静默 fallback 到 localStorage，
页面绝不因 API 失败而报错
- **无登录、无个人信息**：不收集孩子姓名、照片等；`device_id` 只是本机随机串

## 题库结构

`src/data/`：`types.ts`（类型 + 模块定义）+ `m01.ts` … `m10.ts`（每模块 40 题）+
`questions.ts`（汇总 400 题）。

10 个模块 × 40 题 = 400 题（2026-11-30 由 100 题扩到 200 题，2026-12-01 再扩到 400 题，旧 200 题一题未改，新增 Q21–Q40）。
每模块内 Q01–Q03/Q11–Q13/Q21–Q26 是 1 星（5 岁能做），Q04–Q07/Q14–Q17/Q27–Q34 是 2 星，
Q08–Q10/Q18–Q20/Q35–Q40 是 3 星（6–7 岁挑战），即每模块 1 星×12、2 星×16、3 星×12
（M01/M05/M06 因星级修正略有不同，总量 1 星 118、2 星 159、3 星 123）：

| 模块 | 名称 | 内容 |
| --- | --- | --- |
| 1 | 密码锁大作战 🔐 | 缺失数字、单双数、数列规律 |
| 2 | 藏宝图方向课 🗺️ | 左右方向、走格子、迷宫路线 |
| 3 | 机关规律站 🔁 | 颜色/形状/数字规律、找捣乱者 |
| 4 | 小侦探找线索 🔍 | 排除法、找不同、按线索找人找物 |
| 5 | 分宝藏公平会 ⚖️ | 平均分、多退少补、怎么分才公平 |
| 6 | 探险小卖部 🛒 | 够不够买、找零、搭配最划算 |
| 7 | 时间大作战 🕐 | 先后顺序、钟表整点/半点、星期推算 |
| 8 | 图形拼搭工坊 🔺 | 图形拼合、分类标准、影子配对 |
| 9 | 加减大冒险 ➕ | 背包容量、队伍人数、两步故事加减 |
| 10 | 终极宝藏推理 🏆 | 多条件排序、多步推理、真假判断 |

每题结构：`id`（如 M01-Q01）、`module`、`level`（1–3 星）、`title`、`story`（2–3 句小剧情）、
`visual`（emoji/数字卡片，用代码渲染，不依赖外网图片）、`question`、`options`（3–4 个）、
`answer`（选项下标）、`hint`（家长提示）、`explain`（答对鼓励 + 为什么）、`skill`（能力标签）。

## 图例说明

题目里的图有两种，规范如下：

- **text 多行图**（`visual: { type: 'text', text: '...' }`）：一段文字图示，换行分行显示，
如 `'第一排：🌳 💧 ⛰️\n第二排：🧭 🌸 💎'`。用于简单的方向、路线示意，图里是什么样、就按什么样读。
- **grid 格子表**（`visual: { type: 'grid', rows: [[...]], start: [行, 列] | null }`）：渲染成一张
带行号列号的格子表。**第 1 行在最上面**，行从上往下数、列从左往右数（给孩子看的行列号从 1 开始；
代码里 `start` 的行列下标从 0 开始）。**起点格高亮**，显示 🧑‍🚀 + “起点”标注，起点格本身是 🧭。
**上下左右以表格为准**：向上 = 行号变小（往上一行），向下 = 行号变大，向左/向右 = 列号减 1/加 1。

M02 藏宝图方向课的 6 道格子题已改成 grid：

| 题号 | 类型 | 说明 |
| --- | --- | --- |
| M02-Q04、Q08、Q10 | 按指令走格子（`start` 非空） | story 里有“先向右走 N 格，再向上走 N 格……”的移动指令，从起点格 🧭 出发逐步走，落点即答案 |
| M02-Q11、Q14、Q20 | 行列定位（`start` 为 `null`） | 没有起点、不用走格子，只数宝藏在第几行第几列 |

## 教育依据

题目设计参考五个真实通用框架，**不虚构学校或课程名**：

- **蒙台梭利**：具体操作、感官体验——先摆实物再认数字
- **瑞吉欧**：用情景故事提问，鼓励孩子说出“为什么”
- **HighScope 主动学习**：孩子通过选择、操作、复述主动建构
- **新加坡数学 CPA**：具体（实物）→ 图示（图画）→ 抽象（算式）三步
- **中国《3-6岁儿童学习与发展指南》**数学认知目标

## 技术栈（与健康项目一致）

- 前端：Vite + React 18 + TypeScript，手机优先单页应用，中文界面
- 后端：Cloudflare Workers（`src/worker.ts`，无框架，直接处理 `/api/*`，其余路径回退到静态资源）
- 数据库：Cloudflare D1（SQLite），表：`progress`（id, device_id, module, question_id, correct, answered_at），迁移在 `migrations/0001_progress.sql`
- 离线备用：localStorage 兜底；部署后 D1 用于多设备同步
- 部署：GitHub Actions（`.github/workflows/deploy.yml` 推 main 自动跑 D1 迁移并部署到 Cloudflare；
`pages.yml` 部署到 GitHub Pages）

## A4 打印（纸质练习卷）

两种用法，二选一：

1. **应用内打印**：打开应用 → 首页“🖨️ 打印练习卷（A4）”→ 选岛屿（单个模块或全部 10 个）→
选“练习卷（不含答案）”或“答案卷（含答案+推理）”→ 点打印。打印样式（`src/index.css` 的
`@media print`）会隐藏导航/按钮/进度环等屏幕控件，只留题目；题目卡片 `break-inside: avoid`，
一道题不会被劈成两半；题干 ≥14pt、选项 ≥12pt。
2. **独立打印清单**：跑生成脚本（从题库源文件直接生成，不手工改清单）：

```bash
node scripts/generate-print-list.mjs [输出路径]
# 默认输出到 ~/workspace/goals/5/files/shu-zi-tan-xian-dao-400-ti-qing-dan.html
```

打开生成的 HTML，顶部有两个按钮：“🖨️ 打印练习卷”只打印 400 题练习卷部分
（选项前是 ☐ 框、题后留答题横线，不含答案）；“🖨️ 打印答案”只打印文末
“家长答案与讲解”章节（400 条答案+一句话推理）。@page A4，页脚有页码。

页数（实测）：每个模块约 20 页 A4，
练习卷 400 题共 203 页；答案卷 33 页。一次只印一个模块约 20 页。

## 本地运行

```bash
npm install
npm run dev # http://localhost:5173，/api 会代理到本地 Worker（需另开 wrangler）
npm run build # 生成 dist/
```

题库自查（结构、难度分布、加减验算、数数与图示一致、规律唯一性）：

```bash
node scripts/verify-questions.mjs
```

本地预览 Worker（含 D1 本地库）：

```bash
npx wrangler dev
```

## 部署到 Cloudflare（首次，约 10 分钟）

1. 新建 GitHub 仓库（见下方“待 John 确认”），把本项目推到 `main` 分支。
2. D1 数据库已建出（2026-11-30，`numberlogic-db`，ID 已填入 `wrangler.toml`），**不要新建**。如需本地迁移：
```bash
npx wrangler d1 migrations apply numberlogic-db --local
```
3. 在 GitHub 仓库 Settings → Secrets and variables → Actions 里加两个 Secrets（与健康项目相同）：
- `CLOUDFLARE_API_TOKEN`：Cloudflare 后台 → My Profile → API Tokens → Create Token，用 **Edit Cloudflare Workers** 模板；不要把 token 写进任何文件
- `CLOUDFLARE_ACCOUNT_ID`：Cloudflare 后台右侧 Account ID
4. 推到 `main` 分支，GitHub Actions 会自动：`npm ci` → `npm run build` → `wrangler d1 migrations apply --remote` → `wrangler deploy`。
5. 部署后打开 Cloudflare 给的 `*.workers.dev` 地址即可使用；GitHub Pages 地址为 `https://<用户名>.github.io/NumberLogicQuest/`。

免费级够用：D1 免费 5GB、每天 500 万次读；Workers 每天 10 万次请求；个人使用远不到上限。

## 文件结构

```
NumberLogicQuest/
├──.github/workflows/deploy.yml # 推 main 自动部署 + D1 迁移
├──.github/workflows/pages.yml # 推 main 自动部署到 GitHub Pages
├── migrations/0001_progress.sql # progress 表
├── scripts/verify-questions.mjs # 题库自查脚本
├── src/
│ ├── App.tsx # 首页 / 做题页 / 家长页
│ ├── api.ts # localStorage + /api/progress 同步（静默 fallback）
│ ├── worker.ts # Cloudflare Worker：/api/* + 静态资源回退
│ ├── data/
│ │ ├── types.ts # 题型、模块定义、教育依据
│ │ ├── m01.ts … m10.ts # 400 道题，每模块 40 题
│ │ └── questions.ts # 汇总
│ ├── main.tsx / index.css
└── wrangler.toml # name=numberlogicquest，D1 已填真实 ID（numberlogic-db）
```

## 待 John 确认清单

- [x] **GitHub 仓库名**：`NumberLogicQuest`（与健康项目 `Resumetraining` 同风格；如改名，需同步改 `vite.config.ts` 的 `base` 和两个 workflow）
- [x] **D1 database_id**：已建出，真实 ID 已填入 `wrangler.toml`，不要新建
- [] **域名**：待定——可用 Cloudflare 默认 `*.workers.dev`，或绑定自定义域名（与健康项目 health.996fb.cn 类似）
