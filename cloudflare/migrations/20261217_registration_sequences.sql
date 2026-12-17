-- Sequência global de números de inscrição.
-- Mantém compatibilidade com registros individuais e duplas (N, N-1, N-2).
CREATE TABLE IF NOT EXISTS registration_sequences (
  id TEXT PRIMARY KEY,
  last_number INTEGER NOT NULL
);

-- Inicializa a sequência a partir do maior número-base já utilizado.
-- INSERT OR IGNORE torna a migration segura caso a tabela/linha já exista.
INSERT OR IGNORE INTO registration_sequences (id, last_number)
SELECT
  'global',
  COALESCE(
    MAX(
      CAST(
        CASE
          WHEN instr(registration_number, '-') > 0
          THEN substr(
            registration_number,
            1,
            instr(registration_number, '-') - 1
          )
          ELSE registration_number
        END AS INTEGER
      )
    ),
    0
  )
FROM registrations;
