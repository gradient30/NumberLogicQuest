// 练功房三步引导自查：node scripts/check-practice-three-step.mjs（先 npm run build）
// 静态部分：从 practiceRoom.ts 真实数据独立推导第 3/4 组 24 道题的三步
//   （不采信 threeStep.ts 内部正则之外的任何口头结论——本脚本用自己的正则重解析
//   explain，再与 tryDeriveThreeStep 的结果逐项比对；同时与设计 §1 总表逐题核对）：
//   第 3 组解析 explain 的“把 b 拆成 c 和 r”，验算 c=10-a、r=b-c、10+r=正确答案；
//   第 4 组解析“把 a 拆成 10 和 u”“10 减 b 等于 m”“m 加 u 等于总数”，
//   验算 u=a-10、10-b=m、m+u=正确答案、u<b；验证步骤选项集符合设计 §3 规则；
//   验证 56 条步骤提示去重后恰好 56 条；验证引导只出现在第 3/4 组（其余 36 题
//   tryDeriveThreeStep 均返回 error）；验证十格阵格数（源码 10 格 ×2）与 CSS。
// 浏览器部分（Playwright Firefox + mock speechSynthesis，复用 check-bond-diagrams 模式）：
//   390px 与 1280px 下引导面板与十格阵不溢出；第 3 组 Q25 与第 4 组 Q37 全流程
//   （答错可重试不罚分 → ① 对 → ② 对 → ③ 答总数 → 反馈区数棒树图仍在）；
//   步骤朗读序列 [选择了X, 对了。, 下一步提示] / [选择了X, 再想一想。]；
//   第 1/2/5 组首题无引导面板；家长预览 P0：预览下走完三步并答题，前后全部
//   localStorage 进度键 0 变化。
// 2026-12-10 三件显示决策：步骤 ①② 答错加一行可见“再想一想”（与语音同一句，
//   错态窗口 1500ms 内显示；步骤 ③ 与第 1/2/5 组答错无此行；预览下照常显示且 0 写入）。
// 只读题库，不改数据；不碰 Worker、不推代码。
import { createServer } from 'node:http'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { firefox } from 'playwright-core'
import { PRACTICE_ROOM } from '../src/data/practiceRoom.ts'
import {
  breakTenStep2Options,
  makeTenSongLine,
  makeTenStepOptions,
  tryDeriveThreeStep,
} from '../src/data/threeStep.ts'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')
const APP_SRC = readFileSync(path.join(ROOT, 'src', 'App.tsx'), 'utf8')
const CSS_SRC = readFileSync(path.join(ROOT, 'src', 'index.css'), 'utf8')
const THREE_STEP_SRC = readFileSync(path.join(ROOT, 'src', 'data', 'threeStep.ts'), 'utf8')
const PRACTICE_KEY = 'number-logic-quest-practice-v1'
const ISLAND_KEY = 'number-logic-quest-progress-v1'
const LADDER_KEY = 'number-logic-quest-ladder-v1'
const HABITS_KEY = 'number-logic-quest-habits-v1'
const PREVIEW_KEY = 'number-logic-quest-parent-preview-v1'
const CLOUD_VOICE_KEY = 'number-logic-quest-cloud-voice-v1'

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
const eqSet = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())

// ================= 静态核对：独立推导 =================
// 设计 §1 总表（a+b / a-b、c、r / u、m、总数），作为独立期望值与推导结果逐题核对。
const EXPECT_G3 = {
  'PR-Q25': { a: 9, b: 5, c: 1, r: 4, total: 14 },
  'PR-Q26': { a: 9, b: 3, c: 1, r: 2, total: 12 },
  'PR-Q27': { a: 9, b: 7, c: 1, r: 6, total: 16 },
  'PR-Q28': { a: 9, b: 2, c: 1, r: 1, total: 11 },
  'PR-Q29': { a: 8, b: 6, c: 2, r: 4, total: 14 },
  'PR-Q30': { a: 8, b: 5, c: 2, r: 3, total: 13 },
  'PR-Q31': { a: 7, b: 6, c: 3, r: 3, total: 13 },
  'PR-Q32': { a: 7, b: 8, c: 3, r: 5, total: 15 },
  'PR-Q33': { a: 6, b: 7, c: 4, r: 3, total: 13 },
  'PR-Q34': { a: 6, b: 5, c: 4, r: 1, total: 11 },
  'PR-Q35': { a: 5, b: 8, c: 5, r: 3, total: 13 },
  'PR-Q36': { a: 8, b: 9, c: 2, r: 7, total: 17 },
}
const EXPECT_G4 = {
  'PR-Q37': { a: 11, b: 2, u: 1, m: 8, total: 9 },
  'PR-Q38': { a: 11, b: 4, u: 1, m: 6, total: 7 },
  'PR-Q39': { a: 12, b: 5, u: 2, m: 5, total: 7 },
  'PR-Q40': { a: 12, b: 3, u: 2, m: 7, total: 9 },
  'PR-Q41': { a: 13, b: 5, u: 3, m: 5, total: 8 },
  'PR-Q42': { a: 13, b: 7, u: 3, m: 3, total: 6 },
  'PR-Q43': { a: 14, b: 6, u: 4, m: 4, total: 8 },
  'PR-Q44': { a: 14, b: 9, u: 4, m: 1, total: 5 },
  'PR-Q45': { a: 15, b: 7, u: 5, m: 3, total: 8 },
  'PR-Q46': { a: 16, b: 8, u: 6, m: 2, total: 8 },
  'PR-Q47': { a: 17, b: 9, u: 7, m: 1, total: 8 },
  'PR-Q48': { a: 18, b: 9, u: 8, m: 1, total: 9 },
}

