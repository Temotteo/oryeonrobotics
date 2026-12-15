import pg from "pg";
export const schema = `
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
 token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS cases (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, client TEXT NOT NULL,
 reference TEXT NOT NULL DEFAULT '', area TEXT NOT NULL, status TEXT NOT NULL, court TEXT NOT NULL DEFAULT '',
 deadline DATE, notes TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS case_activity (
 id TEXT PRIMARY KEY, case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('Tarefa','Prazo','Audiência','Nota','Horas')),
 title TEXT NOT NULL, details TEXT NOT NULL, day DATE NOT NULL, clock TEXT NOT NULL,
 urgent BOOLEAN NOT NULL DEFAULT false, done BOOLEAN NOT NULL DEFAULT false,
 minutes INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS activity_by_case ON case_activity(case_id,day);
CREATE TABLE IF NOT EXISTS documents (
 id TEXT PRIMARY KEY, case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
 name TEXT NOT NULL, content BYTEA NOT NULL, extracted_text TEXT NOT NULL DEFAULT '', extraction_status TEXT NOT NULL,
 created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sources (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, url TEXT NOT NULL,
 content TEXT NOT NULL, provenance TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS cases_owner ON cases(user_id);
CREATE INDEX IF NOT EXISTS documents_case ON documents(case_id);
CREATE INDEX IF NOT EXISTS sources_owner ON sources(user_id);
ALTER TABLE sources ADD COLUMN IF NOT EXISTS content_hash TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS sources_owner_hash ON sources(user_id,content_hash);
CREATE TABLE IF NOT EXISTS source_files (
 source_id TEXT PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE,
 name TEXT NOT NULL, content BYTEA NOT NULL
);
CREATE TABLE IF NOT EXISTS browser_import_sessions (
 token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires_at TIMESTAMPTZ NOT NULL, attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS browser_import_owner ON browser_import_sessions(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS browser_import_one_per_user ON browser_import_sessions(user_id);
`;
export function createPool() {
  if (!process.env.DATABASE_URL)
    throw new Error(
      "Configure DATABASE_URL com a ligação PostgreSQL. Consulte README.md.",
    );
  return new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    ...(process.env.PGSSL === "true"
      ? { ssl: { rejectUnauthorized: true } }
      : {}),
  });
}
