// 新语音模块：云端预生成音频优先，系统语音永远是最后兜底。
//
// 兜底链（固定）：1 晓晓（Edge-TTS，主用）→ 2 云扬（Edge-TTS，备用）
// → 3 marin（OpenAI Realtime，备用）→ 4 系统语音（src/speech.ts，最后兜底，
// 永远可用）。用户在首页选哪个云声音，就优先用哪个，其余按链自动兜底
// （例如选 marin 则链为 marin → 晓晓 → 云扬 → 系统语音）。
//
// 缓存 key（必须与预生成线完全一致，改动即失效）：
//   Edge-TTS：固定键顺序 JSON {"provider":"edge-tts","voice":"<voice>",
//     "rate":"-10%","schema":"v1","text":"<text>"} 的 sha256 十六进制，
//     文件 /audio/<hash>.mp3
//   marin：固定键顺序 JSON {"provider":"openai-realtime","voice":"marin",
//     "model":"gpt-realtime-2.1-mini","schema":"v1","text":"<text>"} 的 sha256
//     十六进制。hash 只由规范文本算，与文件格式无关，所以同一 hash 的 .mp3
//     与 .wav 是同一内容：预生成是 /audio/<hash>.mp3（2026-12-04 由 WAV 转码
//     为 64k 单声道 MP3），Worker 按需合成的缓存仍是 /audio/<hash>.wav
//     （Worker 内无 MP3 编码器）。查找顺序：先 .mp3，再 .wav，最后才
//     POST /api/tts 按需合成。
// 键顺序用对象字面量的插入顺序固定，JSON.stringify 不改顺序；不要用
// Object.keys().sort() 之外的任何“规范化”重排。
//
// 音频取同源相对路径 /audio/<hash>.<ext>：在 math.996fb.cn 与 workers.dev 上
// 走 Worker 提供缓存音频；在 GitHub Pages 上没有 Worker，fetch 会 404，
// 按链兜底到系统语音——这是可接受的已知行为（不是 bug），不要为此改 Worker
// 或改部署。播之前先 fetch 校验：HTTP 200 且 Content-Type 以 audio/ 开头
// 才算命中；网络错、解码错、超时（单段 15 秒）都按失败处理并继续兜底。
//
// 系统语音路径直接复用 src/speech.ts 的 speakText，不复制、不改写它的逻辑
// （单条 utterance、不加固）。crypto.subtle 不可用时不自己写 hash，
// 直接回落系统语音。
import { PREVIEW_TEXT, isSpeechSupported, speakText, stopSpeaking } from './speech.ts'

export type CloudVoiceId = 'xiaoxiao' | 'yunyang' | 'marin' | 'system'

export const CLOUD_VOICE_STORAGE_KEY = 'number-logic-quest-cloud-voice-v1'
export const DEFAULT_CLOUD_VOICE: CloudVoiceId = 'xiaoxiao'

// 试听样例文本：与系统语音试听共用同一句（speech.ts 的 PREVIEW_TEXT）。
export const CLOUD_PREVIEW_TEXT = PREVIEW_TEXT

export interface CloudVoiceDef {
  id: Exclude<CloudVoiceId, 'system'>
  label: string
  provider: 'edge-tts' | 'openai-realtime'
  /** Edge-TTS 音色名 / OpenAI Realtime 音色名 */
  voice: string
  /** Edge-TTS 语速（预生成线固定 -10%） */
  rate?: string
  /** OpenAI Realtime 模型名 */
  model?: string
  ext: 'mp3' | 'wav'
  tag: '主用' | '备用'
}

export const CLOUD_VOICES: CloudVoiceDef[] = [
  { id: 'xiaoxiao', label: '晓晓', provider: 'edge-tts', voice: 'zh-CN-XiaoxiaoNeural', rate: '-10%', ext: 'mp3', tag: '主用' },
  { id: 'yunyang', label: '云扬', provider: 'edge-tts', voice: 'zh-CN-YunyangNeural', rate: '-10%', ext: 'mp3', tag: '备用' },
  { id: 'marin', label: 'marin', provider: 'openai-realtime', voice: 'marin', model: 'gpt-realtime-2.1-mini', ext: 'mp3', tag: '备用' },
]

