// 分解图自查：node scripts/check-bond-diagrams.mjs（先 npm run build）
// 静态部分：60 题逐题核对——推导出的每一步数字必须与该题 explain 里的数字及顺序一致，
//   且每步算术独立验算正确；5 组示范图存在且与组方法一致；不渲染的题逐一列出原因。
//   静态核对用独立的 explain 解析（不复用 bondDiagram.ts 内部的正则），只信任 explain 文本。
// 浏览器部分（Playwright Firefox + mock speechSynthesis，复用 check-nav-settings 模式）：
//   390px 与 1280px 下图示不溢出；反馈区答对/答错都有图；岛屿反馈区无图；
//   图示文字不被朗读（只读 [表扬语/答错前缀, explain]）；进度与重练逻辑未变（答错回队尾）。
// 只读题库，不改数据；不碰 Worker、不推代码。
import { createServer } from 'node:http'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { firefox } from 'playwright-core'
import { PRACTICE_ROOM } from '../src/data/practiceRoom.ts'
import { tryDeriveBondDiagram } from '../src/components/bondDiagram.ts'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')
const PRACTICE_KEY = 'number-logic-quest-practice-v1'
const ISLAND_KEY = 'number-logic-quest-progress-v1'
const CLOUD_VOICE_KEY = 'number-logic-quest-cloud-voice-v1'

// 岛屿题库：Node ESM 解析不了 questions.ts 里无后缀的 ./m01 导入（bundler 解析），
// 故沿用 check-nav-settings.mjs 的正则解析（只读，用于取答案键）。
function loadIslandQuestions() {
  const files = readdirSync(path.join(ROOT, 'src', 'data')).filter((f) => /^m\d+\.ts$/.test(f))
  const qs = []
  const re =
    /\bid: '(M\d+-Q\d+)',[\s\S]*?story: '([^']*)',[\s\S]*?question: '([^']*)',[\s\S]*?options: \[([^\]]*)\],\s*answer: (\d+),[\s\S]*?explain: '([^']*)',/g
  for (const f of files) {
    const src = readFileSync(path.join(ROOT, 'src', 'data', f), 'utf8')
    for (const m of src.matchAll(re)) {
      const options = [...m[4].matchAll(/'([^']*)'/g)].map((x) => x[1])
      qs.push({ id: m[1], story: m[2], question: m[3], options, answer: Number(m[5]), explain: m[6] })
    }
  }
  return qs
}
const QUESTIONS = loadIslandQuestions()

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

// ================= 静态核对：独立解析 explain =================
// explain 里的全部等式（按出现顺序），如“9 加 1 等于 10”
function explainEquations(ex) {
  return [...ex.matchAll(/(\d+)\s*(加|减)\s*(\d+)\s*等于\s*(\d+)/g)].map((m) => ({
    a: Number(m[1]),
    op: m[2] === '加' ? '+' : '-',
    b: Number(m[3]),
    result: Number(m[4]),
  }))
}
// explain 里的拆法陈述：“把 b 拆成 c 和 d”或“w 可以拆成 k 和 a”
function explainSplit(ex) {
  let m = ex.match(/把 (\d+) 拆成 (\d+) 和 (\d+)/)
  if (m) return { whole: Number(m[1]), left: Number(m[2]), right: Number(m[3]) }
  m = ex.match(/(\d+) 可以拆成 (\d+) 和 (\d+)/)
  if (m) return { whole: Number(m[1]), left: Number(m[2]), right: Number(m[3]) }
  return null
}
const eqStr = (e) => `${e.a}${e.op}${e.b}=${e.result}`

const staticFailures = []
let staticChecked = 0
let staticEqChecked = 0

