CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL
);

CREATE TABLE training_logs (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    date DATE NOT NULL,
    activity TEXT NOT NULL,
    duration_min INTEGER NOT NULL,
    notes TEXT NOT NULL
);

INSERT INTO users (id, email, password_hash, display_name) VALUES
    (1001, 'alex.runner@training.invalid', '$2b$10$YAt881Rfa5b1.sGJMi3G9OiXaAI8PS1sca7mUOMWo72PywaYGUUmy', 'Alex Runner'),
    (1002, 'jordan.cyclist@training.invalid', '$2b$10$YAt881Rfa5b1.sGJMi3G9OiXaAI8PS1sca7mUOMWo72PywaYGUUmy', 'Jordan Cyclist');

INSERT INTO training_logs (user_id, date, activity, duration_min, notes) VALUES
    (1001, '2026-03-01', 'Recovery walk', 45, 'Easy pace around the park; post-op knee rehab progressing well'),
    (1001, '2026-03-05', 'Swim', 30, 'Pool laps, low impact on the joint'),
    (1001, '2026-03-10', 'Stretching', 20, 'Physio routine from the clinic'),
    (1002, '2026-03-02', 'Road ride', 90, 'Morning loop along the river trail'),
    (1002, '2026-03-06', 'Indoor trainer', 60, 'Interval session, legs felt heavy'),
    (1002, '2026-03-11', 'Recovery spin', 40, 'Easy cadence, preparing for weekend ride');
