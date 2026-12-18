-- Execute uma única vez no D1 de cada ambiente.
-- Permite vários anexos independentes por recebimento de patrocínio.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sponsorship_receipt_attachments (
  attachment_id TEXT PRIMARY KEY,
  receipt_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  drive_file_id TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL DEFAULT 0,
  uploaded_by TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (receipt_id) REFERENCES sponsorship_receipts(id) ON DELETE CASCADE,
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sponsorship_receipt_attachments_receipt
  ON sponsorship_receipt_attachments(receipt_id, created_at);

CREATE INDEX IF NOT EXISTS idx_sponsorship_receipt_attachments_event
  ON sponsorship_receipt_attachments(event_id, receipt_id);
