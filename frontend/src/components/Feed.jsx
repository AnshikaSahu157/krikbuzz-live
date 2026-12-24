
import { useState } from 'react';
import { mark, tone } from '../api.js';

const FILTERS = {
  All: () => true,
  Wickets: b => b.wicket,
  Boundaries: b => b.batRuns >= 4
};

export default function Feed({ balls }) {
  const [filter, setFilter] = useState('All');

  const latest = balls.length
    ? balls.reduce((a, b) => (a.seq > b.seq ? a : b))
    : null;

  const shown = balls
    .filter(FILTERS[filter])
    .slice()
    .sort((a, b) => b.seq - a.seq);

  const latestCommentary = latest
    ? latest.commentary || `${latest.bowler} to ${latest.batter}`
    : '';

  return (
    <section className="box feed-section">

      <div className="feed-heading">
        <div>
          <span className="feed-eyebrow">MATCH CENTER</span>
          <h2>Ball by Ball</h2>
          <p>Follow every delivery as it happens.</p>
        </div>

        <span className="feed-count">
          {balls.length} DELIVERIES
        </span>
      </div>

      {latest && (
        <div className="latest-delivery">
          <span className="latest-label">
            LATEST DELIVERY
          </span>

          <div className="latest-score">
            <strong>{latest.runs}/{latest.wickets}</strong>
            <span>{latest.overs} overs</span>
          </div>

          <p>{latestCommentary}</p>

          <div className="latest-info">
            <span>Game {latest.game ?? 1}</span>
            <span>Innings {latest.innings}</span>
            <span>Over {latest.over}.{latest.ball}</span>
          </div>
        </div>
      )}

      <div className="feed-filters">
        {Object.keys(FILTERS).map(f => (
          <button
            key={f}
            className={`feed-filter ${f === filter ? 'active' : ''}`}
            aria-pressed={f === filter}
            onClick={() => setFilter(f)}
          >
            {f}
          </button>
        ))}
      </div>

      {!shown.length ? (
        <div className="feed-empty">
          <div className="empty-icon">🏏</div>
          <h3>No deliveries found</h3>
          <p>
            {balls.length
              ? 'Try selecting another filter.'
              : 'Waiting for match updates...'}
          </p>
        </div>
      ) : (
        <ul className="feed-list">
          {shown.map(b => (
            <li key={b.seq} className="feed-item">

              <div className={`feed-ball ${tone(b)}`}>
                {mark(b)}
              </div>

              <div className="feed-details">
                <div className="feed-meta">
                  <span className="feed-over">
                    {b.over}.{b.ball}
                  </span>

                  {b.wicket && (
                    <span className="feed-tag wicket-tag">
                      WICKET
                    </span>
                  )}

                  {b.batRuns === 4 && !b.wicket && (
                    <span className="feed-tag four-tag">
                      FOUR
                    </span>
                  )}

                  {b.batRuns === 6 && !b.wicket && (
                    <span className="feed-tag six-tag">
                      SIX
                    </span>
                  )}

                  {b.extra && (
                    <span className="feed-tag extra-tag">
                      {b.extra.toUpperCase()}
                    </span>
                  )}
                </div>

                <p>
                  {b.commentary || `${b.bowler} to ${b.batter}`}
                </p>
              </div>

              <div className="feed-score">
                <strong>{b.runs}/{b.wickets}</strong>
                <span>Score</span>
              </div>

            </li>
          ))}
        </ul>
      )}

      <div className="feed-footer">
        Showing {shown.length} of {balls.length} deliveries
      </div>

    </section>
  );
}
