import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  habitImageUrl,
  habitOptionImages,
  habitSceneImage,
  HABIT_PLATE_EMPTY_IMAGE,
} from '../data/habitImages'

// 生活习惯小岛图示集：拟真友好的 inline SVG + emoji 组合。
// 与现有勋章 SVG、分解图一致的画风：圆润、暖色、带一点笑脸；
// 不恐怖、不丑化食物或身体。图示 key 来自 HABIT_ITEMS 的 visual / options
// 文本（按关键字匹配），匹配不到时回落为 emoji 大字，不报错。
// 动画只用 CSS class（habit-bounce / habit-star-pop / habit-strong /
// habit-chew），样式由 <HabitArtStyles /> 以 <style> 注入——不改 index.css。

const FACE = (
  <>
    <circle cx="42" cy="42" r="3" fill="#495057" />
    <circle cx="58" cy="42" r="3" fill="#495057" />
    <path d="M42 54 Q50 62 58 54" fill="none" stroke="#495057" strokeWidth="3" strokeLinecap="round" />
  </>
)

function artKey(label: string): string {
  const t = label
  if (t.includes('鸡蛋') || t.includes('🥚')) return 'egg'
  if (t.includes('牛奶') || t.includes('🥛')) return 'milk'
  if (t.includes('西兰花') || t.includes('🥦')) return 'broccoli'
  if (t.includes('胡萝卜') || t.includes('🥕')) return 'carrot'
  if (t.includes('西红柿') || t.includes('🍅')) return 'tomato'
  if (t.includes('菠菜') || t.includes('🥬')) return 'spinach'
  if (t.includes('橙子') || t.includes('🍊')) return 'orange'
  if (t.includes('馒头')) return 'bun'
  if (t.includes('米饭') || t.includes('🍚')) return 'rice'
  if (t.includes('鸡腿') || t.includes('🍗')) return 'chicken'
  if (t.includes('黄瓜') || t.includes('🥒')) return 'cucumber'
  if (t.includes('苹果') || t.includes('🍎')) return 'apple'
  if (t.includes('面包') || t.includes('🍞')) return 'bread'
  if (t.includes('香蕉') || t.includes('🍌')) return 'banana'
  if (t.includes('饼干') || t.includes('🍪')) return 'cookie'
  if (t.includes('水') || t.includes('💧')) return 'water'
  if (t.includes('太阳') || t.includes('☀')) return 'sun'
  if (t.includes('骨头')) return 'bone'
  if (t.includes('牙齿')) return 'tooth'
  if (t.includes('眼睛') || t.includes('👀')) return 'eye'
  if (t.includes('力气') || t.includes('手臂')) return 'arm'
  if (t.includes('走路') || t.includes('🚶')) return 'walk'
  if (t.includes('撞')) return 'bump'
  if (t.includes('分享') || t.includes('分给')) return 'share'
  if (t.includes('洗手') || t.includes('🧼')) return 'wash'
  if (t.includes('刷牙') || t.includes('🪥')) return 'brush'
  if (t.includes('排队') || t.includes('🛝')) return 'queue'
  if (t.includes('睡觉') || t.includes('🌙') || t.includes('🛏')) return 'sleep'
  if (t.includes('运动') || t.includes('跑步') || t.includes('🏃')) return 'sport'
  if (t.includes('星星') || t.includes('⭐')) return 'star'
  return ''
}

