// 生活习惯小岛图片加载失败回退检查：node scripts/check-habit-images-fallback.mjs
// 专项 3b + 3c 缺口：
//  ① 图片 404/加载失败回退：拦截 /images/*（延迟后中止，模拟 pending→失败）
//     与服务端 404（dist 静态服务无 /images/ 路由）两路，断言：
//     - 无破图（DOM 里不存在 complete 且 naturalWidth===0 的 img）；
//     - 选项按钮文字标签完整（textContent 与题目逐字一致，无 emoji 污染）；
//     - 场景图/餐盘图恰好其一是图片或回退（无空白）；
//     - 模块卡/宝盒/勋章图位保持定尺寸（16:9 / 56px），不塌陷。
//  ② 无布局移位：pending（图片待返回）与失败 settled 后，关键元素
//     （场景区、题干、首个选项按钮、模块名）位置逐项比对，误差 ≤1px。
//  ③ 390px/1280px 无溢出（补 check-habits.mjs ⑥ 未覆盖的视图）：
//     H3-02 穿衣轮播、H3-01 排序正确顺序轮播、模块完成勋章庆祝页。
// 只读 habits.ts 与 dist 构建产物，不改数据、不碰 Worker、不推代码。
import { createServer } from 'node:http'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'
import { firefox } from 'playwright-core'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')
const HABITS_KEY = 'number-logic-quest-habits-v1'

const bundle = path.join('/tmp', `habit-fallback-check-bundle-${process.pid}.mjs`)
execSync(
  `"${path.join(ROOT, 'node_modules', '.bin', 'esbuild')}" "${path.join(ROOT, 'src', 'data', 'habits.ts')}" --bundle --format=esm --outfile="${bundle}"`,
  { stdio: 'inherit' },
)
const { HABIT_COPY, HABIT_ITEMS } = await import(bundle)
const ITEM = Object.fromEntries(HABIT_ITEMS.map((i) => [i.id, i]))

function serve() {
  return new Promise((resolve) => {
    const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' }
    const server = createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]).replace(/^\/NumberLogicQuest\//, '/').replace(/^\/+/, '')
      const p = path.join(DIST, urlPath || 'index.html')
      if (!p.startsWith(DIST) || !existsSync(p) || !statSync(p).isFile()) {
        res.writeHead(404).end('not found')
        return
      }
      res.writeHead(200, { 'content-type': MIME[path.extname(p)] ?? 'application/octet-stream' })
      res.end(readFileSync(p))
    })
    server.listen(0, '127.0.0.1', () => resolve(server))
  })
}

function mockInitScript() {
  return `(() => {
    window.__spoken = [];
    window.__pageErrors = [];
    window.addEventListener('error', (e) => window.__pageErrors.push(String(e.message)));
    class MockUtterance {
      constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.pitch = 1; this.voice = null; this.onend = null; this.onerror = null; }
    }
    const mock = {
      getVoices() { return []; },
      speak(u) { window.__spoken.push({ text: u.text }); setTimeout(() => { try { u.onend && u.onend(); } catch (e) {} }, 10); },
      cancel() {}, pause() {}, resume() {},
      addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
    };
    Object.defineProperty(window, 'speechSynthesis', { value: mock, configurable: true });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: MockUtterance, configurable: true });
  })();`
}

function findFirefox() {
  const base = path.join(process.env.HOME ?? '', '.cache', 'ms-playwright')
  if (!existsSync(base)) return undefined
  const cands = readdirSync(base)
    .filter((d) => d.startsWith('firefox-'))
    .map((d) => path.join(base, d, 'firefox', 'firefox'))
    .filter((p) => existsSync(p))
  if (cands.length === 0) return undefined
  cands.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
  return cands[0]
}

