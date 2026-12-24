
import { DatabaseSync } from 'node:sqlite';

export const db = new DatabaseSync('krik.db');

// Users
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    email TEXT UNIQUE,
    name TEXT,
    hash TEXT,
    role TEXT
  )
`);

// Matches
db.exec(`
  CREATE TABLE IF NOT EXISTS matches (
    id TEXT PRIMARY KEY,
    team1 TEXT NOT NULL,
    team2 TEXT NOT NULL,
    venue TEXT,
    match_type TEXT DEFAULT 'T20',
    status TEXT DEFAULT 'upcoming',
    start_time TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )
`);

// Ball-by-ball deliveries
db.exec(`
  CREATE TABLE IF NOT EXISTS balls (
    seq INTEGER PRIMARY KEY,
    match TEXT,
    data TEXT
  )
`);
// Register the existing demo match
db.prepare(`
  INSERT OR IGNORE INTO matches
  (id, team1, team2, venue, match_type, status)
  VALUES (?, ?, ?, ?, ?, ?)
`).run(
  'demo',
  'Kanpur Kites',
  'Pune Panthers',
  'Demo Cricket Ground',
  'T20',
  'live'
);