PRACTICE_ROOM.forEach((q, i) => {
  const tag = q.id
  const group = Math.floor(i / 12) + 1
  const pos = (i % 12) + 1
  const fail = (reason) => staticFailures.push(`${tag}: ${reason}`)
  staticChecked++
  try {
    const r = tryDeriveBondDiagram(q, group)
    if (!('data' in r)) {
      fail(`不渲染：${r.error}`)
      return
    }
    const data = r.data
    assert(data.questionId === q.id, 'questionId 不符')
    assert(data.group === group, 'group 不符')
    assert(Array.isArray(data.steps) && data.steps.length === 3, '应恰好 3 步')
    assert(data.steps.map((s) => s.no).join(',') === '1,2,3', '步骤编号应为 1,2,3')

    // 独立解析 explain：等式逐道验算；拆法与等式顺序作为期望步骤
    const eqs = explainEquations(q.explain)
    const split = explainSplit(q.explain)
    for (const e of eqs) {
      staticEqChecked++
      const got = e.op === '+' ? e.a + e.b : e.a - e.b
      if (got !== e.result) throw new Error(`explain 等式 ${eqStr(e)} 不成立，应为 ${got}`)
    }
    // 每组期望的等式条数与步骤映射（explain 等式按顺序出现）
    // G1 单题：1 道（10 减 n 等于 m），拆法由该等式隐含；G1 数对：1 道（a 加 b 等于 10）
    // G2 前 8 题：1 道；Q21/22：1 道“等于”等式 + 1 句“c 和 o 凑成 10”（不是等式句式）；
    // Q23/24：3 道；G3/G4/G5：3 道（前 2 道是步骤，末道是“所以”结论）
    let expectEqCount
    if (group === 1) expectEqCount = 1
    else if (group === 2) expectEqCount = pos <= 10 ? 1 : 3
    else expectEqCount = 3
    if (eqs.length !== expectEqCount) throw new Error(`explain 等式应为 ${expectEqCount} 道，实际 ${eqs.length} 道：${q.explain}`)
    // 末道等式的结果与正确答案的对应关系：
    // G2 Q23/24 问的是拆出的数 d（= 首道等式结果），不是末道得数 r；其余题末道结果即答案
    // （G1 数对题除外：末道等于 10 且数对即正确选项）。
    const lastEq = eqs[eqs.length - 1]
    if (group === 2 && pos >= 11) {
      if (Number(q.options[q.answer]) !== eqs[0].result) {
        throw new Error(`正确答案应为首道等式结果 ${eqs[0].result}（拆出的数），实际选项 ${q.options[q.answer]}`)
      }
    } else if (pos >= 10 && pos <= 12 && group === 1) {
      if (lastEq.result !== 10) throw new Error(`数对题末道等式应等于 10，实际 ${lastEq.result}`)
      if (q.options[q.answer] !== `${eqs[0].a} 和 ${eqs[0].b}`) throw new Error('正确数对与 explain 首道等式不一致')
    } else if (Number(q.options[q.answer]) !== lastEq.result) {
      throw new Error(`末道等式结果 ${lastEq.result} 与正确选项 ${q.options[q.answer]} 不一致`)
    }

    // 期望步骤：① 拆（树）②③ 按组取 explain 等式
    let expectSplit
    let expectEqSteps // [step2, step3] 的期望等式；result 步则为 null
    let expectResultText
    if (group === 1 && pos <= 9) {
      const e = eqs[0] // 10 减 n 等于 m
      expectSplit = { whole: 10, left: e.b, right: e.result }
      expectEqSteps = [{ a: e.b, op: '+', b: e.result, result: 10 }, null]
      expectResultText = `答案是 ${e.result}`
    } else if (group === 1) {
      const e = eqs[0] // a 加 b 等于 10
      expectSplit = { whole: 10, left: e.a, right: e.b }
      expectEqSteps = [e, null]
      expectResultText = `${e.a} 和 ${e.b} 正好凑成 10`
    } else if (group === 2 && pos <= 8) {
      expectSplit = split
      expectEqSteps = [eqs[0], null]
      expectResultText = `答案是 ${eqs[0].result}`
    } else if (group === 2 && pos <= 10) {
      // Q21/22：第 2 步“c 和 o 凑成 10”来自“凑成 10”句式，不是“等于”等式，单独解析
      const mt = q.explain.match(/(\d+) 和 (\d+) 凑成 10/)
      if (!mt) throw new Error('explain 里找不到“c 和 o 凑成 10”')
      const c = Number(mt[1])
      const o = Number(mt[2])
      if (c + o !== 10) throw new Error(`${c} 和 ${o} 凑不成 10`)
      if (!split || split.left !== c) throw new Error(`“凑成 10”的 ${c} 应为拆出的第一部分，拆法为 ${JSON.stringify(split)}`)
      expectSplit = split
      expectEqSteps = [{ a: c, op: '+', b: o, result: 10 }, null]
      expectResultText = `答案是 ${eqs[0].result}`
    } else if (group === 2) {
      expectSplit = split
      expectEqSteps = [eqs[1], eqs[2]]
    } else {
      // G3/G4/G5：步骤等式 = explain 前 2 道等式，末道是“所以”结论
      expectSplit = split
      expectEqSteps = [eqs[0], eqs[1]]
    }
    // 第 1 组拆法由等式隐含（无“拆成”陈述），其余组 explain 里须有拆法陈述
    if (group !== 1 && !split) throw new Error('explain 里找不到拆法陈述')

    // 逐项比对推导结果与 explain 独立解析
    const [s1, s2, s3] = data.steps
    if (s1.kind !== 'split' || !s1.tree) throw new Error('第 1 步应为分合树')
    if (JSON.stringify(s1.tree) !== JSON.stringify(expectSplit)) {
      throw new Error(`第 1 步树应为 ${JSON.stringify(expectSplit)}，推导为 ${JSON.stringify(s1.tree)}`)
    }
    if (s1.tree.left + s1.tree.right !== s1.tree.whole) throw new Error('第 1 步树左右之和不等于整体')
    const checkEqStep = (step, expect, no) => {
      if (expect === null) {
        if (step.kind !== 'result' || !step.resultText) throw new Error(`第 ${no} 步应为答案收尾`)
        if (expectResultText && step.resultText !== expectResultText) {
          throw new Error(`第 ${no} 步文案应为“${expectResultText}”，推导为“${step.resultText}”`)
        }
        return
      }
      if (step.kind !== 'equation' || !step.equation) throw new Error(`第 ${no} 步应为算式`)
      if (JSON.stringify(step.equation) !== JSON.stringify(expect)) {
        throw new Error(`第 ${no} 步算式应为 ${eqStr(expect)}，推导为 ${eqStr(step.equation)}`)
      }
      const got = step.equation.op === '+' ? step.equation.a + step.equation.b : step.equation.a - step.equation.b
      if (got !== step.equation.result) throw new Error(`第 ${no} 步算式 ${eqStr(step.equation)} 不成立`)
    }
    checkEqStep(s2, expectEqSteps[0], 2)
    checkEqStep(s3, expectEqSteps[1], 3)
  } catch (e) {
    fail(e.message)
  }
})

