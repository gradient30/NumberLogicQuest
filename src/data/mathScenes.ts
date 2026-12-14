// 数学侧地点/活动选项场景图（第 4 批，2026-12-11，John 批准样品后批量生成；
// 2026-12-14 补图：John 选“9 张一起补”——宝石堆/花丛里/蜘蛛岛上 + M02 其余 6 个
// 目的地全库统一补齐，另 M04-Q31 显著性严重不均按授权额外补宝藏/星星石头 2 张，
// 共新画 11 张地点图）
// 45 张新画（地点 25 + 活动 20，R2 images/math-place-*.webp / math-act-*.webp）
// + 3 种活动复用习惯岛图（刷牙/睡觉/穿鞋，评估 §4.2，不重画）。
// 只动显示层：选项文字去掉 emoji 前缀后恰好等于表中键时配图（精确相等，绝不子串匹配，
// 绝不配错图）；题干、讲解、星级、朗读一字不动；场景图不读。
// 键 = 题库实测的归一化选项文字（26 个地点变体 → 25 张图，小木屋/小木屋里共用一张；
// 23 种活动 → 23 张图）。全库重算 92 槽 / 26 题（地点 61 槽 + 活动 31 槽）；
// 部分配图剩 M07-Q30（“一样长”抽象无图）与 M04-Q31（“小河”无图，3/4 配图，
// 接“小河”会连带 M04-Q40 扩围，故不接）；无“只有正确答案有图”的题。
// M10-Q38 复合选项（“乐乐，椰子岛”）整句不在表中，不受影响，方案 C 不动。
// 新地点/活动须显式加表 + 更新重算断言（scripts/check-math-scenes.mjs）。
// URL 走 /images/ 相对路径（同 mathAvatars.ts），经 Worker /images/ 路由取 R2。
export const MATH_SCENE_IMAGES: Record<string, string> = {
  // 地点 25 种（26 个归一化变体）
  '大树下': 'math-place-big-tree.webp',
  '小桥边': 'math-place-bridge.webp',
  '小木屋': 'math-place-cabin.webp',
  '小木屋里': 'math-place-cabin.webp',
  '宝藏洞里': 'math-place-treasure-cave.webp',
  '蜘蛛洞里': 'math-place-spider-cave.webp',
  '鳄鱼潭边': 'math-place-crocodile-pond.webp',
  '椰子岛': 'math-place-coconut-island.webp',
  '宝藏岛': 'math-place-treasure-island.webp',
  '小河边': 'math-place-riverbank.webp',
  '小桥上': 'math-place-on-bridge.webp',
  '大树上': 'math-place-in-tree.webp',
  '帐篷旁': 'math-place-beside-tent.webp',
  '山洞口': 'math-place-cave-entrance.webp',
  '花丛边': 'math-place-flower-bush.webp',
  '宝石堆': 'math-place-gem-pile.webp',
  '花丛里': 'math-place-in-flower-bush.webp',
  '蜘蛛岛上': 'math-place-spider-island.webp',
  '小花旁': 'math-place-beside-small-flower.webp',
  '大山顶': 'math-place-mountain-top.webp',
  '三叶草旁': 'math-place-beside-clover.webp',
  '大石头': 'math-place-big-rock.webp',
  '向日葵旁': 'math-place-beside-sunflower.webp',
  '蘑菇下': 'math-place-under-mushroom.webp',
  '宝藏': 'math-place-treasure.webp',
  '星星石头': 'math-place-star-stone.webp',
  // 活动 23 种（20 张新画 + 3 张复用习惯岛图）
  '穿鞋': 'act-ok-sport-shoes.webp',
  '背包': 'math-act-backpack.webp',
  '戴帽子': 'math-act-wear-hat.webp',
  '洗澡': 'math-act-bath.webp',
  '睡觉': 'act-ok-sleep-early.webp',
  '刷牙': 'act-ok-brush-teeth.webp',
  '整理背包': 'math-act-pack-bag.webp',
  '搭帐篷': 'math-act-pitch-tent.webp',
  '生火': 'math-act-campfire.webp',
  '做饭': 'math-act-cooking.webp',
  '洗碗': 'math-act-wash-dishes.webp',
  '讲故事': 'math-act-storytelling.webp',
  '看星星': 'math-act-stargazing.webp',
  '画画': 'math-act-drawing.webp',
  '游泳': 'math-act-swimming.webp',
  '挖宝藏': 'math-act-dig-treasure.webp',
  '看藏宝图': 'math-act-treasure-map.webp',
  '爬小山': 'math-act-climb-hill.webp',
  '出门': 'math-act-go-out.webp',
  '起床': 'math-act-get-up.webp',
  '吃早饭': 'math-act-breakfast.webp',
  '吃午饭': 'math-act-lunch.webp',
  '玩游戏': 'math-act-play-game.webp',
}

// 归一化：去掉选项文字开头的 emoji 前缀与空白（如“🌳 大树下”“🕳️宝藏洞里”→“大树下”“宝藏洞里”）。
// 只剥开头一段非汉字字符；纯 emoji / 纯数字选项归一化后不在表中，返回 null。
export function sceneUrlFor(text: string): string | null {
  const normalized = text.replace(/^[^一-鿿]+/, '').trim()
  const file = MATH_SCENE_IMAGES[normalized]
  if (!file) return null
  return `/images/${file}`
}
