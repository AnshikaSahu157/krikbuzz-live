
import pg from 'pg';

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 1,
  connectionTimeoutMillis: 15000
});

try {
  const matches = await pool.query('SELECT id FROM matches');
  const ids = matches.rows.map(row => row.id);

  console.log('Match IDs:', ids);

  const result = await pool.query(
    `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
     SELECT match, data
     FROM balls
     WHERE match = ANY($1::text[])
     ORDER BY match, seq DESC`,
    [ids]
  );

  console.log(
    result.rows.map(row => row['QUERY PLAN']).join('\n')
  );
} catch (error) {
  console.error('TEST FAILED:', error);
} finally {
  await pool.end();
}
