// 朗读功能：浏览器自带 Web Speech API（speechSynthesis），无需联网、无需额外依赖。
// 只读题干（故事 + 问题），语速稍慢、音调略高，适合 5–7 岁孩子听。
//
// 手机端无声的已知坑与对策（2026-12-02 用户反馈手机 Chrome 点喇叭没声音后修）：
// 1. iOS/Chrome 要求首次 speak() 同步发生在点击手势内，异步调用会被静默拒绝
//    → speakText 在第一个 await 之前同步 cancel + 说一句空串解锁，真实朗读再异步进行。
// 2. Chrome 对长文本约 15 秒截断 → 按句分段（每段约 60 字内）、逐段 speak、onend 串联。
// 3. 合成可能以 paused 状态启动，cancel 后紧接 speak 也可能被吞
//    → 每次 speak 后 resume()，朗读期间看门狗每 500ms 再 resume() 一次。
// 4. 安卓上报的语音 lang 可能是 zh_CN（下划线）→ 匹配前归一化成 zh-cn。

export function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.speechSynthesis !== 'undefined' &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  )
}

function normalizeLang(lang: string | undefined): string {
  return (lang ?? '').replace(/_/g, '-').toLowerCase()
}

function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices()
  if (voices.length === 0) return null
  return (
    voices.find((v) => normalizeLang(v.lang) === 'zh-cn') ??
    voices.find((v) => normalizeLang(v.lang).startsWith('zh')) ??
    null
  )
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

// 按中文句末标点切句；长句再按逗号/顿号/冒号切；仍超长的硬切。每段不超过约 60 字。
function splitSentences(text: string, maxLen = 60): string[] {
  const sentences: string[] = []
  let cur = ''
  for (const ch of text) {
    cur += ch
    if ('。！？；'.includes(ch)) {
      sentences.push(cur)
      cur = ''
    }
  }
  if (cur.trim()) sentences.push(cur)
  const chunks: string[] = []
  for (const s of sentences) {
    if (s.length <= maxLen) {
      chunks.push(s)
      continue
    }
    let buf = ''
    for (const ch of s) {
      buf += ch
      if ('，、：'.includes(ch) && buf.length >= 20) {
        chunks.push(buf)
        buf = ''
      }
    }
    if (buf) chunks.push(buf)
  }
  const out: string[] = []
  for (const s of chunks) {
    if (s.length <= maxLen) {
      out.push(s)
      continue
    }
    for (let i = 0; i < s.length; i += maxLen) out.push(s.slice(i, i + maxLen))
  }
  return out.filter((s) => s.trim().length > 0)
}

// 模块级令牌：每次 speak/stop 都递增，异步等语音期间被停掉就不再出声。
let currentToken = 0
// 保留 utterance 引用，防 Chrome 垃圾回收导致 onend 不触发。
let activeUtterances: SpeechSynthesisUtterance[] = []
// 朗读期间的看门狗：合成若以 paused 状态启动，定时 resume() 顶一下。
let watchdogId: number | null = null

function clearWatchdog(): void {
  if (watchdogId !== null) {
    window.clearInterval(watchdogId)
    watchdogId = null
  }
}

function startWatchdog(): void {
  clearWatchdog()
  watchdogId = window.setInterval(() => {
    if (!isSpeechSupported()) return
    const synth = window.speechSynthesis
    if (synth.paused) synth.resume()
  }, 500)
}

export function stopSpeaking(): void {
  currentToken += 1
  clearWatchdog()
  activeUtterances = []
  if (isSpeechSupported()) window.speechSynthesis.cancel()
}

export interface SpeakCallbacks {
  onDone?: () => void
  onError?: (message: string) => void
  // 第一段真正开始出声时触发一次（用于判断“3 秒内未开始朗读”）
  onStarted?: () => void
}

export async function speakText(text: string, callbacks: SpeakCallbacks = {}): Promise<void> {
  if (!isSpeechSupported()) return
  const token = ++currentToken
  const synth = window.speechSynthesis
  // ① 手势内解锁：以下两行同步执行，发生在点击处理函数内（第一个 await 之前）。
  // 先 cancel 清掉旧队列，再说一句空串（无声）完成手势解锁；真实朗读随后异步进行。
  synth.cancel()
  try {
    synth.speak(new SpeechSynthesisUtterance(''))
  } catch {
    // 解锁失败也继续尝试真实朗读
  }
  await waitForVoices()
  if (token !== currentToken) return
  const segments = splitSentences(text)
  if (segments.length === 0) {
    callbacks.onDone?.()
    return
  }
  const voice = pickVoice()
  let started = false
  let idx = 0
  activeUtterances = []
  startWatchdog()

  const finish = () => {
    clearWatchdog()
    activeUtterances = []
    if (token === currentToken) callbacks.onDone?.()
  }

  const speakNext = () => {
    if (token !== currentToken) return
    if (idx >= segments.length) {
      finish()
      return
    }
    const utter = new SpeechSynthesisUtterance(segments[idx])
    utter.lang = 'zh-CN'
    utter.rate = 0.9
    utter.pitch = 1.05
    utter.volume = 1
    if (voice) utter.voice = voice
    activeUtterances.push(utter)
    utter.onstart = () => {
      if (token !== currentToken) return
      if (!started) {
        started = true
        callbacks.onStarted?.()
      }
    }
    utter.onend = () => {
      if (token !== currentToken) return
      idx += 1
      speakNext()
    }
    utter.onerror = (e) => {
      if (token !== currentToken) return
      const name = (e as SpeechSynthesisErrorEvent).error ?? ''
      // 用户主动停止 / 被新朗读打断不是故障，不报给 UI
      if (name === 'canceled' || name === 'interrupted') {
        clearWatchdog()
        activeUtterances = []
        return
      }
      clearWatchdog()
      activeUtterances = []
      callbacks.onError?.(name || 'unknown')
    }
    synth.speak(utter)
    // ③ 防暂停：说完马上 resume 一次
    synth.resume()
    // cancel 后紧接 speak 可能被吞：300ms 内既没开始出声、队列里也没有待读项，重说本段一次
    window.setTimeout(() => {
      if (token !== currentToken) return
      if (!started && !synth.speaking && !synth.pending) {
        try {
          synth.speak(utter)
        } catch {
          // 忽略重试失败
        }
        synth.resume()
      }
    }, 300)
  }
  speakNext()
}
