
import { DatabaseSync } from 'node:sqlite';
import { pool, initDb } from './db.js';

const sqlite = new DatabaseSync('./krik.db');

async function insertBatch(client, table, columns, rows, jsonColumn = null) {
  const batchSize = 300;

  for (let start = 0; start < rows.length; start += batchSize) {
    const batch = rows.slice(start, start + batchSize);
    const values = [];
    const groups = [];

    for (const row of batch) {
      const placeholders = row.map((value, index) => {
        values.push(value);
        const placeholder = `$${values.length}`;

        if (columns[index] === jsonColumn) {
          return `${placeholder}::jsonb`;
        }

        return placeholder;
      });

      groups.push(`(${placeholders.join(', ')})`);
    }

    await client.query(
      `INSERT INTO ${table} (${columns.join(', ')})
       VALUES ${groups.join(', ')}`,
      values
    );
  }
}

async function resetSequence(client, table, column) {
  await client.query(`
    SELECT setval(
      pg_get_serial_sequence('${table}', '${column}'),
      COALESCE(MAX(${column}), 1),
      COUNT(*) > 0
    )
    FROM ${table}
  `);
}

async function migrate() {
  try {
    // Create the PostgreSQL tables if they do not exist.
    await initDb();

    const tables = ['users', 'matches', 'balls', 'chat', 'predictions'];

    const source = {};

    for (const table of tables) {
      source[table] = sqlite
        .prepare(`SELECT * FROM ${table}`)
        .all();

      console.log(`SQLite ${table}: ${source[table].length} records`);
    }

    const client = await pool.connect();

    try {
      // Prevent accidental duplicate imports.
      for (const table of ['users', 'balls', 'chat', 'predictions']) {
        const result = await client.query(
          `SELECT COUNT(*)::INTEGER AS count FROM ${table}`
        );

        if (result.rows[0].count !== 0) {
          throw new Error(
            `Neon ${table} table is not empty. Migration stopped safely.`
          );
        }
      }

      await client.query('BEGIN');

      // Users: preserve IDs and password hashes.
      await insertBatch(
        client,
        'users',
        ['id', 'email', 'name', 'hash', 'role'],
        source.users.map(row => [
          row.id, row.email, row.name, row.hash, row.role
        ])
      );

      // Matches: update the demo seed if it already exists.
      for (const row of source.matches) {
        await client.query(`
          INSERT INTO matches
            (id, team1, team2, venue, match_type, status, start_time, created_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          ON CONFLICT (id) DO UPDATE SET
            team1 = EXCLUDED.team1,
            team2 = EXCLUDED.team2,
            venue = EXCLUDED.venue,
            match_type = EXCLUDED.match_type,
            status = EXCLUDED.status,
            start_time = EXCLUDED.start_time,
            created_at = EXCLUDED.created_at
        `, [
          row.id,
          row.team1,
          row.team2,
          row.venue,
          row.match_type,
          row.status,
          row.start_time,
          row.created_at
        ]);
      }

      // Balls: preserve delivery sequence and JSON data.
      await insertBatch(
        client,
        'balls',
        ['seq', 'match', 'data'],
        source.balls.map(row => [
          row.seq,
          row.match,
          JSON.stringify(JSON.parse(row.data))
        ]),
        'data'
      );

      // Chat messages: preserve their IDs and user references.
      await insertBatch(
        client,
        'chat',
        ['id', 'user_id', 'name', 'text'],
        source.chat.map(row => [
          row.id, row.user_id, row.name, row.text
        ])
      );

      // Predictions: PostgreSQL generates the new identity IDs.
      await insertBatch(
        client,
        'predictions',
        ['match_id', 'user_id', 'game', 'innings', 'over_no', 'bucket', 'points'],
        source.predictions.map(row => [
          row.match_id,
          row.user_id,
          row.game,
          row.innings,
          row.over_no,
          row.bucket,
          row.points
        ])
      );

      // Reset identity sequences after importing explicit IDs.
      await resetSequence(client, 'users', 'id');
      await resetSequence(client, 'balls', 'seq');
      await resetSequence(client, 'chat', 'id');
      await resetSequence(client, 'predictions', 'id');

      await client.query('COMMIT');

      console.log('\nMigration completed successfully.');

      for (const table of tables) {
        const result = await client.query(
          `SELECT COUNT(*)::INTEGER AS count FROM ${table}`
        );

        console.log(`Neon ${table}: ${result.rows[0].count} records`);
      }
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } finally {
    sqlite.close();
    await pool.end();
  }
}

migrate().catch(error => {
  console.error('\nMigration failed:', error.message);
  process.exitCode = 1;
});
