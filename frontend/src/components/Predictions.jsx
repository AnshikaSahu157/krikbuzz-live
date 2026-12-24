
import { useEffect, useState } from 'react';
import { api } from '../api.js';

const BUCKETS = [
  { value: '0-5', title: '0–5', subtitle: 'Low scoring', icon: '🛡️' },
  { value: '6-10', title: '6–10', subtitle: 'Balanced over', icon: '🏏' },
  { value: '11+', title: '11+', subtitle: 'High scoring', icon: '🚀' }
];

export default function Predictions({
  boardKey,
  run,
  setMsg,
  matchId = 'demo'
}) {
  const [board, setBoard] = useState({ leaderboard: [] });
  const [selected, setSelected] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSelected('');
    run(async () => {
      const data = await api(`/matches/${matchId}/leaderboard`);
      setBoard(data);
    });
  }, [boardKey, matchId]);

  const predict = bucket => run(async () => {
    if (!board.open || saving) return;

    setSaving(true);
    setSelected(bucket);

    try {
      const { innings, over } = board.open;

      await api(`/matches/${matchId}/predictions`, {
        innings,
        over,
        bucket
      });

      setMsg(`Prediction saved: ${bucket} runs for over ${over}`);

      const updated = await api(`/matches/${matchId}/leaderboard`);
      setBoard(updated);
    } finally {
      setSaving(false);
    }
  });

  return (
    <section className="box prediction-section">

      <div className="prediction-heading">
        <div>
          <span className="prediction-eyebrow">FAN CHALLENGE</span>
          <h2>Predict the Over</h2>
          <p>How many runs will be scored in the next over?</p>
        </div>
        <div className="prediction-icon">🎯</div>
      </div>

      {board.open ? (
        <>
          <div className="prediction-info">
            <div>
              <span>UPCOMING OVER</span>
              <strong>Over {board.open.over}</strong>
            </div>
            <div>
              <span>INNINGS</span>
              <strong>{board.open.innings}</strong>
            </div>
            <div>
              <span>REWARD</span>
              <strong>10 PTS</strong>
            </div>
          </div>

          <h3 className="prediction-question">
            Choose your prediction
          </h3>

          <div className="prediction-options">
            {BUCKETS.map(option => (
              <button
                key={option.value}
                className={`prediction-option ${
                  selected === option.value ? 'selected' : ''
                }`}
                disabled={saving}
                onClick={() => predict(option.value)}
                aria-pressed={selected === option.value}
              >
                <span className="option-icon">{option.icon}</span>
                <strong>{option.title}</strong>
                <span>{option.subtitle}</span>
              </button>
            ))}
          </div>

          <p className="prediction-hint">
            Exact range: 10 points · Adjacent range: 3 points
          </p>
        </>
      ) : (
        <div className="prediction-closed">
          <span>⏳</span>
          <h3>Predictions are currently closed</h3>
          <p>Check back when the next over becomes available.</p>
        </div>
      )}

      <div className="leaderboard-heading">
        <div>
          <span className="prediction-eyebrow">TOP FANS</span>
          <h2>Leaderboard</h2>
        </div>
        <span className="leaderboard-icon">🏆</span>
      </div>

      {!board.leaderboard.length ? (
        <div className="leaderboard-empty">
          <span>🏆</span>
          <p>No scores yet. Be the first to make a prediction!</p>
        </div>
      ) : (
        <ol className="leaderboard-list">
          {board.leaderboard.map((r, i) => (
            <li key={r.id ?? r.name}>
              <span className="leaderboard-rank">
                {['🥇', '🥈', '🥉'][i] || `#${i + 1}`}
              </span>
              <span className="leaderboard-name">{r.name}</span>
              <strong className="leaderboard-points">
                {r.points} <small>PTS</small>
              </strong>
            </li>
          ))}
        </ol>
      )}

    </section>
  );
}
