-- Registra a ciência individual da Política de Privacidade por atleta.
-- O Atleta 2 de uma dupla registra seu aceite somente ao concluir o próprio cadastro.
CREATE TABLE IF NOT EXISTS registration_privacy_acknowledgements (
  id TEXT PRIMARY KEY,
  registration_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  accepted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  source TEXT NOT NULL,
  UNIQUE(registration_id, policy_version),
  FOREIGN KEY (registration_id) REFERENCES registrations(id),
  FOREIGN KEY (event_id) REFERENCES events(id)
);

CREATE INDEX IF NOT EXISTS idx_privacy_ack_event
ON registration_privacy_acknowledgements(event_id);
