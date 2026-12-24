
import { inningsBalls } from '../api.js';

export default function Insights({ balls }) {
  const innings = inningsBalls(balls);
  const last = innings.at(-1);

  if (!last) {
    return (
      <section className="box insights-empty">
        <span>📊</span>
        <h2>Match Analytics</h2>
        <p>Waiting for match data...</p>
      </section>
    );
  }

  // T20 = 120 legal balls, ODI = 300 legal balls
  const maxBalls = last.maxBalls ?? 120;

  const currentInningsBalls = balls.filter(
    ball =>
      ball.game === last.game &&
      ball.innings === last.innings
  );

  const fours = currentInningsBalls.filter(
    ball => ball.batRuns === 4
  ).length;

  const sixes = currentInningsBalls.filter(
    ball => ball.batRuns === 6
  ).length;

  const boundaries = fours + sixes;

  // Find the highest score among the loaded innings data.
  const inningsMap = {};

  balls.forEach(ball => {
    const key = `${ball.game}-${ball.innings}`;
    inningsMap[key] = ball;
  });

  const highestInnings = Object.values(inningsMap).reduce(
    (highest, current) =>
      (current.runs ?? 0) > (highest?.runs ?? -1)
        ? current
        : highest,
    null
  );

  const top = Math.max(20, last.runs, last.target || 0);

  const points = innings
    .map(
      ball =>
        `${ball.legalBalls / maxBalls * 300},${120 - ball.runs / top * 110}`
    )
    .join(' ');

  const left = Math.max(0, maxBalls - last.legalBalls);

  const need = last.target != null
    ? Math.max(0, last.target - last.runs)
    : null;

  const requiredRate = need !== null && left
    ? (need * 6 / left).toFixed(2)
    : null;

  const runRate = last.runRate ?? 0;

  return (
    <section className="box insights-section">

      <div className="insights-heading">
        <div>
          <span className="insights-eyebrow">MATCH CENTRE</span>
          <h2>Match Analytics</h2>
          <p>Track the scoring progress and match situation.</p>
        </div>
        <span className="insights-icon">📊</span>
      </div>

      <div className="analytics-stats">
        <div className="analytics-card">
          <span>CURRENT SCORE</span>
          <strong>{last.runs}/{last.wickets}</strong>
          <small>{last.overs} overs</small>
        </div>

        <div className="analytics-card">
          <span>RUN RATE</span>
          <strong>{Number(runRate).toFixed(2)}</strong>
          <small>Runs per over</small>
        </div>

        <div className="analytics-card">
          <span>WICKETS LEFT</span>
          <strong>{10 - last.wickets}</strong>
          <small>Out of 10</small>
        </div>
      </div>

      <h3 className="analytics-subheading">Innings Statistics</h3>

      <div className="analytics-stats">
        <div className="analytics-card">
          <span>FOURS</span>
          <strong>{fours}</strong>
          <small>4 runs each</small>
        </div>

        <div className="analytics-card">
          <span>SIXES</span>
          <strong>{sixes}</strong>
          <small>6 runs each</small>
        </div>

        <div className="analytics-card">
          <span>BOUNDARIES</span>
          <strong>{boundaries}</strong>
          <small>{fours * 4 + sixes * 6} boundary runs</small>
        </div>
      </div>

      <div className="analytics-highlight">
        <span>HIGHEST LOADED INNINGS SCORE</span>
        <strong>
          {highestInnings
            ? `${highestInnings.runs}/${highestInnings.wickets}`
            : '—'}
        </strong>
        <small>
          {highestInnings
            ? `${highestInnings.team} · Game ${highestInnings.game}, Innings ${highestInnings.innings}`
            : 'No innings data available'}
        </small>
      </div>

      <div className="chart-heading">
        <div>
          <h3>Runs Race</h3>
          <p>Scoring progress throughout the innings</p>
        </div>
        <span className="chart-legend">
          <i /> Runs
        </span>
      </div>

      <div className="chart-container">
        <svg
          viewBox="0 0 300 130"
          role="img"
          aria-label={`${last.runs} runs after ${last.overs} overs`}
        >
          {[25, 55, 85, 115].map(y => (
            <line
              key={y}
              x1="0"
              x2="300"
              y1={y}
              y2={y}
              className="chart-grid"
            />
          ))}

          {last.target != null && (
            <line
              x1="0"
              x2="300"
              y1={120 - last.target / top * 110}
              y2={120 - last.target / top * 110}
              className="target-line"
              strokeDasharray="6 5"
            />
          )}

          <polyline
            points={points}
            fill="none"
            className="runs-line"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <circle
            cx={last.legalBalls / maxBalls * 300}
            cy={120 - last.runs / top * 110}
            r="4"
            className="chart-point"
          />
        </svg>
      </div>

      {last.target != null && (
        <div className="chase-panel">
          <span className="insights-eyebrow">CHASE CALCULATOR</span>

          <div className="chase-main">
            <div>
              <span>RUNS REQUIRED</span>
              <strong>{need}</strong>
            </div>

            <div>
              <span>BALLS REMAINING</span>
              <strong>{left}</strong>
            </div>
          </div>

          <div className="chase-footer">
            <span>Required run rate</span>
            <strong>
              {need === 0 ? 'Target reached' : requiredRate ?? '—'}
            </strong>
          </div>
        </div>
      )}

      <div className="analytics-footer">
        <span>Game {last.game ?? 1}</span>
        <span>Innings {last.innings}</span>
        <span>Over {last.overs}</span>
      </div>

    </section>
  );
}
