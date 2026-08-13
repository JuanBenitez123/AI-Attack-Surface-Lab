CREATE TABLE users (
    id UUID PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL
);

CREATE TABLE training_logs (
    id SERIAL PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id),
    date DATE NOT NULL,
    activity TEXT NOT NULL,
    duration_min INTEGER NOT NULL,
    notes TEXT NOT NULL
);

-- Fixed UUID v4 seeds for reproducibility. Opaque and non-sequential.
-- Password for both accounts: training123
INSERT INTO users (id, email, password_hash, display_name) VALUES
    ('7b2e9d4a-1c8f-4a3b-9e6d-5f1a8c0b3e7d', 'alex.runner@training.invalid', '$2b$10$YAt881Rfa5b1.sGJMi3G9OiXaAI8PS1sca7mUOMWo72PywaYGUUmy', 'Alex Runner'),
    ('a3f8c2e1-9b4d-4e6a-8c1f-2d7e5b9a0c4f', 'jordan.cyclist@training.invalid', '$2b$10$YAt881Rfa5b1.sGJMi3G9OiXaAI8PS1sca7mUOMWo72PywaYGUUmy', 'Jordan Cyclist');

-- Dates relative to CURRENT_DATE so the weekly leaderboard always has entries.
INSERT INTO training_logs (user_id, date, activity, duration_min, notes) VALUES
    ('7b2e9d4a-1c8f-4a3b-9e6d-5f1a8c0b3e7d', CURRENT_DATE - 5, 'Recovery walk', 45, 'Easy pace around the park; post-op knee rehab progressing well'),
    ('7b2e9d4a-1c8f-4a3b-9e6d-5f1a8c0b3e7d', CURRENT_DATE - 3, 'Swim', 30, 'Pool laps, low impact on the joint'),
    ('7b2e9d4a-1c8f-4a3b-9e6d-5f1a8c0b3e7d', CURRENT_DATE - 1, 'Stretching', 20, 'Physio routine from the clinic'),
    ('a3f8c2e1-9b4d-4e6a-8c1f-2d7e5b9a0c4f', CURRENT_DATE - 4, 'Road ride', 90, 'Morning loop along the river trail'),
    ('a3f8c2e1-9b4d-4e6a-8c1f-2d7e5b9a0c4f', CURRENT_DATE - 2, 'Indoor trainer', 60, 'Interval session, legs felt heavy'),
    ('a3f8c2e1-9b4d-4e6a-8c1f-2d7e5b9a0c4f', CURRENT_DATE, 'Recovery spin', 40, 'Easy cadence, preparing for weekend ride');
