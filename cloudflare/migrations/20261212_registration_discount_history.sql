-- Histórico de descontos concedidos pelo administrativo.
-- Execute esta migration no D1 antes de publicar o Worker.
CREATE TABLE IF NOT EXISTS registration_discount_history (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  registration_id TEXT NOT NULL,
  pair_id TEXT,
  admin_id TEXT NOT NULL,
  admin_name TEXT NOT NULL,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('VALOR', 'PERCENTUAL')),
  input_value REAL NOT NULL,
  reason TEXT NOT NULL,
  amount_before_cents INTEGER NOT NULL,
  discount_cents INTEGER NOT NULL,
  amount_after_cents INTEGER NOT NULL,
  previous_order_nsu TEXT,
  new_order_nsus TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_registration_discount_history_registration
  ON registration_discount_history(event_id, registration_id, created_at);

CREATE INDEX IF NOT EXISTS idx_registration_discount_history_pair
  ON registration_discount_history(event_id, pair_id, created_at);
