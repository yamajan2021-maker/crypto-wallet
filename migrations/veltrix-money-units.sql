ALTER TABLE users ADD COLUMN balance_units INTEGER
CHECK (
 balance_units IS NULL OR (
  typeof(balance_units)='integer'
  AND balance_units>=0
  AND balance_units<=9007199254740991
 )
);