await check('静态：60 题逐题核对（推导数字与 explain 顺序一致、算术独立验算）', () => {
  if (staticFailures.length) {
    throw new Error(`${staticFailures.length} 题不通过：\n  - ` + staticFailures.join('\n  - '))
  }
  return `${staticChecked} 题全部通过，等式验算 ${staticEqChecked} 道`
})

await check('静态：5 组示范图存在且与组方法一致', () => {
  const demos = { 1: 'PR-Q01', 2: 'PR-Q13', 3: 'PR-Q25', 4: 'PR-Q37', 5: 'PR-Q49' }
  const expectStep2 = { 1: '凑成 10', 2: '算一算', 3: '凑成 10', 4: '破十', 5: '凑成整十' }
  for (const [g, id] of Object.entries(demos)) {
    const q = PRACTICE_ROOM.find((x) => x.id === id)
    const r = tryDeriveBondDiagram(q, Number(g))
    assert('data' in r, `${id} 示范图推导失败：${'error' in r ? r.error : ''}`)
    assert(r.data.steps[1].title === expectStep2[g], `${id} 第 2 步应为“${expectStep2[g]}”，实际“${r.data.steps[1].title}”`)
    assert(r.data.steps[0].kind === 'split', `${id} 第 1 步应为分合树`)
  }
  return 'Q01/Q13/Q25/Q37/Q49 均可推导，第 2 步标题分别为 凑成 10 / 算一算 / 凑成 10 / 破十 / 凑成整十'
})