function ArtSvg({ k, size }: { k: string; size: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 100 100',
    'aria-hidden': true as const,
  }
  switch (k) {
    case 'egg':
      return (
        <svg {...common}>
          <ellipse cx="50" cy="52" rx="30" ry="36" fill="#fff8e1" stroke="#e9c46a" strokeWidth="3" />
          <circle cx="50" cy="58" r="13" fill="#ffd43b" stroke="#f59f00" strokeWidth="2" />
          {FACE}
        </svg>
      )
    case 'milk':
      return (
        <svg {...common}>
          <rect x="30" y="18" width="40" height="64" rx="8" fill="#ffffff" stroke="#4dabf7" strokeWidth="3" />
          <rect x="30" y="18" width="40" height="14" rx="6" fill="#4dabf7" />
          <circle cx="50" cy="56" r="12" fill="#e7f5ff" stroke="#4dabf7" strokeWidth="2" />
          <path d="M44 56 Q50 62 56 56" fill="none" stroke="#1971c2" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )
    case 'broccoli':
      return (
        <svg {...common}>
          <rect x="46" y="62" width="8" height="22" rx="4" fill="#94d82d" stroke="#5c940d" strokeWidth="2" />
          <circle cx="34" cy="46" r="16" fill="#69db7c" stroke="#2f9e44" strokeWidth="3" />
          <circle cx="66" cy="46" r="16" fill="#69db7c" stroke="#2f9e44" strokeWidth="3" />
          <circle cx="50" cy="34" r="18" fill="#8ce99a" stroke="#2f9e44" strokeWidth="3" />
          {FACE}
        </svg>
      )
    case 'carrot':
      return (
        <svg {...common}>
          <path d="M50 34 L62 78 Q50 92 38 78 Z" fill="#ff922b" stroke="#e8590c" strokeWidth="3" strokeLinejoin="round" />
          <path d="M44 30 Q40 14 30 12 M50 30 Q50 12 50 8 M56 30 Q60 14 70 12" fill="none" stroke="#69db7c" strokeWidth="5" strokeLinecap="round" />
          <path d="M44 52 h12 M46 64 h8" stroke="#e8590c" strokeWidth="3" strokeLinecap="round" />
          <circle cx="46" cy="44" r="2.5" fill="#495057" />
          <circle cx="56" cy="44" r="2.5" fill="#495057" />
        </svg>
      )
    case 'tomato':
      return (
        <svg {...common}>
          <circle cx="50" cy="56" r="32" fill="#ff6b6b" stroke="#e03131" strokeWidth="3" />
          <path d="M50 24 L50 14 M50 24 L38 18 M50 24 L62 18" stroke="#2f9e44" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="38" cy="46" rx="8" ry="5" fill="#ffc9c9" opacity="0.8" transform="rotate(-20 38 46)" />
          {FACE}
        </svg>
      )
    case 'spinach':
      return (
        <svg {...common}>
          <ellipse cx="50" cy="54" rx="26" ry="34" fill="#69db7c" stroke="#2f9e44" strokeWidth="3" transform="rotate(-18 50 54)" />
          <path d="M50 22 L50 86" stroke="#2f9e44" strokeWidth="3" />
          <path d="M50 44 L34 34 M50 58 L34 48 M50 44 L66 34 M50 58 L66 48" stroke="#2f9e44" strokeWidth="2.5" />
        </svg>
      )
    case 'orange':
      return (
        <svg {...common}>
          <circle cx="50" cy="56" r="32" fill="#ffa94d" stroke="#e8590c" strokeWidth="3" />
          <circle cx="50" cy="56" r="32" fill="none" stroke="#ffd8a8" strokeWidth="1.5" strokeDasharray="2 6" />
          <path d="M50 24 Q52 12 62 10" fill="none" stroke="#2f9e44" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="64" cy="14" rx="10" ry="5" fill="#69db7c" stroke="#2f9e44" strokeWidth="2" transform="rotate(-30 64 14)" />
          {FACE}
        </svg>
      )
    case 'bun':
      return (
        <svg {...common}>
          <path d="M18 62 Q18 30 50 30 Q82 30 82 62 Q82 74 70 74 L30 74 Q18 74 18 62 Z" fill="#fff3e0" stroke="#e9c46a" strokeWidth="3" />
          <path d="M50 30 Q46 20 50 14 Q54 20 50 30" fill="#fff3e0" stroke="#e9c46a" strokeWidth="3" />
          <circle cx="40" cy="52" r="2.5" fill="#495057" />
          <circle cx="60" cy="52" r="2.5" fill="#495057" />
          <path d="M44 60 Q50 66 56 60" fill="none" stroke="#495057" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      )
    case 'rice':
      return (
        <svg {...common}>
          <path d="M22 52 h56 L72 82 Q50 92 28 82 Z" fill="#4dabf7" stroke="#1971c2" strokeWidth="3" strokeLinejoin="round" />
          <ellipse cx="50" cy="52" rx="30" ry="12" fill="#ffffff" stroke="#e9ecef" strokeWidth="2" />
          <circle cx="40" cy="48" r="4" fill="#fff" stroke="#dee2e6" strokeWidth="1.5" />
          <circle cx="52" cy="46" r="4" fill="#fff" stroke="#dee2e6" strokeWidth="1.5" />
          <circle cx="62" cy="50" r="4" fill="#fff" stroke="#dee2e6" strokeWidth="1.5" />
        </svg>
      )
    case 'chicken':
      return (
        <svg {...common}>
          <ellipse cx="44" cy="56" rx="24" ry="20" fill="#e67700" stroke="#a85b00" strokeWidth="3" transform="rotate(-20 44 56)" />
          <ellipse cx="40" cy="52" rx="12" ry="9" fill="#ffd8a8" transform="rotate(-20 40 52)" />
          <path d="M62 38 L78 22 M62 38 L72 34" stroke="#fff8e1" strokeWidth="7" strokeLinecap="round" />
          <circle cx="80" cy="20" r="6" fill="#fff8e1" stroke="#e9c46a" strokeWidth="2" />
          <circle cx="74" cy="32" r="5" fill="#fff8e1" stroke="#e9c46a" strokeWidth="2" />
        </svg>
      )
    case 'cucumber':
      return (
        <svg {...common}>
          <rect x="34" y="14" width="32" height="72" rx="16" fill="#69db7c" stroke="#2f9e44" strokeWidth="3" />
          <path d="M44 24 v52 M56 24 v52" stroke="#2f9e44" strokeWidth="2" strokeDasharray="4 6" />
          <circle cx="50" cy="34" r="2.5" fill="#495057" />
          <circle cx="50" cy="46" r="2.5" fill="#495057" />
        </svg>
      )
    case 'apple':
      return (
        <svg {...common}>
          <path d="M50 34 Q34 22 26 40 Q18 66 34 82 Q50 92 66 82 Q82 66 74 40 Q66 22 50 34 Z" fill="#ff6b6b" stroke="#e03131" strokeWidth="3" />
          <path d="M50 32 Q50 16 56 12" fill="none" stroke="#795548" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="64" cy="18" rx="10" ry="5" fill="#69db7c" stroke="#2f9e44" strokeWidth="2" transform="rotate(-30 64 18)" />
          {FACE}
        </svg>
      )
    case 'bread':
      return (
        <svg {...common}>
          <path d="M22 78 V44 Q22 18 50 18 Q78 18 78 44 V78 Q78 84 72 84 H28 Q22 84 22 78 Z" fill="#ffd8a8" stroke="#e8590c" strokeWidth="3" />
          <path d="M32 78 V48 Q32 28 50 28 Q68 28 68 48 V78" fill="#fff3e0" stroke="#e8590c" strokeWidth="2" />
          <circle cx="44" cy="56" r="2.5" fill="#495057" />
          <circle cx="58" cy="56" r="2.5" fill="#495057" />
          <path d="M45 64 Q51 70 57 64" fill="none" stroke="#495057" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      )
    case 'banana':
      return (
        <svg {...common}>
          <path d="M28 22 Q24 62 52 78 Q74 88 82 70 Q60 78 44 62 Q32 48 34 22 Z" fill="#ffd43b" stroke="#f59f00" strokeWidth="3" strokeLinejoin="round" />
          <path d="M28 22 Q34 14 40 20" fill="none" stroke="#795548" strokeWidth="4" strokeLinecap="round" />
        </svg>
      )
    case 'cookie':
      return (
        <svg {...common}>
          <circle cx="50" cy="52" r="32" fill="#e9c46a" stroke="#a85b00" strokeWidth="3" />
          <circle cx="38" cy="44" r="4" fill="#795548" />
          <circle cx="60" cy="40" r="4" fill="#795548" />
          <circle cx="50" cy="62" r="4" fill="#795548" />
          <circle cx="64" cy="60" r="3" fill="#795548" />
          <circle cx="36" cy="62" r="3" fill="#795548" />
        </svg>
      )
    case 'water':
      return (
        <svg {...common}>
          <path d="M50 12 Q72 44 72 62 A22 22 0 1 1 28 62 Q28 44 50 12 Z" fill="#74c0fc" stroke="#1971c2" strokeWidth="3" />
          <ellipse cx="40" cy="62" rx="7" ry="10" fill="#d0ebff" opacity="0.9" />
        </svg>
      )
    case 'sun':
      return (
        <svg {...common}>
          <circle cx="50" cy="50" r="22" fill="#ffd43b" stroke="#f59f00" strokeWidth="3" />
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i * Math.PI) / 4
            const x1 = 50 + Math.cos(a) * 28
            const y1 = 50 + Math.sin(a) * 28
            const x2 = 50 + Math.cos(a) * 38
            const y2 = 50 + Math.sin(a) * 38
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#f59f00" strokeWidth="4" strokeLinecap="round" />
          })}
          <circle cx="43" cy="48" r="2.5" fill="#495057" />
          <circle cx="57" cy="48" r="2.5" fill="#495057" />
          <path d="M43 56 Q50 62 57 56" fill="none" stroke="#495057" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      )
    case 'bone':
      return (
        <svg {...common}>
          <g fill="#ffffff" stroke="#adb5bd" strokeWidth="3" strokeLinejoin="round">
            <circle cx="26" cy="34" r="10" />
            <circle cx="38" cy="24" r="10" />
            <circle cx="62" cy="76" r="10" />
            <circle cx="74" cy="66" r="10" />
            <rect x="30" y="38" width="40" height="16" rx="8" transform="rotate(-45 50 46)" />
          </g>
        </svg>
      )
    case 'tooth':
      return (
        <svg {...common}>
          <path d="M28 22 Q50 12 72 22 Q80 34 74 52 Q70 70 62 70 Q56 70 54 56 Q52 46 48 46 Q44 46 42 56 Q40 70 34 70 Q28 70 24 52 Q18 34 28 22 Z" fill="#ffffff" stroke="#4dabf7" strokeWidth="3" strokeLinejoin="round" />
          <circle cx="42" cy="34" r="2.5" fill="#495057" />
          <circle cx="58" cy="34" r="2.5" fill="#495057" />
          <path d="M44 42 Q50 47 56 42" fill="none" stroke="#495057" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      )
    case 'eye':
      return (
        <svg {...common}>
          <ellipse cx="50" cy="50" rx="34" ry="20" fill="#ffffff" stroke="#495057" strokeWidth="3" />
          <circle cx="50" cy="50" r="12" fill="#4dabf7" stroke="#1971c2" strokeWidth="2" />
          <circle cx="50" cy="50" r="5" fill="#212529" />
          <circle cx="54" cy="46" r="3" fill="#ffffff" />
        </svg>
      )
    case 'arm':
      return (
        <svg {...common}>
          <path d="M30 78 Q28 48 44 38 Q40 24 52 18 Q64 14 66 26 Q68 34 62 40 Q72 44 72 56 Q72 78 60 78 Z" fill="#ffd8a8" stroke="#e8590c" strokeWidth="3" strokeLinejoin="round" />
          <path d="M44 40 Q56 34 62 44" fill="none" stroke="#e8590c" strokeWidth="3" strokeLinecap="round" />
          <circle cx="52" cy="58" r="3" fill="#e8590c" />
        </svg>
      )
    case 'walk':
      return (
        <svg {...common}>
          <circle cx="52" cy="18" r="10" fill="#ffd8a8" stroke="#e8590c" strokeWidth="2.5" />
          <path d="M52 30 L50 56 M50 56 L38 78 M50 56 L64 74 M50 38 L36 48 M50 38 L64 46" fill="none" stroke="#4dabf7" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M20 88 h60" stroke="#69db7c" strokeWidth="5" strokeLinecap="round" />
        </svg>
      )
    case 'bump':
      return (
        <svg {...common}>
          <circle cx="36" cy="22" r="9" fill="#ffd8a8" stroke="#e8590c" strokeWidth="2.5" />
          <circle cx="66" cy="22" r="9" fill="#ffe3e3" stroke="#e8590c" strokeWidth="2.5" />
          <path d="M36 33 L34 58 M34 58 L26 78 M34 58 L44 76 M36 40 L24 48 M36 40 L48 48" fill="none" stroke="#4dabf7" strokeWidth="5" strokeLinecap="round" />
          <path d="M66 33 L68 58 M68 58 L60 78 M68 58 L78 76 M66 40 L54 48 M66 40 L78 48" fill="none" stroke="#ff6b6b" strokeWidth="5" strokeLinecap="round" />
          <path d="M50 8 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3 Z" fill="#ffd43b" stroke="#f59f00" strokeWidth="1.5" />
        </svg>
      )
    case 'share':
      return (
        <svg {...common}>
          <circle cx="34" cy="24" r="10" fill="#ffd8a8" stroke="#e8590c" strokeWidth="2.5" />
          <circle cx="68" cy="24" r="10" fill="#ffd8a8" stroke="#e8590c" strokeWidth="2.5" />
          <path d="M34 36 L32 62 M32 62 L26 80 M32 62 L42 78" fill="none" stroke="#4dabf7" strokeWidth="5" strokeLinecap="round" />
          <path d="M68 36 L70 62 M70 62 L64 80 M70 62 L78 78" fill="none" stroke="#69db7c" strokeWidth="5" strokeLinecap="round" />
          <path d="M44 52 Q51 58 58 52" fill="none" stroke="#ff922b" strokeWidth="3" strokeLinecap="round" />
          <circle cx="51" cy="46" r="5" fill="#ffa94d" stroke="#e8590c" strokeWidth="2" />
        </svg>
      )
    case 'wash':
      return (
        <svg {...common}>
          <path d="M18 52 Q18 30 36 30 L64 30 Q82 30 82 52 L82 60 Q82 70 72 70 L28 70 Q18 70 18 60 Z" fill="#e7f5ff" stroke="#4dabf7" strokeWidth="3" />
          <path d="M30 30 Q30 14 44 14 M70 30 Q70 14 56 14" fill="none" stroke="#4dabf7" strokeWidth="4" strokeLinecap="round" />
          <circle cx="40" cy="50" r="5" fill="#ffffff" stroke="#4dabf7" strokeWidth="2" />
          <circle cx="56" cy="48" r="6" fill="#ffffff" stroke="#4dabf7" strokeWidth="2" />
          <circle cx="66" cy="56" r="4" fill="#ffffff" stroke="#4dabf7" strokeWidth="2" />
          <path d="M24 78 q6 8 12 0 q6 -8 12 0 q6 8 12 0 q6 -8 12 0" fill="none" stroke="#74c0fc" strokeWidth="3" strokeLinecap="round" />
        </svg>
      )
    case 'brush':
      return (
        <svg {...common}>
          <rect x="24" y="58" width="52" height="10" rx="5" fill="#4dabf7" stroke="#1971c2" strokeWidth="2.5" transform="rotate(-24 50 63)" />
          <rect x="66" y="22" width="18" height="26" rx="5" fill="#ffffff" stroke="#1971c2" strokeWidth="2.5" transform="rotate(-24 75 35)" />
          <path d="M68 26 l14 -6 M70 32 l14 -6 M72 38 l14 -6" stroke="#74c0fc" strokeWidth="3" strokeLinecap="round" transform="rotate(-24 75 35)" />
          <path d="M28 22 Q50 12 72 22 Q80 34 74 52 Q70 70 62 70 Q56 70 54 56 Q52 46 48 46 Q44 46 42 56 Q40 70 34 70 Q28 70 24 52 Q18 34 28 22 Z" fill="#ffffff" stroke="#4dabf7" strokeWidth="2.5" transform="translate(0 8) scale(0.62)" />
        </svg>
      )
    case 'queue':
      return (
        <svg {...common}>
          {[26, 50, 74].map((x) => (
            <g key={x}>
              <circle cx={x} cy="26" r="8" fill="#ffd8a8" stroke="#e8590c" strokeWidth="2" />
              <path d={`M${x} 36 L${x} 60 M${x} 60 L${x - 6} 78 M${x} 60 L${x + 6} 78`} fill="none" stroke="#4dabf7" strokeWidth="5" strokeLinecap="round" />
            </g>
          ))}
          <path d="M16 88 h68" stroke="#69db7c" strokeWidth="4" strokeLinecap="round" strokeDasharray="8 6" />
        </svg>
      )
    case 'sleep':
      return (
        <svg {...common}>
          <path d="M62 14 A36 36 0 1 0 62 86 A28 28 0 1 1 62 14 Z" fill="#ffd43b" stroke="#f59f00" strokeWidth="3" strokeLinejoin="round" />
          <path d="M74 30 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2 Z" fill="#ffd43b" />
          <path d="M78 52 l2 4 4 2 -4 2 -2 4 -2 -4 -4 -2 4 -2 Z" fill="#ffd43b" />
          <circle cx="36" cy="30" r="2.5" fill="#495057" />
          <circle cx="46" cy="34" r="2.5" fill="#495057" />
          <path d="M36 40 Q41 44 46 40" fill="none" stroke="#495057" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      )
    case 'sport':
      return (
        <svg {...common}>
          <circle cx="50" cy="18" r="10" fill="#ffd8a8" stroke="#e8590c" strokeWidth="2.5" />
          <path d="M50 30 L48 54 M48 54 L34 72 M48 54 L62 70 M48 36 L34 30 M48 36 L62 28" fill="none" stroke="#ff6b6b" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="74" cy="76" r="10" fill="#ffffff" stroke="#495057" strokeWidth="2.5" />
          <path d="M74 68 v16 M66 76 h16" stroke="#495057" strokeWidth="2" />
          <path d="M16 86 h56" stroke="#69db7c" strokeWidth="5" strokeLinecap="round" />
        </svg>
      )
    case 'star':
      return (
        <svg {...common}>
          <polygon points="50,8 62,38 94,38 68,58 78,90 50,70 22,90 32,58 6,38 38,38" fill="#ffd43b" stroke="#f59f00" strokeWidth="3" strokeLinejoin="round" />
          <circle cx="43" cy="48" r="2.5" fill="#495057" />
          <circle cx="57" cy="48" r="2.5" fill="#495057" />
          <path d="M44 56 Q50 61 56 56" fill="none" stroke="#495057" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      )
    default:
      return null
  }
}

