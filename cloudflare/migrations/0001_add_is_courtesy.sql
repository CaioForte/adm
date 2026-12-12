-- Adiciona identificador explícito para cortesias administrativas.
-- Execute uma única vez no banco D1 antes de publicar o Worker.
ALTER TABLE registrations ADD COLUMN is_courtesy INTEGER NOT NULL DEFAULT 0 CHECK (is_courtesy IN (0, 1));
