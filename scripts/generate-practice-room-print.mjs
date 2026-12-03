// 生成练功房 A4 打印清单：node scripts/generate-practice-room-print.mjs [输出路径]
// 读内容稿 ~/workspace/research_notes/number-logic-quest/difficulty-practice-room.ts
// （60 题 PR-Q01–Q60，五组），不改内容稿、不进 src/data、不集成进 App。
// 输出一份 HTML：练习卷部分（60 题，选项前是 ☐ 框，题后留答题横线，
// 不含任何答案标记）+ 答案卷章节（60 条答案+一句话推理）。
// 与岛的练习卷同结构（practice-header / answers-header / practice-section /
// answer-chapter，按 data-print 只印其中一个章节；打印用 scripts/print-to-pdf.mjs，
// 答案卷生成时只替换 `<body data-print="practice">`，与岛的做法一致），
// 且保留同排版规范的五要素：题号、情景、问题、选项、答题空。
// 版式差异（为达成裁定的“每组一页练习单＋答案 1 页”，已在汇报里说明）：
// 岛的卡片式单栏实测每组占 2 页（10 页练习＋3 页答案），放不进 5+1；
// 练功房改用紧凑行式：每题 2 行（题号＋星级＋情景＋问题行、选项＋答题空行），标题
// 文字与问题重复故行内不另起标题行（标题保留在答案卷）；
// 无卡片边框；答案卷双栏、答案与讲解连排成一段、8.5pt（家长看）。
// 图例处理：numbers 型图例的数字在情景/问题里都已出现（脚本自查断言），
// 行内不再重复，只保留 text 型图例（Q10–Q12 的三组数）行内印出。
// 组名与方法说明取自内容稿文件头的注释（不另编方法口径）。
import { readFileSync, writeFileSync} from 'node:fs'
import path from 'node:path'
import { fileURLToPath} from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const srcPath = '/home/hatch/workspace/research_notes/number-logic-quest/difficulty-practice-room.ts'
const outPath = process.argv[2] || '/home/hatch/workspace/goals/5/files/new-version-2026-12-03/lian-gong-fang-60-ti-qing-dan-v2.html'

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
function stripTs(src) {
return src
.replace(/import type[^\n]*\n/g, '')
.replace(/export const (PRACTICE_ROOM): Question\[\] =/, 'const $1 =')
.replace(/: Question/g, '')
}

const qs = new Function(`${stripTs(readFileSync(srcPath, 'utf8'))}; return PRACTICE_ROOM`)()
if (!Array.isArray(qs) || qs.length!== 60) throw new Error(`练功房应为 60 题，实际 ${qs?.length}`)
const ids = qs.map((q) => q.id)
ids.forEach((id, i) => {
if (id!== `PR-Q${String(i + 1).padStart(2, '0')}`) throw new Error(`题号顺序异常：第 ${i + 1} 题为 ${id}`)
})
qs.forEach((q) => {
if (!Array.isArray(q.options) || q.options.length!== 3) throw new Error(`${q.id}：选项应为 3 个`)
if (q.answer < 0 || q.answer > 2) throw new Error(`${q.id}：答案下标越界`)
// numbers 型图例的数字必须已在情景/问题里出现，否则行内省略会丢信息
if (q.visual.type === 'numbers') {
const text = q.story + q.question
q.visual.items.forEach((n) => {
if (!text.includes(n)) throw new Error(`${q.id}：图例数字 ${n} 未在情景/问题中出现，不能省略图例`)
})
}
})

