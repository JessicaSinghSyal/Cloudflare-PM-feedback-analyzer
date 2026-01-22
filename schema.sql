-- This creates a table to store customer feedback
CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  content TEXT NOT NULL,
  sentiment TEXT,
  sentiment_score REAL,
  category TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Index for faster queries by date
CREATE INDEX idx_created_at ON feedback(created_at);