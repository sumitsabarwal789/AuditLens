-- sites -> audits -> checks -> issues
-- users -> sessions, and users -> audits

-- People with an account. The web page needs one, the AI apps and the command line do not.
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE, -- in lower case
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Browsers that are logged in.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL
);

-- Pages that have been audited.
CREATE TABLE IF NOT EXISTS sites (
  id INTEGER PRIMARY KEY,
  url TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- One row per check-up of a page. The worker picks up rows marked 'queued'.
CREATE TABLE IF NOT EXISTS audits (
  id TEXT PRIMARY KEY,
  site_id INTEGER NOT NULL REFERENCES sites(id),
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at TEXT,
  -- Empty when it was started without an account. client.ts adds this to older databases.
  owner_id INTEGER REFERENCES users(id)
);

-- The result of each type of test in an audit.
CREATE TABLE IF NOT EXISTS checks (
  id INTEGER PRIMARY KEY,
  audit_id TEXT NOT NULL REFERENCES audits(id),
  type TEXT NOT NULL
    CHECK (type IN ('performance', 'accessibility', 'seo', 'links')),
  status TEXT NOT NULL CHECK (status IN ('completed', 'failed')),
  score INTEGER CHECK (score BETWEEN 0 AND 100),
  error TEXT,
  UNIQUE (audit_id, type)
);

-- Each problem a check found.
CREATE TABLE IF NOT EXISTS issues (
  id INTEGER PRIMARY KEY,
  check_id INTEGER NOT NULL REFERENCES checks(id),
  title TEXT NOT NULL,
  severity TEXT NOT NULL
    CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  element TEXT,
  how_to_fix TEXT,
  priority INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audits_site ON audits(site_id);
CREATE INDEX IF NOT EXISTS idx_audits_status ON audits(status, created_at);
CREATE INDEX IF NOT EXISTS idx_issues_check ON issues(check_id);
