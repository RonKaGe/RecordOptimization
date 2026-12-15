BEGIN;

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS email VARCHAR(254),
    ADD COLUMN IF NOT EXISTS middle_name VARCHAR(100);

CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON users (lower(email));

CREATE TABLE IF NOT EXISTS auth_codes (
    email VARCHAR(254) PRIMARY KEY,
    code_hash BYTEA,
    attempts_left SMALLINT NOT NULL CHECK (attempts_left BETWEEN 0 AND 5),
    expires_at TIMESTAMPTZ NOT NULL,
    next_send_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash BYTEA PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
);

COMMIT;
