/// <reference types="@cloudflare/workers-types" />
// 数字探险岛 Worker：只做两件事——
// 1. /api/progress：进度保存（POST）与读取（GET），存 D1 progress 表；
// 2. 其他路径：回退到静态资源（Vite 构建产物），SPA 路由返回 index.html。
// 无登录、无个人信息；device_id 只是本机随机串，用来区分设备。

export interface Env {
  DB: D1Database
  ASSETS: Fetcher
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

        return json({ error: 'not found' }, 404)
      } catch {
        return json({ error: 'server_error', message: '服务器出错了，请稍后重试' }, 500)
      }
    }

    // GitHub Pages 构建产物引用 /NumberLogicQuest/assets/...，
    // Worker 侧静态资源在 /assets/...，去掉前缀再取；取不到则回 index.html（SPA）。
    const assetUrl = new URL(request.url)
    if (assetUrl.pathname.startsWith('/NumberLogicQuest/')) {
      assetUrl.pathname = assetUrl.pathname.slice('/NumberLogicQuest'.length)
    }
    const asset = await env.ASSETS.fetch(new Request(assetUrl, request))
    if (asset.status !== 404) return asset
    return env.ASSETS.fetch(new Request(new URL('/', request.url), request))
  },
}