const g3 = PRACTICE_ROOM.slice(24, 36)
const g4 = PRACTICE_ROOM.slice(36, 48)
const allPrompts = new Set()
const staticFailures = []

function independentG3(q) {
  // 本脚本自己的解析（不复用 threeStep.ts 的正则）：visual 取 a、b；explain 取拆法与等式。
  const v = q.visual
  assert(v?.type === 'numbers' && v.items?.length === 2, `${q.id}: visual 不是两个数字`)
  const a = Number(v.items[0])
  const b = Number(v.items[1])
  const split = q.explain.match(/把 (\d+) 拆成 (\d+) 和 (\d+)/)
  assert(split, `${q.id}: explain 无“把 b 拆成 c 和 r”`)
  const c = Number(split[2])
  const r = Number(split[3])
  assert(Number(split[1]) === b, `${q.id}: 拆法被拆数 ${split[1]} ≠ b=${b}`)
  const total = Number(q.options[q.answer])
  assert(c === 10 - a, `${q.id}: c=${c} ≠ 10-a=${10 - a}`)
  assert(r === b - c, `${q.id}: r=${r} ≠ b-c=${b - c}`)
  assert(10 + r === total, `${q.id}: 10+r=${10 + r} ≠ 正确答案 ${total}`)
  assert(a + b === total, `${q.id}: a+b=${a + b} ≠ 正确答案 ${total}`)
  return { a, b, c, r, total }
}

function independentG4(q) {
  const v = q.visual
  assert(v?.type === 'numbers' && v.items?.length === 2, `${q.id}: visual 不是两个数字`)
  const a = Number(v.items[0])
  const b = Number(v.items[1])
  const split = q.explain.match(/把 (\d+) 拆成 10 和 (\d+)/)
  assert(split, `${q.id}: explain 无“把 a 拆成 10 和 u”`)
  const u = Number(split[2])
  assert(Number(split[1]) === a, `${q.id}: 拆法被拆数 ${split[1]} ≠ a=${a}`)
  const eq1 = q.explain.match(/10 减 (\d+) 等于 (\d+)/)
  assert(eq1, `${q.id}: explain 无“10 减 b 等于 m”`)
  const m = Number(eq1[2])
  assert(Number(eq1[1]) === b, `${q.id}: 10 减的数 ${eq1[1]} ≠ b=${b}`)
  const eq2 = q.explain.match(/(\d+) 加 (\d+) 等于 (\d+)/)
  assert(eq2, `${q.id}: explain 无“m 加 u 等于总数”`)
  const total = Number(q.options[q.answer])
  assert(Number(eq2[1]) === m && Number(eq2[2]) === u && Number(eq2[3]) === total,
    `${q.id}: “m 加 u 等于总数”${eq2[0]} 与 m=${m}、u=${u}、总数=${total} 不符`)
  assert(u === a - 10, `${q.id}: u=${u} ≠ a-10=${a - 10}`)
  assert(m === 10 - b, `${q.id}: m=${m} ≠ 10-b=${10 - b}`)
  assert(m + u === total, `${q.id}: m+u=${m + u} ≠ 正确答案 ${total}`)
  assert(u < b, `${q.id}: u=${u} 不小于 b=${b}`)
  assert(a - b === total, `${q.id}: a-b=${a - b} ≠ 正确答案 ${total}`)
  return { a, b, u, m, total }
}

