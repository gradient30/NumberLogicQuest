-- 数字探险岛进度表：只存答题记录，不存任何个人信息。
-- device_id 是本机随机串（localStorage 生成），不是账号；无登录。
CREATE TABLE IF NOT EXISTS progress (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL,
  module INTEGER NOT NULL,
  question_id TEXT NOT NULL,
  correct INTEGER NOT NULL DEFAULT 0,
  answered_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_progress_device ON progress(device_id);
CREATE INDEX IF NOT EXISTS idx_progress_question ON progress(device_id, question_id);
