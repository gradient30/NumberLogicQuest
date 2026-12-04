// 朗读功能：浏览器自带 Web Speech API（speechSynthesis），无需联网、无需额外依赖。
// 只读题干（故事 + 问题），语速稍慢、音调略高，适合 5–7 岁孩子听。
// 语音选择：只用浏览器列出的系统语音；未选定前默认行为与原来完全一致
// （zh-CN 优先、其次 zh 开头）；选定后存在本机 localStorage，不走云端同步。

export const VOICE_STORAGE_KEY = 'number-logic-quest-voice-v1'
export const PREVIEW_TEXT = '阿宝在宝石洞清点宝石，红箱有 43 颗。'

export function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.speechSynthesis !== 'undefined' &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  )
}

// 答错反馈的讲解去前缀：新版讲解本不以“答对/太棒了”开头，这里是防御性处理，
// 只用于答错分支的显示与朗读；答对分支不用（答对时“太棒了”是合适的表扬语）。
export function stripWrongPrefix(explain: string): string {
  return explain.replace(/^(答对[啦了]！|太棒[了啦]！)/, '')
}

// lang 归一化：zh_CN、zh-cn、zh-TW 等统一成小写连字符写法再比较。
function normLang(lang: string | undefined): string {
  return (lang ?? '').replace(/_/g, '-').toLowerCase()
}

function isChineseVoice(v: SpeechSynthesisVoice): boolean {
  return normLang(v.lang).startsWith('zh')
}

// 读本机已选的语音名（每台设备各存各的）；localStorage 不可用时返回 null，不报错。
export function getSavedVoiceName(): string | null {
  try {
    return window.localStorage.getItem(VOICE_STORAGE_KEY)
  } catch {
    return null
  }
}

// 保存本机选定的语音名；传 null 为清除（恢复系统默认）。只存 name 字符串。
export function saveVoiceName(name: string | null): void {
  try {
    if (name === null) window.localStorage.removeItem(VOICE_STORAGE_KEY)
    else window.localStorage.setItem(VOICE_STORAGE_KEY, name)
  } catch {
    // 本地存储不可用时静默：朗读仍用默认语音，不阻塞做题。
  }
}

function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices()
  if (voices.length === 0) return null
  // 已选定的语音若在本设备列表中存在就用它；不存在则回落默认，不报错、不静默。
  const saved = getSavedVoiceName()
  if (saved) {
    const hit = voices.find((v) => v.name === saved)
    if (hit) return hit
  }
  return (
    voices.find((v) => normLang(v.lang) === 'zh-cn') ??
    voices.find((v) => normLang(v.lang).startsWith('zh')) ??
    null
  )
}

// 列出本设备浏览器提供的中文语音（zh-CN / zh-TW / zh-HK 及 zh_CN 下划线写法），同名去重。
// 后台加载：等 voiceschanged、超时 1s 返回已加载的列表；不阻塞首次朗读。
export async function listChineseVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!isSpeechSupported()) return []
  await waitForVoices()
  const seen = new Set<string>()
  const out: SpeechSynthesisVoice[] = []
  for (const v of window.speechSynthesis.getVoices()) {
    if (!isChineseVoice(v)) continue
    if (seen.has(v.name)) continue
    seen.add(v.name)
    out.push(v)
  }
  return out
}

// 等语音列表加载好（Chrome 首次 getVoices() 常为空），最多等 1 秒，超时也继续读。
function waitForVoices(timeoutMs = 1000): Promise<void> {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis
    if (synth.getVoices().length > 0) return resolve()
    let done = false
    const finish = () => {
      if (done) return
      done = true
      synth.removeEventListener('voiceschanged', finish)
      resolve()
    }
    synth.addEventListener('voiceschanged', finish)
    window.setTimeout(finish, timeoutMs)
  })
}

// 模块级令牌：每次 speak/stop 都递增，异步等语音期间被停掉就不再出声。
let currentToken = 0

export function stopSpeaking(): void {
  currentToken += 1
  if (isSpeechSupported()) window.speechSynthesis.cancel()
}

export async function speakText(
  text: string,
  onDone?: () => void,
  voice?: SpeechSynthesisVoice | null,
): Promise<void> {
  if (!isSpeechSupported()) return
  const token = ++currentToken
  const synth = window.speechSynthesis
  synth.cancel()
  // 超时守卫（与空间版 speakSystemOnce 同口径）：15 秒内不起读
  // （onstart/onend/onerror 全无回调，如 0 语音环境下队列 wedged）
  // 就 cancel 并兜底回调 onDone，调用方不永久挂起、按钮不永久卡死；
  // 起读后按文本长度放宽上限（0.6 秒/字，下限 30 秒），避免长段
  // 系统语音被 15 秒一刀切截断。守卫只回调、不抛错；被 stopSpeaking
  // 顶掉后（token 已变）不再回调。单条 utterance 流程本身不动。
  let settled = false
  let watchdog: ReturnType<typeof window.setTimeout> | null = null
  const finish = () => {
    if (settled) return
    settled = true
    if (watchdog !== null) window.clearTimeout(watchdog)
    if (token === currentToken) onDone?.()
  }
  const armWatchdog = (ms: number) => {
    if (watchdog !== null) window.clearTimeout(watchdog)
    watchdog = window.setTimeout(() => {
      // 队列 wedged：长时间无任何回调时兜底复位。
      if (token === currentToken) {
        try {
          synth.cancel()
        } catch {
          // 已失效时静默。
        }
      }
      finish()
    }, ms)
  }
  armWatchdog(15000)
  await waitForVoices()
  if (token !== currentToken) {
    // 等语音期间被停掉：清守卫、不回调（新一轮接管）。
    if (watchdog !== null) window.clearTimeout(watchdog)
    return
  }
  const utter = new SpeechSynthesisUtterance(text)
  utter.lang = 'zh-CN'
  utter.rate = 0.9
  utter.pitch = 1.05
  // 指定语音只用于试听；不传则用 pickVoice（已选定的语音优先，否则默认）。
  const chosen = voice ?? pickVoice()
  if (chosen) utter.voice = chosen
  utter.onstart = () => {
    armWatchdog(Math.max(30000, Math.ceil(text.length * 600)))
  }
  utter.onend = () => {
    finish()
  }
  utter.onerror = () => {
    finish()
  }
  try {
    synth.speak(utter)
  } catch {
    // speak 抛错时同样兜底回调，不让调用方挂起。
    finish()
  }
}

// 试听：用指定语音读固定示例句，不改保存的选择。
export function previewVoice(voice: SpeechSynthesisVoice, onDone?: () => void): void {
  void speakText(PREVIEW_TEXT, onDone, voice)
}
