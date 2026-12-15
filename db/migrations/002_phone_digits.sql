BEGIN;

-- Прошлые версии сохраняли номер в международном формате с плюсом.
UPDATE users SET phone = substr(phone, 2) WHERE phone ~ '^[+][0-9]{1,15}$';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conrelid = 'users'::regclass AND conname = 'users_phone_digits_check'
    ) THEN
        ALTER TABLE users ADD CONSTRAINT users_phone_digits_check CHECK (phone ~ '^[0-9]{11}$') NOT VALID;
    END IF;

    -- Сохраняем старые номера другой длины, если они есть в установленной базе.
    IF NOT EXISTS (SELECT 1 FROM users WHERE phone !~ '^[0-9]{11}$') THEN
        ALTER TABLE users VALIDATE CONSTRAINT users_phone_digits_check;
    END IF;
END
$$;

COMMIT;
