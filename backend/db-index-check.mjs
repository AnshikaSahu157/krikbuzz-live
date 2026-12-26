import pg from 'pg';

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

try {
  const result = await pool.query(`
    SELECT
      m.id,
      m.team1,
      m.team2,
      m.status,
      COUNT(b.seq) AS total_balls,
      MAX(b.seq) AS latest_seq
    FROM matches m
    LEFT JOIN balls b ON b.match = m.id
    GROUP BY m.id, m.team1, m.team2, m.status
    ORDER BY MAX(b.seq) DESC NULLS LAST
  `);

  console.table(result.rows);

} catch (error) {
  console.error(error);
} finally {
  await pool.end();
}