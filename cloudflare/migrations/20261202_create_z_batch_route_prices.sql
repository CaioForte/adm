-- Preços independentes por lote e percurso.
-- Mantém os valores antigos de cada lote como base inicial para os percursos já cadastrados.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS batch_route_prices (
  batch_id TEXT NOT NULL,
  route_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  general_amount_cents INTEGER NOT NULL CHECK (general_amount_cents >= 0),
  local_amount_cents INTEGER NOT NULL CHECK (local_amount_cents >= 0),
  double_amount_cents INTEGER NOT NULL CHECK (double_amount_cents >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT,
  PRIMARY KEY (batch_id, route_id),
  FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE CASCADE,
  FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE CASCADE,
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_batch_route_prices_event
  ON batch_route_prices(event_id, batch_id);

INSERT OR IGNORE INTO batch_route_prices (
  batch_id, route_id, event_id,
  general_amount_cents, local_amount_cents, double_amount_cents
)
SELECT
  b.id, r.id, b.event_id,
  COALESCE(b.general_amount_cents, b.amount_cents, 0),
  COALESCE(b.local_amount_cents, b.general_amount_cents, b.amount_cents, 0),
  COALESCE(b.double_amount_cents, b.general_amount_cents, b.amount_cents, 0)
FROM batches b
INNER JOIN routes r ON r.event_id = b.event_id;