await check('静态：24 道三步独立推导与设计 §1 总表逐题一致', () => {
  for (const q of g3) {
    const got = independentG3(q)
    const exp = EXPECT_G3[q.id]
    assert(JSON.stringify(got) === JSON.stringify(exp), `${q.id}: 独立推导 ${JSON.stringify(got)} ≠ 总表 ${JSON.stringify(exp)}`)
    const r = tryDeriveThreeStep(q, 3)
    assert('data' in r, `${q.id}: tryDeriveThreeStep 应推导成功，实际 ${JSON.stringify(r)}`)
    assert(r.data.a === exp.a && r.data.b === exp.b && r.data.c === exp.c && r.data.r === exp.r && r.data.total === exp.total,
      `${q.id}: tryDeriveThreeStep 数据与总表不符`)
    // 步骤文案（设计 §2 模板）逐字核对
    const [s1, s2, s3] = r.data.steps
    assert(s1.prompt === `${exp.a} 还差几个到 10？`, `${q.id}: ① 提示不符：${s1.prompt}`)
    assert(s1.answerText === `对了，${exp.a} 加 ${exp.c} 等于 10。`, `${q.id}: ① 答对显示不符`)
    assert(s2.prompt === `${exp.b} 要分出几个给 ${exp.a}？`, `${q.id}: ② 提示不符：${s2.prompt}`)
    assert(s2.answerText === `${exp.b} 分出 ${exp.c} 给 ${exp.a}，${exp.a} 变成 10，还剩 ${exp.r}。`, `${q.id}: ② 答对显示不符`)
    assert(s3.prompt === `10 加 ${exp.r} 等于几？`, `${q.id}: ③ 提示不符：${s3.prompt}`)
    assert(JSON.stringify(s3.options) === JSON.stringify(q.options) && s3.answer === q.answer,
      `${q.id}: ③ 选项应为本题原 options`)
    // 步骤选项集（设计 §3）：①② 同一集合，含 c 且恰好 3 个
    for (const s of [s1, s2]) {
      assert(eqSet(s.options, makeTenStepOptions(exp.c).map(String)), `${q.id}: 步骤 ${s.no} 选项集不符 §3：${s.options}`)
      assert(s.options[s.answer] === String(exp.c), `${q.id}: 步骤 ${s.no} 正确答案应为 ${exp.c}`)
    }
    for (const s of r.data.steps) allPrompts.add(s.prompt)
    // 凑十歌对应句
    const song = makeTenSongLine(exp.a)
    assert(song !== null && song.startsWith('凑十歌：'), `${q.id}: a=${exp.a} 无凑十歌对应句`)
  }
  for (const q of g4) {
    const got = independentG4(q)
    const exp = EXPECT_G4[q.id]
    assert(JSON.stringify(got) === JSON.stringify(exp), `${q.id}: 独立推导 ${JSON.stringify(got)} ≠ 总表 ${JSON.stringify(exp)}`)
    const r = tryDeriveThreeStep(q, 4)
    assert('data' in r, `${q.id}: tryDeriveThreeStep 应推导成功，实际 ${JSON.stringify(r)}`)
    assert(r.data.a === exp.a && r.data.b === exp.b && r.data.u === exp.u && r.data.m === exp.m && r.data.total === exp.total,
      `${q.id}: tryDeriveThreeStep 数据与总表不符`)
    const [s1, s2, s3] = r.data.steps
    assert(s1.prompt === `${exp.a} 的个位是几？够减 ${exp.b} 吗？`, `${q.id}: ① 提示不符：${s1.prompt}`)
    assert(s1.answerText === `${exp.a} 的个位是 ${exp.u}，${exp.u} 比 ${exp.b} 小，不够减，要把 ${exp.a} 拆开。`, `${q.id}: ① 答对显示不符`)
    assert(JSON.stringify(s1.options) === JSON.stringify([`${exp.u}，不够减`, `${exp.u}，够减`, `${exp.u + 1}，不够减`]),
      `${q.id}: ① 选项集不符 §3：${s1.options}`)
    assert(s1.answer === 0, `${q.id}: ① 正确答案应为第 1 项`)
    assert(s2.prompt === `把 ${exp.a} 拆成 10 和几？`, `${q.id}: ② 提示不符：${s2.prompt}`)
    assert(s2.answerText === `${exp.a} 拆成 10 和 ${exp.u}。`, `${q.id}: ② 答对显示不符`)
    assert(eqSet(s2.options, breakTenStep2Options(exp.u)), `${q.id}: ② 选项集不符 §3：${s2.options}`)
    assert(s2.options[s2.answer] === String(exp.u), `${q.id}: ② 正确答案应为 ${exp.u}`)
    assert(s3.prompt === `10 减 ${exp.b} 等于几？再加 ${exp.u} 等于几？`, `${q.id}: ③ 提示不符：${s3.prompt}`)
    assert(JSON.stringify(s3.options) === JSON.stringify(q.options) && s3.answer === q.answer,
      `${q.id}: ③ 选项应为本题原 options`)
    for (const s of r.data.steps) allPrompts.add(s.prompt)
  }
  if (staticFailures.length) throw new Error(staticFailures.join('；'))
  return '24 道全部通过（第 3 组 12 道 c/r、第 4 组 12 道 u/m 均与 §1 总表一致，文案与选项集逐字核对）'
})

await check('静态：56 条步骤提示去重后恰好 56 条', () => {
  assert(allPrompts.size === 56, `步骤提示去重后应为 56 条，实际 ${allPrompts.size} 条`)
  return [...allPrompts].slice(0, 3).join(' / ') + ' … 共 56 条'
})

await check('静态：引导只出现在第 3/4 组（其余 36 题均不推导）', () => {
  const bad = []
  PRACTICE_ROOM.forEach((q, i) => {
    const group = Math.floor(i / 12) + 1
    if (group === 3 || group === 4) return
    const r = tryDeriveThreeStep(q, group)
    if ('data' in r) bad.push(`${q.id}: 第 ${group} 组不应推导出引导`)
  })
  assert(bad.length === 0, bad.join('；'))
  assert(!('data' in tryDeriveThreeStep(null, 3)), '题目为空应返回 error')
  return '第 1/2/5 组 36 题 tryDeriveThreeStep 均返回 error，空题返回 error'
})