// 五组元数据（组名/方法说明取自内容稿文件头注释；每组 12 题）
const groups = [
{ n: 1, name: '补数对', desc: '凑成 10', method: '凑十歌：一凑九，二凑八，三凑七来四凑六，五五相凑就满十。', range: [1, 12]},
{ n: 2, name: '拆数', desc: '为凑十 / 破十拆数', method: '一位数拆成两数；两位数拆成整十数加一位数；为凑十 / 破十拆数。', range: [13, 24]},
{ n: 3, name: '凑十口算', desc: '20 以内进位加法', method: '方法：加法用凑十法——把第二个数拆开，先凑成 10 再加。', range: [25, 36]},
{ n: 4, name: '破十口算', desc: '20 以内退位减法', method: '方法：减法用破十法——把被减数拆成 10 和几，先算 10 减几，再加几。', range: [37, 48]},
{ n: 5, name: '两位数进位 / 退位过渡', desc: '两位数加一位数进位、减一位数退位', method: '方法：加法用凑十法（拆一位数凑整十），减法用破十法（拆被减数成整十数和十几）。', range: [49, 60]},
]

// text 型图例行内印出（Q10–Q12 的三组数）；numbers 型已在情景/问题里，不重复
function renderVisualInline(q) {
const v = q.visual
if (v.type === 'text') return ` <span class="visual-inline">【图例：${esc(v.text)}】</span>`
return ''
}

