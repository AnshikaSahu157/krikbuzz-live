
import pg from 'pg';
import { performance } from 'node:perf_hooks';

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 1,
  connectionTimeoutMillis: 15000
});

try {
  
try {
  const matches = await pool.query('SELECT id FROM matches');
  const ids = matches.rows.map(row => row.id);
  const plan = await pool.query(`
  EXPLAIN (ANALYZE, BUFFERS)
  SELECT match, data
  FROM balls
  WHERE match = ANY($1::text[])
  ORDER BY match, seq DESC
`, [ids]);

console.log('\nQUERY PLAN:');
console.log(plan.rows.map(row => row['QUERY PLAN']).join('\n'));

  for (const mode of ['jsonb', 'text']) {
    const start = performance.now();

    const query = mode === 'jsonb'
     ? 'SELECT match, data FROM balls WHERE match = ANY($1::text[]) ORDER BY match, seq DESC'
: 'SELECT match, data::text FROM balls WHERE match = ANY($1::text[]) ORDER BY match, seq DESC';
    const result = await pool.query(query, [ids]);

    console.log(
      mode,
      '| rows:', result.rows.length,
      '| time:', (performance.now() - start).toFixed(2), 'ms'
    );
  }
} catch (error) {
  console.error('TEST FAILED:', error);
}


} catch (error) {
  console.error('TEST FAILED:', error);
} finally {
  await pool.end();
}
