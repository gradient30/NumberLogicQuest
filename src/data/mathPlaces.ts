// 数学侧复合选项地点（2026-12-10，方案 C：人名+地点复合选项配头像+地点小图标）
import { avatarUrlFor } from './mathAvatars'
// 地点图标用 emoji，复用空间版 MATH_PLACES 的映射一字不动（椰子岛 🥥、宝藏洞 🕳️）。
// 仅 2 条，有意收窄——全库只有 M10-Q38 的 4 个复合选项用到这两个地点；
// 新地点须显式加表 + 更新重算断言。子串匹配会误伤长句（如 M10-Q29 行动顺序句），
// 网页版没有空间版 length <= 8 那道墙，必须用精确相等 + 全库重算断言兜底。
// 匹配规则：先过 emoji 守门（调用方负责，含 emoji 的选项不进这里）；按 [，,] 切分、
// 必须恰好 2 段、各段 trim 后非空；第 1 段须为 15 个人名之一（与 MATH_AVATARS 逐字一致）。
// 返回 null 仅当切分失败或第 1 段非人名；人已知、地点未知时返回 { person, place: null }（只出头像）。
export const MATH_PLACE_EMOJI: Record<string, string> = {
  '椰子岛': '🥥',
  '宝藏洞': '🕳️',
}

export function parseCompoundOption(text: string): { person: string, place: string | null } | null {
  const parts = text.split(/[，,]/).map((s) => s.trim())
  if (parts.length !== 2 || parts[0] === '' || parts[1] === '') return null
  if (!avatarUrlFor(parts[0])) return null
  return { person: parts[0], place: MATH_PLACE_EMOJI[parts[1]] ?? null }
}
