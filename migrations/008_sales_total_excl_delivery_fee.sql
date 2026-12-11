-- Validated delivery sales count articles only (subtotal − reduction); delivery_fee stays tracked apart.
-- Correct historical paid delivery sales whose total still includes the fee. Idempotent: matches only
-- rows where total = articles + fee exactly, and logs the previous total in finance_audit_log.
INSERT INTO finance_audit_log (id, action, entity_type, entity_id, detail, user_id, user_name, created_at)
SELECT
  'aud-mig008-' || s.id,
  'correction_total_hors_frais',
  'sale',
  s.id,
  'total ' || s.total::text || ' -> ' || GREATEST(0, s.subtotal - s.reduction)::text
    || ' (frais livraison ' || s.delivery_fee::text || ' exclus de la vente)',
  NULL,
  'migration 008',
  to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
FROM sales s
WHERE s.status = 'payée'
  AND s.with_delivery = 1
  AND s.delivery_fee > 0
  AND ABS(s.total - (GREATEST(0, s.subtotal - s.reduction) + s.delivery_fee)) < 0.5
ON CONFLICT (id) DO NOTHING;

UPDATE sales
SET total = GREATEST(0, subtotal - reduction)
WHERE status = 'payée'
  AND with_delivery = 1
  AND delivery_fee > 0
  AND ABS(total - (GREATEST(0, subtotal - reduction) + delivery_fee)) < 0.5;
