// 生成 A4 打印清单：node scripts/generate-print-list.mjs [输出路径]
// 从题库源文件（src/data/m01.ts…m10.ts）直接生成，不手工改清单。
// 输出一份 HTML：练习卷部分（400 题，选项前是 ☐ 框，题后留答题横线，
// 不含任何答案标记）+ 答案卷章节（400 条答案+一句话推理）。
// 练习卷与答案卷共用一份 HTML，但卷首不同：练习卷卷首（.practice-header）
// 只在练习模式出现，答案卷有自己的卷首；打印时按 data-print 只印其中一个
// 章节，PDF 的 Title 在打印步骤里按模式设 document.title。
// 顶部有两个打印按钮：点“打印练习卷”只打印练习卷部分；点“打印答案”
// 只打印答案章节。打印时 @page A4，题目卡片不劈成两半。
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = path.join(root, 'src', 'data')
const outPath = process.argv[2] || '/home/hatch/workspace/goals/5/files/shu-zi-tan-xian-dao-200-ti-qing-dan.html'

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
function stripTs(src) {
  return src
    .replace(/import type[^\n]*\n/g, '')
    .replace(/export const (M\d+): Question\[\] =/, 'const $1 =')
    .replace(/: Question/g, '')
}

// 从 types.ts 解析模块名/emoji/描述
const typesSrc = readFileSync(path.join(dataDir, 'types.ts'), 'utf8')
const modules = [...typesSrc.matchAll(/\{ id: (\d+), name: '([^']+)', emoji: '([^']+)', color: '[^']+', desc: '([^']+)'/g)].map(
  (m) => ({ id: Number(m[1]), name: m[2], emoji: m[3], desc: m[4] }),
)
if (modules.length !== 10) throw new Error(`MODULES 解析失败，得到 ${modules.length} 个`)

let total = 0
let practiceBody = ''
let answerBody = ''

// 图示渲染：text 类型先转义再把换行转 <br>（双保险：CSS 也加了 pre-line）；
// grid 类型画成带行号列号的表格，起点格高亮并加 🧑‍🚀 +“起点”。
function renderVisual(q) {
  const v = q.visual
  if (v.type === 'text') return esc(v.text).replace(/\n/g, '<br>')
  if (v.type === 'grid') {
    const nCols = Math.max(...v.rows.map((r) => r.length))
    const head = `<tr><th></th>${Array.from({ length: nCols }, (_, i) => `<th>${i + 1}</th>`).join('')}</tr>`
    const body = v.rows
      .map((row, ri) => {
        const cells = row
          .map((cell, ci) => {
            const isStart = v.start !== null && v.start[0] === ri && v.start[1] === ci
            return `<td${isStart ? ' class="start"' : ''}>${esc(cell)}${isStart ? '<span class="grid-astronaut">🧑‍🚀</span><span class="grid-start-tag">起点</span>' : ''}</td>`
          })
          .join('')
        return `<tr><th>${ri + 1}</th>${cells}</tr>`
      })
      .join('')
    const note = v.start !== null ? '第1行在最上面，起点是 🧑‍🚀' : '第1行在最上面'
    return `<div class="visual-grid"><div class="grid-note">${note}</div><table><thead>${head}</thead><tbody>${body}</tbody></table></div>`
  }
  return v.items.map(esc).join(' ')
}
for (const mod of modules) {
  const f = `m${String(mod.id).padStart(2, '0')}.ts`
  const qs = new Function(`${stripTs(readFileSync(path.join(dataDir, f), 'utf8'))}; return M${String(mod.id).padStart(2, '0')}`)()
  total += qs.length
  practiceBody += `<section class="pmod"><h2>${mod.emoji} 模块${mod.id} · ${mod.name} <span class="desc">${esc(mod.desc)}（${qs.length}题）</span></h2>`
  answerBody += `<section class="amod"><h2>${mod.emoji} 模块${mod.id} · ${mod.name}</h2>`
  qs.forEach((q, qi) => {
    const stars = '⭐'.repeat(q.level)
    const visual = renderVisual(q)
    const opts = q.options
      .map((o, i) => `<div class="popt">☐ ${String.fromCharCode(65 + i)}. ${esc(o)}</div>`)
      .join('')
    practiceBody += `<article class="pq"><div class="pqh"><b>${qi + 1}. ${esc(q.title)}</b> ${stars} <span class="qid">${q.id}</span></div>
<p class="story">📖 ${esc(q.story)}</p>
<div class="visual">${visual}</div>
<p class="ques">${esc(q.question)}</p>
<div class="opts">${opts}</div>
<p class="aline">我的答案：________________</p></article>`
    answerBody += `<div class="aentry"><b>${q.id} ${esc(q.title)}</b>：答案 <b>${esc(q.options[q.answer])}</b> ✅<br><span class="why">${esc(q.explain)}</span></div>`
  })
  practiceBody += '</section>'
  answerBody += '</section>'
}

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>数字探险岛 · 400题 A4 打印练习卷</title>
<style>
@page { size: A4; margin: 14mm 15mm; @bottom-center { content: "数字探险岛 · 第 " counter(page) " 页"; font-size: 9pt; color: #868e96; } }
body{font-family:system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;max-width:820px;margin:0 auto;padding:16px;line-height:1.6;color:#222}
h1{font-size:24px;text-align:center} .sub{color:#666;text-align:center}
.answers-header{display:none}
.toolbar{text-align:center;margin:16px 0;position:sticky;top:0;background:#fff;padding:10px 0;border-bottom:1px solid #eee}
.toolbar button{font-size:17px;padding:12px 20px;margin:0 6px;border-radius:12px;border:1px solid #1971c2;background:#1971c2;color:#fff;cursor:pointer}
.toolbar button.ghost{background:#fff;color:#1971c2}
.pmod h2,.amod h2{border-bottom:3px solid #4dabf7;padding-bottom:6px;margin-top:28px;font-size:19px}
.pq{border:1px solid #ddd;border-radius:10px;padding:10px 12px;margin:10px 0}
.pqh b:first-child{color:#1971c2} .qid{color:#868e96;font-size:12px}
.story{color:#555;margin:6px 0} .visual{font-size:26px;letter-spacing:4px;background:#f8f9fa;border-radius:8px;padding:8px;text-align:center;overflow-wrap:anywhere;white-space:pre-line}
.visual-grid table{border-collapse:collapse;margin:0 auto}
.visual-grid th{font-size:13px;color:#666;font-weight:700;padding:2px 4px}
.visual-grid td{width:44px;height:44px;text-align:center;vertical-align:middle;font-size:26px;line-height:1.1;border:1.5px solid #495057;background:#fff;padding:2px}
.visual-grid td.start{background:#fff3bf;border:2.5px solid #000}
.grid-note{font-size:13px;color:#666;text-align:center;margin-bottom:6px;letter-spacing:0}
.grid-astronaut{font-size:20px}
.grid-start-tag{display:block;font-size:11px;font-weight:700;color:#000;line-height:1.2}
.ques{font-weight:700;font-size:17px} .opts{display:grid;grid-template-columns:1fr 1fr;gap:6px 12px}
.popt{border:1px solid #ddd;border-radius:8px;padding:6px 10px}
.aline{margin:8px 0 0}
.aentry{border-bottom:1px solid #eee;padding:8px 2px} .why{color:#555}
.answer-chapter{page-break-before:always;break-before:page}
.answer-chapter>h1{font-size:22px}
@media print{
  body{max-width:none;padding:0;font-size:12pt;color:#000}
  .toolbar{display:none !important}
  .sub{font-size:11pt}
  h1{font-size:18pt} .pmod h2,.amod h2{font-size:15pt}
  .pq{break-inside:avoid;page-break-inside:avoid;padding:8pt 10pt;margin:0 0 8pt}
  .pqh{font-size:13pt} .story{font-size:11pt;color:#333}
  .visual{font-size:16pt;padding:4pt} .ques{font-size:14pt}
  .visual-grid td{width:34pt;height:34pt;font-size:16pt;border:1pt solid #495057}
  .visual-grid td.start{background:#fff3bf;border:2pt solid #000}
  .grid-note{font-size:10pt;color:#333} .grid-start-tag{font-size:8pt}
  .popt{font-size:12pt} .aline{font-size:12pt}
  .aentry{break-inside:avoid;page-break-inside:avoid;font-size:11pt}
  body[data-print="practice"] .answer-chapter{display:none !important}
  body[data-print="answers"] .practice-header{display:none !important}
  body[data-print="answers"] .answers-header{display:block !important}
  body[data-print="answers"] .practice-section{display:none !important}
  body[data-print="answers"] .answer-chapter{page-break-before:auto;break-before:auto}
}
</style></head><body data-print="practice">
<div class="toolbar">
  <button onclick="document.body.dataset.print='practice';window.print()">🖨️ 打印练习卷</button>
  <button class="ghost" onclick="document.body.dataset.print='answers';window.print()">🖨️ 打印答案</button>
</div>
<div class="practice-header"><h1>🏝️ 数字探险岛 · 400题练习卷</h1>
<p class="sub">5–7岁 · 10个模块 × 40题 · ⭐=5岁 ⭐⭐=5–6岁 ⭐⭐⭐=6–7岁挑战<br>
姓名：______________ &nbsp; 日期：____年____月____日 &nbsp; 得分：______ / ${total}<br>
做法：先读小故事，再圈出正确答案（☐ 里打勾），也可以在横线上写答案。答案请见另附的《400题答案卷》。</p></div>
<div class="answers-header"><h1>🏝️ 数字探险岛 · 400题答案卷</h1>
<p class="sub">5–7岁 · 10个模块 × 40题 · ⭐=5岁 ⭐⭐=5–6岁 ⭐⭐⭐=6–7岁挑战<br>
家长专用：孩子做完后再对照，不要提前给孩子看。<br>
按题号查找答案：每条含正确答案与一句话推理，按 M01–M10 模块顺序排列，对照时请遮住下一条答案。</p></div>
<div class="practice-section">${practiceBody}</div>
<div class="answer-chapter"><h1>📋 数字探险岛 · 400题答案卷</h1>
<p class="sub">家长专用：孩子做完后再对照，不要提前给孩子看。</p>
${answerBody}</div>
<script>
// 屏幕上两个章节都可见；打印时按 data-print 只印其中一个章节。
</script>
</body></html>`

writeFileSync(outPath, html)
console.log(`已生成 ${outPath}：共 ${total} 题，练习卷+答案章节`)
const practicePart = html.split('<div class="answer-chapter">')[0]
console.log('练习卷部分含 ✅ 标记：', practicePart.includes('✅') ? '有（错误！）' : '无 ✓')
console.log('答案章节条目数：', (html.match(/class="aentry"/g) || []).length)
console.log('练习卷题目数：', (html.match(/class="pq"/g) || []).length)
