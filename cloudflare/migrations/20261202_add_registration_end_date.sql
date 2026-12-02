-- Prazo de encerramento das inscrições por evento.
-- Executar uma única vez no D1 antes de publicar o Worker atualizado.
-- Mantém todos os eventos e inscrições existentes.
ALTER TABLE events ADD COLUMN registration_end_date TEXT;