const results = []
async function check(name, fn) {
  try {
    const detail = await fn()
    results.push({ name, ok: true, detail })
    console.log(`PASS  ${name}${detail ? ' — ' + detail : ''}`)
  } catch (e) {
    results.push({ name, ok: false, detail: e.message })
    console.log(`FAIL  ${name} — ${e.message}`)
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const server = await serve()
const port = server.address().port
const base = `http://127.0.0.1:${port}/`
const exe = findFirefox()
const browser = await firefox.launch({ headless: true, ...(exe ? { executablePath: exe } : {}) })
console.log(`Firefox: ${exe ?? '(playwright 默认)'}`)

async function newPage(seed = {}, viewport = undefined) {
  const ctx = await browser.newContext({ ...(viewport ? { viewport } : {}) })
  const page = await ctx.newPage()
  await page.addInitScript(mockInitScript())
  page.on('pageerror', (e) => console.log('  [pageerror]', e.message))
  if (Object.keys(seed).length > 0) {
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    for (const [key, value] of Object.entries(seed)) {
      if (value === undefined) continue
      await page.evaluate(
        ([k, v]) => window.localStorage.setItem(k, JSON.stringify(v)),
        [key, value],
      )
    }
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.hero', { timeout: 5000 })
  }
  return { ctx, page }
}
async function gotoHome(page) {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.hero', { timeout: 5000 })
}
async function gotoHabits(page) {
  await page.locator('[data-testid="nav-habits"]').click()
  await page.waitForSelector('[data-testid="habit-box"]', { timeout: 5000 })
}
async function openHabitItem(page, itemId) {
  if ((await page.locator('[data-testid="habit-quiz"]').count()) > 0) {
    await page.locator('.quiz-header .back').click()
    await page.waitForSelector('[data-testid="habit-box"]', { timeout: 5000 })
  } else if ((await page.locator('[data-testid="habit-box"]').count()) === 0) {
    await gotoHabits(page)
  }
  await page.locator(`[data-testid="habit-item-go"][data-item="${itemId}"]`).click()
  await page.waitForSelector(`[data-testid="habit-quiz"][data-item="${itemId}"]`, { timeout: 5000 })
}
async function pageErrors(page) {
  return page.evaluate(() => window.__pageErrors ?? [])
}
/** DOM 里不存在破图：所有 img 要么未加载完，要么 naturalWidth > 0 */
async function assertNoBrokenImages(page, label) {
  const broken = await page.evaluate(() =>
    [...document.images]
      .filter((img) => img.complete && img.naturalWidth === 0)
      .map((img) => img.getAttribute('src')),
  )
  assert(broken.length === 0, `${label}：存在破图 ${JSON.stringify(broken)}`)
}
async function assertNoOverflow(page, label) {
  const r = await page.evaluate(() => {
    const vw = window.innerWidth
    const wide = []
    document.querySelectorAll('.app, .app *').forEach((el) => {
      const rect = el.getBoundingClientRect()
      if (rect.right > vw + 0.5 || rect.left < -0.5) {
        wide.push(`${el.tagName}.${String(el.className).slice(0, 60)} left=${rect.left.toFixed(1)} right=${rect.right.toFixed(1)}`)
      }
    })
    return { doc: document.documentElement.scrollWidth, win: vw, wide: wide.slice(0, 10) }
  })
  assert(r.doc <= r.win + 1, `${label}：页面横向溢出 scrollWidth=${r.doc} innerWidth=${r.win}；越界元素：${r.wide.join(' | ')}`)
}
function habitsSeed(answeredIds = [], medalIds = []) {
  const answered = {}
  for (const id of answeredIds) answered[id] = { correct: true, answeredAt: new Date().toISOString() }
  const medals = {}
  for (const id of medalIds) medals[id] = new Date().toISOString()
  return { answered, medals }
}

// ---------- ① 拦截中止：回退分支 ----------
await check('拦截中止：choice/match/plate 回退无破图、文字标签完整、图位不塌', async () => {
  const { ctx, page } = await newPage({}, { width: 390, height: 844 })
  let aborted = 0
  await page.route('**/images/*', async (route) => {
    await sleep(900) // 让图片先进入 pending，再失败，覆盖 pending→失败的过渡
    aborted += 1
    await route.abort()
  })
  try {
    await gotoHome(page)
    await gotoHabits(page)
    // 模块卡/宝盒/勋章图位：外层 wrap 保持定尺寸
    const slots = await page.evaluate(() => {
      const out = {}
      for (const el of document.querySelectorAll('.habit-img-wrap.habit-module-img')) {
        const r = el.getBoundingClientRect()
        out.module = out.module ?? []
        out.module.push({ w: r.width, h: r.height })
      }
      const box = document.querySelector('.habit-img-wrap.habit-box-img')?.getBoundingClientRect()
      out.box = box ? { w: box.width, h: box.height } : null
      out.medals = [...document.querySelectorAll('.habit-img-wrap.habit-medal-img')].map((el) => {
        const r = el.getBoundingClientRect()
        return { w: r.width, h: r.height }
      })
      return out
    })
    assert(slots.module?.length === 5, `应有 5 个模块卡图位，实际 ${slots.module?.length}`)
    for (const m of slots.module) {
      assert(Math.abs(m.h / m.w - 9 / 16) < 0.05, `模块卡图位应保持 16:9，实际 ${m.w.toFixed(0)}×${m.h.toFixed(0)}`)
    }
    assert(slots.box && Math.abs(slots.box.h / slots.box.w - 9 / 16) < 0.05, `宝盒图位应保持 16:9，实际 ${JSON.stringify(slots.box)}`)
    assert(slots.medals.length === 5 && slots.medals.every((m) => Math.abs(m.h - 48) < 2 || Math.abs(m.h - 56) < 2), `勋章图位应保持 48/56px 高，实际 ${JSON.stringify(slots.medals)}`)
    // choice H1-03：场景回退 + 选项文字完整
    await openHabitItem(page, 'H1-03')
    await sleep(1600) // 等拦截的 900ms 延迟 + React 回退渲染
    await assertNoBrokenImages(page, 'H1-03')
    const scene = await page.evaluate(() => ({
      img: document.querySelectorAll('.habit-scene-img').length,
      visualRow: document.querySelectorAll('.habit-visual').length,
    }))
    assert(scene.img + scene.visualRow === 1, `场景图与 emoji 行恰好其一（img ${scene.img} / 行 ${scene.visualRow}）`)
    const optTexts = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="habit-quiz"] .option')].map((el) => el.textContent.trim()),
    )
    // choice 选项顺序由 App 打乱，按集合比对
    assert(
      JSON.stringify([...optTexts].sort()) === JSON.stringify([...ITEM['H1-03'].steps[0].options].sort()),
      `choice 选项文字集合应与题目一致，实际 ${JSON.stringify(optTexts)}`,
    )
    // match H1-01：左右卡文字完整
    await openHabitItem(page, 'H1-01')
    await sleep(1600)
    await assertNoBrokenImages(page, 'H1-01')
    const cards = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="habit-match-card"]')].map((el) => el.textContent.trim()),
    )
    assert(
      cards.length === 6 && cards.every((t) => ITEM['H1-01'].steps[0].options.includes(t)),
      `match 卡片文字应与题目一致，实际 ${JSON.stringify(cards)}`,
    )
    // plate H1-08：餐盘回退 SVG + 三格标签
    await openHabitItem(page, 'H1-08')
    await sleep(1600)
    await assertNoBrokenImages(page, 'H1-08')
    const plate = await page.evaluate(() => ({
      img: document.querySelectorAll('.habit-plate-img-bg').length,
      svg: document.querySelectorAll('.habit-plate-wrap svg, [data-testid="habit-plate"] svg').length,
      plateText: document.querySelector('[data-testid="habit-plate"]')?.textContent ?? '',
    }))
    assert(plate.img + plate.svg === 1, `餐盘图片底图与 SVG 恰好其一（img ${plate.img} / svg ${plate.svg}）`)
    for (const label of ['蛋白质', '主食', '蔬菜']) {
      assert(plate.plateText.includes(label), `餐盘回退应显示“三格标签 ${label}”，实际：${plate.plateText}`)
    }
    assert(aborted > 0, '应至少拦截到 1 个 /images/* 请求（回退分支须真实走过）')
    assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    return `拦截中止 /images/* ${aborted} 个，全部走回退分支`
  } finally {
    await ctx.close()
  }
})

