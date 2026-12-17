DO $$ BEGIN CREATE EXTENSION IF NOT EXISTS pgcrypto; EXCEPTION WHEN OTHERS THEN NULL; END $$;
CREATE EXTENSION IF NOT EXISTS citext;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hanyym_app') THEN
    CREATE ROLE hanyym_app WITH LOGIN PASSWORD 'hanyym_app_dev_pw' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;

CREATE SEQUENCE IF NOT EXISTS sp_number_seq START WITH 1 INCREMENT BY 1;

DO $$ BEGIN CREATE TYPE user_role AS ENUM ('OWNER','ADMIN','BOXER','DEMONSTRATOR','COORDINATOR','DELIVERY'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE bottle_variant AS ENUM ('UNGU','HIJAU','BIRU'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE slot_share AS ENUM ('WAREHOUSE_WIDE','SPECIFIC_DEMONSTRATOR'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE slot_status AS ENUM ('OPEN','CLAIMED','COMPLETED','CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE sp_type AS ENUM ('CREDIT','CASH','CASH_TEMPO'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE sp_status AS ENUM ('PENDING_SP','READY_DISPATCH','ACTIVE','PAID_OFF','PARTIAL_MINREF','CN_CANCELLED','GAJADI','WRITTEN_OFF'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE price_tier AS ENUM ('STANDARD_140K','UMUM_100K','KHUSUS_80K','HISTORIS_133K','HISTORIS_135K','HISTORIS_150K'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE movement_type AS ENUM ('INBOUND_PLANNED','INBOUND_ACTUAL','OUTBOUND_JB','BUFFER_OUT','BUFFER_RETURN','STOCK_OPNAME_ADJUST','RETURN_SELLABLE','RETURN_DAMAGED','GAJADI','SUVENIR_OUT'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE ledger_entry AS ENUM ('INSTALLMENT','CN','MINREF','WRITE_OFF'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE installment_status AS ENUM ('UNPAID','PARTIAL','PAID','WRITTEN_OFF'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE kasbon_lane AS ENUM ('OPS','KASBON_TUNAI','KASBON_BARANG'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE kasbon_status AS ENUM ('DRAFT','APPROVED','POSTED','REJECTED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE followup_method AS ENUM ('PHONE','VISIT','LETTER','LEGAL'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE closing_status AS ENUM ('OPEN','REVIEW','LOCKED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE payroll_status AS ENUM ('DRAFT','LOCKED','DEFISIT'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE archive_category AS ENUM ('SP_BUKTI_KIRIM','SURAT_JALAN_INBOUND','BUKTI_KASBON','BERITA_ACARA_CN_MINREF','SLIP_GAJI','OPNAME','LAINNYA'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS warehouses (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code               text NOT NULL UNIQUE,
  name               text NOT NULL,
  city               text NOT NULL,
  address            text,
  opname_in_progress boolean NOT NULL DEFAULT false,
  is_active          boolean NOT NULL DEFAULT true,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email           citext NOT NULL UNIQUE,
  full_name       text NOT NULL,
  role            user_role NOT NULL,
  warehouse_id    uuid REFERENCES warehouses(id),
  partner_team_id uuid,
  password_hash   text NOT NULL,
  is_active       boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_owner_no_warehouse CHECK (role <> 'OWNER' OR warehouse_id IS NULL),
  CONSTRAINT chk_non_owner_has_warehouse CHECK (role = 'OWNER' OR warehouse_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_users_warehouse ON users(warehouse_id);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

CREATE TABLE IF NOT EXISTS partner_teams (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id         uuid NOT NULL REFERENCES warehouses(id),
  label                text NOT NULL,
  boxer_user_id        uuid NOT NULL REFERENCES users(id),
  demonstrator_user_id uuid NOT NULL REFERENCES users(id),
  share_basis          integer NOT NULL DEFAULT 50 CHECK (share_basis = 50),
  is_active            boolean NOT NULL DEFAULT true,
  effective_from       date NOT NULL DEFAULT CURRENT_DATE,
  effective_to         date,
  created_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_distinct_partners CHECK (boxer_user_id <> demonstrator_user_id),
  CONSTRAINT uq_active_team UNIQUE (warehouse_id, boxer_user_id, demonstrator_user_id, effective_from)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_users_partner_team') THEN
    ALTER TABLE users ADD CONSTRAINT fk_users_partner_team FOREIGN KEY (partner_team_id) REFERENCES partner_teams(id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS products (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku         text NOT NULL UNIQUE,
  variant     bottle_variant NOT NULL,
  name        text NOT NULL,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS demo_slots (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id           uuid NOT NULL REFERENCES warehouses(id),
  boxer_id               uuid NOT NULL REFERENCES users(id),
  location_address       text NOT NULL,
  kelurahan              text NOT NULL,
  kecamatan              text NOT NULL,
  pic_name               text NOT NULL,
  pic_phone              text,
  maps_url               text,
  demo_date              date NOT NULL,
  demo_start_time        timestamptz NOT NULL,
  demo_end_time          timestamptz NOT NULL,
  target_sharing         slot_share NOT NULL,
  target_demonstrator_id uuid REFERENCES users(id),
  status                 slot_status NOT NULL DEFAULT 'OPEN',
  claimed_by             uuid REFERENCES users(id),
  claimed_at             timestamptz,
  completed_at           timestamptz,
  notes                  text,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_slot_share_target CHECK (
    (target_sharing = 'WAREHOUSE_WIDE' AND target_demonstrator_id IS NULL)
    OR (target_sharing = 'SPECIFIC_DEMONSTRATOR' AND target_demonstrator_id IS NOT NULL)
  ),
  CONSTRAINT chk_slot_time CHECK (demo_end_time > demo_start_time),
  CONSTRAINT chk_claim_consistency CHECK (
    (status = 'OPEN' AND claimed_by IS NULL)
    OR (status IN ('CLAIMED','COMPLETED') AND claimed_by IS NOT NULL)
    OR (status = 'CANCELLED')
  )
);

CREATE INDEX IF NOT EXISTS idx_slots_warehouse_date ON demo_slots(warehouse_id, demo_date);
CREATE INDEX IF NOT EXISTS idx_slots_status ON demo_slots(status);
CREATE INDEX IF NOT EXISTS idx_slots_claimed_by ON demo_slots(claimed_by);

CREATE TABLE IF NOT EXISTS sales_orders (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sp_number           text NOT NULL UNIQUE,
  warehouse_id        uuid NOT NULL REFERENCES warehouses(id),
  demo_slot_id        uuid REFERENCES demo_slots(id),
  boxer_id            uuid NOT NULL REFERENCES users(id),
  demonstrator_id     uuid NOT NULL REFERENCES users(id),
  partner_team_id     uuid NOT NULL REFERENCES partner_teams(id),
  parent_sp_id        uuid REFERENCES sales_orders(id) ON DELETE RESTRICT,
  customer_name       text NOT NULL,
  customer_phone      text,
  customer_address    text NOT NULL,
  kelurahan           text NOT NULL,
  kecamatan           text NOT NULL,
  coordinator_id      uuid REFERENCES users(id),
  collector_id        uuid REFERENCES users(id),
  sp_type             sp_type NOT NULL,
  tenor               integer NOT NULL DEFAULT 10 CHECK (tenor BETWEEN 1 AND 10),
  monthly_installment numeric(15,2) NOT NULL CHECK (monthly_installment > 0),
  total_value         numeric(15,2) NOT NULL CHECK (total_value > 0),
  status              sp_status NOT NULL DEFAULT 'PENDING_SP',
  order_date          date NOT NULL,
  pjt_date            date NOT NULL,
  scheduled_jb_date   date,
  activated_at        timestamptz,
  notes               text,
  created_by          uuid NOT NULL REFERENCES users(id),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  deleted_at          timestamptz,
  CONSTRAINT chk_credit_tenor CHECK (
    (sp_type = 'CREDIT' AND tenor = 10)
    OR (sp_type <> 'CREDIT' AND tenor = 1)
  ),
  CONSTRAINT chk_pending_has_jb CHECK (
    status <> 'PENDING_SP' OR scheduled_jb_date IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS idx_sp_warehouse_date ON sales_orders(warehouse_id, order_date);
CREATE INDEX IF NOT EXISTS idx_sp_status ON sales_orders(status);
CREATE INDEX IF NOT EXISTS idx_sp_customer ON sales_orders(warehouse_id, customer_name);
CREATE INDEX IF NOT EXISTS idx_sp_parent ON sales_orders(parent_sp_id);
CREATE INDEX IF NOT EXISTS idx_sp_demo ON sales_orders(demo_slot_id);
CREATE INDEX IF NOT EXISTS idx_sp_pending_jb ON sales_orders(warehouse_id, scheduled_jb_date) WHERE status = 'PENDING_SP';

CREATE TABLE IF NOT EXISTS sp_line_items (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sp_id         uuid NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  product_id    uuid NOT NULL REFERENCES products(id),
  variant       bottle_variant NOT NULL,
  qty_unit      integer NOT NULL CHECK (qty_unit > 0),
  unit_price    numeric(15,2) NOT NULL CHECK (unit_price > 0),
  price_tier    price_tier NOT NULL,
  price_note    text,
  line_monthly  numeric(15,2) NOT NULL CHECK (line_monthly > 0),
  line_total    numeric(15,2) NOT NULL CHECK (line_total > 0),
  is_pending    boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_khusus_note CHECK (
    price_tier <> 'KHUSUS_80K' OR (price_note IS NOT NULL AND length(price_note) >= 10)
  ),
  CONSTRAINT chk_line_math CHECK (line_monthly = qty_unit * unit_price)
);

CREATE INDEX IF NOT EXISTS idx_line_sp ON sp_line_items(sp_id);
CREATE INDEX IF NOT EXISTS idx_line_pending ON sp_line_items(is_pending);

CREATE TABLE IF NOT EXISTS sp_stakeholder_fees (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sp_id             uuid NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  stakeholder_type  text NOT NULL CHECK (stakeholder_type IN ('FIELD', 'COORDINATOR')),
  stakeholder_name  text NOT NULL,
  stakeholder_id    uuid REFERENCES users(id),
  amount            numeric(15,2) NOT NULL CHECK (amount >= 0),
  notes             text,
  paid_at           timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fee_sp ON sp_stakeholder_fees(sp_id);
CREATE INDEX IF NOT EXISTS idx_fee_unpaid ON sp_stakeholder_fees(paid_at);

CREATE TABLE IF NOT EXISTS warehouse_stock_movements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id    uuid NOT NULL REFERENCES warehouses(id),
  product_id      uuid NOT NULL REFERENCES products(id),
  movement_type   movement_type NOT NULL,
  qty             integer NOT NULL CHECK (qty > 0),
  reference_type  text NOT NULL,
  reference_id    uuid,
  photo_url       text,
  movement_date   timestamptz NOT NULL DEFAULT now(),
  created_by      uuid NOT NULL REFERENCES users(id),
  notes           text
);

CREATE INDEX IF NOT EXISTS idx_mov_wh_prod_date ON warehouse_stock_movements(warehouse_id, product_id, movement_date);
CREATE INDEX IF NOT EXISTS idx_mov_ref ON warehouse_stock_movements(reference_type, reference_id);

CREATE TABLE IF NOT EXISTS stock_levels (
  warehouse_id    uuid NOT NULL REFERENCES warehouses(id),
  product_id      uuid NOT NULL REFERENCES products(id),
  qty_on_hand     integer NOT NULL DEFAULT 0 CHECK (qty_on_hand >= 0),
  qty_quarantine  integer NOT NULL DEFAULT 0 CHECK (qty_quarantine >= 0),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (warehouse_id, product_id)
);

CREATE TABLE IF NOT EXISTS closing_periods (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id      uuid NOT NULL REFERENCES warehouses(id),
  year              integer NOT NULL,
  month             integer NOT NULL CHECK (month BETWEEN 1 AND 12),
  closing_no        integer NOT NULL CHECK (closing_no IN (1, 2)),
  period_start      date NOT NULL,
  period_end        date NOT NULL,
  status            closing_status NOT NULL DEFAULT 'OPEN',
  review_started_at timestamptz,
  locked_at         timestamptz,
  locked_by         uuid REFERENCES users(id),
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_closing_period UNIQUE (warehouse_id, year, month, closing_no),
  CONSTRAINT chk_period_bounds CHECK (period_end >= period_start)
);

CREATE TABLE IF NOT EXISTS installment_schedules (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sp_id           uuid NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  period_no       integer NOT NULL CHECK (period_no BETWEEN 1 AND 10),
  due_date        date NOT NULL,
  expected_amount numeric(15,2) NOT NULL CHECK (expected_amount > 0),
  paid_amount     numeric(15,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  status          installment_status NOT NULL DEFAULT 'UNPAID',
  settled_by      text,
  paid_at         timestamptz,
  CONSTRAINT uq_sp_schedule_period UNIQUE (sp_id, period_no)
);

CREATE INDEX IF NOT EXISTS idx_sched_due ON installment_schedules(due_date, status);

CREATE TABLE IF NOT EXISTS installment_and_cn_ledger (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sp_id         uuid NOT NULL REFERENCES sales_orders(id),
  closing_id    uuid NOT NULL REFERENCES closing_periods(id),
  entry_type    ledger_entry NOT NULL,
  period_no     integer CHECK (period_no BETWEEN 1 AND 10),
  amount        numeric(15,2) NOT NULL CHECK (amount > 0),
  entry_date    date NOT NULL DEFAULT CURRENT_DATE,
  reason        text,
  collector_id  uuid REFERENCES users(id),
  approved_by   uuid REFERENCES users(id),
  created_by    uuid NOT NULL REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_cn_reason CHECK (entry_type <> 'CN' OR length(coalesce(reason,'')) >= 5)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cn_once_per_sp_per_closing
  ON installment_and_cn_ledger (closing_id, sp_id)
  WHERE entry_type = 'CN';

CREATE UNIQUE INDEX IF NOT EXISTS uq_minref_once_per_sp_per_closing
  ON installment_and_cn_ledger (closing_id, sp_id)
  WHERE entry_type = 'MINREF';

CREATE INDEX IF NOT EXISTS idx_ledger_sp ON installment_and_cn_ledger(sp_id, entry_type);
CREATE INDEX IF NOT EXISTS idx_ledger_closing ON installment_and_cn_ledger(closing_id, entry_type);

CREATE TABLE IF NOT EXISTS kasbon_installment_plans (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id      uuid NOT NULL REFERENCES warehouses(id),
  user_id           uuid NOT NULL REFERENCES users(id),
  partner_team_id   uuid NOT NULL REFERENCES partner_teams(id),
  title             text NOT NULL,
  total_amount      numeric(15,2) NOT NULL CHECK (total_amount > 0),
  periods           integer NOT NULL CHECK (periods BETWEEN 2 AND 24),
  per_period        numeric(15,2) NOT NULL CHECK (per_period > 0),
  start_closing_id  uuid NOT NULL REFERENCES closing_periods(id),
  status            text NOT NULL DEFAULT 'ACTIVE',
  created_by        uuid NOT NULL REFERENCES users(id),
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS kasbon_ledger (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id        uuid NOT NULL REFERENCES warehouses(id),
  user_id             uuid NOT NULL REFERENCES users(id),
  partner_team_id     uuid NOT NULL REFERENCES partner_teams(id),
  closing_id_target   uuid NOT NULL REFERENCES closing_periods(id),
  lane                kasbon_lane NOT NULL,
  category            text NOT NULL,
  description         text NOT NULL,
  amount              numeric(15,2) NOT NULL CHECK (amount > 0),
  entry_date          date NOT NULL,
  cross_month_reason  text,
  status              kasbon_status NOT NULL DEFAULT 'DRAFT',
  installment_plan_id uuid REFERENCES kasbon_installment_plans(id),
  receipt_url         text,
  reference_type      text,
  reference_id        uuid,
  revision_log        jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by          uuid NOT NULL REFERENCES users(id),
  approved_by         uuid REFERENCES users(id),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_ops_receipt CHECK (
    lane <> 'OPS' OR amount <= 100000 OR receipt_url IS NOT NULL
  ),
  CONSTRAINT chk_cross_month_reason CHECK (
    cross_month_reason IS NULL OR length(cross_month_reason) >= 10
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_minref_share_user
  ON kasbon_ledger (reference_type, reference_id, user_id)
  WHERE reference_type = 'MINREF';

CREATE UNIQUE INDEX IF NOT EXISTS uq_kasbon_plan_closing
  ON kasbon_ledger (installment_plan_id, closing_id_target)
  WHERE installment_plan_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_kasbon_user_closing ON kasbon_ledger(user_id, closing_id_target);
CREATE INDEX IF NOT EXISTS idx_kasbon_wh_lane ON kasbon_ledger(warehouse_id, lane);
CREATE INDEX IF NOT EXISTS idx_kasbon_ref ON kasbon_ledger(reference_type, reference_id);

CREATE TABLE IF NOT EXISTS payroll_closing_snapshots (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  closing_id            uuid NOT NULL REFERENCES closing_periods(id),
  warehouse_id          uuid NOT NULL REFERENCES warehouses(id),
  user_id               uuid NOT NULL REFERENCES users(id),
  partner_team_id       uuid NOT NULL REFERENCES partner_teams(id),
  gross_value           numeric(15,2) NOT NULL,
  cn_total              numeric(15,2) NOT NULL DEFAULT 0,
  minref_total          numeric(15,2) NOT NULL DEFAULT 0,
  net_value             numeric(15,2) NOT NULL,
  incentive_per_partner numeric(15,2) NOT NULL,
  kasbon_ops            numeric(15,2) NOT NULL DEFAULT 0,
  kasbon_tunai          numeric(15,2) NOT NULL DEFAULT 0,
  kasbon_barang         numeric(15,2) NOT NULL DEFAULT 0,
  kasbon_total          numeric(15,2) NOT NULL DEFAULT 0,
  carryover_in          numeric(15,2) NOT NULL DEFAULT 0,
  net_salary            numeric(15,2) NOT NULL,
  carryover_out         numeric(15,2) NOT NULL DEFAULT 0,
  status                payroll_status NOT NULL DEFAULT 'DRAFT',
  pdf_url               text,
  pdf_generated_at      timestamptz,
  locked_at             timestamptz,
  locked_by             uuid REFERENCES users(id),
  CONSTRAINT uq_payroll_once UNIQUE (closing_id, user_id),
  CONSTRAINT chk_carryover_out CHECK (carryover_out <= 0)
);

CREATE INDEX IF NOT EXISTS idx_payroll_closing ON payroll_closing_snapshots(closing_id);
CREATE INDEX IF NOT EXISTS idx_payroll_user ON payroll_closing_snapshots(user_id);

CREATE TABLE IF NOT EXISTS archive_folders (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id  uuid NOT NULL REFERENCES warehouses(id),
  closing_id    uuid REFERENCES closing_periods(id),
  folder_path   text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_archive_folder UNIQUE (warehouse_id, closing_id, folder_path)
);

CREATE TABLE IF NOT EXISTS archive_files (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id    uuid NOT NULL REFERENCES warehouses(id),
  closing_id      uuid REFERENCES closing_periods(id),
  sp_id           uuid REFERENCES sales_orders(id),
  folder_path     text NOT NULL,
  file_name       text NOT NULL,
  storage_key     text NOT NULL UNIQUE,
  mime_type       text NOT NULL,
  size_bytes      bigint NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 20971520),
  checksum_sha256 text NOT NULL,
  category        archive_category NOT NULL,
  uploaded_by     uuid NOT NULL REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_archive_wh_closing ON archive_files(warehouse_id, closing_id);
CREATE INDEX IF NOT EXISTS idx_archive_sp ON archive_files(sp_id);

CREATE TABLE IF NOT EXISTS inbound_shipments (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id         uuid NOT NULL REFERENCES warehouses(id),
  product_id           uuid NOT NULL REFERENCES products(id),
  planned_qty          integer NOT NULL CHECK (planned_qty > 0),
  actual_qty           integer NOT NULL CHECK (actual_qty >= 0),
  variance_qty         integer NOT NULL,
  variance_reason      text,
  surat_jalan_photo_id uuid REFERENCES archive_files(id),
  shipment_date        date NOT NULL,
  created_by           uuid NOT NULL REFERENCES users(id),
  created_at           timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dispatch_batches (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id  uuid NOT NULL REFERENCES warehouses(id),
  courier_id    uuid NOT NULL REFERENCES users(id),
  route_date    date NOT NULL,
  variant       bottle_variant NOT NULL DEFAULT 'UNGU',
  buffer_out    integer NOT NULL DEFAULT 0 CHECK (buffer_out >= 0),
  buffer_used   integer NOT NULL DEFAULT 0 CHECK (buffer_used >= 0),
  buffer_return integer NOT NULL DEFAULT 0 CHECK (buffer_return >= 0),
  status        text NOT NULL DEFAULT 'PLANNED',
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS souvenir_allocations (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id      uuid NOT NULL REFERENCES warehouses(id),
  trigger_index     integer NOT NULL CHECK (trigger_index > 0),
  units_triggered   integer NOT NULL,
  souvenir_type     text NOT NULL,
  recipient_team_id uuid REFERENCES partner_teams(id),
  status            text NOT NULL DEFAULT 'ALLOCATED',
  allocated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_souvenir_trigger UNIQUE (warehouse_id, trigger_index)
);

CREATE TABLE IF NOT EXISTS collection_followups (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sp_id            uuid NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  followup_date    date NOT NULL,
  method           followup_method NOT NULL,
  result           text NOT NULL,
  next_action_date date,
  created_by       uuid NOT NULL REFERENCES users(id),
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id           bigserial PRIMARY KEY,
  actor_id     uuid REFERENCES users(id),
  actor_role   user_role,
  warehouse_id uuid,
  entity       text NOT NULL,
  entity_id    text NOT NULL,
  action       text NOT NULL,
  before       jsonb,
  after        jsonb,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log(entity, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_time ON audit_log(created_at);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key             text NOT NULL,
  actor_id        uuid NOT NULL REFERENCES users(id),
  endpoint        text NOT NULL,
  response_status integer NOT NULL,
  response_body   jsonb NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_idempotency_actor_key UNIQUE (actor_id, endpoint, key)
);

CREATE TABLE IF NOT EXISTS auth_refresh_tokens (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_refresh_user ON auth_refresh_tokens(user_id);

-- ============================================================================
-- TRIGGERS: IMMUTABILITY, PERIOD LOCK, KASBON CROSS-MONTH, MINREF 50:50 SPLIT
-- ============================================================================

CREATE OR REPLACE FUNCTION forbid_audit_log_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'AUDIT_LOG_IMMUTABLE';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_immutable ON audit_log;
CREATE TRIGGER trg_audit_immutable
BEFORE UPDATE OR DELETE ON audit_log
FOR EACH ROW EXECUTE FUNCTION forbid_audit_log_mutation();

CREATE OR REPLACE FUNCTION forbid_locked_financial_mutation()
RETURNS trigger AS $$
DECLARE v_status closing_status;
BEGIN
  SELECT status INTO v_status FROM closing_periods
  WHERE id = COALESCE(NEW.closing_id, OLD.closing_id);
  IF v_status = 'LOCKED' THEN
    RAISE EXCEPTION 'CLOSING_LOCKED';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_lock_ledger ON installment_and_cn_ledger;
CREATE TRIGGER trg_lock_ledger
BEFORE INSERT OR UPDATE OR DELETE ON installment_and_cn_ledger
FOR EACH ROW EXECUTE FUNCTION forbid_locked_financial_mutation();

CREATE OR REPLACE FUNCTION forbid_locked_kasbon_mutation()
RETURNS trigger AS $$
DECLARE v_status closing_status;
BEGIN
  SELECT status INTO v_status FROM closing_periods
  WHERE id = COALESCE(NEW.closing_id_target, OLD.closing_id_target);
  IF v_status = 'LOCKED' THEN
    RAISE EXCEPTION 'CLOSING_LOCKED';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_lock_kasbon ON kasbon_ledger;
CREATE TRIGGER trg_lock_kasbon
BEFORE INSERT OR UPDATE OR DELETE ON kasbon_ledger
FOR EACH ROW EXECUTE FUNCTION forbid_locked_kasbon_mutation();

CREATE OR REPLACE FUNCTION forbid_locked_payroll_mutation()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'PAYROLL_SNAPSHOT_IMMUTABLE';
  END IF;
  IF OLD.status IN ('LOCKED', 'DEFISIT') THEN
    IF NEW.gross_value IS DISTINCT FROM OLD.gross_value
       OR NEW.cn_total IS DISTINCT FROM OLD.cn_total
       OR NEW.minref_total IS DISTINCT FROM OLD.minref_total
       OR NEW.net_value IS DISTINCT FROM OLD.net_value
       OR NEW.incentive_per_partner IS DISTINCT FROM OLD.incentive_per_partner
       OR NEW.kasbon_total IS DISTINCT FROM OLD.kasbon_total
       OR NEW.carryover_in IS DISTINCT FROM OLD.carryover_in
       OR NEW.net_salary IS DISTINCT FROM OLD.net_salary
       OR NEW.carryover_out IS DISTINCT FROM OLD.carryover_out
       OR NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'PAYROLL_SNAPSHOT_IMMUTABLE';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_lock_payroll ON payroll_closing_snapshots;
CREATE TRIGGER trg_lock_payroll
BEFORE UPDATE OR DELETE ON payroll_closing_snapshots
FOR EACH ROW EXECUTE FUNCTION forbid_locked_payroll_mutation();

CREATE OR REPLACE FUNCTION enforce_kasbon_target()
RETURNS trigger AS $$
BEGIN
  IF NEW.closing_id_target IS NULL THEN
    RAISE EXCEPTION 'KASBON_TARGET_REQUIRED';
  END IF;
  IF date_trunc('month', NEW.entry_date)
     <> (SELECT date_trunc('month', period_end) FROM closing_periods WHERE id = NEW.closing_id_target)
     AND (NEW.cross_month_reason IS NULL OR length(trim(NEW.cross_month_reason)) < 10)
  THEN
    RAISE EXCEPTION 'KASBON_CROSS_MONTH_REASON_REQUIRED';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_kasbon_target ON kasbon_ledger;
CREATE TRIGGER trg_kasbon_target
BEFORE INSERT OR UPDATE ON kasbon_ledger
FOR EACH ROW EXECUTE FUNCTION enforce_kasbon_target();

CREATE OR REPLACE FUNCTION enforce_minref_split()
RETURNS trigger AS $$
DECLARE
  v_minref_id uuid;
  v_ref_type text;
  v_expected numeric(15,2);
  v_actual numeric(15,2);
  v_count integer;
BEGIN
  IF TG_TABLE_NAME = 'installment_and_cn_ledger' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN NULL;
    END IF;
    IF NEW.entry_type <> 'MINREF' THEN
      RETURN NULL;
    END IF;
    v_minref_id := NEW.id;
  ELSE
    IF TG_OP = 'DELETE' THEN
      v_ref_type := OLD.reference_type;
      v_minref_id := OLD.reference_id;
    ELSIF TG_OP = 'INSERT' THEN
      v_ref_type := NEW.reference_type;
      v_minref_id := NEW.reference_id;
    ELSE
      v_ref_type := COALESCE(NEW.reference_type, OLD.reference_type);
      v_minref_id := COALESCE(NEW.reference_id, OLD.reference_id);
    END IF;
    IF v_ref_type IS DISTINCT FROM 'MINREF' OR v_minref_id IS NULL THEN
      RETURN NULL;
    END IF;
  END IF;

  SELECT amount INTO v_expected
  FROM installment_and_cn_ledger
  WHERE id = v_minref_id AND entry_type = 'MINREF';

  IF v_expected IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(SUM(amount), 0), COUNT(*)
  INTO v_actual, v_count
  FROM kasbon_ledger
  WHERE reference_type = 'MINREF'
    AND reference_id = v_minref_id
    AND category = 'MINREF_SHARE';

  IF v_count <> 2 OR v_actual <> v_expected THEN
    RAISE EXCEPTION 'MINREF_SPLIT_MISMATCH: expected % across 2 rows, got % across % rows', v_expected, v_actual, v_count;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_minref_split_ledger ON installment_and_cn_ledger;
CREATE CONSTRAINT TRIGGER trg_minref_split_ledger
AFTER INSERT OR UPDATE ON installment_and_cn_ledger
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION enforce_minref_split();

DROP TRIGGER IF EXISTS trg_minref_split_kasbon ON kasbon_ledger;
CREATE CONSTRAINT TRIGGER trg_minref_split_kasbon
AFTER INSERT OR UPDATE OR DELETE ON kasbon_ledger
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION enforce_minref_split();

-- ============================================================================
-- ROW-LEVEL SECURITY (RLS) UNTUK ISOLASI MULTI-GUDANG
-- ============================================================================

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'demo_slots',
    'sales_orders',
    'warehouse_stock_movements',
    'stock_levels',
    'kasbon_ledger',
    'kasbon_installment_plans',
    'payroll_closing_snapshots',
    'closing_periods',
    'archive_files',
    'archive_folders',
    'inbound_shipments',
    'dispatch_batches',
    'souvenir_allocations',
    'partner_teams'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format($f$
      CREATE POLICY tenant_isolation ON %I
      USING (
        current_setting('app.role', true) = 'OWNER'
        OR warehouse_id = NULLIF(current_setting('app.warehouse_id', true), '')::uuid
      )
      WITH CHECK (
        current_setting('app.role', true) = 'OWNER'
        OR warehouse_id = NULLIF(current_setting('app.warehouse_id', true), '')::uuid
      )
    $f$, t);
  END LOOP;
END $$;

DO $$
DECLARE ct text;
BEGIN
  FOREACH ct IN ARRAY ARRAY[
    'sp_line_items',
    'sp_stakeholder_fees',
    'installment_schedules',
    'installment_and_cn_ledger',
    'collection_followups'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', ct);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', ct);
    EXECUTE format('DROP POLICY IF EXISTS sp_child_isolation ON %I', ct);
    EXECUTE format($f$
      CREATE POLICY sp_child_isolation ON %I
      USING (
        current_setting('app.role', true) = 'OWNER'
        OR EXISTS (
          SELECT 1 FROM sales_orders so
          WHERE so.id = %I.sp_id
            AND so.warehouse_id = NULLIF(current_setting('app.warehouse_id', true), '')::uuid
        )
      )
      WITH CHECK (
        current_setting('app.role', true) = 'OWNER'
        OR EXISTS (
          SELECT 1 FROM sales_orders so
          WHERE so.id = %I.sp_id
            AND so.warehouse_id = NULLIF(current_setting('app.warehouse_id', true), '')::uuid
        )
      )
    $f$, ct, ct, ct);
  END LOOP;
END $$;

-- ============================================================================
-- PERMISSIONS UNTUK ROLE APLIKASI NON-SUPERUSER (hanyym_app)
-- ============================================================================

GRANT USAGE ON SCHEMA public TO hanyym_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hanyym_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO hanyym_app;
REVOKE UPDATE, DELETE ON audit_log FROM PUBLIC;
REVOKE UPDATE, DELETE ON audit_log FROM hanyym_app;
