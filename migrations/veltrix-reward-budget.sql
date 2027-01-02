-- Separate company reward allocation. No customer deposit may replenish this.
-- Paused by default. Only an authorized, reconciled treasury/accounting process
-- may allocate funds after confirming they are external company funds.
CREATE TABLE IF NOT EXISTS company_reward_budget (
 id INTEGER PRIMARY KEY CHECK(id=1),
 available_units INTEGER NOT NULL DEFAULT 0
  CHECK(typeof(available_units)='integer' AND available_units BETWEEN 0 AND 9007199254740991),
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 funding_reference TEXT NOT NULL DEFAULT '',
 CHECK(enabled=0 OR length(trim(funding_reference))>0)
);
INSERT INTO company_reward_budget(id) VALUES(1) ON CONFLICT(id) DO NOTHING;

-- Enforce the same budget in the database, even for a direct ledger insert.
CREATE TRIGGER IF NOT EXISTS veltrix_reward_budget_guard
BEFORE INSERT ON ledger
WHEN json_extract(NEW.data_json,'$.type') IN ('mission_reward','referral_reward')
BEGIN
 SELECT CASE WHEN NOT EXISTS (
   SELECT 1 FROM company_reward_budget
   WHERE id=1 AND enabled=1 AND length(trim(funding_reference))>0
    AND typeof(json_extract(NEW.data_json,'$.amountUnits'))='integer'
    AND json_extract(NEW.data_json,'$.amountUnits')>0
    AND json_extract(NEW.data_json,'$.amountUnits')<=available_units
    AND json_extract(NEW.data_json,'$.amount')=json_extract(NEW.data_json,'$.amountUnits')/1000000.0
 ) THEN RAISE(ABORT,'REWARD_BUDGET_UNAVAILABLE') END;
END;

CREATE TRIGGER IF NOT EXISTS veltrix_reward_budget_consume
AFTER INSERT ON ledger
WHEN json_extract(NEW.data_json,'$.type') IN ('mission_reward','referral_reward')
BEGIN
 UPDATE company_reward_budget
 SET available_units=available_units-json_extract(NEW.data_json,'$.amountUnits')
 WHERE id=1;
END;

-- Historical and newly funded rewards are immutable accounting events.
CREATE TRIGGER IF NOT EXISTS veltrix_reward_ledger_no_update
BEFORE UPDATE ON ledger
WHEN json_extract(OLD.data_json,'$.type') IN ('mission_reward','referral_reward')
 OR json_extract(NEW.data_json,'$.type') IN ('mission_reward','referral_reward')
BEGIN SELECT RAISE(ABORT,'REWARD_LEDGER_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS veltrix_reward_ledger_no_delete
BEFORE DELETE ON ledger
WHEN json_extract(OLD.data_json,'$.type') IN ('mission_reward','referral_reward')
BEGIN SELECT RAISE(ABORT,'REWARD_LEDGER_IMMUTABLE'); END;
