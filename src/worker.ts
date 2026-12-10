/// <reference types="@cloudflare/workers-types" />
// 数字探险岛 Worker：
// 1. /api/progress：进度保存（POST）与读取（GET），存 D1 progress 表；
//    POST /api/progress/clear：按 device_id 清空该设备的 D1 记录（只删该设备行）；
// 2. GET /audio/<hash>.<ext>：从 R2 桶取预生成 TTS 音频（Edge-TTS MP3 / marin MP3
//    预生成，另有 marin WAV 按需合成缓存）；
// 3. GET /images/<file>.webp：从 R2 桶取生活习惯小岛图片（images/ 前缀，
//    252 张 webp；文件名只接受 /^[a-z0-9-]+\.webp$/，命名空间内不存在
//    返回 JSON 404，绝不落到 SPA index.html；归一化后的穿越路径不在
//    /images/ 命名空间内，走既有 SPA 回退，见下方路由注释）；
// 3. POST /api/tts：仅 marin，按需调 OpenAI Realtime 合成（先查 R2 缓存，
//    未命中才合成，合成后写 R2 再返回；失败返回 JSON 错误，绝不返回假音频）；
// 4. 其他路径：回退到静态资源（Vite 构建产物），SPA 路由返回 index.html。
//    注意 /images/ 在静态回退之前处理，见下方路由。
// 无登录、无个人信息；device_id 只是本机随机串，用来区分设备。

export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  AUDIO: R2Bucket
  OPENAI_API_KEY: string
}

// marin 缓存 key 规范文本（必须与应用端一致，固定键顺序）：
// {"provider":"openai-realtime","voice":"marin","model":"gpt-realtime-2.1-mini","schema":"v1","text":"<text>"}
// 的 sha256 十六进制。Edge-TTS 的 key 规范（供核对，不由 Worker 生成）：
// {"provider":"edge-tts","voice":"<voice>","rate":"-10%","schema":"v1","text":"<text>"} 的 sha256。
// 注意：Worker 内用 fetch 发起 WebSocket 握手时，URL 必须用 https:// 方案
// （fetch 不接受 wss://，会直接抛错）；运行时按 Upgrade 头完成握手。
const REALTIME_URL = 'https://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini'
const TTS_INSTRUCTIONS =
  '你是普通话朗读器。仅朗读用户提供的正文，不回答题目，不解释、不增删文字。语速自然偏慢。'

class UpstreamError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function marinCacheKey(text: string): Promise<string> {
  // JSON.stringify 按插入顺序写键，与规范文本的固定键顺序一致。
  const canonical = JSON.stringify({
    provider: 'openai-realtime',
    voice: 'marin',
    model: 'gpt-realtime-2.1-mini',
    schema: 'v1',
    text,
  })
  return sha256Hex(canonical)
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

function pcmToWav(pcm: Uint8Array): ArrayBuffer {
  const header = new ArrayBuffer(44)
  const v = new DataView(header)
  v.setUint32(0, 0x52494646, false) // "RIFF"
  v.setUint32(4, 36 + pcm.length, true)
  v.setUint32(8, 0x57415645, false) // "WAVE"
  v.setUint32(12, 0x666d7420, false) // "fmt "
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true) // PCM
  v.setUint16(22, 1, true) // 单声道
  v.setUint32(24, 24000, true)
  v.setUint32(28, 24000 * 2, true) // byte rate
  v.setUint16(32, 2, true) // block align
  v.setUint16(34, 16, true) // 16 bit
  v.setUint32(36, 0x64617461, false) // "data"
  v.setUint32(40, pcm.length, true)
  const out = new Uint8Array(44 + pcm.length)
  out.set(new Uint8Array(header), 0)
  out.set(pcm, 44)
  return out.buffer
}