// ---------- ② 无布局移位：pending → 失败 settled ----------
await check('无布局移位：图片 pending 与失败后关键元素位置不变', async () => {
  const { ctx, page } = await newPage({}, { width: 390, height: 844 })
  let aborted = 0
  await page.route('**/images/*', async (route) => {
    await sleep(1200)
    aborted += 1
    await route.abort()
  })
  try {
    await gotoHome(page)
    await gotoHabits(page)
    // 列表页：模块名位置 pending vs 失败后
    const listRects = async () =>
      page.evaluate(() => {
        window.scrollTo(0, 0)
        const out = {}
        document.querySelectorAll('[data-testid="habit-module-card"] .module-name').forEach((el, i) => {
          const r = el.getBoundingClientRect()
          out[`module-${i}`] = [r.top, r.left]
        })
        return out
      })
    const listPending = await listRects()
    await sleep(1800)
    const listFailed = await listRects()
    for (const k of Object.keys(listPending)) {
      const [t0, l0] = listPending[k]
      const [t1, l1] = listFailed[k]
      assert(Math.abs(t0 - t1) <= 1 && Math.abs(l0 - l1) <= 1, `列表页 ${k} 移位：pending (${t0},${l0}) → 失败 (${t1},${l1})`)
    }
    // 做题页：场景区 / 题干 / 首个选项按钮位置 pending vs 失败后
    // （每次快照前先滚回顶部，避免滚动位置干扰位置比对）
    await openHabitItem(page, 'H1-03')
    const quizRects = async () =>
      page.evaluate(() => {
        window.scrollTo(0, 0)
        const q = (sel) => {
          const el = document.querySelector(sel)
          if (!el) return null
          const r = el.getBoundingClientRect()
          return [Math.round(r.top), Math.round(r.left), Math.round(r.width), Math.round(r.height)]
        }
        return {
          scene: q('.habit-scene, .habit-visual'),
          question: q('[data-testid="habit-quiz"] .quiz-question'),
          firstOption: q('[data-testid="habit-quiz"] .option'),
        }
      })
    const quizPending = await quizRects()
    await sleep(1800)
    const quizFailed = await quizRects()
    for (const k of Object.keys(quizPending)) {
      const a = quizPending[k]
      const b = quizFailed[k]
      assert(a && b, `做题页 ${k} 应存在（pending ${JSON.stringify(a)} / 失败 ${JSON.stringify(b)}）`)
      assert(
        Math.abs(a[0] - b[0]) <= 1 && Math.abs(a[1] - b[1]) <= 1,
        `做题页 ${k} 移位：pending ${JSON.stringify(a)} → 失败 ${JSON.stringify(b)}`,
      )
    }
    assert(aborted > 0, '应至少拦截到 1 个 /images/* 请求')
    assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    return `拦截中止 /images/* ${aborted} 个；列表 5 模块名 + 做题页 3 关键位均未移位`
  } finally {
    await ctx.close()
  }
})

