// 朗读功能：浏览器自带 Web Speech API（speechSynthesis），无需联网、无需额外依赖。
// 只读题干（故事 + 问题），语速稍慢、音调略高，适合 5–7 岁孩子听。

export function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.speechSynthesis !== 'undefined' &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  )
}

function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices()
  if (voices.length === 0) return null
  return (
    voices.find((v) => v.lang?.toLowerCase() === 'zh-cn') ??
    voices.find((v) => v.lang?.toLowerCase().startsWith('zh')) ??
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

// 模块级令牌：每次 speak/stop 都递增，异步等语音期间被停掉就不再出声。
let currentToken = 0

export function stopSpeaking(): void {
  currentToken += 1
  if (isSpeechSupported()) window.speechSynthesis.cancel()
}

export async function speakText(text: string, onDone?: () => void): Promise<void> {
  if (!isSpeechSupported()) return
  const token = ++currentToken
  const synth = window.speechSynthesis
  synth.cancel()
  await waitForVoices()
  if (token !== currentToken) return
  const utter = new SpeechSynthesisUtterance(text)
  utter.lang = 'zh-CN'
  utter.rate = 0.9
  utter.pitch = 1.05
  const voice = pickVoice()
  if (voice) utter.voice = voice
  utter.onend = () => {
    if (token === currentToken) onDone?.()
  }
  utter.onerror = () => {
    if (token === currentToken) onDone?.()
  }
  synth.speak(utter)
}
