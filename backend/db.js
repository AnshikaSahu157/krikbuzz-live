import { DatabaseSync } from 'node:sqlite';

export const db = new DatabaseSync('krik.db');
db.exec(`CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, email TEXT UNIQUE, name TEXT, hash TEXT, role TEXT)`);
db.exec('CREATE TABLE IF NOT EXISTS balls(seq INTEGER PRIMARY KEY, match TEXT, data TEXT)');