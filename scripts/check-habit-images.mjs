// 生活习惯小岛图片映射自检：node scripts/check-habit-images.mjs
// ① 从 habits.ts 逐个解析 181 个选项槽位，全部 resolve 到真实文件；
// ② 映射引用的每个文件都在 images-manifest.json 的 252 个 key 里；
// ③ 252 个文件逐个核对用途，未用文件列出清单并说明原因；
// ④ 场景图/模块卡/勋章/宝盒/餐盘底图/嚼一嚼逐项核对存在。
// 只读 habits.ts 与 habitImages.ts，不改数据、不碰 Worker、不推代码。
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const MANIFEST_PATH = path.join(
  ROOT, '..', '..', 'research_notes', 'number-logic-quest', 'visual-batch', 'images-manifest.json',
)

const bundleHabits = path.join('/tmp', `habit-images-check-habits-${process.pid}.mjs`)
const bundleImages = path.join('/tmp', `habit-images-check-images-${process.pid}.mjs`)
execSync(
  `"${path.join(ROOT, 'node_modules', '.bin', 'esbuild')}" "${path.join(ROOT, 'src', 'data', 'habits.ts')}" --bundle --format=esm --outfile="${bundleHabits}"`,
  { stdio: 'inherit' },
)
execSync(
  `"${path.join(ROOT, 'node_modules', '.bin', 'esbuild')}" "${path.join(ROOT, 'src', 'data', 'habitImages.ts')}" --bundle --format=esm --outfile="${bundleImages}"`,
  { stdio: 'inherit' },
)
const { HABIT_ITEMS } = await import(bundleHabits)
const mod = await import(bundleImages)
const {
  HABIT_OPTION_IMAGES, habitOptionImages, habitSceneImage, habitModuleImage,
  habitMedalImage, HABIT_BOX_IMAGE, HABIT_PLATE_EMPTY_IMAGE, HABIT_CHEW_IMAGE, HABIT_STAR_IMAGE,
  HABIT_DRESS_STEPS,
} = mod

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
const inR2 = new Set(manifest.objects.map((o) => o.key.replace(/^images\//, '')))
console.log(`manifest: ${manifest.count} 个对象（bucket ${manifest.bucket}）`)

let fail = 0
const failMsg = (m) => { fail += 1; console.error(`FAIL: ${m}`) }

// ① 181 槽位逐个解析
let slots = 0
let unresolved = []
const used = new Map() // file -> 用途数
const noteUse = (file, why) => {
  used.set(file, (used.get(file) ?? 0) + 1)
  if (!inR2.has(file)) failMsg(`映射引用的文件不在 R2 清单里：${file}（${why}）`)
}
for (const item of HABIT_ITEMS) {
  for (const step of item.steps) {
    for (const opt of step.options) {
      slots += 1
      const files = habitOptionImages(opt)
      if (files.length === 0) unresolved.push(`${item.id}「${opt}」`)
      for (const f of files) noteUse(f, `${item.id} 选项「${opt}」`)
    }
  }
  // race foods 与 options 相同，不重复计槽位；单独核对 race foods 也能 resolve
  if (item.race) {
    for (const food of item.race.foods) {
      const files = habitOptionImages(food)
      if (files.length === 0) unresolved.push(`${item.id} race「${food}」`)
    }
  }
}
console.log(`选项槽位：${slots} 个（预期 181），未 resolve：${unresolved.length}`)
if (slots !== 181) failMsg(`槽位总数 ${slots} ≠ 181`)
for (const u of unresolved) failMsg(`未 resolve：${u}`)

// ② 映射表 key 数（去 emoji 唯一选项文字 150；2026-12-11 模块 2 三题改排序：
//   删 7 个旧选项标签、加 4 个排序步标签，153-7+4=150）
const keys = Object.keys(HABIT_OPTION_IMAGES)
console.log(`映射 key：${keys.length} 个（预期 150 种去 emoji 选项文字）`)
if (keys.length !== 150) failMsg(`映射 key 数 ${keys.length} ≠ 150`)

// ③ 场景图/模块卡/勋章/宝盒/餐盘底图/嚼一嚼/穿衣步骤
for (const item of HABIT_ITEMS) noteUse(habitSceneImage(item.id), `${item.id} 场景图`)
for (let m = 1; m <= 5; m++) {
  noteUse(habitModuleImage(m), `模块卡 M${m}`)
  noteUse(habitMedalImage(m), `勋章 M${m}`)
}
noteUse(HABIT_BOX_IMAGE, '习惯宝盒')
noteUse(HABIT_PLATE_EMPTY_IMAGE, '餐盘底图')
noteUse(HABIT_CHEW_IMAGE, '嚼一嚼')
noteUse(HABIT_STAR_IMAGE, '慢慢吃饭完成星星')
for (const f of HABIT_DRESS_STEPS) noteUse(f, 'H3-02 穿衣步骤')

// ④ 252 个文件逐个核对用途。未用文件必须逐个有原因：
//   预期未用 = 配角/说明-only 文件——内容已合成为 50 张场景图（scene-*），
//   或只出现在 scenario/explain/hint 文字里，App 没有独立图片槽位。
//   2026-12-11 更新：原 38 张中 food-cookie/item-car/item-star 已自然用上；
//   模块 2 三题改排序后，5 张旧错误选项图（act-no-grab-cookie 等）不再有槽位。
//   现预期未用 40 张 = 原 38 - 3 已用 + 5 旧错误选项图。
//   除此 40 张外，任何未用文件都算 FAIL。
const EXPECTED_UNUSED = new Set([
  'body-water-energy.webp',
  'food-banana.webp', 'food-candy.webp', 'food-meat.webp', 'food-orange.webp',
  'act-no-grab-cookie.webp', 'act-no-sneak-cookie.webp', 'act-no-smile-leave.webp',
  'act-no-look-clouds.webp', 'act-no-look-toes.webp',
  'item-alarm-clock.webp', 'item-apron.webp', 'item-ball.webp', 'item-bed.webp',
  'item-bowl.webp', 'item-chair.webp', 'item-handrail.webp',
  'item-high-shelf.webp', 'item-hopscotch.webp', 'item-laundry-basket.webp',
  'item-pajamas.webp', 'item-phone.webp', 'item-plate.webp', 'item-schoolbag.webp',
  'item-sink.webp', 'item-slide.webp', 'item-soap.webp', 'item-socks.webp',
  'item-soft-mat.webp', 'item-spoon.webp', 'item-sport-shoes.webp', 'item-stairs.webp',
  'item-steps.webp', 'item-toothbrush.webp', 'item-toothpaste.webp',
  'item-towel.webp', 'item-toy-box.webp', 'item-tunnel.webp', 'item-tv.webp', 'item-twig.webp',
])
const unused = [...inR2].filter((f) => !used.has(f)).sort()
console.log(`已用文件：${used.size} 个；未用文件：${unused.length} 个（预期 ${EXPECTED_UNUSED.size} 张配角/说明-only）`)
for (const f of unused) {
  const ok = EXPECTED_UNUSED.has(f)
  console.log(`  未用${ok ? '（配角/说明-only，已合成为场景图或无独立槽位）' : '（无原因！）'}：${f}`)
  if (!ok) failMsg(`未用文件无原因说明：${f}`)
}
const missing = [...EXPECTED_UNUSED].filter((f) => used.has(f) || !inR2.has(f))
if (missing.length > 0) failMsg(`预期未用清单与实际不符：${missing.join(', ')}`)

console.log(fail === 0 ? 'PASS: 映射自检全过' : `FAIL: ${fail} 项未过`)
process.exit(fail === 0 ? 0 : 1)
