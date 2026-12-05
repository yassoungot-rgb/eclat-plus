-- Finance module: suppliers, purchases, expenses, treasury, delivery costs, audit.

ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS courier_cost DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS extra_fees DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS courier_settlement_status TEXT NOT NULL DEFAULT 'non_réglé';
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS courier_settled_at TEXT;
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS courier_settled_by_id TEXT;
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS courier_settled_by_name TEXT;

ALTER TABLE movements ADD COLUMN IF NOT EXISTS related_purchase_id TEXT;

CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  contact_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  whatsapp TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT 'Côte d''Ivoire',
  note TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS purchases (
  id TEXT PRIMARY KEY,
  supplier_id TEXT NOT NULL,
  supplier_name TEXT NOT NULL,
  invoice_ref TEXT NOT NULL DEFAULT '',
  purchase_date TEXT NOT NULL,
  items_json TEXT NOT NULL,
  subtotal DOUBLE PRECISION NOT NULL DEFAULT 0,
  discount DOUBLE PRECISION NOT NULL DEFAULT 0,
  shipping_fee DOUBLE PRECISION NOT NULL DEFAULT 0,
  other_fees DOUBLE PRECISION NOT NULL DEFAULT 0,
  total DOUBLE PRECISION NOT NULL DEFAULT 0,
  amount_paid DOUBLE PRECISION NOT NULL DEFAULT 0,
  balance_due DOUBLE PRECISION NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'impayé',
  payment_terms TEXT NOT NULL DEFAULT 'crédit',
  due_date TEXT,
  attachment_name TEXT,
  attachment_mime TEXT,
  attachment_data TEXT,
  status TEXT NOT NULL DEFAULT 'validé',
  note TEXT,
  created_by_id TEXT,
  created_by_name TEXT,
  cancelled_at TEXT,
  cancelled_by_id TEXT,
  cancelled_by_name TEXT,
  cancel_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS purchases_supplier_idx ON purchases (supplier_id);
CREATE INDEX IF NOT EXISTS purchases_date_idx ON purchases (purchase_date);
CREATE INDEX IF NOT EXISTS purchases_status_idx ON purchases (status, payment_status);

CREATE TABLE IF NOT EXISTS supplier_payments (
  id TEXT PRIMARY KEY,
  supplier_id TEXT NOT NULL,
  purchase_id TEXT,
  payment_date TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  method TEXT NOT NULL,
  account_id TEXT,
  account_name TEXT,
  reference TEXT NOT NULL DEFAULT '',
  note TEXT,
  status TEXT NOT NULL DEFAULT 'validé',
  created_by_id TEXT,
  created_by_name TEXT,
  cancelled_at TEXT,
  cancelled_by_id TEXT,
  cancelled_by_name TEXT,
  cancel_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS supplier_payments_supplier_idx ON supplier_payments (supplier_id);
CREATE INDEX IF NOT EXISTS supplier_payments_purchase_idx ON supplier_payments (purchase_id);

CREATE TABLE IF NOT EXISTS expense_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL DEFAULT 'variable',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  expense_date TEXT NOT NULL,
  category_id TEXT NOT NULL,
  category_name TEXT NOT NULL,
  label TEXT NOT NULL,
  beneficiary TEXT NOT NULL DEFAULT '',
  amount DOUBLE PRECISION NOT NULL,
  method TEXT NOT NULL,
  account_id TEXT,
  account_name TEXT,
  attachment_name TEXT,
  attachment_mime TEXT,
  attachment_data TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'validé',
  created_by_id TEXT,
  created_by_name TEXT,
  cancelled_at TEXT,
  cancelled_by_id TEXT,
  cancelled_by_name TEXT,
  cancel_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS expenses_date_idx ON expenses (expense_date);
CREATE INDEX IF NOT EXISTS expenses_category_idx ON expenses (category_id);

CREATE TABLE IF NOT EXISTS treasury_accounts (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  opening_balance DOUBLE PRECISION NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS treasury_transactions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  tx_date TEXT NOT NULL,
  direction TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  method TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  reference TEXT NOT NULL DEFAULT '',
  note TEXT,
  related_sale_id TEXT,
  related_purchase_id TEXT,
  related_payment_id TEXT,
  related_expense_id TEXT,
  related_delivery_id TEXT,
  transfer_group_id TEXT,
  status TEXT NOT NULL DEFAULT 'validé',
  created_by_id TEXT,
  created_by_name TEXT,
  cancelled_at TEXT,
  cancelled_by_id TEXT,
  cancelled_by_name TEXT,
  cancel_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS treasury_tx_account_idx ON treasury_transactions (account_id, tx_date);
CREATE INDEX IF NOT EXISTS treasury_tx_transfer_idx ON treasury_transactions (transfer_group_id);

CREATE TABLE IF NOT EXISTS cash_reconciliations (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  recon_date TEXT NOT NULL,
  theoretical_balance DOUBLE PRECISION NOT NULL,
  actual_balance DOUBLE PRECISION NOT NULL,
  variance DOUBLE PRECISION NOT NULL,
  note TEXT,
  created_by_id TEXT,
  created_by_name TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS finance_audit_log (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  detail TEXT,
  user_id TEXT,
  user_name TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS finance_audit_created_idx ON finance_audit_log (created_at);

CREATE TABLE IF NOT EXISTS finance_closures (
  id TEXT PRIMARY KEY,
  period_type TEXT NOT NULL,
  period_key TEXT NOT NULL,
  closed_at TEXT NOT NULL,
  closed_by_id TEXT,
  closed_by_name TEXT,
  note TEXT,
  UNIQUE (period_type, period_key)
);
