CREATE OR REPLACE FUNCTION forbid_locked_payroll_mutation()
RETURNS trigger AS $$
DECLARE
  v_old_closing_status closing_status;
  v_new_closing_status closing_status;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'PAYROLL_SNAPSHOT_IMMUTABLE';
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT status INTO v_new_closing_status
    FROM closing_periods
    WHERE id = NEW.closing_id
      AND warehouse_id = NEW.warehouse_id
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'PAYROLL_SNAPSHOT_SCOPE_MISMATCH';
    END IF;
    IF v_new_closing_status = 'LOCKED' THEN
      RAISE EXCEPTION 'PAYROLL_SNAPSHOT_IMMUTABLE';
    END IF;

    RETURN NEW;
  END IF;

  SELECT status INTO v_old_closing_status
  FROM closing_periods
  WHERE id = OLD.closing_id
    AND warehouse_id = OLD.warehouse_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYROLL_SNAPSHOT_SCOPE_MISMATCH';
  END IF;

  IF OLD.status IN ('LOCKED', 'DEFISIT') OR v_old_closing_status = 'LOCKED' THEN
    IF (to_jsonb(NEW) - 'pdf_url') IS DISTINCT FROM (to_jsonb(OLD) - 'pdf_url') THEN
      RAISE EXCEPTION 'PAYROLL_SNAPSHOT_IMMUTABLE';
    END IF;
    RETURN NEW;
  END IF;

  SELECT status INTO v_new_closing_status
  FROM closing_periods
  WHERE id = NEW.closing_id
    AND warehouse_id = NEW.warehouse_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYROLL_SNAPSHOT_SCOPE_MISMATCH';
  END IF;

  IF v_new_closing_status = 'LOCKED' THEN
    IF (to_jsonb(NEW) - 'pdf_url') IS DISTINCT FROM (to_jsonb(OLD) - 'pdf_url') THEN
      RAISE EXCEPTION 'PAYROLL_SNAPSHOT_IMMUTABLE';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_lock_payroll ON payroll_closing_snapshots;
CREATE TRIGGER trg_lock_payroll
BEFORE INSERT OR UPDATE OR DELETE ON payroll_closing_snapshots
FOR EACH ROW EXECUTE FUNCTION forbid_locked_payroll_mutation();
