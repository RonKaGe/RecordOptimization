BEGIN;

ALTER TABLE locations ADD COLUMN IF NOT EXISTS rating NUMERIC(2, 1);
ALTER TABLE locations ADD COLUMN IF NOT EXISTS review_count INTEGER;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS hold_token_hash BYTEA;
CREATE UNIQUE INDEX IF NOT EXISTS bookings_hold_token_key ON bookings (hold_token_hash);

COMMIT;
