CREATE TRIGGER IF NOT EXISTS veltrix_units_guard_update
BEFORE UPDATE OF balance,balance_units ON users
FOR EACH ROW
WHEN
 NEW.balance_units IS NULL
 OR typeof(NEW.balance_units)!='integer'
 OR NEW.balance_units<0
 OR NEW.balance_units>9007199254740991
 OR NEW.balance IS NULL
 OR NEW.balance!=NEW.balance_units/1000000.0
BEGIN
 SELECT RAISE(ABORT,'VELTRIX_BALANCE_MISMATCH');
END;

CREATE TRIGGER IF NOT EXISTS veltrix_units_guard_insert
BEFORE INSERT ON users
FOR EACH ROW
WHEN
 NEW.balance_units IS NULL
 OR typeof(NEW.balance_units)!='integer'
 OR NEW.balance_units<0
 OR NEW.balance_units>9007199254740991
 OR NEW.balance IS NULL
 OR NEW.balance!=NEW.balance_units/1000000.0
BEGIN
 SELECT RAISE(ABORT,'VELTRIX_BALANCE_MISMATCH');
END;
