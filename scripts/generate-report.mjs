// 生成空间版数据源 report.md：node scripts/generate-report.mjs [输出路径]
// 默认输出 ~/workspace/research_notes/number-logic-quest/report.md
// 从 src/data/m01..m10.ts 解析题库，按既定格式原样输出；难度分布按实际统计。
// 2026-12-02：新增 P1-2 裁定说明（M01 三位数密码为数字排列组合，非数量概念）。
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const outPath = process.argv[2] || '/home/hatch/workspace/research_notes/number-logic-quest/report.md'

function stripTs(src) {
  return src
    .replace(/import type[^\n]*\n/g, '')
    .replace(/export const (M\d+): Question\[\] =/, 'const $1 =')
    .replace(/: Question/g, '')
}

// 模块元数据（名字/emoji/简介）取自 src/data/types.ts 的 MODULES，避免手写漂移
const typesSrc = readFileSync(path.join(root, 'src', 'data', 'types.ts'), 'utf8')
const modules = [...typesSrc.matchAll(/\{\s*id:\s*(\d+),\s*name:\s*'([^']*)',\s*emoji:\s*'([^']*)',\s*color:\s*'[^']*',\s*desc:\s*'([^']*)'/g)]
  .map((m) => ({ id: Number(m[1]), name: m[2], emoji: m[3], desc: m[4] }))
  .sort((a, b) => a.id - b.id)
if (modules.length !== 10) throw new Error(`MODULES 解析失败，得到 ${modules.length} 个`)

const all = []
for (let mod = 1; mod <= 10; mod++) {
  const name = 'M' + String(mod).padStart(2, '0')
  const src = stripTs(readFileSync(path.join(root, 'src', 'data', `${name.toLowerCase()}.ts`), 'utf8'))
  const qs = new Function(`${src}; return ${name}`)()
  if (!Array.isArray(qs) || qs.length !== 40) throw new Error(`${name}: 应为 40 题，实际 ${qs?.length}`)
  all.push({ mod, qs })
}

const levelsOf = (qs) => [1, 2, 3].map((l) => qs.filter((q) => q.level === l).length)
const totals = [0, 0, 0]
const perMod = all.map(({ mod, qs }) => {
  const lv = levelsOf(qs)
  lv.forEach((n, i) => (totals[i] += n))
  return { mod, lv }
})
const distStr = (lv) => `1星×${lv[0]}、2星×${lv[1]}、3星×${lv[2]}`

const stars = (l) => '⭐'.repeat(l)
const letters = ['A', 'B', 'C', 'D']

function renderVisual(v) {
  if (v.type === 'items' || v.type === 'numbers' || v.type === 'sequence') {
    return `- 图例（${v.type}）：${v.items.join(' ')}`
  }
  if (v.type === 'text') {
    return `- 图例（多行文本，换行必须保留，每行一行）：\n` +
      v.text.split('\n').map((line) => `  ${line}`).join('\n')
  }
  if (v.type === 'grid') {
    const head = v.start
      ? '格子表：带边框表格，左侧标行号、上方标列号，第1行在最上面，起点格高亮并标 🧑‍🚀 与“起点”二字'
      : '格子表：带边框表格，左侧标行号、上方标列号，第1行在最上面'
    const rows = v.rows.map((row, i) => `  第${i + 1}行：${row.join(' ')}`).join('\n')
    const start = v.start ? `\n  起点：第${v.start[0] + 1}行第${v.start[1] + 1}列` : ''
    return `- 图例（${head}）：\n${rows}${start}`
  }
  throw new Error(`未知 visual 类型 ${JSON.stringify(v)}`)
}

function renderQuestion(q) {
  const lines = [
    `### ${q.id} · ${q.title} · ${stars(q.level)}`,
    `- 故事：${q.story}`,
    renderVisual(q.visual),
    `- 问题：${q.question}`,
    ...q.options.map((opt, i) => `- 选项${letters[i]}：${opt}${i === q.answer ? '（✅ 正确答案）' : ''}`),
    `- 提示（家长引导话术，先问孩子再引导，不直接给答案）：${q.hint}`,
    `- 解析（含“因为…所以…”推理链）：${q.explain}`,
    `- 能力点：${q.skill}`,
  ]
  return lines.join('\n')
}

const header = [
  '# 数字探险岛 · 已审定题库与功能规格（空间版数据源）',
  '',
  '> 以下为 400 道题库原文（200 道旧题 + 200 道扩题，含审计阻塞项修复后的版本）。空间内必须原样使用：不得改写任何一题的标题、故事、图例、问题、选项、答案、提示、解析；不得增删题目、不得改动答案下标；不得编造新题。另附功能规格，空间版须完整实现。',
  '',
  `## 模块（10 个，每模块 40 题；难度分布：${perMod.map(({ mod, lv }) => `M${String(mod).padStart(2, '0')}: ${distStr(lv)}`).join('；')}；总量 ${distStr(totals)}）`,
  ...modules.map((m) => `- 模块${m.id} ${m.emoji} ${m.name}：${m.desc}`),
  '规格说明：M01 的三位数密码（Q17/Q20/Q35/Q38）为数字排列组合，非数量概念；操作对象为个位数字卡片，不计入‘无超过 100 的数’的数量约束。',
  '',
]

const body = all.map(({ mod, qs }) => [
  `## M${String(mod).padStart(2, '0')}（40 题）`,
  ...qs.map(renderQuestion),
].join('\n')).join('\n\n')

const spec = [
  '## 功能规格（空间版须实现）',
  '- 首页：标题“数字探险岛”、副标题“5–7 岁小小数学家的 400 道探险任务”、今日日期、总进度环（已完成/400）、星星数、答对数、今日任务（下一道未做题）、10 个岛屿模块墙（每卡：emoji、名称、简介、已做/40 题、星星、进度条），点卡进入该模块下一道未做题。',
  '- 做题页：顶部显示模块名与第 x/40 题、40 个进度圆点；题卡含难度星星、标题、故事、图例、问题、选项按钮；点错显示“再想一想”并在答错 1 次后显示提示；答对显示表扬、解析、+1 星星；答对后出现下一题按钮。选项每次进入题目时随机打乱顺序。',
  '- Web 端宽屏（≥1024px）：内容区 1120px；顶部 sticky 导航（首页/家长报告/打印练习卷 + 星星与答对数）；做题页双栏（左题右选项，选项栏吸顶）；模块墙 4 列；家长页题清单 2 列；图例与数字卡片放大；鼠标悬停与键盘焦点样式。手机端保持单栏窄版。',
  '- 键盘操作（做题页）：按 1–4 或 A–D 选答案，Enter 下一题，H 看提示，← → 换题；做题页上方显示键盘操作提示行。',
  '- 家长报告页：总体情况（已做/400、答对、集星）、正确率最低与最高模块的建议、各岛正确率条形图、400 题清单（✅答对过/❌答错过/○没做/⭐星星数，点任意一题可跳转去做）、教育依据（蒙台梭利、瑞吉欧、HighScope、新加坡数学 CPA、《3-6岁儿童学习与发展指南》，真实框架，不虚构学校或课程名）。',
  '- 打印练习卷页：可选 10 个岛屿（全选/全不选）、练习卷（不含答案）与答案卷（含答案+推理）两种模式、打印按钮调用浏览器打印；打印时按 A4 排版，每题一框不跨页，练习卷每题带“我的答案：____”横线，答案卷每题带解析；不打印任何屏幕控件。',
  '- 进度只保存在本机浏览器（localStorage），不登录、不收集姓名、照片等个人信息。无后端、无账号。',
  '- 教育依据与题库来源：蒙台梭利、瑞吉欧、HighScope、新加坡数学 CPA、中国《3-6岁儿童学习与发展指南》，均为真实框架。',
  '- 钱币面额以实物为准：硬币只有 1 角、5 角、1 元；2 元、5 元只有纸币，没有硬币。',
].join('\n')

const out = [...header, body, '', spec, ''].join('\n')
writeFileSync(outPath, out)
console.log(`已生成 ${outPath}（400 题；总量 ${distStr(totals)}）`)