// 用 Worker 内 WebSocket（fetch Upgrade 方式）调 OpenAI Realtime，GA 形状：
// 无 OpenAI-Beta 头，session.update 带 model、output_modalities audio、
// input PCM 24kHz + semantic_vad、output PCM 24kHz + voice marin。
// 返回拼接好的 PCM16LE（单声道 24kHz）字节。
async function synthesizeMarin(text: string, apiKey: string): Promise<Uint8Array> {
  let resp: Response
  try {
    resp = await fetch(REALTIME_URL, {
      headers: { Upgrade: 'websocket', Authorization: `Bearer ${apiKey}` },
    })
  } catch {
    throw new UpstreamError(503, 'realtime_unreachable')
  }
  const ws = resp.webSocket
  if (!ws) {
    // 握手被拒：按实际 HTTP 状态返回（401/429 等），其余归为 503。
    const status = resp.status === 401 || resp.status === 429 ? resp.status : 503
    throw new UpstreamError(status, `realtime_handshake_${resp.status}`)
  }
  ws.accept()
  const chunks: Uint8Array[] = []
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new UpstreamError(503, 'realtime_timeout'))
      }, 60000)
      const fail = (err: UpstreamError) => {
        clearTimeout(timer)
        reject(err)
      }
      ws.addEventListener('message', (event) => {
        let data: {
          type?: string
          delta?: string
          error?: { code?: string; message?: string }
          response?: { status?: string }
        }
        try {
          data = JSON.parse(typeof event.data === 'string' ? event.data : '') as typeof data
        } catch {
          return
        }
        if (data.type === 'error') {
          const code = data.error?.code ?? ''
          const status =
            code === 'invalid_api_key' || code === 'authentication_error'
              ? 401
              : code === 'rate_limit_exceeded'
                ? 429
                : 503
          fail(new UpstreamError(status, data.error?.message ?? 'realtime_error'))
          return
        }
        if (data.type === 'session.updated') {
          ws.send(
            JSON.stringify({
              type: 'conversation.item.create',
              item: {
                type: 'message',
                role: 'user',
                content: [{ type: 'input_text', text }],
              },
            }),
          )
          ws.send(JSON.stringify({ type: 'response.create', response: { output_modalities: ['audio'] } }))
          return
        }
        if (data.type === 'response.output_audio.delta' && typeof data.delta === 'string') {
          chunks.push(base64ToBytes(data.delta))
          return
        }
        if (data.type === 'response.done') {
          clearTimeout(timer)
          if (data.response?.status === 'completed') resolve()
          else fail(new UpstreamError(503, 'realtime_incomplete'))
        }
      })
      ws.addEventListener('close', () => fail(new UpstreamError(503, 'realtime_closed')))
      ws.addEventListener('error', () => fail(new UpstreamError(503, 'realtime_error')))
      ws.send(
        JSON.stringify({
          type: 'session.update',
          session: {
            type: 'realtime',
            model: 'gpt-realtime-2.1-mini',
            output_modalities: ['audio'],
            instructions: TTS_INSTRUCTIONS,
            audio: {
              input: {
                format: { type: 'audio/pcm', rate: 24000 },
                turn_detection: { type: 'semantic_vad' },
              },
              output: {
                format: { type: 'audio/pcm', rate: 24000 },
                voice: 'marin',
              },
            },
          },
        }),
      )
    })
  } finally {
    try {
      ws.close()
    } catch {
      // 已关闭
    }
  }
  const total = chunks.reduce((n, c) => n + c.length, 0)
  const pcm = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    pcm.set(c, offset)
    offset += c.length
  }
  return pcm
}

