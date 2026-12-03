// 用 Chromium 无头打印把 HTML 转成 A4 PDF：
//   node scripts/print-to-pdf.mjs <输入.html> <输出.pdf> [--data-print practice|answers] [--title "标题"]
// 历史做法：Playwright + Chromium 的 page.pdf；Firefox 不支持 page.pdf。
// 本脚本不用 Playwright 依赖，直接调 Chromium headless CLI（--print-to-pdf），
// Chromium 二进制取 $CHROME_PATH，未设则用 ms-playwright 缓存的 chromium-1255。
// --data-print 只替换 `<body data-print="practice">` 这一处（与历史做法一致，
// 不要做更广的替换以免破坏 CSS）；--title 只替换 <title>…</title>，用于 PDF 元数据标题。
// 打印用 CSS 的 @page（A4）与页脚；--no-pdf-header-footer 关掉浏览器默认页眉页脚。
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs'
import { execFile } from 'node:child_process'
import path from 'node:path'
import os from 'node:os'

const [input, output, ...rest] = process.argv.slice(2)
if (!input || !output) {
  console.error('用法：node scripts/print-to-pdf.mjs <输入.html> <输出.pdf> [--data-print practice|answers] [--title "标题"]')
  process.exit(1)
}
let dataPrint = null
let title = null
for (let i = 0; i < rest.length; i++) {
  if (rest[i] === '--data-print') dataPrint = rest[++i]
  else if (rest[i] === '--title') title = rest[++i]
  else throw new Error(`未知参数 ${rest[i]}`)
}

let html = readFileSync(input, 'utf8')
if (dataPrint) {
  const from = '<body data-print="practice">'
  if (!html.includes(from)) throw new Error(`输入 HTML 里找不到 ${from}，无法切换 data-print`)
  html = html.replace(from, `<body data-print="${dataPrint}">`)
}
if (title) {
  if (!/<title>[^<]*<\/title>/.test(html)) throw new Error('输入 HTML 里找不到 <title>，无法设置标题')
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
}

const chrome =
  process.env.CHROME_PATH ||
  path.join(os.homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome')
if (!existsSync(chrome)) throw new Error(`找不到 Chromium：${chrome}（可设 CHROME_PATH）`)

const tmp = path.join(path.dirname(path.resolve(output)), `.print-tmp-${path.basename(output, '.pdf')}.html`)
writeFileSync(tmp, html)
const outAbs = path.resolve(output)
const args = [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--no-pdf-header-footer',
  `--print-to-pdf=${outAbs}`, '--virtual-time-budget=10000',
  `file://${tmp}`,
]
execFile(chrome, args, { timeout: 120000 }, (err, stdout, stderr) => {
  unlinkSync(tmp)
  if (err) {
    console.error(stderr || err.message)
    process.exit(1)
  }
  console.log(`已生成 ${outAbs}`)
})