const CLOUD_VOICE_BY_ID: Record<string, CloudVoiceDef> = Object.fromEntries(
  CLOUD_VOICES.map((v) => [v.id, v]),
)

// ---------- 选择读写：与系统语音键 number-logic-quest-voice-v1 分开存，互不干扰 ----------
export function getPreferredCloudVoice(): CloudVoiceId {
  try {
    const v = window.localStorage.getItem(CLOUD_VOICE_STORAGE_KEY)
    if (v === 'xiaoxiao' || v === 'yunyang' || v === 'marin' || v === 'system') return v
  } catch {
    // 本地存储不可用时静默：用默认晓晓，不阻塞做题。
  }
  return DEFAULT_CLOUD_VOICE
}

export function setPreferredCloudVoice(id: CloudVoiceId): void {
  try {
    window.localStorage.setItem(CLOUD_VOICE_STORAGE_KEY, id)
  } catch {
    // 本地存储不可用时静默：本次会话仍用该选择，不阻塞做题。
  }
}

// ---------- 兜底链：首选在前，其余云声音按注册表顺序，最后系统语音 ----------
// 选“跟随系统默认”时只走系统语音，不走云链。
export function fallbackChain(preferred: CloudVoiceId): CloudVoiceId[] {
  if (preferred === 'system') return ['system']
  const rest = CLOUD_VOICES.map((v) => v.id).filter((id) => id !== preferred)
  return [preferred, ...rest, 'system']
}

// ---------- 缓存 key：规范文本 + sha256 ----------
// 规范文本的键顺序是缓存 key 的一部分，改动顺序即改动全部 key。
function canonicalKey(def: CloudVoiceDef, text: string): string {
  if (def.provider === 'edge-tts') {
    return JSON.stringify({
      provider: 'edge-tts',
      voice: def.voice,
      rate: def.rate ?? '-10%',
      schema: 'v1',
      text,
    })
  }
  return JSON.stringify({
    provider: 'openai-realtime',
    voice: def.voice,
    model: def.model ?? 'gpt-realtime-2.1-mini',
    schema: 'v1',
    text,
  })
}

// 供自查脚本与预生成线对账用：导出规范文本本身（不含 hash）。
export function canonicalKeyText(def: CloudVoiceDef, text: string): string {
  return canonicalKey(def, text)
}

export async function sha256Hex(text: string): Promise<string | null> {
  try {
    const subtle = globalThis.crypto?.subtle
    if (!subtle) return null
    const buf = await subtle.digest('SHA-256', new TextEncoder().encode(text))
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return null
  }
}

// 该声音、该文本对应的缓存地址；crypto.subtle 不可用时返回 null（调用方走兜底）。
export async function cacheUrlFor(def: CloudVoiceDef, text: string): Promise<string | null> {
  const hash = await sha256Hex(canonicalKey(def, text))
  if (!hash) return null
  return `/audio/${hash}.${def.ext}`
}

// 该声音、该文本对应的全部候选缓存地址，按查找顺序：marin 先试预生成的
// /audio/<hash>.mp3，再试 Worker 按需合成的 /audio/<hash>.wav 缓存（两个
// 后缀共用同一 hash，因为 hash 只由规范文本算，与格式无关）；其他声音只有
// 一个候选地址。
export async function cacheUrlsFor(def: CloudVoiceDef, text: string): Promise<string[]> {
  const hash = await sha256Hex(canonicalKey(def, text))
  if (!hash) return []
  if (def.id === 'marin') return [`/audio/${hash}.mp3`, `/audio/${hash}.wav`]
  return [`/audio/${hash}.${def.ext}`]
}

// ---------- 播放状态：代际令牌 + 停止 ----------
// 每次 speak/stop 都递增 generation；在途的 fetch/Audio/系统语音检测到代际变化
// 就立即收尾，不再出声、不再回调 onEnd（新一轮接管 speaking 状态）。
let generation = 0
let currentAudio: HTMLAudioElement | null = null
const generationListeners = new Set<() => void>()

function onGenerationChange(fn: () => void): () => void {
  generationListeners.add(fn)
  return () => {
    generationListeners.delete(fn)
  }
}

