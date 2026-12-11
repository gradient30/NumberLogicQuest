// 生活习惯小岛 headless 自查：node scripts/check-habits.mjs（先 npm run build）
// 覆盖：① 导航与首页入口在位、5 模块卡片齐全；② 五种玩法各跑通 1 道
// （choice 答对/答错、match 左右连线（两列结构/列内打乱/绿线/红 X 线）、plate 三步、sort 排序、race 计时计分）；
// ③ 模块 10 项全答授勋章、再玩不重复授；④ 家长报告习惯行数字正确；
// ⑤ 家长预览 P0 快照比对（预览前记 7 个进度键，预览里把习惯 5 模块各答题、
// 通关、清进度按钮都点一遍，退出后逐键比对 0 变化）；⑥ 390px 与 1280px 无溢出；
// ⑦ habits-copy.json 与 App 内实际文案逐字一致；⑧ 全部文本均可走 speakSegments
// （mock 下每段都有播放请求，且每段文本都来自 HABIT_COPY 或题目字段）。
// Playwright Firefox + mock speechSynthesis。只读题库取答案键，不改数据；不碰 Worker、不推代码。
import { createServer } from 'node:http'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'
import { firefox } from 'playwright-core'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')
const HABITS_COPY_PATH = path.join(ROOT, '..', '..', 'research_notes', 'number-logic-quest', 'tts-audio', 'habits-copy.json')

const ISLAND_KEY = 'number-logic-quest-progress-v1'
const PRACTICE_KEY = 'number-logic-quest-practice-v1'
const LADDER_KEY = 'number-logic-quest-ladder-v1'
const HABITS_KEY = 'number-logic-quest-habits-v1'
const PREVIEW_KEY = 'number-logic-quest-parent-preview-v1'
const VOICE_KEY = 'number-logic-quest-voice-v1'
const CLOUD_VOICE_KEY = 'number-logic-quest-cloud-voice-v1'

// ---------- 题库只读加载（esbuild 打包 habits.ts，与 verify-habits.mjs 同口径） ----------
const bundle = path.join('/tmp', `habits-check-bundle-${process.pid}.mjs`)
execSync(
  `"${path.join(ROOT, 'node_modules', '.bin', 'esbuild')}" "${path.join(ROOT, 'src', 'data', 'habits.ts')}" --bundle --format=esm --outfile="${bundle}"`,
  { stdio: 'inherit' },
)
const { HABIT_COPY, HABIT_MODULES, HABIT_ITEMS } = await import(bundle)
const ITEM = Object.fromEntries(HABIT_ITEMS.map((i) => [i.id, i]))
const MODULE = Object.fromEntries(HABIT_MODULES.map((m) => [m.id, m]))