let practiceBody = ''
let answerBody = ''
for (const g of groups) {
const gqs = qs.slice(g.range[0] - 1, g.range[1])
const lv = [1, 2, 3].map((l) => gqs.filter((q) => q.level === l).length)
practiceBody += `<section class="pmod"><h2>第 ${g.n} 组 · ${g.name} <span class="desc">${esc(g.desc)}（${gqs.length}题 · ⭐×${lv[0]} ⭐⭐×${lv[1]} ⭐⭐⭐×${lv[2]}）</span></h2><p class="method">${esc(g.method)}</p>`
answerBody += `<section class="amod"><h2>第 ${g.n} 组 · ${g.name}</h2>`
gqs.forEach((q, qi) => {
const stars = '⭐'.repeat(q.level)
const opts = q.options
.map((o, i) => `<span class="popt">☐ ${String.fromCharCode(65 + i)}. ${esc(o)}</span>`)
.join('')
practiceBody += `<article class="pq"><p class="body"><b>${qi + 1}.</b> ${stars} <span class="qid">${q.id}</span> 📖 ${esc(q.story)} <b>${esc(q.question)}</b>${renderVisualInline(q)}</p>
<div class="opts">${opts}<span class="aline">我的答案：________________</span></div></article>`
answerBody += `<div class="aentry"><b>${q.id} ${esc(q.title)}</b>：答案 <b>${esc(q.options[q.answer])}</b> ✅ <span class="why">${esc(q.explain)}</span></div>`
})
practiceBody += '</section>'
answerBody += '</section>'
}

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>数字探险岛 · 练功房 60题 A4 打印练习卷</title>
<style>
@page { size: A4; margin: 10mm 12mm; @bottom-center { content: "数字探险岛 · 练功房 · 第 " counter(page) " 页"; font-size: 9pt; color: #868e96;}}
body{font-family:system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;max-width:820px;margin:0 auto;padding:16px;line-height:1.6;color:#222}
h1{font-size:24px;text-align:center}.sub{color:#666;text-align:center}
.answers-header{display:none}
.toolbar{text-align:center;margin:16px 0;position:sticky;top:0;background:#fff;padding:10px 0;border-bottom:1px solid #eee}
.toolbar button{font-size:17px;padding:12px 20px;margin:0 6px;border-radius:12px;border:1px solid #1971c2;background:#1971c2;color:#fff;cursor:pointer}
.toolbar button.ghost{background:#fff;color:#1971c2}
.pmod h2,.amod h2{border-bottom:3px solid #4dabf7;padding-bottom:6px;margin-top:0;font-size:19px}
.method{color:#555;margin:4px 0 10px}
.pq{border-bottom:1px solid #eee;padding:0 0 6px;margin:0 0 6px;break-inside:avoid;page-break-inside:avoid}
.pqh b:first-child{color:#1971c2}.qid{color:#868e96;font-size:11px}
.body{color:#333;margin:3px 0}
.opts{display:flex;gap:4px 14px;flex-wrap:wrap;align-items:baseline}
.popt{white-space:nowrap}
.aline{margin-left:8px;white-space:nowrap}
.amod{column-count:2;column-gap:12px}
.amod h2{column-span:all}
.aentry{border-bottom:1px solid #eee;padding:4px 2px;break-inside:avoid;page-break-inside:avoid}
.why{color:#555}
.answer-chapter{page-break-before:always;break-before:page}
.answer-chapter>h1{font-size:22px}
@media print{
body{max-width:none;padding:0;font-size:10.5pt;color:#000}
.toolbar{display:none!important}
.sub{font-size:10pt}
h1{font-size:17pt}.pmod h2,.amod h2{font-size:14pt}
.pmod{break-before:page;page-break-before:always}
.pmod:first-of-type{break-before:auto;page-break-before:auto}
.method{font-size:10pt;color:#333}
.pq{padding:0 0 3pt;margin:0 0 3pt}
.pqh{font-size:10.5pt}.body{font-size:10.5pt;line-height:1.4}
.opts{flex-wrap:nowrap}.popt{font-size:10.5pt}.aline{font-size:10.5pt}
.aentry{font-size:8pt;line-height:1.4;padding:2.5pt 2px}
body[data-print="practice"] .answer-chapter{display:none!important}
body[data-print="answers"] .practice-header{display:none!important}
body[data-print="answers"] .answers-header{display:block!important}
body[data-print="answers"] .practice-section{display:none!important}
body[data-print="answers"] .answer-chapter{page-break-before:auto;break-before:auto}
}
</style></head><body data-print="practice">
<div class="toolbar">
<button onclick="document.body.dataset.print='practice';window.print()">🖨️ 打印练习卷</button>
<button class="ghost" onclick="document.body.dataset.print='answers';window.print()">🖨️ 打印答案</button>
</div>
<div class="practice-header"><h1>🏝️ 数字探险岛 · 练功房 60题练习卷</h1>
<p class="sub">岛前方法练习 · 5组 × 12题 · ⭐=初见 ⭐⭐=巩固 ⭐⭐⭐=挑战<br>
姓名：______________ &nbsp; 日期：____年____月____日 &nbsp; 得分：______ / ${qs.length}<br>
做法：先读小故事，再圈出正确答案（☐ 里打勾），也可以在横线上写答案。答案请见另附的《60题答案卷》。</p></div>
<div class="answers-header"><h1>🏝️ 数字探险岛 · 练功房 60题答案卷</h1>
<p class="sub">岛前方法练习 · 5组 × 12题<br>
家长专用：孩子做完后再对照，不要提前给孩子看。<br>
按题号查找答案：每条含正确答案与一句话推理，按第 1–5 组顺序排列，对照时请遮住下一条答案。</p></div>
<div class="practice-section">${practiceBody}</div>
<div class="answer-chapter"><h1>📋 数字探险岛 · 练功房 60题答案卷</h1>
<p class="sub">家长专用：孩子做完后再对照，不要提前给孩子看。</p>
${answerBody}</div>
<script>
// 屏幕上两个章节都可见；打印时按 data-print 只印其中一个章节。
</script>
</body></html>`

writeFileSync(outPath, html)
console.log(`已生成 ${outPath}：共 ${qs.length} 题，练习卷+答案章节`)
const practicePart = html.split('<div class="answer-chapter">')[0]
console.log('练习卷部分含 ✅ 标记：', practicePart.includes('✅')? '有（错误！）': '无 ✓')
console.log('答案章节条目数：', (html.match(/class="aentry"/g) || []).length)
console.log('练习卷题目数：', (html.match(/class="pq"/g) || []).length)
console.log('星级分布：L1=' + qs.filter((q) => q.level === 1).length + ' L2=' + qs.filter((q) => q.level === 2).length + ' L3=' + qs.filter((q) => q.level === 3).length)
