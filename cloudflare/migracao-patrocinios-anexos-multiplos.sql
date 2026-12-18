-- Execute uma única vez no D1 de cada ambiente.
-- Numera recebimentos por evento e permite vários anexos por lançamento.
PRAGMA foreign_keys = ON;

ALTER TABLE sponsorship_receipts ADD COLUMN receipt_number INTEGER;

WITH ordenados AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY event_id ORDER BY created_at, id) AS numero
  FROM sponsorship_receipts
)
UPDATE sponsorship_receipts
SET receipt_number = (SELECT numero FROM ordenados WHERE ordenados.id = sponsorship_receipts.id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sponsorship_receipts_event_number
  ON sponsorship_receipts(event_id, receipt_number);

CREATE TABLE IF NOT EXISTS sponsorship_receipt_counters (
  event_id TEXT PRIMARY KEY,
  last_number INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT
);

INSERT INTO sponsorship_receipt_counters (event_id,last_number)
SELECT event_id, COALESCE(MAX(receipt_number),0)
FROM sponsorship_receipts
GROUP BY event_id
ON CONFLICT(event_id) DO UPDATE SET last_number=MAX(last_number,excluded.last_number);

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
  FOREIGN KEY (receipt_id) REFERENCES sponsorship_receipts(id) ON DELETE RESTRICT,
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_sponsorship_receipt_attachments_receipt
  ON sponsorship_receipt_attachments(receipt_id, created_at);

CREATE INDEX IF NOT EXISTS idx_sponsorship_receipt_attachments_event
  ON sponsorship_receipt_attachments(event_id, receipt_id);