const MOCK_VOICES = [
  { name: 'Microsoft Xiaoxiao Online (Natural) - Chinese (Simplified, PRC)', lang: 'zh-CN' },
  { name: 'Google 普通话（中国大陆）', lang: 'zh_CN' },
]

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
    const voices = ${JSON.stringify(MOCK_VOICES)};
    window.__spoken = [];
    window.__pageErrors = [];
    window.addEventListener('error', (e) => window.__pageErrors.push(String(e.message)));
    class MockUtterance {
      constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.pitch = 1; this.voice = null; this.onend = null; this.onerror = null; }
    }
    const listeners = new Set();
    const mock = {
      getVoices() { return voices.map((v) => ({ ...v })); },
      speak(u) { window.__spoken.push({ text: u.text }); setTimeout(() => { try { u.onend && u.onend(); } catch (e) {} }, 10); },
      cancel() {}, pause() {}, resume() {},
      addEventListener(t, fn) { if (t === 'voiceschanged') listeners.add(fn); },
      removeEventListener(t, fn) { listeners.delete(fn); },
      dispatchEvent() { return true; },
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

// ---------- 播种 helpers ----------
function habitsSeed(answeredIds = [], medalIds = []) {
  const answered = {}
  for (const id of answeredIds) answered[id] = { correct: true, answeredAt: new Date().toISOString() }
  const medals = {}
  for (const id of medalIds) medals[id] = new Date().toISOString()
  return { answered, medals }
}
function ladderSeed({ trained = {}, quizzes = {}, medals = {}, reviews = {}, magic = {} } = {}) {
  return { trained, quizzes, medals, reviews, magic }
}

// ---------- 页面 helpers ----------
async function gotoHome(page, base) {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.hero', { timeout: 5000 })
}
async function gotoHabits(page) {
  await page.locator('[data-testid="nav-habits"]').click()
  await page.waitForSelector('[data-testid="habit-box"]', { timeout: 5000 })
}
async function getStore(page, key) {
  return page.evaluate((k) => JSON.parse(window.localStorage.getItem(k) ?? 'null'), key)
}
async function pageErrors(page) {
  return page.evaluate(() => window.__pageErrors ?? [])
}
async function spokenTexts(page) {
  return page.evaluate(() => (window.__spoken ?? []).map((s) => s.text))
}
async function waitSpokenCount(page, n, timeout = 8000) {
  await page.waitForFunction((c) => (window.__spoken ?? []).length >= c, n, { timeout })
}
async function waitSpokenIncludes(page, text, timeout = 15000) {
  await page.waitForFunction((t) => (window.__spoken ?? []).some((s) => s.text === t), text, { timeout })
}
async function spokenCount(page) {
  return page.evaluate(() => (window.__spoken ?? []).length)
}
// “选择了X”朗读：与 App.tsx habitPickMatch 同口径（去 emoji 前缀再读文字）
function stripEmojiText(s) {
  return s
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}
const pickedText = (opt) => `选择了${stripEmojiText(opt)}`
/** 断言 __spoken 里存在一段连续的朗读序列（判定序列单次 habitSpeak 调用） */
async function assertSpokenSequence(page, seq) {
  const found = await page.evaluate((s) => {
    const all = (window.__spoken ?? []).map((x) => x.text)
    for (let i = 0; i + s.length <= all.length; i++) {
      if (s.every((t, j) => all[i + j] === t)) return true
    }
    return false
  }, seq)
  assert(
    found,
    `朗读序列应连续出现 ${JSON.stringify(seq)}，实际最近 8 段：${JSON.stringify((await spokenTexts(page)).slice(-8))}`,
  )
}
/** 绿线端点应对齐左卡右缘中点 / 右卡左缘中点（连线按卡片 rect 重算） */
async function assertMatchLineEndpoints(page) {
  const bad = await page.evaluate(() => {
    const wrap = document.querySelector('.habit-match-wrap')
    const wr = wrap.getBoundingClientRect()
    const cards = [...document.querySelectorAll('[data-testid="habit-match-card"]')].map((el) => {
      const r = el.getBoundingClientRect()
      return {
        side: el.getAttribute('data-side'),
        right: r.right - wr.left,
        left: r.left - wr.left,
        cy: r.top + r.height / 2 - wr.top,
      }
    })
    const lefts = cards.filter((c) => c.side === 'left')
    const rights = cards.filter((c) => c.side === 'right')
    const errs = []
    document.querySelectorAll('[data-testid="habit-match-line-ok"] line').forEach((ln) => {
      const x1 = Number(ln.getAttribute('x1'))
      const y1 = Number(ln.getAttribute('y1'))
      const x2 = Number(ln.getAttribute('x2'))
      const y2 = Number(ln.getAttribute('y2'))
      if (!lefts.some((c) => Math.abs(c.right - x1) < 1 && Math.abs(c.cy - y1) < 1)) {
        errs.push(`绿线起点 (${x1},${y1}) 未对齐任一左卡右缘中点`)
      }
      if (!rights.some((c) => Math.abs(c.left - x2) < 1 && Math.abs(c.cy - y2) < 1)) {
        errs.push(`绿线终点 (${x2},${y2}) 未对齐任一右卡左缘中点`)
      }
    })
    return errs
  })
  assert(bad.length === 0, bad.join('; '))
}
/** 配对区不超宽（max-width 540px）且居中 */
async function assertMatchWrapSize(page) {
  const r = await page.evaluate(() => {
    const w = document.querySelector('.habit-match-wrap')
    const wr = w.getBoundingClientRect()
    const pr = w.parentElement.getBoundingClientRect()
    return { width: wr.width, leftGap: wr.left - pr.left, rightGap: pr.right - wr.right }
  })
  assert(r.width <= 541, `配对区宽度应 ≤540px，实际 ${r.width}`)
  assert(Math.abs(r.leftGap - r.rightGap) < 2, `配对区应居中，左空 ${r.leftGap} 右空 ${r.rightGap}`)
}
/** 在习惯做题页内按精确文本点一个 .option（choice/plate 共用） */
async function clickHabitOptionText(page, text) {
  await page.evaluate((t) => {
    const b = [...document.querySelectorAll('[data-testid="habit-quiz"] .option')].find(
      (x) => x.textContent.trim() === t,
    )
    if (!b) throw new Error('找不到习惯选项: ' + t)
    b.click()
  }, text)
  await sleep(150)
}
/** 打开指定习惯题（从首页导航进列表再点题；做题页则先点返回） */
async function openHabitItem(page, itemId) {
  // 做完一题后结果弹框开着：遮罩盖住题下返回按钮，先点框内“回生活习惯小岛”关框。
  if ((await page.locator('[data-testid="result-dialog"]').count()) > 0) {
    await page.locator('[data-testid="result-dialog-back"]').click()
    await page.waitForSelector('[data-testid="habit-box"]', { timeout: 5000 })
  } else if ((await page.locator('[data-testid="habit-quiz"]').count()) > 0) {
    await page.locator('.quiz-header .back').click()
    await page.waitForSelector('[data-testid="habit-box"]', { timeout: 5000 })
  } else if ((await page.locator('[data-testid="habit-box"]').count()) === 0) {
    await gotoHabits(page)
  }
  await page.locator(`[data-testid="habit-item-go"][data-item="${itemId}"]`).click()
  await page.waitForSelector(`[data-testid="habit-quiz"][data-item="${itemId}"]`, { timeout: 5000 })
}
/** 答对后进下一题：弹框开着点框内主按钮（race 无弹框，点题下 habit-next）。 */
async function clickHabitNext(page) {
  if ((await page.locator('[data-testid="result-dialog-next"]').count()) > 0) {
    await page.locator('[data-testid="result-dialog-next"]').click()
  } else {
    await page.locator('[data-testid="habit-next"]').click()
  }
  await sleep(200)
}
/** 按 kind 答对一道习惯题（choice 可先答错一次；sort 可先排错一次） */
async function playHabitItem(page, itemId, { wrongFirst = false } = {}) {
  const item = ITEM[itemId]
  assert(item, `题库里没有 ${itemId}`)
  await openHabitItem(page, itemId)
  const step = item.steps[0]
  if (item.kind === 'choice') {
    if (wrongFirst) {
      const wrongIdx = (step.answer + 1) % step.options.length
      await clickHabitOptionText(page, step.options[wrongIdx])
      // choice 答错进结果弹框（2026-12-10）：只有“再选一次”，没有“下一题”；
      // 框内含 habit-wrong + hint + 讲解，点“再选一次”关框回选项。
      await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000 })
      const dialogText = await page.locator('[data-testid="result-dialog-body"]').innerText()
      assert(dialogText.includes(HABIT_COPY['habit-wrong']), `答错框应含清单文案，实际：${dialogText}`)
      assert(dialogText.includes(step.hint), `答错框应含 hint，实际：${dialogText}`)
      assert(dialogText.includes(step.explain), `choice 答错框也应显示讲解，实际：${dialogText}`)
      assert((await page.locator('[data-testid="result-dialog-next"]').count()) === 0, '习惯答错框不应有“下一题”')
      assert((await page.locator('[data-testid="result-dialog-retry"]').count()) === 1, '习惯答错框应有“再选一次”')
      await page.locator('[data-testid="result-dialog-retry"]').click()
      await sleep(200)
      assert((await page.locator('[data-testid="result-dialog"]').count()) === 0, '点“再选一次”后框应关闭')
      const disabled = await page.locator('[data-testid="habit-quiz"] .option:disabled').count()
      assert(disabled === 0, '答错后选项应仍可点（不罚、重选）')
      assert((await page.locator('[data-testid="habit-feedback"]').count()) === 0, '答错后不应出现答对反馈')
    }
    await clickHabitOptionText(page, step.options[step.answer])
    await page.waitForSelector('[data-testid="habit-feedback"]', { timeout: 5000 })
    const fb = await page.locator('[data-testid="habit-feedback"]').innerText()
    assert(fb.includes(step.explain), `答对反馈应含讲解，实际：${fb}`)
  } else if (item.kind === 'match') {
    // 配对表 answer[i] = 与第 i 张卡配对的下标；左列 options[0..2]、右列 options[3..5]；
    // 按文本点卡（列内顺序已打乱）
    const pairs = []
    for (let i = 0; i < 3; i++) pairs.push([i, step.answer[i]])
    assert(pairs.length === 3, `${itemId} 应恰好 3 对`)
    async function clickMatchCard(optionText) {
      await page.evaluate((t) => {
        const b = [...document.querySelectorAll('[data-testid="habit-match-card"]')].find(
          (x) => x.textContent.trim().replace(/^✅ /, '') === t,
        )
        if (!b) throw new Error('找不到配对卡: ' + t)
        b.click()
      }, optionText)
      await sleep(120)
    }
    /** 某列卡片的 data-card（orig 下标）按 DOM 顺序 */
    async function columnCards(side) {
      return page.evaluate((s) => {
        return [...document.querySelectorAll(`[data-testid="habit-match-col-${s}"] [data-testid="habit-match-card"]`)].map(
          (x) => Number(x.getAttribute('data-card')),
        )
      }, side)
    }
    async function matchedCards() {
      return page.evaluate(() =>
        [...document.querySelectorAll('[data-testid="habit-match-card"][data-matched="true"]')].map(
          (x) => x.textContent.trim().replace(/^✅ /, ''),
        ),
      )
    }
    // 两列结构：左列恰好是 options[0..2]、右列恰好是 options[3..5]，同一张卡不在两列出现
    const leftCards = await columnCards('left')
    const rightCards = await columnCards('right')
    assert(leftCards.length === 3 && rightCards.length === 3, `左右列应各 3 张卡，实际左 ${leftCards} 右 ${rightCards}`)
    assert(JSON.stringify([...leftCards].sort()) === JSON.stringify([0, 1, 2]), `左列应为 options[0..2] 的集合，实际：${leftCards}`)
    assert(JSON.stringify([...rightCards].sort()) === JSON.stringify([3, 4, 5]), `右列应为 options[3..5] 的集合，实际：${rightCards}`)
    assert(new Set([...leftCards, ...rightCards]).size === 6, '同一张卡不应在两列同时出现')
    // 列内打乱：同一题新鲜打开 5 次，左右列顺序每次都是对应集合的排列，且至少出现 2 种不同顺序
    const seenOrders = new Set([`${leftCards.join(',')}|${rightCards.join(',')}`])
    for (let n = 0; n < 4; n++) {
      await openHabitItem(page, itemId)
      const l = await columnCards('left')
      const r = await columnCards('right')
      assert(JSON.stringify([...l].sort()) === JSON.stringify([0, 1, 2]), `第 ${n + 2} 次打开左列应为 options[0..2] 的排列，实际：${l}`)
      assert(JSON.stringify([...r].sort()) === JSON.stringify([3, 4, 5]), `第 ${n + 2} 次打开右列应为 options[3..5] 的排列，实际：${r}`)
      seenOrders.add(`${l.join(',')}|${r.join(',')}`)
    }
    assert(seenOrders.size >= 2, `5 次打开应至少出现 2 种不同列顺序，实际只出现 ${seenOrders.size} 种`)
    // 玩法说明 1 处，文字与清单逐字一致
    assert((await page.locator('[data-testid="habit-match-how"]').count()) === 1, '配对题应显示玩法说明')
    assert(
      (await page.locator('[data-testid="habit-match-how"]').innerText()).trim() === HABIT_COPY['habit-match-how'],
      '玩法说明文字应与清单逐字一致',
    )
    // 配对区不超宽且居中（第 1 点：max-width 540px + margin auto）
    await assertMatchWrapSize(page)
    // 选中/取消/切换：点左卡选中，再点同一张取消（不判错），点同列另一张只选中后一张
    // 点选即读“选择了X”：首段朗读就是“选择了{去 emoji 的选项文字}”
    let n = await spokenCount(page)
    await clickMatchCard(step.options[pairs[0][0]])
    await waitSpokenCount(page, n + 1)
    let spoken = await spokenTexts(page)
    assert(
      spoken[spoken.length - 1] === pickedText(step.options[pairs[0][0]]),
      `首次点选首段应读「${pickedText(step.options[pairs[0][0]])}」，实际末段：${spoken[spoken.length - 1]}`,
    )
    const selCls = await page.evaluate((t) => {
      const b = [...document.querySelectorAll('[data-testid="habit-match-card"]')].find(
        (x) => x.textContent.trim().replace(/^✅ /, '') === t,
      )
      return b ? b.className : ''
    }, step.options[pairs[0][0]])
    assert(selCls.includes('sel'), `选中卡 class 应含 sel，实际：${selCls}`)
    assert(!selCls.includes('dim'), `选中卡 class 不应含 dim，实际：${selCls}`)
    // 再点已选中的卡取消选中：不新增朗读
    n = await spokenCount(page)
    await clickMatchCard(step.options[pairs[0][0]])
    await sleep(400)
    assert((await spokenCount(page)) === n, `取消选中不应新增朗读，点前 ${n} 段、点后 ${await spokenCount(page)} 段`)
    assert(
      (await page.locator('[data-testid="habit-match-card"].sel').count()) === 0,
      '再点已选中的卡应取消选中',
    )
    assert((await page.locator('[data-testid="habit-hint"]').count()) === 0, '取消选中不应判错出提示')
    // 再点选中、同列切换：各读一次“选择了X”
    n = await spokenCount(page)
    await clickMatchCard(step.options[pairs[0][0]])
    await waitSpokenCount(page, n + 1)
    spoken = await spokenTexts(page)
    assert(
      spoken[spoken.length - 1] === pickedText(step.options[pairs[0][0]]),
      `再次点选首段应读「${pickedText(step.options[pairs[0][0]])}」，实际末段：${spoken[spoken.length - 1]}`,
    )
    n = await spokenCount(page)
    await clickMatchCard(step.options[pairs[1][0]])
    await waitSpokenCount(page, n + 1)
    spoken = await spokenTexts(page)
    assert(
      spoken[spoken.length - 1] === pickedText(step.options[pairs[1][0]]),
      `同列切换首段应读「${pickedText(step.options[pairs[1][0]])}」，实际末段：${spoken[spoken.length - 1]}`,
    )
    const selCards = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="habit-match-card"].sel')].map((x) => x.textContent.trim()),
    )
    assert(
      selCards.length === 1 && selCards[0] === step.options[pairs[1][0]],
      `点同列另一张应只选中后一张，实际选中：${JSON.stringify(selCards)}`,
    )
    // 红 X 线（须在配对完成前做，否则错配的右卡已被禁用点不到）：点左再点错的右 →
    // 红线组 + X 出现、hint 出现、两卡未 matched；约 1.4s 后红线消失、.sel 数量 0。
    // 判定序列单次调用：["选择了Y", habit-wrong, hint]
    n = await spokenCount(page)
    await clickMatchCard(step.options[pairs[0][0]])
    await waitSpokenCount(page, n + 1)
    n = await spokenCount(page)
    await clickMatchCard(step.options[pairs[1][1]])
    await waitSpokenCount(page, n + 3)
    await assertSpokenSequence(page, [
      pickedText(step.options[pairs[1][1]]),
      HABIT_COPY['habit-wrong'],
      step.hint,
    ])
    await page.waitForFunction(
      () =>
        document.querySelectorAll('[data-testid="habit-match-line-bad"]').length === 1 &&
        document.querySelectorAll('[data-testid="habit-match-line-x"]').length === 1,
      null,
      { timeout: 5000 },
    )
    assert((await page.locator('[data-testid="habit-hint"]').count()) === 1, '配错应出现提示')
    const matchedAfterWrong = await matchedCards()
    assert(
      matchedAfterWrong.length === 0,
      `配错后两卡应未 matched，实际 matched：${JSON.stringify(matchedAfterWrong)}`,
    )
    await page.waitForFunction(
      () => document.querySelectorAll('[data-testid="habit-match-line-bad"]').length === 0,
      null,
      { timeout: 5000 },
    )
    assert(
      (await page.locator('[data-testid="habit-match-card"].sel').count()) === 0,
      '红线消失后应无选中卡',
    )
    // 错后重选不罚：点正确配对 → 绿线 1 条，两卡 matched；判定序列 ["选择了Y", habit-correct, explain]
    n = await spokenCount(page)
    await clickMatchCard(step.options[pairs[0][0]])
    await waitSpokenCount(page, n + 1)
    n = await spokenCount(page)
    await clickMatchCard(step.options[pairs[0][1]])
    await waitSpokenCount(page, n + 3)
    await assertSpokenSequence(page, [
      pickedText(step.options[pairs[0][1]]),
      HABIT_COPY['habit-correct'],
      step.explain,
    ])
    await page.waitForFunction(
      () => document.querySelectorAll('[data-testid="habit-match-line-ok"]').length === 1,
      null,
      { timeout: 5000 },
    )
    const matched1 = await matchedCards()
    assert(matched1.length === 2, `第 1 对配对后应有 2 张卡 matched，实际：${JSON.stringify(matched1)}`)
    await assertMatchLineEndpoints(page)
    // 先点右：点右卡再点左卡正确配对 → 绿线 2 条，四卡 matched
    n = await spokenCount(page)
    await clickMatchCard(step.options[pairs[1][1]])
    await waitSpokenCount(page, n + 1)
    n = await spokenCount(page)
    await clickMatchCard(step.options[pairs[1][0]])
    await waitSpokenCount(page, n + 3)
    await assertSpokenSequence(page, [
      pickedText(step.options[pairs[1][0]]),
      HABIT_COPY['habit-correct'],
      step.explain,
    ])
    await page.waitForFunction(
      () => document.querySelectorAll('[data-testid="habit-match-line-ok"]').length === 2,
      null,
      { timeout: 5000 },
    )
    const matched2 = await matchedCards()
    assert(matched2.length === 4, `先点右配对后应有 4 张卡 matched，实际：${JSON.stringify(matched2)}`)
    await assertMatchLineEndpoints(page)
    // 第 3 对配完出讲解
    n = await spokenCount(page)
    await clickMatchCard(step.options[pairs[2][0]])
    await waitSpokenCount(page, n + 1)
    n = await spokenCount(page)
    await clickMatchCard(step.options[pairs[2][1]])
    await waitSpokenCount(page, n + 3)
    await assertSpokenSequence(page, [
      pickedText(step.options[pairs[2][1]]),
      HABIT_COPY['habit-correct'],
      step.explain,
    ])
    await page.waitForSelector('[data-testid="habit-feedback"]', { timeout: 5000 })
    const fb = await page.locator('[data-testid="habit-feedback"]').innerText()
    assert(fb.includes(step.explain), `配对完成反馈应含讲解，实际：${fb}`)
  } else if (item.kind === 'plate') {
    for (let si = 0; si < 3; si++) {
      const s = item.steps[si]
      await page.waitForFunction(
        (q) => document.querySelector('[data-testid="habit-quiz"] .quiz-question')?.textContent.trim() === q,
        s.question,
        { timeout: 5000 },
      )
      await clickHabitOptionText(page, s.options[s.answer])
      await sleep(200)
      if (si < 2) {
        const plateText = await page.locator('[data-testid="habit-plate"]').innerText()
        assert(plateText.includes(s.options[s.answer]), `第 ${si + 1} 步选后餐盘应填入 ${s.options[s.answer]}，实际：${plateText}`)
      }
    }
    await page.waitForSelector('[data-testid="habit-feedback"]', { timeout: 5000 })
    const fb = await page.locator('[data-testid="habit-feedback"]').innerText()
    assert(fb.includes(item.steps[2].explain), `餐盘完成反馈应含第 3 步讲解，实际：${fb}`)
  } else if (item.kind === 'sort') {
    async function clickSortCard(optionText) {
      await page.evaluate((t) => {
        const b = [...document.querySelectorAll('[data-testid="habit-sort-card"]')].find(
          (x) => x.textContent.trim().replace(/^\d+\. /, '') === t,
        )
        if (!b) throw new Error('找不到排序卡: ' + t)
        b.click()
      }, optionText)
      await sleep(120)
    }
    if (wrongFirst) {
      const wrongOrder = [...step.answer].reverse()
      for (const idx of wrongOrder) await clickSortCard(step.options[idx])
      await page.waitForSelector('[data-testid="habit-hint"]', { timeout: 5000 })
      const hintText = await page.locator('[data-testid="habit-hint"]').innerText()
      assert(hintText.includes(HABIT_COPY['habit-wrong']), `排错提示应含清单文案，实际：${hintText}`)
      assert(hintText.includes(step.hint), `排错提示应含 hint，实际：${hintText}`)
      await page.locator('[data-testid="habit-sort-retry"]').click()
      await sleep(150)
      assert((await page.locator('[data-testid="habit-hint"]').count()) === 0, '点“再试一次”后提示应消失')
    }
    for (const idx of step.answer) await clickSortCard(step.options[idx])
    await page.waitForSelector('[data-testid="habit-feedback"]', { timeout: 5000 })
    const fb = await page.locator('[data-testid="habit-feedback"]').innerText()
    assert(fb.includes(step.explain), `排对反馈应含讲解，实际：${fb}`)
  } else if (item.kind === 'race') {
    throw new Error('race 题请用 playRace 单独跑')
  } else {
    throw new Error(`未知 kind：${item.kind}`)
  }
}
/** race 单独跑：开始 → 10 个食物各点一次（嚼一嚼瞬间）→ 吃完即结算（无倒计时） */
async function playRace(page, itemId) {
  const item = ITEM[itemId]
  assert(item?.kind === 'race', `${itemId} 应为 race 题`)
  await openHabitItem(page, itemId)
  await page.locator('[data-testid="habit-race-start"]').click()
  await page.waitForSelector('[data-testid="habit-race-time"]', { timeout: 5000 })
  for (const food of item.race.foods) {
    const btn = page.locator(`[data-testid="habit-race-food"][data-food="${food}"]`)
    await btn.click()
    // 点后先出现“嚼一嚼”瞬间
    await page.waitForFunction(
      (f) =>
        [...document.querySelectorAll('[data-testid="habit-race-food"]')].some(
          (x) => x.getAttribute('data-food') === f && x.textContent.includes('嚼一嚼'),
        ),
      food,
      { timeout: 5000 },
    )
    await sleep(700)
    assert((await btn.getAttribute('data-eaten')) === 'true', `点后 ${food} 应被吃掉`)
  }
  const eaten = await page.locator('[data-testid="habit-race-eaten"]').innerText()
  assert(eaten.includes('10'), `10 个食物都点后应显示吃了 10 个，实际：${eaten}`)
  await page.waitForSelector('[data-testid="habit-race-result"]', { timeout: 15000 })
  const stars = (await page.locator('[data-testid="habit-race-stars"]').innerText()).trim()
  assert(stars.includes('⭐⭐⭐'), `吃完应完成即给 3 星，实际：${stars}`)
  const result = await page.locator('[data-testid="habit-race-result"]').innerText()
  assert(result.includes(HABIT_COPY['habit-race-done']), `结算应含吃完文案，实际：${result}`)
  assert(!result.includes('还剩') && !result.includes('秒'), `结算不应有倒计时文案，实际：${result}`)
  assert(result.includes(item.steps[0].explain), `结算应含讲解，实际：${result}`)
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
  const btn = page.locator('[data-testid="habit-quiz"] button.primary, [data-testid="habit-quiz"] button.option').first()
  if ((await btn.count()) > 0) {
    const box = await btn.boundingBox()
    assert(box && box.x >= 0 && box.x + box.width <= r.win + 1, `${label}：主按钮超出视口 ${JSON.stringify(box)}`)
  }
}

