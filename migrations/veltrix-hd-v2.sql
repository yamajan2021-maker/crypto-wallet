-- D1_STATEMENT
CREATE TABLE IF NOT EXISTS hd_wallet_state_v2 (
 network TEXT PRIMARY KEY CHECK(network='TRC20'),
 wallet_fingerprint TEXT NOT NULL CHECK(length(wallet_fingerprint)=64 AND wallet_fingerprint NOT GLOB '*[^0-9a-f]*'),
 next_index INTEGER NOT NULL CHECK(next_index BETWEEN 1 AND 2147483648)
);
-- D1_STATEMENT
CREATE TABLE IF NOT EXISTS receive_addresses_v2 (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 asset TEXT NOT NULL CHECK(asset='USDT'),
 network TEXT NOT NULL CHECK(network='TRC20'),
 address TEXT NOT NULL UNIQUE,
 derivation_index INTEGER NOT NULL UNIQUE CHECK(derivation_index BETWEEN 1 AND 2147483647),
 wallet_fingerprint TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,asset,network)
);
-- D1_STATEMENT
CREATE TRIGGER IF NOT EXISTS veltrix_v1_receive_frozen
BEFORE INSERT ON receive_addresses
BEGIN SELECT RAISE(ABORT,'HD_V1_RETIRED'); END;
-- D1_STATEMENT
CREATE TRIGGER IF NOT EXISTS veltrix_v2_state_guard
BEFORE UPDATE ON hd_wallet_state_v2
WHEN NEW.network IS NOT OLD.network OR NEW.wallet_fingerprint IS NOT OLD.wallet_fingerprint OR NEW.next_index<OLD.next_index
BEGIN SELECT RAISE(ABORT,'HD_V2_STATE_IMMUTABLE'); END;
-- D1_STATEMENT
CREATE TRIGGER IF NOT EXISTS veltrix_v2_state_no_delete
BEFORE DELETE ON hd_wallet_state_v2
BEGIN SELECT RAISE(ABORT,'HD_V2_STATE_DELETE_FORBIDDEN'); END;
-- D1_STATEMENT
CREATE TRIGGER IF NOT EXISTS veltrix_v2_receive_guard
BEFORE INSERT ON receive_addresses_v2
WHEN EXISTS(SELECT 1 FROM receive_addresses WHERE address=NEW.address)
 OR NOT EXISTS(SELECT 1 FROM hd_wallet_state_v2 WHERE network=NEW.network AND wallet_fingerprint=NEW.wallet_fingerprint AND next_index>NEW.derivation_index)
BEGIN SELECT RAISE(ABORT,'HD_V2_ADDRESS_GUARD'); END;
-- D1_STATEMENT
CREATE TRIGGER IF NOT EXISTS veltrix_v2_receive_revision
AFTER INSERT ON receive_addresses_v2
BEGIN
 UPDATE blockchain_address_state SET revision=revision+1 WHERE network='TRC20';
END;
-- D1_STATEMENT
CREATE TRIGGER IF NOT EXISTS veltrix_v2_receive_immutable
BEFORE UPDATE ON receive_addresses_v2
BEGIN SELECT RAISE(ABORT,'HD_V2_ADDRESS_IMMUTABLE'); END;
-- D1_STATEMENT
CREATE TRIGGER IF NOT EXISTS veltrix_v2_receive_no_delete
BEFORE DELETE ON receive_addresses_v2
BEGIN SELECT RAISE(ABORT,'HD_V2_ADDRESS_DELETE_FORBIDDEN'); END;
