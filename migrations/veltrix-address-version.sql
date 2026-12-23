CREATE TABLE IF NOT EXISTS blockchain_address_state (
 network TEXT PRIMARY KEY,
 revision INTEGER NOT NULL DEFAULT 0
 CHECK(revision>=0)
);

INSERT INTO blockchain_address_state(network,revision)
VALUES('TRC20',0)
ON CONFLICT(network) DO NOTHING;

CREATE TRIGGER IF NOT EXISTS veltrix_address_insert_revision
AFTER INSERT ON receive_addresses
WHEN NEW.network='TRC20'
BEGIN
 UPDATE blockchain_address_state
 SET revision=revision+1
 WHERE network='TRC20';
END;

CREATE TRIGGER IF NOT EXISTS veltrix_address_update_revision
AFTER UPDATE ON receive_addresses
WHEN OLD.network='TRC20' OR NEW.network='TRC20'
BEGIN
 UPDATE blockchain_address_state
 SET revision=revision+1
 WHERE network='TRC20';
END;

CREATE TRIGGER IF NOT EXISTS veltrix_address_delete_revision
AFTER DELETE ON receive_addresses
WHEN OLD.network='TRC20'
BEGIN
 UPDATE blockchain_address_state
 SET revision=revision+1
 WHERE network='TRC20';
END;

CREATE TRIGGER IF NOT EXISTS veltrix_address_immutable
BEFORE UPDATE ON receive_addresses
BEGIN
 SELECT RAISE(ABORT,'HD_ADDRESS_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS veltrix_address_no_delete
BEFORE DELETE ON receive_addresses
BEGIN
 SELECT RAISE(ABORT,'HD_ADDRESS_DELETE_FORBIDDEN');
END;