async function main() {
  if (!existsSync(path.join(DIST, 'index.html'))) {
    console.error('dist/index.html 不存在：请先 npm run build')
    process.exit(2)
  }
  assert(HABIT_ITEMS.length === 50, `习惯题 ${HABIT_ITEMS.length} ≠ 50`)
  assert(HABIT_MODULES.length === 5, `习惯模块 ${HABIT_MODULES.length} ≠ 5`)
  for (let m = 1; m <= 5; m++) {
    assert(HABIT_ITEMS.filter((x) => x.module === m).length === 10, `模块 ${m} 应为 10 题`)
  }
  const kinds = new Set(HABIT_ITEMS.map((x) => x.kind))
  for (const k of ['choice', 'match', 'plate', 'sort', 'race']) {
    assert(kinds.has(k), `题库应含 ${k} 玩法`)
  }
  // 第 2 点：三道配对题右列 options[3..5] 带 emoji 前缀（与左列“emoji + 文字”一致）；
  // answer 索引不动；同一答案两题同一 emoji（“眼睛亮亮的”两处都是 👀）。
  const MATCH_RIGHT_EMOJI = {
    'H1-01': ['💪 长高长力气', '🦷 骨头牙齿结实', '👀 眼睛亮亮的'],
    'H1-02': ['👀 眼睛亮亮的', '🛡️ 少生病', '😌 肚子舒服'],
    'H2-10': ['🙏 说对不起', '🙋 先问一问', '🚶 轻轻绕过去'],
  }
  for (const [id, expected] of Object.entries(MATCH_RIGHT_EMOJI)) {
    const step = ITEM[id].steps[0]
    assert(
      JSON.stringify(step.options.slice(3)) === JSON.stringify(expected),
      `${id} 右列选项应为 ${JSON.stringify(expected)}，实际 ${JSON.stringify(step.options.slice(3))}`,
    )
  }
  assert(
    ITEM['H1-01'].steps[0].options[5] === ITEM['H1-02'].steps[0].options[3],
    '“眼睛亮亮的”在 H1-01 与 H1-02 里应为同一 emoji 文本',
  )
  // 观察项：H2-10 左列 options[0..2] 本来就没有 emoji，本次只改右列，左列保持不对称。
  assert(
    ITEM['H2-10'].steps[0].options.slice(0, 3).every((o) => !/^[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u.test(o)),
    'H2-10 左列应无 emoji 前缀（观察项：左列不对称）',
  )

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

  // ① 导航与首页入口在位、5 模块卡片齐全
  await check('导航与首页入口在位、5 模块卡片齐全', async () => {
    const { ctx, page } = await newPage()
    try {
      await gotoHome(page, base)
      assert((await page.locator('[data-testid="nav-habits"]').count()) === 1, '顶部导航应有“生活习惯小岛”')
      assert((await page.locator('[data-testid="habits-section"]').count()) === 1, '首页应有习惯版块入口')
      const section = await page.locator('[data-testid="habits-section"]').innerText()
      assert(section.includes(HABIT_COPY['habits-title']), '首页习惯版块应显示标题')
      assert(section.includes(HABIT_COPY['habits-entry']), '首页习惯版块应显示入口文案')
      assert(section.includes(HABIT_COPY['habits-desc']), '首页习惯版块应显示描述文案')
      for (const m of HABIT_MODULES) {
        assert((await page.locator(`[data-testid="habit-module-card"][data-module="${m.id}"]`).count()) >= 1, `首页应有模块 ${m.id} 卡片`)
        assert(section.includes(m.name), `首页习惯版块应显示模块名「${m.name}」`)
      }
      const progress = (await page.locator('[data-testid="habits-progress"]').first().innerText()).replace(/\s+/g, ' ')
      assert(/模块完成 0\/5/.test(progress) && /勋章 0\/5/.test(progress) && /已答 0\/50/.test(progress), `新号习惯进度应为 0/5、0/5、0/50，实际：${progress}`)
      await page.locator('[data-testid="nav-habits"]').click()
      await page.waitForSelector('[data-testid="habit-box"]', { timeout: 5000 })
      assert((await page.locator('[data-testid="habit-module-card"]').count()) === 5, '习惯列表页应有 5 张模块卡片')
      const boxText = await page.locator('[data-testid="habit-box"]').innerText()
      assert(boxText.includes(HABIT_COPY['habit-box-title']), '习惯宝盒标题应与清单一致')
      assert(boxText.includes(HABIT_COPY['habit-box-empty']), `空宝盒应显示清单文案，实际：${boxText}`)
      assert((await page.locator('[data-testid="habit-box-count"]').innerText()).trim() === '0', '空宝盒计数应为 0')
      for (const m of HABIT_MODULES) {
        assert((await page.locator(`[data-testid="habit-item-go"][data-item^="H${m.id}-"]`).count()) === 10, `模块 ${m.id} 应列出 10 道题入口`)
      }
      assert((await page.locator('[data-testid="habit-item-go"]').count()) === 50, '习惯列表页应有 50 个做题入口')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ② 五种玩法各跑通 1 道
  await check('五种玩法各跑通 1 道（choice 答对/答错、match、plate、sort、race）', async () => {
    const { ctx, page } = await newPage()
    try {
      await gotoHome(page, base)
      // choice：先答错（提示+讲解、可重选），再答对
      await playHabitItem(page, 'H1-03', { wrongFirst: true })
      assert((await page.locator('[data-testid="habit-match-how"]').count()) === 0, 'choice 题上不应显示配对玩法说明')
      let st = await getStore(page, HABITS_KEY)
      assert(st.answered['H1-03']?.correct === true, 'choice 答对后应写记录')
      // match：3 对全配对
      await playHabitItem(page, 'H1-01')
      st = await getStore(page, HABITS_KEY)
      assert(st.answered['H1-01']?.correct === true, 'match 完成后应写记录')
      // plate：三步依次选，餐盘随选择填充
      await playHabitItem(page, 'H1-08')
      st = await getStore(page, HABITS_KEY)
      assert(st.answered['H1-08']?.correct === true, 'plate 完成后应写记录')
      // sort：先排错（提示+再试一次），再排对
      await playHabitItem(page, 'H3-01', { wrongFirst: true })
      st = await getStore(page, HABITS_KEY)
      assert(st.answered['H3-01']?.correct === true, 'sort 排对后应写记录')
      // race：无倒计时、10 个食物吃完、完成即给 3 星结算
      await playRace(page, 'H1-10')
      st = await getStore(page, HABITS_KEY)
      assert(st.answered['H1-10']?.correct === true, 'race 吃完后应写记录')
      assert(Object.keys(st.answered).length === 5, `5 道题后已答应为 5，实际 ${Object.keys(st.answered).length}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ③ 模块 10 项全答授勋章、再玩不重复授
  await check('模块 10 项全答授勋章、再玩不重复授', async () => {
    const { ctx, page } = await newPage()
    try {
      await gotoHome(page, base)
      const module2 = HABIT_ITEMS.filter((x) => x.module === 2).map((x) => x.id)
      assert(module2.length === 10, '模块 2 应为 10 题')
      for (let i = 0; i < module2.length; i++) {
        await playHabitItem(page, module2[i])
        if (i < module2.length - 1) {
          await clickHabitNext(page)
          await page.waitForSelector(`[data-testid="habit-quiz"][data-item="${module2[i + 1]}"]`, { timeout: 5000 })
        }
      }
      // 第 10 题答对后出庆祝 + 奖励语
      await page.waitForSelector('[data-testid="habit-celebrate"]', { timeout: 5000 })
      const celebrate = await page.locator('[data-testid="habit-celebrate"]').innerText()
      assert(celebrate.includes(HABIT_COPY['habit-module-complete']), `庆祝应含清单文案，实际：${celebrate}`)
      assert(celebrate.includes(HABIT_COPY['habit-m2-reward']), `庆祝应含模块 2 奖励语，实际：${celebrate}`)
      const st = await getStore(page, HABITS_KEY)
      assert(st.medals['H-M2'], '模块 2 做完后应授勋章 H-M2')
      assert(Object.keys(st.answered).length === 10, `模块 2 做完后已答应为 10，实际 ${Object.keys(st.answered).length}`)
      const medalAt = st.medals['H-M2']
      // 首页与习惯列表进度行：庆祝在弹框里，点框内主按钮（已无未答题 → 回生活习惯小岛）
      await page.locator('[data-testid="result-dialog-next"]').click()
      await page.waitForSelector('[data-testid="habit-box"]', { timeout: 5000 })
      assert((await page.locator('[data-testid="habit-box-count"]').innerText()).trim() === '1', '宝盒计数应为 1')
      const slotState = await page.locator('[data-testid="habit-slot"][data-module="2"]').getAttribute('data-state')
      assert(slotState === 'earned', `模块 2 宝盒槽位应为 earned，实际 ${slotState}`)
      const progress = (await page.locator('[data-testid="habits-progress"]').innerText()).replace(/\s+/g, ' ')
      assert(/模块完成 1\/5/.test(progress) && /勋章 1\/5/.test(progress) && /已答 10\/50/.test(progress), `进度行应为 1/5、1/5、10/50，实际：${progress}`)
      await page.locator('[data-testid="nav-home"]').click()
      await page.waitForSelector('.hero', { timeout: 5000 })
      const homeProgress = (await page.locator('[data-testid="habits-progress"]').innerText()).replace(/\s+/g, ' ')
      assert(/模块完成 1\/5/.test(homeProgress) && /勋章 1\/5/.test(homeProgress) && /已答 10\/50/.test(homeProgress), `首页进度行应为 1/5、1/5、10/50，实际：${homeProgress}`)
      // 再玩 H2-01 并答对：勋章获得时间不变，不重复授
      await gotoHabits(page)
      await playHabitItem(page, 'H2-01')
      const st2 = await getStore(page, HABITS_KEY)
      assert(st2.medals['H-M2'] === medalAt, '再玩一次不应重写勋章获得时间')
      assert(Object.keys(st2.medals).length === 1, '再玩一次后勋章仍应为 1 枚')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ④ 家长报告习惯行数字正确
  await check('家长报告习惯行数字正确', async () => {
    const seed = habitsSeed(
      ['H2-01', 'H2-02', 'H2-03', 'H2-04', 'H2-05', 'H2-06', 'H2-07', 'H2-08', 'H2-09', 'H2-10', 'H1-01', 'H1-02', 'H1-03'],
      ['H-M2'],
    )
    const { ctx, page } = await newPage({ [HABITS_KEY]: seed })
    try {
      await gotoHome(page, base)
      await page.locator('[data-testid="nav-parent"]').click()
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('家长报告'), null, { timeout: 5000 })
      assert((await page.locator('[data-testid="parent-habits"]').count()) === 1, '家长报告应有习惯卡片')
      const line = (await page.locator('[data-testid="parent-habits-line"]').innerText()).replace(/\s+/g, ' ')
      assert(/模块完成 1\/5/.test(line) && /勋章 1\/5/.test(line) && /已答 13\/50/.test(line), `家长报告习惯行应为 1/5、1/5、13/50，实际：${line}`)
      const cardText = await page.locator('[data-testid="parent-habits"]').innerText()
      assert(cardText.includes('营养小达人') || cardText.includes('礼貌小卫士'), '家长报告习惯卡片应显示已获勋章名')
      assert(cardText.includes('2/10') || cardText.includes('3/10'), '家长报告习惯卡片应显示各模块已答数')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ⑤ P0 家长预览：5 模块各答题 + 通关 + 清进度按钮，7 键 0 变化
  await check('P0 预览 5 模块答题+通关后 7 个进度键 0 变化', async () => {
    const seed = {
      [ISLAND_KEY]: {
        answered: {
          'M01-Q01': { questionId: 'M01-Q01', module: 1, correct: true, answeredAt: new Date().toISOString() },
          'M01-Q02': { questionId: 'M01-Q02', module: 1, correct: false, answeredAt: new Date().toISOString() },
        },
        stars: { 'M01-Q01': 1 },
        lastPlayedAt: new Date().toISOString(),
      },
      [PRACTICE_KEY]: {
        answered: Object.fromEntries(
          Array.from({ length: 12 }, (_, i) => [
            `PR-Q${String(i + 1).padStart(2, '0')}`,
            { questionId: `PR-Q${String(i + 1).padStart(2, '0')}`, module: 0, correct: i < 11, answeredAt: new Date().toISOString() },
          ]),
        ),
        groups: {},
        lastPlayedAt: new Date().toISOString(),
      },
      [LADDER_KEY]: ladderSeed({
        trained: { L1: ['PR-Q13', 'PR-Q14'] },
        quizzes: {},
        medals: {},
        reviews: {},
      }),
      [HABITS_KEY]: habitsSeed(['H1-01', 'H1-02', 'H1-03']),
      [VOICE_KEY]: '测试系统语音',
      [CLOUD_VOICE_KEY]: 'xiaoxiao',
    }
    const { ctx, page } = await newPage(seed)
    const SNAP_KEYS = [ISLAND_KEY, PRACTICE_KEY, LADDER_KEY, HABITS_KEY, VOICE_KEY, CLOUD_VOICE_KEY, PREVIEW_KEY]
    const snapshot = () =>
      page.evaluate((keys) => {
        const out = {}
        keys.forEach((k) => { out[k] = window.localStorage.getItem(k) })
        return out
      }, SNAP_KEYS)
    const openPreview = async () => {
      await page.locator('[data-testid="nav-settings"]').click()
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('设置'), null, { timeout: 5000 })
      await page.locator('[data-testid="parent-preview-toggle"]').click()
      await page.waitForSelector('[data-testid="adult-check"]', { timeout: 5000 })
      const q = await page.locator('[data-testid="adult-check"] p').first().innerText()
      const m = q.match(/(\d+)\s*\+\s*(\d+)/)
      assert(m, `成人验证题应为两位数加法，实际：${q}`)
      await page.locator('[data-testid="adult-check-input"]').fill(String(Number(m[1]) + Number(m[2])))
      await page.locator('[data-testid="adult-check-submit"]').click()
      await page.waitForSelector('[data-testid="preview-banner"]', { timeout: 5000 })
    }
    try {
      await gotoHome(page, base)
      const before = await snapshot()
      assert(before[HABITS_KEY] && before[ISLAND_KEY], '播种后进度键应存在')
      await openPreview()
      await gotoHome(page, base)
      // 预览里 5 模块各答 1 道：H1-04、H2-01、H3-02、H4-01、H5-01（均为 choice）
      for (const itemId of ['H1-04', 'H2-01', 'H3-02', 'H4-01', 'H5-01']) {
        await playHabitItem(page, itemId)
        // 答对后弹框开着：点框内“回生活习惯小岛”关框回列表（题下返回被遮罩盖住）
        await page.locator('[data-testid="result-dialog-back"]').click()
        await page.waitForSelector('[data-testid="habit-box"]', { timeout: 5000 })
        // 习惯岛预览保持原样（John 2026-12-10 定夺）：网页版预览答过的卡片变绿打勾
        const chip = await page.locator(`[data-testid="habit-item-go"][data-item="${itemId}"]`).innerText()
        assert(chip.includes('✅'), `网页版预览下 ${itemId} 卡片应打勾（保持原样），实际：${chip}`)
      }
      // 预览里通关模块 2（10 项全答）：庆祝块只显示预览提示，不发勋章
      const module2 = HABIT_ITEMS.filter((x) => x.module === 2).map((x) => x.id)
      for (let i = 0; i < module2.length; i++) {
        await playHabitItem(page, module2[i])
        if (i < module2.length - 1) {
          await clickHabitNext(page)
          await page.waitForSelector(`[data-testid="habit-quiz"][data-item="${module2[i + 1]}"]`, { timeout: 5000 })
        }
      }
      await page.waitForSelector('[data-testid="habit-celebrate"]', { timeout: 5000 })
      const celebrate = await page.locator('[data-testid="habit-celebrate"]').innerText()
      assert(celebrate.includes(HABIT_COPY['habit-preview-note']), `预览庆祝块应显示清单里的预览提示，实际：${celebrate}`)
      assert(!celebrate.includes(HABIT_COPY['habit-m2-reward']), '预览庆祝块不应显示奖励语')
      // 庆祝在弹框里：点框内主按钮（已无未答题 → 回生活习惯小岛）
      await page.locator('[data-testid="result-dialog-next"]').click()
      await page.waitForSelector('[data-testid="habit-box"]', { timeout: 5000 })
      assert((await page.locator('[data-testid="habit-box-count"]').innerText()).trim() === '0', '预览通关后宝盒仍应为 0')
      // 清除按钮在预览下保持禁用（点不下去，即不执行清除）
      await page.locator('[data-testid="nav-settings"]').click()
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('设置'), null, { timeout: 5000 })
      assert((await page.locator('[data-testid="clear-progress-btn"]').isDisabled()) === true, '预览打开时清除进度按钮应禁用')
      await page.locator('[data-testid="parent-preview-toggle"]').click()
      await sleep(200)
      assert((await page.locator('[data-testid="preview-banner"]').count()) === 0, '关掉预览后横条应消失')
      const after = await snapshot()
      for (const k of SNAP_KEYS) {
        if (k === PREVIEW_KEY) continue
        assert(after[k] === before[k], `预览操作后 ${k} 不应变化`)
      }
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ⑥ 390px 与 1280px 无溢出
  await check('390px 与 1280px 下习惯列表与做题页无溢出', async () => {
    for (const vp of [
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]) {
      const { ctx, page } = await newPage({}, vp)
      try {
        await gotoHome(page, base)
        await assertNoOverflow(page, `${vp.width}px 首页习惯版块`)
        await gotoHabits(page)
        await assertNoOverflow(page, `${vp.width}px 习惯列表`)
        // choice 做题 + 反馈
        await playHabitItem(page, 'H1-03', { wrongFirst: true })
        await assertNoOverflow(page, `${vp.width}px choice 反馈`)
        // 答对后弹框开着：点框内“回生活习惯小岛”关框回列表
        await page.locator('[data-testid="result-dialog-back"]').click()
        await page.waitForSelector('[data-testid="habit-box"]', { timeout: 5000 })
        // match 做题
        await openHabitItem(page, 'H1-01')
        await assertNoOverflow(page, `${vp.width}px match 做题`)
        await page.locator('.quiz-header .back').click()
        await page.waitForSelector('[data-testid="habit-box"]', { timeout: 5000 })
        // plate 做题
        await openHabitItem(page, 'H1-08')
        await assertNoOverflow(page, `${vp.width}px plate 做题`)
        await page.locator('.quiz-header .back').click()
        await page.waitForSelector('[data-testid="habit-box"]', { timeout: 5000 })
        // sort 做题
        await openHabitItem(page, 'H3-01')
        await assertNoOverflow(page, `${vp.width}px sort 做题`)
        // race 进行中（只验进行中布局）
        await page.locator('.quiz-header .back').click()
        await page.waitForSelector('[data-testid="habit-box"]', { timeout: 5000 })
        await openHabitItem(page, 'H1-10')
        await page.locator('[data-testid="habit-race-start"]').click()
        await page.waitForSelector('[data-testid="habit-race-time"]', { timeout: 5000 })
        await assertNoOverflow(page, `${vp.width}px race 进行中`)
        assert((await pageErrors(page)).length === 0, `${vp.width}px 页面报错：${(await pageErrors(page)).join('; ')}`)
      } finally { await ctx.close() }
    }
  })

  // ⑦ habits-copy.json 与 App 内实际文案逐字一致
  await check('habits-copy.json 与 App 内实际文案逐字一致', async () => {
    assert(existsSync(HABITS_COPY_PATH), `清单文件不存在：${HABITS_COPY_PATH}`)
    const list = JSON.parse(readFileSync(HABITS_COPY_PATH, 'utf8'))
    assert(Array.isArray(list), '清单应为数组')
    const ids = list.map((x) => x.id)
    assert(new Set(ids).size === ids.length, '清单 id 应唯一')
    // 全量文本：COPY + 每题 scenario/question/options/hint/explain（与 verify-habits.mjs 同口径）
    const ALL_TEXTS = []
    for (const [id, text] of Object.entries(HABIT_COPY)) ALL_TEXTS.push({ id, text })
    for (const item of HABIT_ITEMS) {
      ALL_TEXTS.push({ id: `${item.id}-scenario`, text: item.scenario })
      item.steps.forEach((step, si) => {
        const n = si + 1
        ALL_TEXTS.push({ id: `${item.id}-step${n}-q`, text: step.question })
        step.options.forEach((opt, oi) => {
          ALL_TEXTS.push({ id: `${item.id}-step${n}-opt${oi}`, text: opt })
        })
        ALL_TEXTS.push({ id: `${item.id}-step${n}-hint`, text: step.hint })
        ALL_TEXTS.push({ id: `${item.id}-step${n}-explain`, text: step.explain })
      })
    }
    assert(list.length === ALL_TEXTS.length, `清单应为 ${ALL_TEXTS.length} 条，实际 ${list.length} 条`)
    const byId = new Map(ALL_TEXTS.map((t) => [t.id, t.text]))
    for (const entry of list) {
      assert(typeof entry.text === 'string' && entry.text.length > 0, `清单 ${entry.id} 文本不应为空`)
      assert(!entry.text.includes('{') && !entry.text.includes('}'), `清单 ${entry.id} 不应含占位符`)
      assert(byId.has(entry.id), `清单 ${entry.id} 在 habits.ts 里不存在`)
      assert(byId.get(entry.id) === entry.text, `清单 ${entry.id} 与 habits.ts 不一致：${entry.text} vs ${byId.get(entry.id)}`)
    }
    for (const t of ALL_TEXTS) {
      assert(ids.includes(t.id), `habits.ts 文本 ${t.id} 在清单里缺失`)
    }
    // 渲染层抽查：首页入口文案、宝盒空文案逐字出现在页面上
    const { ctx, page } = await newPage()
    try {
      await gotoHome(page, base)
      const section = await page.locator('[data-testid="habits-section"]').innerText()
      assert(section.includes(HABIT_COPY['habits-title']), '首页习惯标题应与清单一致')
      assert(section.includes(HABIT_COPY['habits-entry']), '首页习惯入口文案应与清单一致')
      await gotoHabits(page)
      const boxText = await page.locator('[data-testid="habit-box"]').innerText()
      assert(boxText.includes(HABIT_COPY['habit-box-empty']), '空宝盒文案应与清单一致')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ⑧ 全部文本均可走 speakSegments（mock 下每段都有播放请求，且只来自 COPY/题目字段）
  await check('全部朗读文本走 speakSegments、只来自 COPY/题目字段', async () => {
    // 允许朗读的文本集合：COPY 全部 + 每题 scenario/question/options/hint/explain，
    // 以及“情景 + 问题”的拼接（听一听一次读两段的调用形式是单条 utterance），
    // 以及配对题点选的“选择了X”（X 为去 emoji 前缀的选项文字；同一文本只一份）。
    const allowed = new Set(Object.values(HABIT_COPY))
    for (const item of HABIT_ITEMS) {
      allowed.add(item.scenario)
      for (const step of item.steps) {
        allowed.add(step.question)
        allowed.add(`${item.scenario} ${step.question}`)
        step.options.forEach((o) => {
          allowed.add(o)
          if (item.kind === 'match') allowed.add(pickedText(o))
        })
        allowed.add(step.hint)
        allowed.add(step.explain)
      }
    }
    const { ctx, page } = await newPage()
    try {
      await gotoHome(page, base)
      // 听一听：读情景 + 问题
      await openHabitItem(page, 'H1-03')
      const item = ITEM['H1-03']
      const beforeSpeak = (await spokenTexts(page)).length
      await page.locator('[data-testid="habit-speak"]').click()
      // 听一听读两段（情景 + 问题）：每段先走云音频 404 兜底再到系统语音，
      // 须等两段都到 mock 才断言，不能只等第一段。
      await waitSpokenCount(page, beforeSpeak + 2, 15000)
      let spoken = await spokenTexts(page)
      // speakSegments 按段顺序播：情景一段、问题一段（与数学题“听一听”单条
      // 拼接不同，这里是两段独立 utterance，各自都来自题目字段）。
      const listenSegs = spoken.slice(beforeSpeak)
      assert(
        listenSegs.includes(item.scenario) && listenSegs.includes(item.steps[0].question),
        `听一听应先后读出情景与问题，实际新增：${JSON.stringify(listenSegs)}`,
      )
      // 答错：读 habit-wrong + hint + explain（框内结论段与原来 inline 提示同一份）
      const beforeWrong = (await spokenTexts(page)).length
      const wrongIdx = (item.steps[0].answer + 1) % item.steps[0].options.length
      await clickHabitOptionText(page, item.steps[0].options[wrongIdx])
      await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000 })
      assert((await page.locator('[data-testid="result-dialog-retry"]').count()) === 1, 'choice 答错框应有“再选一次”')
      await waitSpokenCount(page, beforeWrong + 3)
      spoken = await spokenTexts(page)
      const wrongSegs = spoken.slice(beforeWrong)
      assert(wrongSegs.includes(HABIT_COPY['habit-wrong']), `答错朗读应含 habit-wrong，实际：${JSON.stringify(wrongSegs)}`)
      assert(wrongSegs.includes(item.steps[0].hint), `答错朗读应含 hint，实际：${JSON.stringify(wrongSegs)}`)
      assert(wrongSegs.includes(item.steps[0].explain), `答错朗读应含 explain，实际：${JSON.stringify(wrongSegs)}`)
      // 弹框盖住选项：先点“再选一次”关框回选项，再答对
      await page.locator('[data-testid="result-dialog-retry"]').click()
      await sleep(200)
      assert((await page.locator('[data-testid="result-dialog"]').count()) === 0, '点“再选一次”后框应关闭')
      // 答对：读 habit-correct + explain
      const beforeRight = (await spokenTexts(page)).length
      await clickHabitOptionText(page, item.steps[0].options[item.steps[0].answer])
      await page.waitForSelector('[data-testid="habit-feedback"]', { timeout: 5000 })
      await waitSpokenCount(page, beforeRight + 2)
      spoken = await spokenTexts(page)
      const rightSegs = spoken.slice(beforeRight)
      assert(rightSegs.includes(HABIT_COPY['habit-correct']), `答对朗读应含 habit-correct，实际：${JSON.stringify(rightSegs)}`)
      assert(rightSegs.includes(item.steps[0].explain), `答对朗读应含 explain，实际：${JSON.stringify(rightSegs)}`)
      // match 配对完成、plate、sort、race 结算的朗读也各取一段验证。
      // 讲解朗读走云音频 404 兜底再到系统 mock 的异步链，反馈出现时未必已播到
      // mock，必须等讲解文本出现在 __spoken 里再断言，不能读到即断言。
      await playHabitItem(page, 'H1-01')
      await waitSpokenIncludes(page, ITEM['H1-01'].steps[0].explain)
      spoken = await spokenTexts(page)
      assert(spoken.includes(ITEM['H1-01'].steps[0].explain), 'match 完成后应朗读讲解')
      await playHabitItem(page, 'H1-08')
      await waitSpokenIncludes(page, ITEM['H1-08'].steps[2].explain)
      spoken = await spokenTexts(page)
      assert(spoken.includes(ITEM['H1-08'].steps[2].explain), 'plate 完成后应朗读第 3 步讲解')
      await playHabitItem(page, 'H3-06')
      await waitSpokenIncludes(page, ITEM['H3-06'].steps[0].explain)
      spoken = await spokenTexts(page)
      assert(spoken.includes(ITEM['H3-06'].steps[0].explain), 'sort 完成后应朗读讲解')
      // 全量核查：本次会话所有播放请求都在允许集合内（无新增固定文案）
      const all = await spokenTexts(page)
      assert(all.length > 0, '本次会话应有朗读播放请求')
      const illegal = all.filter((t) => !allowed.has(t))
      assert(illegal.length === 0, `存在不在 COPY/题目字段内的朗读文本：${JSON.stringify(illegal)}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ⑨ “再读选项”按钮 + 模块 intro“听一听”按钮（设计 §3、§8.1 第 4 项）
  await check('再读选项读显示顺序的裸选项、race 无此按钮、模块 intro 可读', async () => {
    const { ctx, page } = await newPage()
    try {
      await gotoHome(page, base)
      await gotoHabits(page)
      // 模块 intro：5 张卡片各 1 个按钮，逐个点读 intro 文本
      const introBtns = await page.locator('[data-testid="habit-module-intro-speak"]').count()
      assert(introBtns === 5, `模块 intro 按钮应为 5 个，实际 ${introBtns}`)
      for (const m of HABIT_MODULES) {
        const before = await spokenCount(page)
        await page.locator(`[data-testid="habit-module-intro-speak"][data-module="${m.id}"]`).click()
        await waitSpokenIncludes(page, m.intro)
        const got = (await spokenTexts(page)).slice(before)
        assert(got.includes(m.intro), `模块 ${m.id} intro 应读出，实际新增：${JSON.stringify(got)}`)
        await sleep(100)
      }
      // choice：H1-03 按显示顺序读裸选项
      await openHabitItem(page, 'H1-03')
      const cLabels = (await page.locator('[data-testid="habit-option"] .habit-option-label').allInnerTexts()).map((t) => t.trim())
      assert(cLabels.length === 3, `H1-03 应显示 3 个选项，实际 ${JSON.stringify(cLabels)}`)
      const cWant = cLabels.map((t) => stripEmojiText(t))
      assert(cWant.every((t) => t !== ''), `H1-03 裸选项不应有空段：${JSON.stringify(cWant)}`)
      let before = await spokenCount(page)
      await page.locator('[data-testid="read-options"]').click()
      await waitSpokenCount(page, before + cWant.length)
      let got = (await spokenTexts(page)).slice(before)
      assert(JSON.stringify(got) === JSON.stringify(cWant), `H1-03 再读选项应为 ${JSON.stringify(cWant)}，实际 ${JSON.stringify(got)}`)
      // match：H1-01 左列上→下、再右列上→下，共 6 段（右列去 emoji 前缀）
      await openHabitItem(page, 'H1-01')
      const lLabels = (await page.locator('[data-testid="habit-match-col-left"] .habit-option-label').allInnerTexts()).map((t) => t.trim())
      const rLabels = (await page.locator('[data-testid="habit-match-col-right"] .habit-option-label').allInnerTexts()).map((t) => t.trim())
      assert(lLabels.length === 3 && rLabels.length === 3, `H1-01 左右列应各 3 张卡，实际左 ${JSON.stringify(lLabels)} 右 ${JSON.stringify(rLabels)}`)
      const mWant = [...lLabels, ...rLabels].map((t) => stripEmojiText(t))
      assert(mWant.every((t) => t !== ''), `H1-01 裸选项不应有空段：${JSON.stringify(mWant)}`)
      before = await spokenCount(page)
      await page.locator('[data-testid="read-options"]').click()
      await waitSpokenCount(page, before + 6)
      got = (await spokenTexts(page)).slice(before)
      assert(JSON.stringify(got) === JSON.stringify(mWant), `H1-01 再读选项应为 ${JSON.stringify(mWant)}，实际 ${JSON.stringify(got)}`)
      // sort：H3-06 按排序区从上到下读
      await openHabitItem(page, 'H3-06')
      const sLabels = (await page.locator('[data-testid="habit-sort-card"] .habit-option-label').allInnerTexts()).map((t) => t.trim())
      const sWant = sLabels.map((t) => stripEmojiText(t))
      assert(sWant.length > 0 && sWant.every((t) => t !== ''), `H3-06 裸选项不符：${JSON.stringify(sWant)}`)
      before = await spokenCount(page)
      await page.locator('[data-testid="read-options"]').click()
      await waitSpokenCount(page, before + sWant.length)
      got = (await spokenTexts(page)).slice(before)
      assert(JSON.stringify(got) === JSON.stringify(sWant), `H3-06 再读选项应为 ${JSON.stringify(sWant)}，实际 ${JSON.stringify(got)}`)
      // race：H1-10 不设“再读选项”按钮，但仍有“听一听”
      await openHabitItem(page, 'H1-10')
      assert((await page.locator('[data-testid="read-options"]').count()) === 0, '慢慢吃饭不应有“再读选项”按钮')
      assert((await page.locator('[data-testid="habit-speak"]').count()) === 1, '慢慢吃饭仍应有“听一听”按钮')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return 'intro 5/5 可读；choice/match/sort 再读选项按显示顺序；race 无按钮'
    } finally { await ctx.close() }
  })

  // ⑩ 题目列表沉底 + 结果弹框（2026-12-10）：模块页 chips 未答在前、已答在后；
  // 答对框点“下一题”跳到下一道未答题（跳过已答题）
  await check('题 chips 沉底 + 答对下一题跳未答题', async () => {
    const { ctx, page } = await newPage({ [HABITS_KEY]: habitsSeed(['H1-02', 'H1-05']) })
    try {
      await gotoHome(page, base)
      await gotoHabits(page)
      await page.locator('[data-testid="habit-module-card"][data-module="1"]').click()
      await page.waitForSelector('[data-testid="habit-item-go"]', { timeout: 5000 })
      const chipSel = '[data-testid="habit-module-card"][data-module="1"] [data-testid="habit-item-go"]'
      const ids = await page.$$eval(chipSel, (els) => els.map((el) => el.getAttribute('data-item')))
      const expected = ['H1-01', 'H1-03', 'H1-04', 'H1-06', 'H1-07', 'H1-08', 'H1-09', 'H1-10', 'H1-02', 'H1-05']
      assert(JSON.stringify(ids) === JSON.stringify(expected), `chips 顺序应为 ${expected.join(',')}，实际：${ids.join(',')}`)
      const firstText = (await page.locator(chipSel).first().innerText()).trim()
      assert(firstText.includes('▶'), `第一项应带 ▶ 下一道标记，实际：${firstText}`)
      // 做 H1-01 答对 → 框内“下一题”应跳到 H1-03（跳过已答的 H1-02）
      await playHabitItem(page, 'H1-01')
      await clickHabitNext(page)
      await page.waitForSelector('[data-testid="habit-quiz"][data-item="H1-03"]', { timeout: 5000 })
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return 'chips 沉底；H1-01 → 下一题 → H1-03'
    } finally { await ctx.close() }
  })

  await browser.close()
  server.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} 通过`)
  if (failed.length) {
    console.log('失败项:')
    failed.forEach((r) => console.log(` - ${r.name}: ${r.detail}`))
    process.exit(1)
  }
  console.log('✅ 生活习惯小岛检查全部通过')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