function audioResponse(body: BodyInit, contentType: string): Response {
  return new Response(body, {
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
    },
  })
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'",
    },
  })
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const b: unknown = await request.json()
    if (b && typeof b === 'object' && !Array.isArray(b)) return b as Record<string, unknown>
    return null
  } catch {
    return null
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname.startsWith('/api/')) {
      try {
        if (url.pathname === '/api/progress' && request.method === 'POST') {
          const body = await readJson(request)
          if (!body) return json({ error: 'invalid_json' }, 400)
          const deviceId = String(body.device_id ?? '')
          const questionId = String(body.question_id ?? '')
          const module = Number(body.module)
          const correct = Number(body.correct)
          if (!deviceId || deviceId.length > 64) return json({ error: 'invalid_device' }, 400)
          if (!/^M\d{2}-Q\d{2}$/.test(questionId)) return json({ error: 'invalid_question' }, 400)
          if (!Number.isInteger(module) || module < 1 || module > 10) {
            return json({ error: 'invalid_module' }, 400)
          }
          if (correct !== 0 && correct !== 1) return json({ error: 'invalid_correct' }, 400)
          const answeredAt = String(body.answered_at ?? new Date().toISOString()).slice(0, 19)
          await env.DB.prepare(
            'INSERT INTO progress (device_id, module, question_id, correct, answered_at) VALUES (?1, ?2, ?3, ?4, ?5)',
          )
            .bind(deviceId, module, questionId, correct, answeredAt)
            .run()
          return json({ ok: true })
        }

        if (url.pathname === '/api/progress' && request.method === 'GET') {
          const deviceId = url.searchParams.get('device_id') ?? ''
          if (!deviceId || deviceId.length > 64) return json({ error: 'invalid_device' }, 400)
          const { results } = await env.DB.prepare(
            'SELECT question_id AS questionId, module, correct, answered_at AS answeredAt FROM progress WHERE device_id = ?1 ORDER BY answered_at ASC',
          )
            .bind(deviceId)
            .all<{ questionId: string; module: number; correct: number; answeredAt: string }>()
          return json(
            results.map((r) => ({
              questionId: r.questionId,
              module: r.module,
              correct: r.correct === 1,
              answeredAt: r.answeredAt,
            })),
          )
        }

        // POST /api/progress/clear：清空某设备在 D1 的全部答题记录（设备维度）。
        // 只删该 device_id 的行，绝不删全表；供“清空学习进度”调用，否则本地清空后
        // 下次挂载 trySyncFromCloud 会把云端记录合并回来。失败不阻塞本地清空（调用方 best-effort）。
        if (url.pathname === '/api/progress/clear' && request.method === 'POST') {
          const body = await readJson(request)
          if (!body) return json({ error: 'invalid_json' }, 400)
          const deviceId = String(body.device_id ?? '')
          if (!deviceId || deviceId.length > 64) return json({ error: 'invalid_device' }, 400)
          const res = await env.DB.prepare('DELETE FROM progress WHERE device_id = ?1')
            .bind(deviceId)
            .run()
          return json({ ok: true, deleted: res.meta?.changes ?? null })
        }

        if (url.pathname === '/api/tts' && request.method === 'POST') {
          const body = await readJson(request)
          if (!body) return json({ error: 'invalid_json' }, 400)
          const voice = String(body.voice ?? '')
          if (voice !== 'marin') return json({ error: 'invalid_voice' }, 400)
          const text = body.text
          if (typeof text !== 'string' || text.length < 1 || text.length > 300) {
            return json({ error: 'invalid_text' }, 400)
          }
          const hash = await marinCacheKey(text)
          // 缓存查询先查预生成的 <hash>.mp3，再查按需合成的 <hash>.wav：
          // 两者共用同一 hash（hash 只由规范文本算，与格式无关）。按需合成
          // 仍存 <hash>.wav，因为 Worker 内无 MP3 编码器。
          const cachedMp3 = await env.AUDIO.get(`${hash}.mp3`)
          if (cachedMp3) return audioResponse(cachedMp3.body, 'audio/mpeg')
          const cachedWav = await env.AUDIO.get(`${hash}.wav`)
          if (cachedWav) return audioResponse(cachedWav.body, 'audio/wav')
          const key = `${hash}.wav`
          const apiKey = env.OPENAI_API_KEY ?? ''
          if (!apiKey) return json({ error: 'tts_unavailable' }, 503)
          try {
            const pcm = await synthesizeMarin(text, apiKey)
            if (pcm.length === 0 || pcm.length % 2 !== 0) {
              return json({ error: 'tts_failed' }, 503)
            }
            const wav = pcmToWav(pcm)
            await env.AUDIO.put(key, wav)
            return audioResponse(wav, 'audio/wav')
          } catch (err) {
            if (err instanceof UpstreamError) {
              return json({ error: 'tts_failed', message: err.message }, err.status)
            }
            throw err
          }
        }

        return json({ error: 'not found' }, 404)
      } catch {
        return json({ error: 'server_error', message: '服务器出错了，请稍后重试' }, 500)
      }
    }

    // GET /audio/<hash>.<ext>：R2 预生成音频。优先于静态资源回退，
    // 绝不落到 SPA index.html；未命中返回 JSON 404，不返回假音频。
    if (url.pathname.startsWith('/audio/')) {
      if (request.method !== 'GET') return json({ error: 'not_found' }, 404)
      const m = /^\/audio\/([0-9a-fA-F]{64})\.(mp3|wav)$/.exec(url.pathname)
      if (!m) return json({ error: 'not_found' }, 404)
      const obj = await env.AUDIO.get(`${m[1]}.${m[2]}`)
      if (!obj) return json({ error: 'not_found' }, 404)
      return audioResponse(obj.body, m[2] === 'mp3' ? 'audio/mpeg' : 'audio/wav')
    }

    // GET /images/<file>.webp：R2 生活习惯小岛图片（images/ 前缀）。
    // 放在 /audio/ 路由之后、静态资源回退之前；文件名白名单
    // /^[a-z0-9-]+\.webp$/，R2 key 不可能含 / 或 ..。路径穿越
    // （如 /images/../etc/passwd）经 WHATWG URL 归一化为 /etc/passwd，
    // 不在 /images/ 命名空间内，走既有 SPA 回退（与任意未知路径相同，
    // 返回公开 index.html，不返回文件内容、不触 R2）；命名空间内的
    // 非法文件名与未命中返回 JSON 404，绝不落到 SPA index.html、绝不 500。
    if (url.pathname.startsWith('/images/')) {
      if (request.method !== 'GET') return json({ error: 'not_found' }, 404)
      const m = /^\/images\/([a-z0-9-]+\.webp)$/.exec(url.pathname)
      if (!m) return json({ error: 'not_found' }, 404)
      const obj = await env.AUDIO.get(`images/${m[1]}`)
      if (!obj) return json({ error: 'not_found' }, 404)
      return new Response(obj.body, {
        headers: {
          'Content-Type': 'image/webp',
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Access-Control-Allow-Origin': '*',
        },
      })
    }

    // GitHub Pages 构建产物引用 /NumberLogicQuest/assets/...，
    // Worker 侧静态资源在 /assets/...，去掉前缀再取；取不到则回 index.html（SPA）。
    const assetUrl = new URL(request.url)
    if (assetUrl.pathname.startsWith('/NumberLogicQuest/')) {
      assetUrl.pathname = assetUrl.pathname.slice('/NumberLogicQuest'.length)
    }
    const asset = await env.ASSETS.fetch(new Request(assetUrl, request))
    if (asset.status !== 404) {
      // 指纹资源（/assets/*，Vite 输出文件名带内容哈希，改版即换名）：
      // 一年强缓存，省掉每次访问的重验证往返。HTML 入口（/）走下方
      // SPA 回退分支，不经过这里，保持 max-age=0，必须可即时更新。
      if (asset.status === 200 && assetUrl.pathname.startsWith('/assets/')) {
        const headers = new Headers(asset.headers)
        headers.set('Cache-Control', 'public, max-age=31536000, immutable')
        return new Response(asset.body, { status: asset.status, headers })
      }
      return asset
    }
    return env.ASSETS.fetch(new Request(new URL('/', request.url), request))
  },
}
