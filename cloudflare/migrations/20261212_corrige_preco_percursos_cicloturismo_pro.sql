-- Corrige os preços em centavos dos percursos Cicloturismo e Pró.
-- Os dois lotes foram confirmados pelo usuário como R$ 100,00 (10000 centavos).
UPDATE batch_route_prices
SET general_amount_cents = 10000,
    local_amount_cents = 10000,
    double_amount_cents = 10000
WHERE batch_id IN ('LOTE-37CBAE56', 'LOTE-E3F83651')
  AND route_id IN (
    SELECT route_id
    FROM categories
    WHERE event_id = (
      SELECT event_id FROM batches WHERE id = 'LOTE-37CBAE56' LIMIT 1
    )
      AND route_id IS NOT NULL
      AND lower(trim(name)) IN ('cicloturismo', 'pro', 'pró')
  );