export function stopVoice(): void {
  generation += 1
  if (currentAudio) {
    const a = currentAudio
    currentAudio = null
    try {
      a.pause()
    } catch {
      // 元素已失效时静默。
    }
    try {
      a.removeAttribute('src')
    } catch {
      // 同上。
    }
    try {
      a.load()
    } catch {
      // 同上。
    }
  }
  stopSpeaking()
  for (const fn of [...generationListeners]) fn()
}

export interface SpeakCallbacks {
  onStart?: () => void
  onEnd?: () => void
}

const SEGMENT_TIMEOUT_MS = 15000

// ---------- 单段云音频：fetch 校验 + Audio 播放 ----------
// 取一段音频 blob：HTTP 200 且 Content-Type 以 audio/ 开头才算命中；
// 网络错、超时（单段 15 秒）都按失败处理。解码错不一刀切：见 playBlob
// 内与空间版 tryPlayUrls 对齐的假性解码错容忍（error 后等 1 秒再判定，
// 实际在播就忽略、继续等 ended）。
async function fetchAudioBlob(
  url: string,
  gen: number,
  init?: RequestInit,
): Promise<Blob | null> {
  const ctrl = new AbortController()
  const abortTimer = window.setTimeout(() => ctrl.abort(), SEGMENT_TIMEOUT_MS)
  // 被停掉时立刻中断 fetch，不等 15 秒超时。
  const offAbort = onGenerationChange(() => ctrl.abort())
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal })
    if (gen !== generation) return null
    if (!res.ok) return null
    const contentType = res.headers.get('Content-Type') ?? ''
    if (!contentType.startsWith('audio/')) return null
    return await res.blob()
  } catch {
    return null
  } finally {
    window.clearTimeout(abortTimer)
    offAbort()
  }
}

// marin 查找顺序：先 /audio/<hash>.mp3（预生成），再 /audio/<hash>.wav
// （Worker 按需合成的缓存），最后才 POST /api/tts 按需合成（只 marin 有
// 这个入口；合成失败则按失败处理，交给下一环兜底）。其他声音只有缓存查找。
async function playCachedAudio(def: CloudVoiceDef, text: string, gen: number): Promise<boolean> {
  const urls = await cacheUrlsFor(def, text)
  if (gen !== generation) return false
  for (const url of urls) {
    const blob = await fetchAudioBlob(url, gen)
    if (blob) {
      if (gen !== generation) return false
      return playBlob(blob, gen)
    }
    if (gen !== generation) return false
  }
  if (def.id === 'marin') {
    const blob = await fetchAudioBlob('/api/tts', gen, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ voice: 'marin', text }),
    })
    if (blob) {
      if (gen !== generation) return false
      return playBlob(blob, gen)
    }
  }
  return false
}

function playBlob(blob: Blob, gen: number): Promise<boolean> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob)
    const audio = new Audio()
    currentAudio = audio
    let done = false
    // 假性解码错容忍（与空间版 tryPlayUrls 同口径）：headless Firefox 下
    // 每段云音频都可能先触发一次 MEDIA_ERR_DECODE（code 3，currentTime
    // 仍为 0），随后元素仍能正常播到 ended。error 不再一刀切判失败，
    // 而是等 1 秒再判定：元素实际在播（收到 playing 或 currentTime
    // 已推进）就忽略这次 error、继续等 ended；只有确实播不出才判失败。
    let sawPlaying = false
    let errorWatch: ReturnType<typeof window.setTimeout> | null = null
    let errorRounds = 0
    const finish = (ok: boolean) => {
      if (done) return
      done = true
      window.clearTimeout(timer)
      if (errorWatch !== null) window.clearTimeout(errorWatch)
      offGen()
      audio.removeEventListener('ended', onEnded)
      audio.removeEventListener('error', onError)
      audio.removeEventListener('playing', onPlaying)
      try {
        audio.pause()
      } catch {
        // 已停时静默。
      }
      if (currentAudio === audio) currentAudio = null
      URL.revokeObjectURL(url)
      resolve(ok && gen === generation)
    }
    const onEnded = () => finish(true)
    const onPlaying = () => {
      sawPlaying = true
    }
    const onError = () => {
      if (done) return
      if (errorWatch !== null) window.clearTimeout(errorWatch)
      errorRounds = 0
      const check = () => {
        if (done) return
        // 实际在播：忽略这次 error，继续等 ended（15 秒超时兜底仍在）。
        let currentTime = 0
        try {
          currentTime = audio.currentTime
        } catch {
          currentTime = 0
        }
        if (sawPlaying || currentTime > 0) {
          errorWatch = null
          return
        }
        // 还在取流/等元数据：再给一次机会，避免慢网络下误判为播不出。
        if (errorRounds < 1 && (audio.networkState === 1 || audio.networkState === 2)) {
          errorRounds += 1
          errorWatch = window.setTimeout(check, 1000)
          return
        }
        finish(false)
      }
      errorWatch = window.setTimeout(check, 1000)
    }
    const offGen = onGenerationChange(() => finish(false))
    const timer = window.setTimeout(() => finish(false), SEGMENT_TIMEOUT_MS)
    audio.addEventListener('ended', onEnded)
    audio.addEventListener('error', onError)
    audio.addEventListener('playing', onPlaying)
    audio.src = url
    const p = audio.play()
    // play() 被拒（如自动播放策略）：按失败处理，交给下一环兜底，不静默。
    if (p && typeof p.catch === 'function') p.catch(() => finish(false))
  })
}