await check('静态：三步答错可见“再想一想”行接线 + 1500ms 窗口', () => {
  assert(/data-testid="three-step-wrong-line"/.test(APP_SRC), 'App 缺少 three-step-wrong-line testid')
  assert(/\{threeStepWrong && \(/.test(APP_SRC), '可见行应以 threeStepWrong 为条件渲染')
  assert(APP_SRC.includes('>再想一想</p>'), '可见行文案应为“再想一想”（与语音同一句，不带句号）')
  assert(/setTimeout\(\(\) => setThreeStepWrong\(false\), 1500\)/.test(APP_SRC),
    '错态窗口应为 1500ms（700ms 不够孩子读完四个字，2026-12-10 三件显示决策）')
  assert(/\.three-step-wrong-line\s*\{[^}]*color: #c92a2a/.test(CSS_SRC), 'CSS 缺 .three-step-wrong-line 红色样式')
  assert(/\.three-step-wrong-line\s*\{[^}]*font-size: 24px/.test(CSS_SRC), '可见行字号应与提示行一致（24px）')
  return '可见行在提示行后、面板内，条件 threeStepWrong，窗口 1500ms，红色 24px'
})

await check('静态：十格阵格数与接线（源码级）', () => {
  // TenFrame 两组各渲染 10 格（Array.from({ length: 10 }）恰好 2 处）
  const cells = [...APP_SRC.matchAll(/Array\.from\(\{ length: 10 \}/g)].length
  assert(cells === 2, `十格阵 10 格渲染应恰好 2 处（第 3/4 组各 1），实际 ${cells} 处`)
  assert(/data-testid="ten-frame"/.test(APP_SRC), 'App 缺少 ten-frame testid')
  assert(/\.tenframe-grid\s*\{[^}]*grid-template-columns: repeat\(5,/.test(CSS_SRC), 'CSS 十格阵应为 5 列')
  assert(/\.tenframe-cell\.gap\s*\{[^}]*dashed/.test(CSS_SRC), 'CSS 缺口格应为虚线边框')
  assert(!/import.*practiceRoom/.test(THREE_STEP_SRC), 'threeStep.ts 不应 import 题库（只接受传入的题目）')
  assert(/view\.group === 3 \|\| view\.group === 4/.test(APP_SRC), 'App 引导门控应只含第 3/4 组')
  assert(/three-step-panel/.test(APP_SRC), 'App 缺少 three-step-panel')
  return '第 3/4 组各 10 格、5 列、缺口虚线、推导模块不 import 题库、门控只含 3/4 组'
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

async function main() {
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

  async function newPage({ viewport, preset = {} } = {}) {
    const ctx = await browser.newContext({ ...(viewport ? { viewport } : {}) })
    const page = await ctx.newPage()
    for (const [k, v] of Object.entries(preset)) {
      // preset 的值已是最终要存的字符串（对象种子先 JSON.stringify，预览键直接传 '1'）
      await page.addInitScript(
        `window.localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)});`,
      )
    }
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
  async function openGroup(page, groupName) {
    await page.locator('.module-card', { hasText: groupName }).first().click()
    await page.waitForSelector('.quiz-title', { timeout: 5000 })
    await sleep(100)
  }
  async function currentQuestion(page, list) {
    const story = (await page.locator('.quiz-story').innerText()).trim()
    const question = (await page.locator('.quiz-question').innerText()).trim()
    const matches = list.filter((q) => q.story === story && q.question === question)
    assert(matches.length === 1, `题干定位到 ${matches.length} 道题（story=${story}）`)
    return matches[0]
  }
  async function spokenCount(page) {
    return page.evaluate(() => window.__spoken.length)
  }
  async function waitSpoken(page, before, n, timeout = 5000) {
    await page.waitForFunction((x) => window.__spoken.length >= x, before + n, { timeout })
    return page.evaluate((x) => window.__spoken.slice(x), before)
  }
  // 在指定容器内按精确文字点选项（步骤选项按钮开头有位置动物牌，剥掉再比对）
  async function clickOptionIn(page, containerSelector, text) {
    const opts = page.locator(`${containerSelector} .option`)
    const n = await opts.count()
    for (let i = 0; i < n; i++) {
      const t = (await opts.nth(i).evaluate((el) => el.textContent)).trim().replace(/^[🐰🐶🐱🐼]/u, '')
      if (t === text) {
        await opts.nth(i).click()
        await sleep(150)
        return
      }
    }
    throw new Error(`选项里找不到“${text}”（容器 ${containerSelector}，共 ${n} 个）`)
  }
  async function noOverflow(page, where) {
    const m = await page.evaluate(() => {
      const bad = []
      document.querySelectorAll('.tenframe').forEach((el) => {
        const r = el.getBoundingClientRect()
        if (r.right > window.innerWidth + 1 || r.left < -1) {
          bad.push(`tenframe: left=${Math.round(r.left)} right=${Math.round(r.right)}`)
        }
      })
      return { scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, bad }
    })
    assert(m.scrollWidth <= m.innerWidth, `${where} 横向溢出：scrollWidth=${m.scrollWidth} > innerWidth=${m.innerWidth}`)
    assert(m.bad.length === 0, `${where} 十格阵超出视口：${m.bad.join('；')}`)
    return `scrollWidth=${m.scrollWidth}<=innerWidth=${m.innerWidth}，十格阵在视口内`
  }
  async function readTenFrame(page) {
    return page.$eval('[data-testid="ten-frame"]', (el) => ({
      group: el.getAttribute('data-group'),
      step: Number(el.getAttribute('data-step')),
      cells: el.querySelectorAll('.tenframe-cell').length,
      gapCells: el.querySelectorAll('.tenframe-cell.gap').length,
      movedIn: el.querySelectorAll('.tenframe-cell.moved-in').length,
      taken: el.querySelectorAll('.tenframe-cell.taken').length,
      dots: el.querySelectorAll('.tenframe-dot').length,
      outsideDots: el.querySelectorAll('.tenframe-outside .tenframe-dot').length,
      split: !!el.querySelector('[data-testid="ten-frame-split"]'),
      splitText: el.querySelector('[data-testid="ten-frame-split"]')?.textContent ?? '',
      note: el.querySelector('.tenframe-note')?.textContent ?? '',
    }))
  }
  async function snapshotStorage(page) {
    return page.evaluate(() => {
      const out = {}
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i)
        out[k] = window.localStorage.getItem(k)
      }
      return out
    })
  }

  // ① 390px 第 3 组 Q25 全流程：答错可重试 → ① 对 → ② 对 → ③ 答总数 → 反馈树仍在
  {
    const { ctx, page } = await newPage({ viewport: { width: 390, height: 844 } })
    try {
      await check('① 390px 第 3 组 Q25：三步全流程 + 十格阵 + 朗读序列 + 无溢出', async () => {
        await gotoHome(page)
        await gotoPractice(page)
        await openGroup(page, '凑十口算')
        let q = await currentQuestion(page, PRACTICE_ROOM)
        assert(q.id === 'PR-Q25', `第 3 组首题应为 PR-Q25，实际 ${q.id}`)
        // 进入即自动读第 ① 步提示
        await waitSpoken(page, 0, 1)
        const auto = await page.evaluate(() => window.__spoken.map((s) => s.text))
        assert(auto.length >= 1 && auto[auto.length - 1] === '9 还差几个到 10？',
          `进入应自动读第 ① 步提示，实际朗读：${JSON.stringify(auto)}`)
        // 面板与十格阵初始态：10 格、1 个缺口（10-9）、外面 5 个点、凑十歌
        const panel = await page.locator('[data-testid="three-step-panel"]').count()
        assert(panel === 1, '应恰好 1 个三步引导面板')
        assert((await page.locator('[data-testid="three-step-prompt"]').innerText()).includes('9 还差几个到 10？'),
          '第 ① 步提示不符')
        assert((await page.locator('[data-testid="three-step-song"]').innerText()).trim() === '凑十歌：一凑九',
          '凑十歌对应句应为“一凑九”')
        let tf = await readTenFrame(page)
        assert(tf.group === '3' && tf.step === 0 && tf.cells === 10 && tf.gapCells === 1 && tf.outsideDots === 5,
          `十格阵初始态不符：${JSON.stringify(tf)}`)
        await noOverflow(page, 'Q25 引导 390px')
        // 答错 ①：选 2 → 读 [选择了2, 再想一想。]，仍在第 ① 步，不写进度
        const beforeWrong = await page.evaluate((k) => window.localStorage.getItem(k), PRACTICE_KEY)
        let n = await spokenCount(page)
        await clickOptionIn(page, '[data-testid="three-step-options"]', '2')
        let said = await waitSpoken(page, n, 2)
        assert(JSON.stringify(said.map((s) => s.text)) === JSON.stringify(['选择了2', '再想一想。']),
          `答错 ① 朗读应为 [选择了2, 再想一想。]，实际 ${JSON.stringify(said.map((s) => s.text))}`)
        assert((await page.locator('[data-testid="three-step-panel"]').getAttribute('data-step')) === '1',
          '答错 ① 后应仍在第 1 步')
        const afterWrong = await page.evaluate((k) => window.localStorage.getItem(k), PRACTICE_KEY)
        assert(beforeWrong === afterWrong, '步骤答错不应写练功房进度')
        // 答对 ①：选 1 → 读 [选择了1, 对了。, ② 提示]，显示答对行
        n = await spokenCount(page)
        await clickOptionIn(page, '[data-testid="three-step-options"]', '1')
        said = await waitSpoken(page, n, 3)
        assert(JSON.stringify(said.map((s) => s.text)) === JSON.stringify(['选择了1', '对了。', '5 要分出几个给 9？']),
          `答对 ① 朗读不符：${JSON.stringify(said.map((s) => s.text))}`)
        assert((await page.locator('[data-testid="three-step-panel"]').getAttribute('data-step')) === '2',
          '答对 ① 后应到第 2 步')
        assert((await page.locator('[data-testid="three-step-done"]').innerText()).includes('对了，9 加 1 等于 10。'),
          '① 答对显示行不符')
        // 答对 ②：选 1 → 读 [选择了1, 对了。, ③ 提示]，十格阵满 10、外面剩 4
        n = await spokenCount(page)
        await clickOptionIn(page, '[data-testid="three-step-options"]', '1')
        said = await waitSpoken(page, n, 3)
        assert(JSON.stringify(said.map((s) => s.text)) === JSON.stringify(['选择了1', '对了。', '10 加 4 等于几？']),
          `答对 ② 朗读不符：${JSON.stringify(said.map((s) => s.text))}`)
        assert((await page.locator('[data-testid="three-step-panel"]').getAttribute('data-step')) === '3',
          '答对 ② 后应到第 3 步')
        tf = await readTenFrame(page)
        assert(tf.step === 2 && tf.cells === 10 && tf.gapCells === 0 && tf.movedIn === 1 && tf.outsideDots === 4,
          `② 答对后十格阵应满 10、外面剩 4：${JSON.stringify(tf)}`)
        assert(tf.note.includes('9 + 1 = 10') && tf.note.includes('还剩 4'), `十格阵注记不符：${tf.note}`)
        // ③ 答总数：原 options 出现，点 14 → 答对反馈 + 数棒树图仍在
        assert((await page.locator('[data-testid="three-step-options"]').count()) === 0, '第 ③ 步不应再有步骤选项')
        n = await spokenCount(page)
        await clickOptionIn(page, '.quiz-side > .options', '14')
        await page.waitForSelector('.correct-box', { timeout: 5000 })
        said = await page.evaluate((x) => window.__spoken.slice(x), n)
        assert(said.length >= 1 && said[0].text === '选择了14', `③ 点选首段应为“选择了14”，实际 ${JSON.stringify(said.map((s) => s.text))}`)
        assert((await page.locator('.correct-box [data-testid="bond-diagram"]').count()) === 1,
          '答对反馈区数棒树图应仍在')
        await noOverflow(page, 'Q25 反馈 390px')
        return 'Q25：错→对→对→总数 14，全流程朗读与十格阵状态一致，390px 无溢出'
      })
    } finally {
      await ctx.close()
    }
  }

  // ② 1280px 第 4 组 Q37 全流程：拆分线与拿走标记
  {
    const { ctx, page } = await newPage({ viewport: { width: 1280, height: 800 } })
    try {
      await check('② 1280px 第 4 组 Q37：破十全流程 + 拆分线 + 拿走标记 + 无溢出', async () => {
        await gotoHome(page)
        await gotoPractice(page)
        await openGroup(page, '破十口算')
        const q = await currentQuestion(page, PRACTICE_ROOM)
        assert(q.id === 'PR-Q37', `第 4 组首题应为 PR-Q37，实际 ${q.id}`)
        assert((await page.locator('[data-testid="three-step-prompt"]').innerText()).includes('11 的个位是几？够减 2 吗？'),
          '第 ① 步提示不符')
        let tf = await readTenFrame(page)
        assert(tf.group === '4' && tf.step === 0 && tf.cells === 10 && tf.outsideDots === 1 && !tf.split,
          `十格阵初始态不符：${JSON.stringify(tf)}`)
        await noOverflow(page, 'Q37 引导 1280px')
        // 答错 ①：选“1，够减”→ 再想一想，仍在第 ① 步
        let n = await spokenCount(page)
        await clickOptionIn(page, '[data-testid="three-step-options"]', '1，够减')
        let said = await waitSpoken(page, n, 2)
        assert(JSON.stringify(said.map((s) => s.text)) === JSON.stringify(['选择了1，够减', '再想一想。']),
          `答错 ① 朗读不符：${JSON.stringify(said.map((s) => s.text))}`)
        // 答对 ①：选“1，不够减”→ 对了 + ② 提示
        n = await spokenCount(page)
        await clickOptionIn(page, '[data-testid="three-step-options"]', '1，不够减')
        said = await waitSpoken(page, n, 3)
        assert(JSON.stringify(said.map((s) => s.text)) === JSON.stringify(['选择了1，不够减', '对了。', '把 11 拆成 10 和几？']),
          `答对 ① 朗读不符：${JSON.stringify(said.map((s) => s.text))}`)
        assert((await page.locator('[data-testid="three-step-done"]').innerText()).includes('11 的个位是 1，1 比 2 小，不够减，要把 11 拆开。'),
          '① 答对显示行不符')
        // 答对 ②：选 1 → 对了 + ③ 提示，拆分线出现，格阵前 2 格打叉
        n = await spokenCount(page)
        await clickOptionIn(page, '[data-testid="three-step-options"]', '1')
        said = await waitSpoken(page, n, 3)
        assert(JSON.stringify(said.map((s) => s.text)) === JSON.stringify(['选择了1', '对了。', '10 减 2 等于几？再加 1 等于几？']),
          `答对 ② 朗读不符：${JSON.stringify(said.map((s) => s.text))}`)
        tf = await readTenFrame(page)
        assert(tf.step === 2 && tf.split && tf.splitText.includes('拆成 10 和 1') && tf.taken === 2 && tf.outsideDots === 1,
          `② 答对后十格阵应拆分、拿走 2 格：${JSON.stringify(tf)}`)
        // ③ 答总数 9 → 答对反馈
        await clickOptionIn(page, '.quiz-side > .options', '9')
        await page.waitForSelector('.correct-box', { timeout: 5000 })
        assert((await page.locator('.correct-box [data-testid="bond-diagram"]').count()) === 1,
          '答对反馈区数棒树图应仍在')
        await noOverflow(page, 'Q37 反馈 1280px')
        return 'Q37：错→对→对→总数 9，拆分线与拿走标记一致，1280px 无溢出'
      })
    } finally {
      await ctx.close()
    }
  }

  // ③ 范围：换题重置 + 第 1/2/5 组首题无引导面板
  {
    const { ctx, page } = await newPage({ viewport: { width: 390, height: 844 } })
    try {
      await check('③ 范围：换题重置步骤 + 第 1/2/5 组无引导', async () => {
        await gotoHome(page)
        await gotoPractice(page)
        // 第 3 组 Q25 答对 ① 后点“下一题”？先验证换题重置：答对 ①，再回练功房重进
        await openGroup(page, '凑十口算')
        await clickOptionIn(page, '[data-testid="three-step-options"]', '1')
        await page.waitForFunction(() => document.querySelector('[data-testid="three-step-panel"]')?.getAttribute('data-step') === '2', { timeout: 5000 })
        await page.locator('.back').first().click()
        await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('练功房'), { timeout: 5000 })
        await openGroup(page, '凑十口算')
        let q = await currentQuestion(page, PRACTICE_ROOM)
        assert(q.id === 'PR-Q25', `重进第 3 组首题应为 PR-Q25，实际 ${q.id}`)
        assert((await page.locator('[data-testid="three-step-panel"]').getAttribute('data-step')) === '1',
          '重进后步骤应重置为第 1 步')
        // 第 1/2/5 组首题无面板
        for (const [name, id] of [['补数对', 'PR-Q01'], ['拆数', 'PR-Q13'], ['两位数进位/退位过渡', 'PR-Q49']]) {
          await page.locator('.back').first().click()
          await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('练功房'), { timeout: 5000 })
          await openGroup(page, name)
          q = await currentQuestion(page, PRACTICE_ROOM)
          assert(q.id === id, `${name}首题应为 ${id}，实际 ${q.id}`)
          assert((await page.locator('[data-testid="three-step-panel"]').count()) === 0, `${name}（${id}）不应有引导面板`)
          assert((await page.locator('[data-testid="three-step-options"]').count()) === 0, `${name}（${id}）不应有步骤选项`)
        }
        return '重进重置为第 1 步；第 1/2/5 组首题均无面板与步骤选项'
      })
    } finally {
      await ctx.close()
    }
  }

  // ④ 家长预览 P0：预览下走完三步并答题，前后全部进度键 0 变化
  {
    const seedPractice = {
      answered: { 'PR-Q01': { questionId: 'PR-Q01', module: 0, correct: true, answeredAt: '2026-12-08T00:00:00.000Z' } },
      groups: { 1: { done: true, correct: 11 } },
      lastPlayedAt: '2026-12-08T00:00:00.000Z',
    }
    const seedIsland = {
      answered: { 'M01-Q01': { questionId: 'M01-Q01', module: 1, correct: true, answeredAt: '2026-12-08T00:00:00.000Z' } },
      stars: { 'M01-Q01': 1 },
      lastPlayedAt: '2026-12-08T00:00:00.000Z',
    }
    const seedLadder = {
      trained: {},
      quizzes: {},
      medals: {},
      reviews: {},
      magic: {},
    }
    const seedHabits = { answered: {}, medals: {} }
    const { ctx, page } = await newPage({
      viewport: { width: 390, height: 844 },
      preset: {
        [PRACTICE_KEY]: JSON.stringify(seedPractice),
        [ISLAND_KEY]: JSON.stringify(seedIsland),
        [LADDER_KEY]: JSON.stringify(seedLadder),
        [HABITS_KEY]: JSON.stringify(seedHabits),
        [PREVIEW_KEY]: '1',
      },
    })
    try {
      await check('④ 家长预览 P0：预览下走完三步并答题，全部进度键 0 变化', async () => {
        await gotoHome(page)
        assert((await page.locator('[data-testid="preview-banner"]').count()) === 1, '预览横幅应在')
        await gotoPractice(page)
        const before = await snapshotStorage(page)
        await openGroup(page, '凑十口算')
        const q = await currentQuestion(page, PRACTICE_ROOM)
        assert(q.id === 'PR-Q25', `预览第 3 组首题应为 PR-Q25，实际 ${q.id}`)
        await clickOptionIn(page, '[data-testid="three-step-options"]', '1')
        await page.waitForFunction(() => document.querySelector('[data-testid="three-step-panel"]')?.getAttribute('data-step') === '2', { timeout: 5000 })
        await clickOptionIn(page, '[data-testid="three-step-options"]', '1')
        await page.waitForFunction(() => document.querySelector('[data-testid="three-step-panel"]')?.getAttribute('data-step') === '3', { timeout: 5000 })
        await clickOptionIn(page, '.quiz-side > .options', '14')
        await page.waitForSelector('.correct-box', { timeout: 5000 })
        // 再下一题：步骤重置为第 1 步（预览下也照常）
        await page.locator('button.primary', { hasText: '下一题' }).click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        await sleep(100)
        const q2 = await currentQuestion(page, PRACTICE_ROOM)
        assert(q2.id === 'PR-Q26', `预览下一题应为 PR-Q26，实际 ${q2.id}`)
        assert((await page.locator('[data-testid="three-step-panel"]').getAttribute('data-step')) === '1',
          '预览下一题步骤应重置为第 1 步')
        const after = await snapshotStorage(page)
        const keys = new Set([...Object.keys(before), ...Object.keys(after)])
        const diffs = []
        for (const k of keys) {
          if (before[k] !== after[k]) diffs.push(`${k}: ${before[k]} → ${after[k]}`)
        }
        assert(diffs.length === 0, `预览下进度键发生变化：${diffs.join('；')}`)
        return `预览走完 Q25 三步 + 答题 + 进 Q26，前后 ${keys.size} 个 localStorage 键 0 变化`
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑤ 三步答错可见行（2026-12-10）：①② 答错出现“再想一想”、1500ms 窗口内可见、③ 与第 1 组答错无此行、预览下照常显示且 0 写入
  {
    const { ctx, page } = await newPage({ viewport: { width: 390, height: 844 } })
    try {
      await check('⑤ 三步答错可见行：①② 出现、1500ms 窗口、③/第 1 组无此行', async () => {
        const wrongLine = async () => page.evaluate(() => {
          const el = document.querySelector('[data-testid="three-step-wrong-line"]')
          return el ? el.textContent.trim() : null
        })
        const clickWrongStepOpt = async (correctText) => {
          await page.evaluate((t) => {
            const btns = [...document.querySelectorAll('[data-testid="three-step-options"] .option')]
            const b = btns.find((x) => x.textContent.trim().replace(/^[🐰🐶🐱🐼]/u, '') !== t)
            if (!b) throw new Error('找不到错误步骤选项（正确答案 ' + t + '）')
            b.click()
          }, correctText)
          await sleep(150)
        }
        await gotoHome(page)
        await gotoPractice(page)
        await openGroup(page, '凑十口算')
        let q = await currentQuestion(page, PRACTICE_ROOM)
        assert(q.id === 'PR-Q25', `第 3 组首题应为 PR-Q25，实际 ${q.id}`)
        assert((await wrongLine()) === null, '答题前不应有可见行')
        // ① 答错：行立即出现，文案“再想一想”
        await clickWrongStepOpt('1')
        assert((await wrongLine()) === '再想一想', '① 答错后可见行应为“再想一想”')
        // 窗口内仍可见（约 1000ms 处），窗口过后消失（约 1800ms 处）
        await sleep(800)
        assert((await wrongLine()) === '再想一想', '① 答错后约 1000ms 处可见行应仍在（窗口 1500ms）')
        await sleep(800)
        assert((await wrongLine()) === null, '① 答错后约 1800ms 处可见行应已消失')
        assert((await page.locator('[data-testid="three-step-panel"]').getAttribute('data-step')) === '1',
          '① 答错后应仍在第 1 步')
        // ① 答对 → ② 答错：行再次出现
        await clickOptionIn(page, '[data-testid="three-step-options"]', '1')
        await page.waitForFunction(() => document.querySelector('[data-testid="three-step-panel"]')?.getAttribute('data-step') === '2', { timeout: 5000 })
        assert((await wrongLine()) === null, '① 答对后可见行应消失')
        await clickWrongStepOpt('1')
        assert((await wrongLine()) === '再想一想', '② 答错后可见行应为“再想一想”')
        // ② 答对 → ③ 答错总数：弹框，无此行
        await clickOptionIn(page, '[data-testid="three-step-options"]', '1')
        await page.waitForFunction(() => document.querySelector('[data-testid="three-step-panel"]')?.getAttribute('data-step') === '3', { timeout: 5000 })
        assert((await wrongLine()) === null, '③ 开始前不应有可见行')
        await clickOptionIn(page, '.quiz-side > .options', '13')
        await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000 })
        assert((await wrongLine()) === null, '③ 答错应弹框、不出可见行')
        // 第 1 组答错：无引导面板、无此行
        await page.locator('[data-testid="result-dialog-back"]').click()
        await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('练功房'), { timeout: 5000 })
        await openGroup(page, '补数对')
        q = await currentQuestion(page, PRACTICE_ROOM)
        assert(q.id === 'PR-Q01', `第 1 组首题应为 PR-Q01，实际 ${q.id}`)
        assert((await page.locator('[data-testid="three-step-panel"]').count()) === 0, '第 1 组不应有引导面板')
        await clickOptionIn(page, '.quiz-side > .options', '8')
        await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000 })
        assert((await wrongLine()) === null, '第 1 组答错不应出现可见行')
        assert((await page.evaluate(() => window.__pageErrors ?? [])).length === 0, `页面报错：${(await page.evaluate(() => window.__pageErrors ?? [])).join('; ')}`)
        return '①② 答错出可见行（1500ms 窗口内可见、过后消失），③ 与第 1 组答错无此行'
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑥ 预览下步骤答错：可见行照常出现，全部进度键 0 变化
  {
    const { ctx, page } = await newPage({
      viewport: { width: 390, height: 844 },
      preset: { [PREVIEW_KEY]: '1' },
    })
    try {
      await check('⑥ 预览下步骤答错：可见行照常出现，全部进度键 0 变化', async () => {
        await gotoHome(page)
        assert((await page.locator('[data-testid="preview-banner"]').count()) === 1, '预览横幅应在')
        const before = await snapshotStorage(page)
        await gotoPractice(page)
        await openGroup(page, '凑十口算')
        const q = await currentQuestion(page, PRACTICE_ROOM)
        assert(q.id === 'PR-Q25', `预览第 3 组首题应为 PR-Q25，实际 ${q.id}`)
        await page.evaluate(() => {
          const btns = [...document.querySelectorAll('[data-testid="three-step-options"] .option')]
          const b = btns.find((x) => x.textContent.trim().replace(/^[🐰🐶🐱🐼]/u, '') !== '1')
          if (!b) throw new Error('找不到错误步骤选项')
          b.click()
        })
        await sleep(150)
        const line = await page.evaluate(() => document.querySelector('[data-testid="three-step-wrong-line"]')?.textContent.trim() ?? null)
        assert(line === '再想一想', `预览下步骤答错也应出现可见行，实际 ${line}`)
        const after = await snapshotStorage(page)
        const keys = new Set([...Object.keys(before), ...Object.keys(after)])
        const diffs = []
        for (const k of keys) {
          if (before[k] !== after[k]) diffs.push(`${k}: ${before[k]} → ${after[k]}`)
        }
        assert(diffs.length === 0, `预览下步骤答错进度键发生变化：${diffs.join('；')}`)
        return `预览步骤答错出可见行，前后 ${keys.size} 个 localStorage 键 0 变化`
      })
    } finally {
      await ctx.close()
    }
  }

  await browser.close()
  server.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} 通过`)
  process.exit(failed.length ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
