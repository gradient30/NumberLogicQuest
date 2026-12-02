// 把 dist 构建产物内联成单文件互动版：
// node scripts/inline-interactive.mjs [输出路径]
// 默认输出 ~/workspace/goals/5/files/shu-zi-tan-xian-dao-400-ti-hu-dong-ban.html
// 结构照旧：保留 meta/title，去掉外链 script/link 与 favicon，JS/CSS 内联。
// 安全处理：JS 里若出现字面 </script、CSS 里若出现字面 </style，一律转义
// （<\\/script、<\\/style），否则浏览器会在字符串中途截断脚本。
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const outPath = process.argv[2] || '/home/hatch/workspace/goals/5/files/shu-zi-tan-xian-dao-400-ti-hu-dong-ban.html'

const html = readFileSync(path.join(root, 'dist', 'index.html'), 'utf8')
const jsName = html.match(/src="[^"]*\/assets\/(index-[^"]+\.js)"/)?.[1]
const cssName = html.match(/href="[^"]*\/assets\/(index-[^"]+\.css)"/)?.[1]
if (!jsName || !cssName) throw new Error('dist/index.html 里找不到 JS/CSS 资源名')

const jsRaw = readFileSync(path.join(root, 'dist', 'assets', jsName), 'utf8')
const cssRaw = readFileSync(path.join(root, 'dist', 'assets', cssName), 'utf8')

// 转义内联阻断序列（JS 字符串/模板字面量与正则里 \/ 与 / 等价，安全）
const js = jsRaw.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')
const css = cssRaw.replace(/<\/style/gi, '<\\/style')
if (js !== jsRaw) console.log('注意：JS 内含字面 </script，已转义')
if (css !== cssRaw) console.log('注意：CSS 内含字面 </style，已转义')

let out = html
out = out.replace(/<link rel="icon"[^>]*>\n?/, '')
out = out.replace(
  /<script type="module"[^>]*src="[^"]+"[^>]*><\/script>/,
  () => `<script type="module">\n${js}\n</script>`,
)
out = out.replace(
  /<link rel="stylesheet"[^>]*>/,
  () => `<style>\n${css}\n</style>`,
)
if (out.includes('/assets/')) throw new Error('仍有外链资源未内联')
if (out.includes('favicon')) throw new Error('favicon 外链未去掉')
writeFileSync(outPath, out)
console.log(`已生成 ${outPath}（JS ${jsName} ${jsRaw.length} 字节，CSS ${cssName} ${cssRaw.length} 字节）`)