// ---------- 单段系统语音：复用 speech.ts 的 speakText ----------
// speakText 被 cancel 时 onDone 不回调，所以同时监听代际变化，避免 promise 挂起。
function playSystemText(text: string, gen: number): Promise<boolean> {
  if (!isSpeechSupported()) return Promise.resolve(false)
  return new Promise<boolean>((resolve) => {
    let done = false
    const finish = (ok: boolean) => {
      if (done) return
      done = true
      offGen()
      resolve(ok)
    }
    const offGen = onGenerationChange(() => finish(false))
    void speakText(text, () => finish(gen === generation))
  })
}

// ---------- 单段朗读：按链逐个试，命中即停 ----------
async function speakOne(text: string, chain: CloudVoiceId[], gen: number): Promise<void> {
  for (const id of chain) {
    if (gen !== generation) return
    if (id === 'system') {
      // 系统语音是最后兜底：无论成败都不再继续（它要么读了，要么本机不支持）。
      await playSystemText(text, gen)
      return
    }
    const def = CLOUD_VOICE_BY_ID[id]
    if (!def) continue
    if (await playCachedAudio(def, text, gen)) return
  }
}

// ---------- 对外入口 ----------
// 按顺序播多段：每段播完再播下一段；任一段全链失败则该段跳过并继续下一段，
// 不要整段静默（例如表扬语音频缺失时仍读讲解与星星后缀）。
// onStart 在首段开始时回调一次；onEnd 在全部播完（或被停掉后由新一轮接管时不回调）时回调一次。
export async function speakSegments(texts: string[], cb: SpeakCallbacks = {}): Promise<void> {
  stopVoice()
  const gen = generation
  const chain = fallbackChain(getPreferredCloudVoice())
  let started = false
  try {
    for (const text of texts) {
      if (gen !== generation) return
      if (!text.trim()) continue
      if (!started) {
        started = true
        cb.onStart?.()
      }
      await speakOne(text, chain, gen)
    }
  } finally {
    if (gen === generation) cb.onEnd?.()
  }
}

// 单段朗读（题目朗读）。
export async function speakVoiceText(text: string, cb: SpeakCallbacks = {}): Promise<void> {
  await speakSegments([text], cb)
}

// 云声音试听：只试该声音的试听样例缓存音频（CLOUD_PREVIEW_TEXT），
// 失败时回落系统语音试听（不走整条云链，避免试听一个声音却听到另一个）。
export async function previewCloudVoice(
  id: Exclude<CloudVoiceId, 'system'>,
  cb: SpeakCallbacks = {},
): Promise<void> {
  stopVoice()
  const gen = generation
  const def = CLOUD_VOICE_BY_ID[id]
  try {
    if (def) {
      cb.onStart?.()
      if (await playCachedAudio(def, CLOUD_PREVIEW_TEXT, gen)) return
      if (gen !== generation) return
    }
    await playSystemText(CLOUD_PREVIEW_TEXT, gen)
  } finally {
    if (gen === generation) cb.onEnd?.()
  }
}
