-- Módulo de percursos por evento.
-- Executar uma única vez no banco D1 do ambiente correspondente.
-- Não altera lotes, inscrições, valores ou cobrança.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS routes (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  name TEXT NOT NULL,
  distance_km REAL,
  elevation_m INTEGER,
  description TEXT,
  map_url TEXT,
  image_url TEXT,
  gpx_object_key TEXT,
  gpx_file_name TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT,
  FOREIGN KEY (event_id) REFERENCES events(id)
);

CREATE INDEX IF NOT EXISTS idx_routes_event_active_order
  ON routes(event_id, active, sort_order, name);

-- Cada categoria pode apontar para no máximo um percurso.
-- Um percurso pode ser compartilhado por várias categorias.
ALTER TABLE categories ADD COLUMN route_id TEXT
  REFERENCES routes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_categories_route
  ON categories(route_id);
