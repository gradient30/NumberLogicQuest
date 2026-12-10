// 数学侧人名选项头像（2026-12-10，John 批准接入；方案 A：头像在选项卡片内、名字上方）
// 15 张头像已在 R2 images/math-avatar-*.webp（清单 visual-batch/math-avatars-images-manifest.json，
// 15 个对象共 925,494 字节，2026-12-10 逐一 curl 验证 15/15 返回 200）。
// 只动显示层：选项文字恰好等于一个人名时配图；题干、讲解、星级、朗读一字不动；头像不读。
// 映射与清单逐字一致；复合选项（如“阿宝，椰子岛”）无精确匹配键，返回 null，保持纯文字。
// URL 走 /images/ 相对路径（同 habitImages.ts），经 Worker /images/ 路由取 R2。
export const MATH_AVATARS: Record<string, string> = {
  '阿宝': 'abao',
  '乐乐': 'lele',
  '小月': 'xiaoyue',
  '豆豆': 'doudou',
  '皮皮': 'pipi',
  '小明': 'xiaoming',
  '小红': 'xiaohong',
  '小刚': 'xiaogang',
  '小亮': 'xiaoliang',
  '小贝': 'xiaobei',
  '小虎': 'xiaohu',
  '小花': 'xiaohua',
  '小豆': 'xiaodou',
  '阿奇': 'aqi',
  '小乐': 'xiaole',
}

export function avatarUrlFor(name: string): string | null {
  const file = MATH_AVATARS[name]
  if (!file) return null
  return `/images/math-avatar-${file}.webp`
}