// ================= 浏览器检查 =================
const MOCK_VOICES = [
  { name: 'Microsoft Xiaoxiao Online (Natural) - Chinese (Simplified, PRC)', lang: 'zh-CN' },
  { name: 'Google 普通话（中国大陆）', lang: 'zh_CN' },
  { name: 'Microsoft Yunyang Online', lang: 'zh-TW' },
  { name: 'Google US English', lang: 'en-US' },
]

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' }
function serve() {
  return new Promise((resolve) => {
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
      speak(u) {
        window.__spoken.push({ text: u.text, voice: u.voice ? u.voice.name : null, lang: u.lang, rate: u.rate, pitch: u.pitch });
        setTimeout(() => { try { u.onend && u.onend(); } catch (e) {} }, 10);
      },
      cancel() {},
      pause() {},
      resume() {},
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

async function currentQuestion(page, list) {
  const story = (await page.locator('.quiz-story').innerText()).trim()
  const question = (await page.locator('.quiz-question').innerText()).trim()
  const matches = list.filter((q) => q.story === story && q.question === question)
  assert(matches.length === 1, `题干定位到 ${matches.length} 道题（story=${story}）`)
  return matches[0]
}
async function clickOptionText(page, text) {
  const opts = page.locator('.option')
  const n = await opts.count()
  for (let i = 0; i < n; i++) {
    if ((await opts.nth(i).innerText()).trim() === text) {
      await opts.nth(i).click()
      await sleep(150)
      return
    }
  }
  throw new Error(`选项里找不到“${text}”`)
}
async function spokenCount(page) {
  return page.evaluate(() => window.__spoken.length)
}
async function waitSpoken(page, before, n, timeout = 5000) {
  await page.waitForFunction((x) => window.__spoken.length >= x, before + n, { timeout })
  return page.evaluate((x) => window.__spoken.slice(x), before)
}
async function noOverflow(page, where) {
  const m = await page.evaluate(() => {
    const bad = []
    document.querySelectorAll('.bond-diagram').forEach((el) => {
      const r = el.getBoundingClientRect()
      if (r.right > window.innerWidth + 1 || r.left < -1) {
        bad.push(`${el.getAttribute('data-question')}: left=${Math.round(r.left)} right=${Math.round(r.right)}`)
      }
    })
    return { scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, bad }
  })
  assert(m.scrollWidth <= m.innerWidth, `${where} 横向溢出：scrollWidth=${m.scrollWidth} > innerWidth=${m.innerWidth}`)
  assert(m.bad.length === 0, `${where} 分解图超出视口：${m.bad.join('；')}`)
  return `scrollWidth=${m.scrollWidth}<=innerWidth=${m.innerWidth}，${m.bad.length === 0 ? '分解图均在视口内' : ''}`
}

async function main() {
  // 静态部分已在顶层跑完；浏览器部分需要构建产物
  if (!existsSync(path.join(DIST, 'index.html'))) {
    console.error('dist/index.html 不存在：请先 npm run build（浏览器部分未跑）')
    const failed = results.filter((r) => !r.ok)
    console.log(`\n${results.length - failed.length}/${results.length} 通过（仅静态）`)
    process.exit(failed.length ? 1 : 2)
  }
  const server = await serve()
  const port = server.address().port
  const base = `http://127.0.0.1:${port}/`
  const exe = findFirefox()
  const browser = await firefox.launch({ headless: true, ...(exe ? { executablePath: exe } : {}) })
  console.log(`Firefox: ${exe ?? '(playwright 默认)'}`)

  async function newPage({ viewport, presetPractice } = {}) {
    const ctx = await browser.newContext({ ...(viewport ? { viewport } : {}) })
    const page = await ctx.newPage()
    if (presetPractice !== undefined) {
      await page.addInitScript(
        `window.localStorage.setItem(${JSON.stringify(PRACTICE_KEY)}, ${JSON.stringify(JSON.stringify(presetPractice))});`,
      )
    }
    // 云声音预设为 system：反馈朗读直走 mock 的 speechSynthesis，不走网络
    await page.addInitScript(
      `window.localStorage.setItem(${JSON.stringify(CLOUD_VOICE_KEY)}, 'system');`,
    )
    await page.addInitScript(mockInitScript())
    page.on('pageerror', (e) => console.log('  [pageerror]', e.message))
    return { ctx, page }
  }
  async function gotoHome(page) {
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.hero', { timeout: 5000 })
  }
  async function gotoPractice(page) {
    await page.locator('[data-testid="nav-practice"]').click()
    await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('练功房'), { timeout: 5000 })
  }

  // ① 390px 练功房首页：5 组示范图都在，不溢出
  {
    const { ctx, page } = await newPage({ viewport: { width: 390, height: 844 } })
    try {
      await check('① 390px 练功房首页：5 组示范图都在且不溢出', async () => {
        await gotoHome(page, base)
        await gotoPractice(page)
        const ids = await page.$$eval('.bond-demo [data-testid="bond-diagram"]', (els) =>
          els.map((el) => el.getAttribute('data-question')),
        )
        assert(ids.length === 5, `示范图应为 5 个，实际 ${ids.length} 个`)
        assert(
          JSON.stringify(ids) === JSON.stringify(['PR-Q01', 'PR-Q13', 'PR-Q25', 'PR-Q37', 'PR-Q49']),
          `示范图题号不符：${ids.join(',')}`,
        )
        const steps = await page.$$eval('.bond-demo .bond-step', (els) => els.length)
        assert(steps === 15, `示范图步骤卡片应为 15 张，实际 ${steps} 张`)
        return (await noOverflow(page, '练功房首页 390px')) + `；示范图 ${ids.join('/')}`
      })
    } finally {
      await ctx.close()
    }
  }

  // ② 1280px：练功房首页不溢出；反馈区 3 步横向排
  {
    const { ctx, page } = await newPage({ viewport: { width: 1280, height: 800 } })
    try {
      await check('② 1280px 练功房首页不溢出，反馈区 3 步横向排', async () => {
        await gotoHome(page, base)
        await gotoPractice(page)
        await noOverflow(page, '练功房首页 1280px')
        await page.locator('.module-card', { hasText: '补数对' }).first().click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        await sleep(100)
        const q1 = await currentQuestion(page, PRACTICE_ROOM)
        assert(q1.id === 'PR-Q01', `第 1 组首题应为 PR-Q01，实际 ${q1.id}`)
        const before = await spokenCount(page)
        await clickOptionText(page, q1.options.find((o, i) => i !== q1.answer))
        await page.waitForSelector('.wrong-box', { timeout: 5000 })
        const dir = await page.$eval('.wrong-box .bond-steps', (el) => getComputedStyle(el).flexDirection)
        assert(dir === 'row', `1280px 反馈区步骤应横向（flex-direction=row），实际 ${dir}`)
        await noOverflow(page, '反馈区 1280px')
        const spoken = await waitSpoken(page, before, 2)
        assert(spoken.length === 2, `答错反馈应读 2 段，实际 ${spoken.length} 段`)
        assert(spoken[1].text === q1.explain, '答错反馈第 2 段应为 explain 原文')
        assert(!spoken.some((s) => /分解图|①|②|③/.test(s.text)), `朗读混入图示文字：${JSON.stringify(spoken.map((s) => s.text))}`)
        return `首页无溢出；答错反馈图横向 row，第 1 题 ${q1.id}，朗读 2 段且无图示文字`
      })
    } finally {
      await ctx.close()
    }
  }

  // ③ 练功房反馈：答错有图、答对有图、图示文字不被读、答错回队尾、进度键正确
  {
    const { ctx, page } = await newPage({ viewport: { width: 390, height: 844 } })
    try {
      await check('③ 练功房反馈：答错/答对都有图，不读图示文字，答错回队尾', async () => {
        await gotoHome(page, base)
        await gotoPractice(page)
        await page.locator('.module-card', { hasText: '补数对' }).first().click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        await sleep(100)
        // 第 1 题答错：wrong-box 有图
        const q1 = await currentQuestion(page, PRACTICE_ROOM)
        let before = await spokenCount(page)
        await clickOptionText(page, q1.options.find((o, i) => i !== q1.answer))
        await page.waitForSelector('.wrong-box', { timeout: 5000 })
        let dq = await page.$eval('.wrong-box [data-testid="bond-diagram"]', (el) => el.getAttribute('data-question'))
        assert(dq === q1.id, `答错反馈图题号应为 ${q1.id}，实际 ${dq}`)
        let spoken = await waitSpoken(page, before, 2)
        assert(spoken[1].text === q1.explain, '答错朗读第 2 段应为 explain')
        assert(!spoken.some((s) => /分解图|①|②|③/.test(s.text)), '答错朗读混入图示文字')
        await noOverflow(page, '答错反馈 390px')
        // 其余 11 题答对：第 2 题答对时 correct-box 有图且朗读 2 段
        for (let n = 0; n < 11; n++) {
          await page.locator('button.primary', { hasText: '下一题' }).click()
          await sleep(200)
          const q = await currentQuestion(page, PRACTICE_ROOM)
          before = await spokenCount(page)
          await clickOptionText(page, q.options[q.answer])
          await page.waitForSelector('.correct-box', { timeout: 5000 })
          if (n === 0) {
            dq = await page.$eval('.correct-box [data-testid="bond-diagram"]', (el) => el.getAttribute('data-question'))
            assert(dq === q.id, `答对反馈图题号应为 ${q.id}，实际 ${dq}`)
            spoken = await waitSpoken(page, before, 2)
            assert(spoken[1].text === q.explain, '答对朗读第 2 段应为 explain')
            assert(!spoken.some((s) => /分解图|①|②|③/.test(s.text)), '答对朗读混入图示文字')
            await noOverflow(page, '答对反馈 390px')
          }
        }
        // 下一题应回到队尾重练的第 1 题
        await page.locator('button.primary', { hasText: '下一题' }).click()
        await sleep(200)
        const qBack = await currentQuestion(page, PRACTICE_ROOM)
        assert(qBack.id === q1.id, `队尾重练的题不是第 1 题：${qBack.id}，期望 ${q1.id}`)
        await clickOptionText(page, qBack.options[qBack.answer])
        await page.waitForSelector('.correct-box', { timeout: 5000 })
        await page.locator('button.primary', { hasText: '完成本组' }).click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        const result = (await page.locator('.quiz-story').innerText()).trim()
        assert(result.includes('12/12'), `本组结果不符：${result}`)
        const practice = await page.evaluate((k) => JSON.parse(window.localStorage.getItem(k) ?? 'null'), PRACTICE_KEY)
        assert(practice?.groups['1']?.done === true, '练功房键未记第 1 组 done')
        const island = await page.evaluate((k) => window.localStorage.getItem(k), ISLAND_KEY)
        const islandAnswered = island ? Object.keys(JSON.parse(island).answered ?? {}) : []
        assert(islandAnswered.length === 0, `岛进度被污染：${islandAnswered.join(',')}`)
        return `${q1.id} 答错回队尾重练答对，本组 12/12；反馈图答对答错都有，朗读无图示文字，岛进度 0 条`
      })
    } finally {
      await ctx.close()
    }
  }

  // ④ 岛屿反馈区无图（答错与答对各一题）
  // 今日站按设计 §7 先指练功房：本块要进岛题，播种练功房全 done
  {
    const PRACTICE_ALL_DONE = { answered: {}, groups: { 1: { done: true, correct: 12 }, 2: { done: true, correct: 12 }, 3: { done: true, correct: 12 }, 4: { done: true, correct: 12 }, 5: { done: true, correct: 12 } }, lastPlayedAt: null }
    const { ctx, page } = await newPage({ presetPractice: PRACTICE_ALL_DONE })
    try {
      await check('④ 岛屿反馈区无图（答错/答对）', async () => {
        await gotoHome(page, base)
        await page.locator('button', { hasText: '开始探险' }).first().click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        await sleep(100)
        const q1 = await currentQuestion(page, QUESTIONS)
        assert(!q1.id.startsWith('PR-'), `岛屿首题不应为练功房题：${q1.id}`)
        await clickOptionText(page, q1.options.find((o, i) => i !== q1.answer))
        await page.waitForSelector('.wrong-box', { timeout: 5000 })
        assert((await page.locator('.wrong-box [data-testid="bond-diagram"]').count()) === 0, '岛屿答错反馈出现了分解图')
        await page.locator('button.primary', { hasText: '下一题' }).click()
        await sleep(200)
        const q2 = await currentQuestion(page, QUESTIONS)
        await clickOptionText(page, q2.options[q2.answer])
        await page.waitForSelector('.correct-box', { timeout: 5000 })
        assert((await page.locator('.correct-box [data-testid="bond-diagram"]').count()) === 0, '岛屿答对反馈出现了分解图')
        return `${q1.id} 答错无图，${q2.id} 答对无图`
      })
    } finally {
      await ctx.close()
    }
  }

  await browser.close()
  server.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} 通过`)
  if (failed.length > 0) {
    console.log('失败：' + failed.map((r) => r.name).join('；'))
    process.exit(1)
  }
}

main().catch((e) => {
  console.error('自查脚本异常：', e)
  process.exit(2)
})