// ---------- ①b 服务端 404 回退（不拦截） ----------
await check('服务端 404：图片 404 时回退无破图、文字标签完整', async () => {
  const { ctx, page } = await newPage({}, { width: 390, height: 844 })
  try {
    await gotoHome(page)
    await gotoHabits(page)
    await openHabitItem(page, 'H1-03')
    await sleep(1200)
    await assertNoBrokenImages(page, '服务端 404 H1-03')
    const scene = await page.evaluate(() => ({
      img: document.querySelectorAll('.habit-scene-img').length,
      visualRow: document.querySelectorAll('.habit-visual').length,
    }))
    assert(scene.img + scene.visualRow === 1, `场景图与 emoji 行恰好其一（img ${scene.img} / 行 ${scene.visualRow}）`)
    const optTexts = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="habit-quiz"] .option')].map((el) => el.textContent.trim()),
    )
    assert(
      JSON.stringify([...optTexts].sort()) === JSON.stringify([...ITEM['H1-03'].steps[0].options].sort()),
      `choice 选项文字集合应与题目一致，实际 ${JSON.stringify(optTexts)}`,
    )
    assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    return 'dist 服务对 /images/* 返回 404，全部走回退分支'
  } finally {
    await ctx.close()
  }
})

// ---------- ③ 390px/1280px 无溢出：轮播 + 勋章庆祝（3c 缺口） ----------
await check('390px/1280px 无溢出：穿衣轮播 + 排序轮播 + 勋章庆祝', async () => {
  for (const vp of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    // H3-02 穿衣轮播（做题页即见）
    {
      const { ctx, page } = await newPage({}, vp)
      try {
        await gotoHome(page, base)
        await gotoHabits(page)
        await openHabitItem(page, 'H3-02')
        await sleep(800)
        assert((await page.locator('[data-testid="habit-step-carousel"]').count()) === 1, `${vp.width}px H3-02 应有穿衣轮播`)
        await assertNoOverflow(page, `${vp.width}px H3-02 穿衣轮播`)
        // 轮播可切到第 2 步
        const before = (await page.locator('.habit-carousel-step').innerText()).trim()
        await page.locator('.habit-carousel-arrow[aria-label="下一步"]').click()
        await sleep(150)
        const after = (await page.locator('.habit-carousel-step').innerText()).trim()
        assert(before !== after && after.includes('第 2 步'), `${vp.width}px H3-02 轮播下一步应切到第 2 步（${before} → ${after}）`)
        await assertNoOverflow(page, `${vp.width}px H3-02 轮播第 2 步`)
        assert((await pageErrors(page)).length === 0, `${vp.width}px H3-02 页面报错：${(await pageErrors(page)).join('; ')}`)
      } finally {
        await ctx.close()
      }
    }
    // H3-01 排序：答对后正确顺序轮播
    {
      const { ctx, page } = await newPage({}, vp)
      try {
        await gotoHome(page, base)
        await gotoHabits(page)
        await openHabitItem(page, 'H3-01')
        const step = ITEM['H3-01'].steps[0]
        for (const idx of step.answer) {
          await page.evaluate((t) => {
            const b = [...document.querySelectorAll('[data-testid="habit-sort-card"]')].find(
              (x) => x.textContent.trim().replace(/^\d+\. /, '') === t,
            )
            if (!b) throw new Error('找不到排序卡: ' + t)
            b.click()
          }, step.options[idx])
          await sleep(120)
        }
        await page.waitForSelector('[data-testid="habit-feedback"]', { timeout: 5000 })
        assert((await page.locator('[data-testid="habit-step-carousel"]').count()) === 1, `${vp.width}px H3-01 答对后应有正确顺序轮播`)
        await assertNoOverflow(page, `${vp.width}px H3-01 排序轮播`)
        assert((await pageErrors(page)).length === 0, `${vp.width}px H3-01 页面报错：${(await pageErrors(page)).join('; ')}`)
      } finally {
        await ctx.close()
      }
    }
    // 勋章庆祝页：模块 1 差 1 题，答对 H1-03 即授勋章
    {
      const seed = habitsSeed(['H1-01', 'H1-02', 'H1-04', 'H1-05', 'H1-06', 'H1-07', 'H1-08', 'H1-09', 'H1-10'])
      const { ctx, page } = await newPage({ [HABITS_KEY]: seed }, vp)
      try {
        await gotoHome(page, base)
        await gotoHabits(page)
        await openHabitItem(page, 'H1-03')
        const step = ITEM['H1-03'].steps[0]
        await page.evaluate((t) => {
          const b = [...document.querySelectorAll('[data-testid="habit-quiz"] .option')].find(
            (x) => x.textContent.trim() === t,
          )
          if (!b) throw new Error('找不到习惯选项: ' + t)
          b.click()
        }, step.options[step.answer])
        await page.waitForSelector('[data-testid="habit-celebrate"]', { timeout: 5000 })
        const celebrate = await page.evaluate(() => ({
          // 只数外层 wrap：HabitImage 的外层 span 与内层 img 都挂 habit-medal-img；
          // 图片未失败时两者都在（2 个），失败后只剩外层（1 个），直接数 .habit-medal-img 会抖动。
          // wrap 恒为 1 个，与加载状态无关，断言才稳定。
          medalImg: document.querySelectorAll('[data-testid="habit-celebrate"] .habit-img-wrap.habit-medal-img').length,
          text: document.querySelector('[data-testid="habit-celebrate"]')?.textContent ?? '',
        }))
        assert(celebrate.medalImg === 1, `${vp.width}px 庆祝页应有勋章图位，实际 ${celebrate.medalImg}`)
        assert(celebrate.text.includes(HABIT_COPY['habit-m1-reward']), `${vp.width}px 庆祝页应含授勋文案，实际：${celebrate.text}`)
        await assertNoOverflow(page, `${vp.width}px 勋章庆祝页`)
        assert((await pageErrors(page)).length === 0, `${vp.width}px 庆祝页页面报错：${(await pageErrors(page)).join('; ')}`)
      } finally {
        await ctx.close()
      }
    }
  }
  return '轮播 2 处 + 庆祝页 1 处，390px/1280px 均无溢出'
})

await browser.close()
server.close()
const failed = results.filter((r) => !r.ok)
console.log(failed.length === 0 ? `\n${results.length}/${results.length} 通过\n✅ 图片回退检查全部通过` : `\n${results.length - failed.length}/${results.length} 通过，${failed.length} 项失败`)
process.exit(failed.length === 0 ? 0 : 1)