/** 单个图示：SVG 优先；无对应 SVG 时回落为 emoji 大字（不报错）。 */
export function HabitArt({
  label,
  size = 72,
  bounce = false,
}: {
  label: string
  size?: number
  bounce?: boolean
}) {
  const k = artKey(label)
  const svg = k ? <ArtSvg k={k} size={size} /> : null
  // label 本身是 emoji（如 🥚）时直接显示它；否则显示文字首字以外的 emoji 部分。
  const emojiOnly = label.replace(/[^\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu, '')
  return (
    <span
      className={'habit-art' + (bounce ? ' habit-bounce' : '')}
      style={{ display: 'inline-flex', width: size, height: size, alignItems: 'center', justifyContent: 'center', flex: '0 0 auto' }}
      aria-hidden="true"
    >
      {svg ?? <span style={{ fontSize: Math.round(size * 0.62), lineHeight: 1 }}>{emojiOnly || '🍽️'}</span>}
    </span>
  )
}

/** 一道题的 visual 行（HABIT_ITEMS.visual，如 ['🥚','🥛','🥦']）。 */
export function HabitVisual({ visual }: { visual: string[] }) {
  return (
    <div className="habit-visual" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center', margin: '8px 0' }}>
      {visual.map((v, i) => (
        <HabitArt key={i} label={v} size={64} bounce />
      ))}
    </div>
  )
}

/** 餐盘：圆形餐盘，3 格随选择填充（plate 玩法）；未选的格子显示虚线空位。
 *  展示顺序为 [蛋白质，主食，蔬菜]：主食格居中，与“放在盘子中间”的文案一致。
 *  slots 仍按做题步骤顺序传入 [主食，蛋白质，蔬菜]，这里只改展示位置，不改题目文本。 */
export function HabitPlate({ slots }: { slots: (string | null)[] }) {
  const labels = ['蛋白质', '主食', '蔬菜']
  const order = [1, 0, 2] // 展示位 -> slots 下标：左=蛋白质(步骤2)，中=主食(步骤1)，右=蔬菜(步骤3)
  return (
    <div className="habit-plate" data-testid="habit-plate" style={{ display: 'flex', justifyContent: 'center', margin: '8px 0' }}>
      <svg width="240" height="170" viewBox="0 0 240 170" aria-hidden="true">
        <ellipse cx="120" cy="85" rx="108" ry="72" fill="#ffffff" stroke="#4dabf7" strokeWidth="4" />
        <ellipse cx="120" cy="85" rx="88" ry="56" fill="#e7f5ff" stroke="#a5d8ff" strokeWidth="2" />
        {slots.map((_, i) => {
          const slot = slots[order[i]] ?? null
          const cx = 62 + i * 58
          return (
            <g key={i}>
              <circle cx={cx} cy="85" r="26" fill={slot ? '#fff8e1' : '#ffffff'} stroke={slot ? '#f59f00' : '#adb5bd'} strokeWidth="2" strokeDasharray={slot ? undefined : '5 4'} />
              {slot ? (
                <text x={cx} y="90" textAnchor="middle" fontSize="13" fill="#495057">
                  {slot.length > 4 ? slot.slice(0, 4) : slot}
                </text>
              ) : (
                <text x={cx} y="90" textAnchor="middle" fontSize="12" fill="#adb5bd">
                  {labels[i]}
                </text>
              )}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/** 习惯岛图片（R2 /images/ 路由）：加载失败时回退到 fallback（原有
 *  SVG/emoji 兜底），绝不留空白、绝不破图。alt 一律用选项文字本身。 */
export function HabitImage({
  file,
  alt,
  className,
  fallback,
  animateClass,
}: {
  file: string
  alt: string
  className?: string
  fallback?: ReactNode
  animateClass?: string
}) {
  const [failed, setFailed] = useState(false)
  // 外层 span 始终保留图片位的尺寸（className 同时落在外层与 img 上）：
  // 加载失败换成兜底时不改变布局，避免下方按钮移位导致点错。
  return (
    <span className={'habit-img-wrap' + (className ? ` ${className}` : '')}>
      {failed ? (
        <>{fallback ?? null}</>
      ) : (
        <img
          src={habitImageUrl(file)}
          alt={alt}
          className={'habit-img' + (animateClass ? ` ${animateClass}` : '') + (className ? ` ${className}` : '')}
          loading="lazy"
          draggable={false}
          onError={() => setFailed(true)}
        />
      )}
    </span>
  )
}

/** 仅 SVG 的图示（无对应 SVG 时渲染空，不输出任何文本）：
 *  专供选项卡图片加载失败时的兜底——绝不能往按钮里多加一个 emoji 字符，
 *  否则按钮 textContent 会变，精确文本查找（如 check-habits.mjs 的
 *  clickHabitOptionText）就找不到该选项。 */
export function HabitArtIcon({ label, size = 72 }: { label: string; size?: number }) {
  const k = artKey(label)
  if (!k) return null
  return (
    <span
      className="habit-art"
      style={{ display: 'inline-flex', width: size, height: size, alignItems: 'center', justifyContent: 'center', flex: '0 0 auto' }}
      aria-hidden="true"
    >
      <ArtSvg k={k} size={size} />
    </span>
  )
}

/** 选项图：按选项文字取映射文件（组合选项为两张并排）；无映射或加载失败
 *  时回退到原有 HabitArt 的 SVG（无 SVG 则留空，不加 emoji 文本，见上）。 */
export function HabitOptionImages({ label, size = 72 }: { label: string; size?: number }) {
  const files = habitOptionImages(label)
  if (files.length === 0) return <HabitArtIcon label={label} size={size} />
  return (
    <span className="habit-option-imgs">
      {files.map((f) => (
        <HabitImage
          key={f}
          file={f}
          alt={label}
          className="habit-option-img"
          fallback={<HabitArtIcon label={label} size={size} />}
        />
      ))}
    </span>
  )
}

/** 题目场景图（4:3）：加载失败回退到现有 HabitVisual（emoji/SVG 行）。 */
export function HabitSceneImage({
  itemId,
  visual,
  alt,
}: {
  itemId: string
  visual: string[]
  alt: string
}) {
  const [failed, setFailed] = useState(false)
  // 失败回退也占满同一个 4:3 盒（habit-scene-fallback 与图片同尺寸），
  // 否则 emoji 行比图片矮约 170px，下方题干与选项会整体上移。
  if (failed)
    return (
      <div className="habit-scene">
        <div className="habit-scene-fallback">
          <HabitVisual visual={visual} />
        </div>
      </div>
    )
  return (
    <div className="habit-scene">
      <img
        src={habitImageUrl(habitSceneImage(itemId))}
        alt={alt}
        className="habit-scene-img"
        loading="lazy"
        draggable={false}
        onError={() => setFailed(true)}
      />
    </div>
  )
}

/** 餐盘（plate 玩法）：优先用 dyn-plate-empty.webp 作底图，已选菜以文字芯片
 *  叠在盘上三格（展示位 [蛋白质，主食，蔬菜]，与 HabitPlate 一致）；
 *  图片加载失败回退到现有 HabitPlate SVG。 */
export function HabitPlateVisual({ slots }: { slots: (string | null)[] }) {
  const [failed, setFailed] = useState(false)
  // 失败回退也占满同一个 3:2 盒（habit-plate-fallback 与图片底图同尺寸），
  // 否则 240×170 的 SVG 比图片底图矮约 40px，下方选项会整体上移。
  // 外层不挂 data-testid（HabitPlate 根节点自带，避免同一 testid 出现两次）。
  if (failed)
    return (
      <div className="habit-plate-img">
        <div className="habit-plate-fallback">
          <HabitPlate slots={slots} />
        </div>
      </div>
    )
  const labels = ['蛋白质', '主食', '蔬菜']
  const order = [1, 0, 2] // 展示位 -> slots 下标：左=蛋白质(步骤2)，中=主食(步骤1)，右=蔬菜(步骤3)
  return (
    <div className="habit-plate-img" data-testid="habit-plate">
      <img
        src={habitImageUrl(HABIT_PLATE_EMPTY_IMAGE)}
        alt="空餐盘"
        className="habit-plate-img-bg"
        loading="lazy"
        draggable={false}
        onError={() => setFailed(true)}
      />
      <div className="habit-plate-slots">
        {order.map((si, i) => (
          <span key={i} className={'habit-plate-slot' + (slots[si] ? ' filled' : '')}>
            {slots[si] ?? labels[i]}
          </span>
        ))}
      </div>
    </div>
  )
}

/** 步骤图轮播（只作展示，不改变任何玩法与答案判定）：按给定顺序自动轮播
 *  本组步骤图，配“第 x 步/共 n 步”；点左右箭头可手动切换。 */
export function HabitStepCarousel({
  steps,
}: {
  steps: { label: string; files: string[] }[]
}) {
  const [idx, setIdx] = useState(0)
  const n = steps.length
  useEffect(() => {
    if (n <= 1) return
    const t = window.setInterval(() => setIdx((v) => (v + 1) % n), 2600)
    return () => window.clearInterval(t)
  }, [n])
  useEffect(() => setIdx(0), [steps[0]?.label])
  if (n === 0) return null
  const cur = steps[idx % n]
  return (
    <div className="habit-carousel" data-testid="habit-step-carousel">
      <button
        type="button"
        className="habit-carousel-arrow"
        aria-label="上一步"
        onClick={() => setIdx((v) => (v - 1 + n) % n)}
      >
        ‹
      </button>
      <div className="habit-carousel-body">
        <span className="habit-option-imgs">
          {cur.files.map((f) => (
            <HabitImage
              key={f}
              file={f}
              alt={cur.label}
              className="habit-carousel-img"
              fallback={<HabitArtIcon label={cur.label} size={72} />}
            />
          ))}
        </span>
        <div className="habit-carousel-step">
          第 {idx + 1} 步/共 {n} 步
        </div>
      </div>
      <button
        type="button"
        className="habit-carousel-arrow"
        aria-label="下一步"
        onClick={() => setIdx((v) => (v + 1) % n)}
      >
        ›
      </button>
    </div>
  )
}

/** 动画样式（<style> 注入，不改 index.css）：食物蹦跳、星星奖励、变强壮、嚼一嚼。 */
export function HabitArtStyles() {
  return (
    <style>{`
      @keyframes habit-bounce { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }
      @keyframes habit-star-pop { 0% { transform: scale(0.4) rotate(-20deg); opacity: 0; } 60% { transform: scale(1.25) rotate(8deg); opacity: 1; } 100% { transform: scale(1) rotate(0deg); opacity: 1; } }
      @keyframes habit-strong { 0%,100% { transform: scale(1); } 50% { transform: scale(1.12); } }
      @keyframes habit-chew { 0%,100% { transform: scale(1); } 50% { transform: scale(1.18) rotate(-4deg); } }
      .habit-bounce { animation: habit-bounce 1.6s ease-in-out infinite; }
      .habit-star-pop { animation: habit-star-pop 0.7s ease-out both; display: inline-block; }
      .habit-strong { animation: habit-strong 1.2s ease-in-out infinite; display: inline-block; }
      .habit-chew { animation: habit-chew 0.45s ease-in-out infinite; display: inline-block; }
      .habit-art svg { display: block; max-width: 100%; height: auto; }
    `}</style>
  )
}
