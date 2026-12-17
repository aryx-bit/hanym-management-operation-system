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
