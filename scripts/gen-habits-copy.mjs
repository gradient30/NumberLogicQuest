// 从 src/data/habits.ts 生成 research_notes/.../tts-audio/habits-copy.json
// 用法：node scripts/gen-habits-copy.mjs
// 规则：COPY 用原 key；题目文本用 <itemId>-scenario、<itemId>-step<n>-q、
//   <itemId>-step<n>-opt<i>、<itemId>-step<n>-hint、<itemId>-step<n>-explain。
// 只读 habits.ts、不启动浏览器、不推代码。
import { execSync } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(
  ROOT, '..', '..', 'research_notes', 'number-logic-quest', 'tts-audio', 'habits-copy.json',
)

const bundle = path.join('/tmp', `habits-bundle-${process.pid}.mjs`)
execSync(
  `"${path.join(ROOT, 'node_modules', '.bin', 'esbuild')}" "${path.join(ROOT, 'src', 'data', 'habits.ts')}" --bundle --format=esm --outfile="${bundle}"`,
  { stdio: 'inherit' },
)
const { HABIT_COPY, HABIT_ITEMS } = await import(bundle)

const list = []
for (const [id, text] of Object.entries(HABIT_COPY)) list.push({ id, text })
for (const item of HABIT_ITEMS) {
  list.push({ id: `${item.id}-scenario`, text: item.scenario })
  item.steps.forEach((step, si) => {
    const n = si + 1
    list.push({ id: `${item.id}-step${n}-q`, text: step.question })
    step.options.forEach((opt, oi) => {
      list.push({ id: `${item.id}-step${n}-opt${oi}`, text: opt })
    })
    list.push({ id: `${item.id}-step${n}-hint`, text: step.hint })
    list.push({ id: `${item.id}-step${n}-explain`, text: step.explain })
  })
}

mkdirSync(path.dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(list, null, 0) + '\n', 'utf8')
console.log(`habits-copy.json 已生成：${list.length} 条（COPY ${Object.keys(HABIT_COPY).length} 条 + 题目 ${list.length - Object.keys(HABIT_COPY).length} 条）`)
console.log(`→ ${OUT}`)
