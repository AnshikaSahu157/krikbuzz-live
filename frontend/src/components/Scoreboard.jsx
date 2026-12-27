
import { inningsBalls, mark, tone } from '../api.js';

export default function Scoreboard({ balls, conn, setMsg, match }) {
  const last = balls.at(-1);
  const innings = inningsBalls(balls);

  const share = async () => {
    if (!last) return;

    const text = `${last.team} ${last.runs}/${last.wickets} (${last.overs}) on Krikbuzz Live`;

    try {
      if (navigator.share) {
        await navigator.share({ text });
      } else {
        await navigator.clipboard.writeText(text);
        setMsg('Score copied');
      }
    } catch {}
  };

  const alerts = async () => {
    if (!('Notification' in window)) {
      setMsg('Notifications are not supported');
      return;
    }

    try {
      const result = await Notification.requestPermission();
      setMsg(
        result === 'granted'
          ? 'Wicket alerts are on'
          : 'Alerts are not allowed'
      );
    } catch {
      setMsg('Could not enable notifications');
    }
  };

  if (!last) {
    return (
      <section className="scoreboard-wrap">
        <div className="scoreboard-card loading-card">
          <span className="pill">{conn}</span>
          <h2>Krikbuzz Live</h2>
          <p>Loading match information...</p>
        </div>
      </section>
    );
  }

  const mine = innings.filter(b => b.batter === last.batter);
  const spell = innings.filter(b => b.bowler === last.bowler);

  const batterRuns = mine.reduce((sum, b) => sum + b.batRuns, 0);
  const batterBalls = mine.filter(b => b.extra !== 'wide').length;

  const bowlerWickets = spell.filter(b => b.wicket).length;
  const bowlerRuns = spell.reduce((sum, b) => sum + b.totalRuns, 0);

  return (
    <section className="scoreboard-wrap">

      {/* Match status */}
      <div className="scoreboard-top">
        <div>
  <span className={`live-dot ${match?.status || 'unknown'}`}></span>
  <span className="live-label">
    {match?.status === 'completed'
      ? 'MATCH COMPLETED'
      : match?.status === 'upcoming'
        ? 'UPCOMING MATCH'
        : match?.status === 'live'
          ? 'LIVE MATCH'
          : 'MATCH STATUS UNKNOWN'}
  </span>
</div>

        <span className="connection-status">
          <span className="status-dot"></span>
          {conn}
        </span>
      </div>

      {/* Main score */}
      <div className="scoreboard-card">

        <div className="match-info">
          <span className="innings-label">
            {last.team} · INNINGS {last.innings}
          </span>
         <span className="match-type">
  {match?.match_type
    ? `${match.match_type.toUpperCase()} MATCH`
    : 'MATCH'}
</span>
        </div>

        <div className="main-score">
          <div className="batting-team">
            <div className="team-icon">
              {last.team.split(' ').map(word => word[0]).join('').slice(0, 2)}
            </div>

            <h2>{last.team}</h2>
            <span className="batting-label">Batting</span>
          </div>

          <div className="score-display">
            <div id="score">
              {last.runs}
              <small>/{last.wickets}</small>
            </div>

            <p className="overs-display">
              {last.overs} <span>OVERS</span>
            </p>
          </div>
        </div>

        {/* Match statistics */}
        <div className="score-stats">
          <div>
            <span>RUN RATE</span>
            <strong>{last.runRate}</strong>
          </div>

          <div>
            <span>TARGET</span>
            <strong>{last.target ?? '—'}</strong>
          </div>

          <div>
            <span>WICKETS</span>
            <strong>{last.wickets}/10</strong>
          </div>
        </div>

        {/* Batter and bowler */}
        <div className="player-stats">

          <div className="player-card">
            <span className="player-role">BATTER</span>
            <h3>{last.batter}</h3>
            <strong>{batterRuns}</strong>
            <span>{batterBalls} balls faced</span>
          </div>

          <div className="player-card">
            <span className="player-role">BOWLER</span>
            <h3>{last.bowler}</h3>
            <strong>{bowlerWickets}/{bowlerRuns}</strong>
            <span>Wickets / Runs</span>
          </div>

        </div>

        {/* Current over */}
        <div className="current-over">
          <h3>THIS OVER</h3>

          <ol className="over" aria-label="This over">
            {innings
              .filter(b => b.over === last.over)
              .map(b => (
                <li key={b.seq} className={tone(b)}>
                  {mark(b)}
                </li>
              ))}
          </ol>
        </div>

        {/* Target information */}
        {last.target != null && (
          <div className="target-info">
            Target: <strong>{last.target} runs</strong>
          </div>
        )}

      </div>

      {/* Actions */}
      <div className="scoreboard-actions">
        <button className="ghost" onClick={share}>
          ↗ Share Score
        </button>

        <button className="ghost" onClick={alerts}>
          🔔 Wicket Alerts
        </button>
      </div>

      {/* Wicket / six animation */}
      {(last.wicket || last.batRuns === 6) && (
        <div key={last.seq} className="banner">
          {last.wicket ? 'WICKET!' : 'SIX!'}
        </div>
      )}

    </section>
  );
}
