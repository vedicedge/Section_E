/**
 * Ordered, append-only migrations. Never edit an entry that has shipped — add a new one.
 */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE students (
    roll_no         TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    source          TEXT NOT NULL DEFAULT 'manual',
    pin_hash        TEXT,
    claimed_at      TIMESTAMPTZ,
    session_version INTEGER NOT NULL DEFAULT 1,
    last_seen_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE seating_plans (
    id          TEXT PRIMARY KEY,
    code        TEXT NOT NULL,
    title       TEXT NOT NULL,
    kind        TEXT NOT NULL DEFAULT 'class' CHECK (kind IN ('class', 'exam')),
    room        TEXT,
    aliases     JSONB NOT NULL DEFAULT '[]',
    valid_from  DATE,
    valid_to    DATE,
    layout      JSONB NOT NULL,
    notes       TEXT,
    source_name TEXT,
    batch_id    TEXT,
    position    INTEGER NOT NULL DEFAULT 0,
    active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE seat_assignments (
    plan_id     TEXT NOT NULL REFERENCES seating_plans(id) ON DELETE CASCADE,
    roll_no     TEXT NOT NULL,
    row_label   TEXT NOT NULL,
    row_number  INTEGER,
    row_index   INTEGER NOT NULL,
    seat_number INTEGER NOT NULL,
    position    INTEGER NOT NULL,
    note        TEXT,
    PRIMARY KEY (plan_id, roll_no)
  );
  CREATE INDEX seat_assignments_roll_idx ON seat_assignments (roll_no);

  CREATE TABLE quizzes (
    id                TEXT PRIMARY KEY,
    title             TEXT NOT NULL,
    subject           TEXT,
    description       TEXT NOT NULL DEFAULT '',
    instructions      TEXT NOT NULL DEFAULT '',
    duration_minutes  INTEGER,
    opens_at          TIMESTAMPTZ,
    closes_at         TIMESTAMPTZ,
    status            TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
    max_attempts      INTEGER NOT NULL DEFAULT 1,
    shuffle_questions BOOLEAN NOT NULL DEFAULT FALSE,
    shuffle_options   BOOLEAN NOT NULL DEFAULT FALSE,
    show_answers      TEXT NOT NULL DEFAULT 'after_submit' CHECK (show_answers IN ('after_submit', 'after_close', 'never')),
    negative_marking  DOUBLE PRECISION NOT NULL DEFAULT 0,
    published_at      TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE quiz_questions (
    id          TEXT PRIMARY KEY,
    quiz_id     TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    position    INTEGER NOT NULL,
    prompt      TEXT NOT NULL,
    options     JSONB NOT NULL,
    correct     JSONB NOT NULL,
    multiple    BOOLEAN NOT NULL DEFAULT FALSE,
    points      DOUBLE PRECISION NOT NULL DEFAULT 1,
    explanation TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX quiz_questions_quiz_idx ON quiz_questions (quiz_id, position);

  CREATE TABLE quiz_attempts (
    id             TEXT PRIMARY KEY,
    quiz_id        TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    roll_no        TEXT NOT NULL,
    started_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    deadline_at    TIMESTAMPTZ,
    submitted_at   TIMESTAMPTZ,
    auto_submitted BOOLEAN NOT NULL DEFAULT FALSE,
    question_order JSONB NOT NULL,
    answers        JSONB NOT NULL DEFAULT '{}',
    flagged        JSONB NOT NULL DEFAULT '[]',
    score          DOUBLE PRECISION,
    max_score      DOUBLE PRECISION,
    result         JSONB
  );
  CREATE INDEX quiz_attempts_lookup_idx ON quiz_attempts (quiz_id, roll_no);

  CREATE TABLE app_settings (
    key        TEXT PRIMARY KEY,
    value      JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE rate_limits (
    key      TEXT PRIMARY KEY,
    count    INTEGER NOT NULL,
    reset_at TIMESTAMPTZ NOT NULL
  );
  `,

  // 2 — homework, per-student completion, web-push subscriptions, notification de-duplication.
  `
  CREATE TABLE homework (
    id            TEXT PRIMARY KEY,
    subject_code  TEXT NOT NULL,
    subject_title TEXT NOT NULL,
    title         TEXT NOT NULL,
    details       TEXT NOT NULL DEFAULT '',
    given_on      DATE NOT NULL,
    due_mode      TEXT NOT NULL CHECK (due_mode IN ('next_class', 'date')),
    due_date      DATE,
    due_time      TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX homework_given_idx ON homework (given_on);
  CREATE INDEX homework_due_idx ON homework (due_date);

  CREATE TABLE homework_done (
    homework_id TEXT NOT NULL REFERENCES homework(id) ON DELETE CASCADE,
    roll_no     TEXT NOT NULL,
    done_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (homework_id, roll_no)
  );

  CREATE TABLE push_subscriptions (
    endpoint     TEXT PRIMARY KEY,
    roll_no      TEXT NOT NULL,
    p256dh       TEXT NOT NULL,
    auth         TEXT NOT NULL,
    user_agent   TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_sent_at TIMESTAMPTZ,
    failures     INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX push_subscriptions_roll_idx ON push_subscriptions (roll_no);

  CREATE TABLE notification_log (
    key        TEXT PRIMARY KEY,
    sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    recipients INTEGER NOT NULL DEFAULT 0,
    detail     TEXT
  );
  `,

  // 3 — attendance: each student's own leave count per subject (private; no FK, like homework_done).
  `
  CREATE TABLE attendance (
    roll_no        TEXT NOT NULL,
    subject_id     TEXT NOT NULL,
    total_override INTEGER CHECK (total_override BETWEEN 1 AND 200),
    held           INTEGER CHECK (held BETWEEN 0 AND 200),
    held_on        DATE,
    missed         INTEGER NOT NULL DEFAULT 0 CHECK (missed BETWEEN 0 AND 200),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (roll_no, subject_id)
  );
  `,

  // 4 — a private calendar link per student (only its hash is kept; the version bump retires a link).
  `
  ALTER TABLE students ADD COLUMN calendar_version INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE students ADD COLUMN calendar_token_hash TEXT;
  CREATE UNIQUE INDEX students_calendar_token_idx ON students (calendar_token_hash);
  `,

  // 5 — deadlines spotted in faculty emails, waiting for the admin to add or dismiss them.
  //     Only the deadline sentences are kept, never the whole email. message_id stops repeats.
  `
  CREATE TABLE homework_suggestions (
    id            TEXT PRIMARY KEY,
    message_id    TEXT NOT NULL UNIQUE,
    thread_url    TEXT,
    sender_name   TEXT NOT NULL DEFAULT '',
    sender_email  TEXT NOT NULL,
    email_subject TEXT NOT NULL DEFAULT '',
    received_at   TIMESTAMPTZ NOT NULL,
    excerpt       TEXT NOT NULL,
    title         TEXT NOT NULL,
    due_mode      TEXT CHECK (due_mode IN ('next_class', 'date')),
    due_date      DATE,
    status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'added', 'dismissed')),
    homework_id   TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    decided_at    TIMESTAMPTZ
  );
  CREATE INDEX homework_suggestions_status_idx ON homework_suggestions (status, received_at);
  `,

  // 6 — event posters shown as a pop-up between two dates, and mock tests hosted elsewhere (Claude artifacts).
  `
  CREATE TABLE promotions (
    id         TEXT PRIMARY KEY,
    title      TEXT NOT NULL,
    link       TEXT,
    starts_on  DATE NOT NULL,
    ends_on    DATE NOT NULL,
    mime       TEXT NOT NULL,
    image      BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE mock_links (
    id         TEXT PRIMARY KEY,
    title      TEXT NOT NULL,
    url        TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  `,

  // 7 — study material: links to notes and videos, grouped by subject.
  `
  CREATE TABLE study_materials (
    id         TEXT PRIMARY KEY,
    subject    TEXT,
    title      TEXT NOT NULL,
    url        TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  `,

  // 8 — instant feedback: a quiz can reveal each answer as soon as it is checked. Checked answers are
  // locked in quiz_attempts.revealed ({ questionId: chosenOptionIds }) so they cannot be changed afterwards.
  `
  ALTER TABLE quizzes DROP CONSTRAINT IF EXISTS quizzes_show_answers_check;
  ALTER TABLE quizzes ADD CONSTRAINT quizzes_show_answers_check CHECK (show_answers IN ('after_each', 'after_submit', 'after_close', 'never'));
  ALTER TABLE quiz_attempts ADD COLUMN revealed JSONB NOT NULL DEFAULT '{}';
  `,

  // 9 — self-service PIN reset: a one-time recovery code per student (only its hash is kept).
  `
  ALTER TABLE students ADD COLUMN recovery_hash TEXT;
  `,

  // 10 — subject groups: one list per subject (uploaded by the admin); a student sees only their own group.
  `
  CREATE TABLE group_sets (
    id         TEXT PRIMARY KEY,
    subject    TEXT NOT NULL,
    title      TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE group_members (
    set_id     TEXT NOT NULL REFERENCES group_sets(id) ON DELETE CASCADE,
    roll_no    TEXT NOT NULL,
    group_name TEXT NOT NULL,
    topic      TEXT,
    PRIMARY KEY (set_id, roll_no)
  );
  CREATE INDEX group_members_roll_idx ON group_members (roll_no);
  `,

  // 11 — v2.3: announcements (with an anonymous "seen by" count), dates for the "Coming up" list and
  //      the exam countdown, and the mistakes notebook's "got it" ticks.
  `
  CREATE TABLE announcements (
    id         TEXT PRIMARY KEY,
    title      TEXT NOT NULL,
    body       TEXT NOT NULL DEFAULT '',
    link       TEXT,
    expires_on DATE,
    pushed     INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX announcements_created_idx ON announcements (created_at DESC);
  CREATE TABLE announcement_seen (
    announcement_id TEXT NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
    roll_no         TEXT NOT NULL,
    seen_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (announcement_id, roll_no)
  );

  CREATE TABLE key_dates (
    id         TEXT PRIMARY KEY,
    kind       TEXT NOT NULL CHECK (kind IN ('exam', 'presentation', 'quiz', 'event')),
    subject    TEXT,
    title      TEXT NOT NULL,
    on_date    DATE NOT NULL,
    at_time    TEXT,
    details    TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX key_dates_on_idx ON key_dates (on_date);

  CREATE TABLE mistakes_cleared (
    roll_no     TEXT NOT NULL,
    question_id TEXT NOT NULL,
    cleared_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (roll_no, question_id)
  );
  `,

  // 12 — PPT alerts: student emails, and placement events parsed from placement emails (admin-approved).
  `
  ALTER TABLE students ADD COLUMN email TEXT;

  CREATE TABLE placement_events (
    id                TEXT PRIMARY KEY,
    company           TEXT NOT NULL,
    title             TEXT NOT NULL DEFAULT '',
    on_date           DATE,
    at_time           TEXT,
    end_time          TEXT,
    venue             TEXT,
    notes             TEXT NOT NULL DEFAULT '',
    source_email_id   TEXT UNIQUE,
    thread_url        TEXT,
    replaces_id       TEXT,
    status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'dismissed', 'skipped')),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    approved_at       TIMESTAMPTZ,
    invite_claimed_at TIMESTAMPTZ,
    invite_sent_at    TIMESTAMPTZ,
    calendar_event_id TEXT,
    reminded_eve_at   TIMESTAMPTZ,
    reminded_hour_at  TIMESTAMPTZ
  );
  CREATE INDEX placement_events_status_idx ON placement_events (status, on_date);

  CREATE TABLE placement_attendees (
    event_id TEXT NOT NULL REFERENCES placement_events(id) ON DELETE CASCADE,
    roll_no  TEXT NOT NULL,
    PRIMARY KEY (event_id, roll_no)
  );
  `,

  // 13 — withdrawing an approved PPT: the calendar event it created is cancelled by the admin's script.
  `
  ALTER TABLE placement_events ADD COLUMN withdrawn_at TIMESTAMPTZ;
  ALTER TABLE placement_events ADD COLUMN cancel_claimed_at TIMESTAMPTZ;
  ALTER TABLE placement_events ADD COLUMN cancel_sent_at TIMESTAMPTZ;
  `,

  // 14 — revision mode: written-answer practice questions with a model answer and key points, and each
  //      student's private draft, ticked key points and "nailed it" per question.
  `
  CREATE TABLE revision_questions (
    id           TEXT PRIMARY KEY,
    subject      TEXT NOT NULL,
    title        TEXT NOT NULL,
    prompt       TEXT NOT NULL,
    minutes      INTEGER NOT NULL DEFAULT 15 CHECK (minutes BETWEEN 1 AND 180),
    marks        INTEGER CHECK (marks BETWEEN 1 AND 100),
    model_answer TEXT NOT NULL,
    key_points   JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX revision_questions_subject_idx ON revision_questions (subject, created_at);

  CREATE TABLE revision_progress (
    roll_no     TEXT NOT NULL,
    question_id TEXT NOT NULL REFERENCES revision_questions(id) ON DELETE CASCADE,
    draft       TEXT NOT NULL DEFAULT '',
    covered     JSONB NOT NULL DEFAULT '[]'::jsonb,
    revealed_at TIMESTAMPTZ,
    nailed_at   TIMESTAMPTZ,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (roll_no, question_id)
  );
  `,

  // 15 — Fun corner (removed from the site in January 2027; the tables stay, unused): memes and stickers students post (live only after the admin approves), and
  //      their 😂🔥💀 reactions. Images are small (shrunk in the browser) and kept here like posters.
  `
  CREATE TABLE fun_posts (
    id          TEXT PRIMARY KEY,
    lane        TEXT NOT NULL CHECK (lane IN ('section', 'ooc', 'sticker')),
    roll_no     TEXT NOT NULL,
    caption     TEXT,
    mime        TEXT NOT NULL,
    image       BYTEA,
    width       INTEGER NOT NULL,
    height      INTEGER NOT NULL,
    bytes       INTEGER NOT NULL,
    status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'live', 'declined')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_at TIMESTAMPTZ
  );
  CREATE INDEX fun_posts_lane_idx ON fun_posts (status, lane, created_at DESC);
  CREATE INDEX fun_posts_roll_idx ON fun_posts (roll_no, created_at DESC);

  CREATE TABLE fun_reactions (
    post_id    TEXT NOT NULL REFERENCES fun_posts(id) ON DELETE CASCADE,
    roll_no    TEXT NOT NULL,
    kind       TEXT NOT NULL CHECK (kind IN ('laugh', 'fire', 'skull')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (post_id, roll_no, kind)
  );
  `,
];
