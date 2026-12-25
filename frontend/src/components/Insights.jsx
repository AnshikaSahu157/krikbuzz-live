
import { inningsBalls } from '../api.js';

export default function Insights({
  balls,
  inningsScores = [],
  games = []
}) {
  const innings = inningsBalls(balls);
  const last = innings.at(-1);

  // Flatten all games and innings returned by the backend.
  const allInnings = Array.isArray(games)
    ? games.flatMap(game =>
        (game.innings ?? []).map(inn => ({
          ...inn,
          game: inn.game ?? game.game
        }))
      )
    : [];

  // Find the backend's complete data for the current innings.
  const activeInnings = last
    ? allInnings.find(
        inn =>
          Number(inn.game) === Number(last.game) &&
          Number(inn.innings) === Number(last.innings)
      )
    : null;

  const activeHighlights = activeInnings?.highlights;

  if (!last) {
    return (
      <section className="box insights-empty">
        <span>📊</span>
        <h2>Match Analytics</h2>
        <p>Waiting for match data...</p>

        {allInnings.length > 0 && (
          <>
            <h3>🏆 Previous Innings Highlights</h3>

            {allInnings.map((inn, index) => (
              <div
                className="analytics-highlight"
                key={`${inn.game}-${inn.innings}-${index}`}
              >
                <strong>
                  Game {inn.game} · Innings {inn.innings}
                </strong>

                <small>
                  {inn.highlights?.topScorer
                    ? `Top scorer: ${inn.highlights.topScorer.name} (${inn.highlights.topScorer.runs} runs)`
                    : 'No batting data available'}
                </small>

                <small>
                  {inn.highlights?.bestBowler
                    ? `Best bowler: ${inn.highlights.bestBowler.name} (${inn.highlights.bestBowler.wickets} wickets)`
                    : 'No bowling data available'}
                </small>

                <small>
                  {inn.highlights?.biggestMoment
                    ? inn.highlights.biggestMoment.type === 'wicket'
                      ? `Biggest moment: Wicket · Over ${inn.highlights.biggestMoment.over}.${inn.highlights.biggestMoment.ball}`
                      : `Biggest moment: ${inn.highlights.biggestMoment.runs} runs · Over ${inn.highlights.biggestMoment.over}.${inn.highlights.biggestMoment.ball}`
                    : 'No major moment recorded'}
                </small>
              </div>
            ))}
          </>
        )}
      </section>
    );
  }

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

  // Fallback calculations for when backend highlights are unavailable.
  const batterStats = {};
  const bowlerStats = {};

  currentInningsBalls.forEach(ball => {
    const batter = ball.batter || 'Unknown batter';
    const bowler = ball.bowler || 'Unknown bowler';

    if (!batterStats[batter]) {
      batterStats[batter] = {
        name: batter,
        runs: 0,
        balls: 0
      };
    }

    if (!bowlerStats[bowler]) {
      bowlerStats[bowler] = {
        name: bowler,
        wickets: 0
      };
    }

    batterStats[batter].runs += Number(ball.batRuns || 0);

    if (
      ball.extra !== 'wide' &&
      ball.extra !== 'no-ball'
    ) {
      batterStats[batter].balls++;
    }

    if (ball.wicket) {
      bowlerStats[bowler].wickets++;
    }
  });

  const fallbackTopScorer = Object.values(batterStats).sort(
    (a, b) => b.runs - a.runs
  )[0] ?? null;

  const fallbackBestBowler = Object.values(bowlerStats).sort(
    (a, b) => b.wickets - a.wickets
  )[0] ?? null;

  const topScorer =
    activeHighlights?.topScorer ?? fallbackTopScorer;

  const bestBowler =
    activeHighlights?.bestBowler ?? fallbackBestBowler;

  const biggestMoment = activeHighlights?.biggestMoment ?? null;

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

      <h3 className="analytics-subheading">🏆 Current Innings Highlights</h3>

      <div className="analytics-stats">
        <div className="analytics-card">
          <span>⭐ TOP SCORER</span>

          <strong>{topScorer?.name ?? '—'}</strong>

          <small>
            {topScorer
              ? `${topScorer.runs} runs · ${topScorer.balls} balls`
              : 'No batting data'}
          </small>
        </div>

        <div className="analytics-card">
          <span>🎯 MOST WICKETS</span>

          <strong>{bestBowler?.name ?? '—'}</strong>

          <small>
            {bestBowler
              ? `${bestBowler.wickets} wicket(s)`
              : 'No wickets recorded'}
          </small>
        </div>

        <div className="analytics-card">
          <span>🔥 BIGGEST MOMENT</span>

          <strong>
            {biggestMoment
              ? biggestMoment.type === 'wicket'
                ? 'WICKET'
                : `${biggestMoment.runs} RUNS`
              : '—'}
          </strong>

          <small>
            {biggestMoment
              ? `Over ${biggestMoment.over}.${biggestMoment.ball} · ${biggestMoment.batter}`
              : 'No backend highlight available'}
          </small>
        </div>
      </div>

      <h3 className="analytics-subheading">
        📚 All Games — Innings Highlights
      </h3>

      {allInnings.length > 0 ? (
        allInnings.map((inn, index) => (
          <div
            className="analytics-highlight"
            key={`${inn.game}-${inn.innings}-${index}`}
          >
            <span>
              GAME {inn.game} · INNINGS {inn.innings}
            </span>

            <strong>
              {inn.runs}/{inn.wickets}
            </strong>

            <small>
              {inn.team || 'Team'} · {inn.overs ?? '—'} overs
            </small>

            <small>
              ⭐ Top scorer:{' '}
              {inn.highlights?.topScorer
                ? `${inn.highlights.topScorer.name} (${inn.highlights.topScorer.runs} runs)`
                : '—'}
            </small>

            <small>
              🎯 Best bowler:{' '}
              {inn.highlights?.bestBowler
                ? `${inn.highlights.bestBowler.name} (${inn.highlights.bestBowler.wickets} wickets)`
                : '—'}
            </small>

            <small>
              🔥 Biggest moment:{' '}
              {inn.highlights?.biggestMoment
                ? inn.highlights.biggestMoment.type === 'wicket'
                  ? `Wicket · ${inn.highlights.biggestMoment.over}.${inn.highlights.biggestMoment.ball}`
                  : `${inn.highlights.biggestMoment.runs} runs · ${inn.highlights.biggestMoment.over}.${inn.highlights.biggestMoment.ball}`
                : '—'}
            </small>
          </div>
        ))
      ) : (
        <p>No historical innings available yet.</p>
      )}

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
