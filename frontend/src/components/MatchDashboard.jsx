
import { useState } from 'react';

const FILTERS = ['All', 'Live', 'Upcoming', 'Completed'];

export default function MatchDashboard({
  matches,
  onSelectMatch,
  selectedMatchId,
  isAdmin,
  onDeleteMatch,
  onEditMatch
}) {
  const [savingEdit, setSavingEdit] = useState(false);
  const [filter, setFilter] = useState('All');
  const [expandedHistory, setExpandedHistory] = useState({});
  const [editingMatchId, setEditingMatchId] = useState(null);
  const [editForm, setEditForm] = useState({
    team1: '',
    team2: '',
    venue: '',
    match_type: 'T20'
  });

  const filteredMatches = matches.filter(match => {
    if (filter === 'All') return true;
    return match.status === filter.toLowerCase();
  });

  const toggleHistory = matchId => {
    setExpandedHistory(previous => ({
      ...previous,
      [matchId]: !previous[matchId]
    }));
  };

  const startEditing = match => {
    setEditingMatchId(match.id);

    setEditForm({
      team1: match.team1 || '',
      team2: match.team2 || '',
      venue: match.venue || '',
      match_type: match.match_type || 'T20'
    });
  };

  const cancelEditing = () => {
    setEditingMatchId(null);
    setEditForm({
      team1: '',
      team2: '',
      venue: '',
      match_type: 'T20'
    });
  };

  const handleEditChange = event => {
    const { name, value } = event.target;

    setEditForm(previous => ({
      ...previous,
      [name]: value
    }));
  };

  const handleEditSubmit = async event => {
    event.preventDefault();

    if (!editForm.team1.trim() ||
        !editForm.team2.trim() ||
        !editForm.venue.trim()) {
      alert('Please fill in all match details.');
      return;
    }

    if (
      editForm.team1.trim().toLowerCase() ===
      editForm.team2.trim().toLowerCase()
    ) {
      alert('Both teams must be different.');
      return;
    }

    try {
  setSavingEdit(true);

  await onEditMatch(editingMatchId, {
    ...editForm,
    team1: editForm.team1.trim(),
    team2: editForm.team2.trim(),
    venue: editForm.venue.trim()
  });

  cancelEditing();
} catch (error) {
  alert(error.message || 'Unable to update match.');
} finally {
  setSavingEdit(false);
}
  };

  const renderInnings = innings => (
    <div className="match-card-score" key={innings.innings}>
      <strong>{innings.team || `Innings ${innings.innings}`}</strong>

      <h3>
        {innings.runs ?? 0}/{innings.wickets ?? 0}
      </h3>

      <span>Innings: {innings.innings}</span>
      <span>Overs: {innings.overs ?? '0.0'}</span>

      <span>
        Run Rate: {Number(innings.runRate ?? 0).toFixed(2)}
      </span>

      {innings.target != null && (
        <span>Target: {innings.target}</span>
      )}
    </div>
  );

  return (
    <section className="box match-dashboard">
      <h2>Match Center</h2>
      <p>Explore all available cricket matches.</p>

      <div className="match-filters">
        {FILTERS.map(item => (
          <button
            key={item}
            className={filter === item ? 'active' : ''}
            onClick={() => setFilter(item)}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="match-list">
        {filteredMatches.length === 0 ? (
          <p>No {filter.toLowerCase()} matches found.</p>
        ) : (
          filteredMatches.map(match => {
            const isSelected = match.id === selectedMatchId;
            const games = match.games || [];
            const currentGame = match.currentGame;

            const previousGames = games.filter(
              game => game.game !== currentGame
            );

            const showHistory = !!expandedHistory[match.id];
            const isEditing = editingMatchId === match.id;

            return (
              <article
                className={`match-card ${isSelected ? 'selected' : ''}`}
                key={match.id}
              >
                <div className="match-card-header">
                  <span>{match.match_type}</span>

                  <span className={`match-status ${match.status}`}>
                    {match.status.toUpperCase()}
                  </span>
                </div>

                {isEditing ? (
                  <form
                    className="edit-match-form"
                    onSubmit={handleEditSubmit}
                  >
                    <h3>Edit Match</h3>

                    <label>Team 1</label>
                    <input
                      type="text"
                      name="team1"
                      value={editForm.team1}
                      onChange={handleEditChange}
                      maxLength={100}
                      required
                    />

                    <label>Team 2</label>
                    <input
                      type="text"
                      name="team2"
                      value={editForm.team2}
                      onChange={handleEditChange}
                      maxLength={100}
                      required
                    />

                    <label>Venue</label>
                    <input
                      type="text"
                      name="venue"
                      value={editForm.venue}
                      onChange={handleEditChange}
                      maxLength={200}
                      required
                    />

                    <label>Match Type</label>
                    <select
                      name="match_type"
                      value={editForm.match_type}
                      onChange={handleEditChange}
                    >
                      <option value="T20">T20</option>
                      <option value="ODI">ODI</option>
                    </select>

                    <div className="match-card-actions">
                      <button
  type="submit"
  className="save-match-button"
  disabled={savingEdit}
>
  {savingEdit ? 'Saving...' : 'Save Changes'}
</button>

                      <button
                        type="button"
                        className="cancel-match-button"
                        onClick={cancelEditing}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <h3>{match.team1} vs {match.team2}</h3>

                    <div className="match-summary">
                      <span>Total Games: {games.length}</span>
                      <span>
  Current Game: {currentGame || (match.status === 'completed' ? 'Completed' : 'Not Started')}
</span>
                      <span>Status: {match.status.toUpperCase()}</span>
                    </div>

                    <div className="current-game-heading">
                      <strong>
  {currentGame
    ? match.status === 'completed'
      ? `GAME ${currentGame} — COMPLETED`
      : `GAME ${currentGame} — CURRENT`
    : match.status === 'completed'
      ? 'MATCH COMPLETED'
      : match.status === 'upcoming'
        ? 'MATCH NOT STARTED'
        : 'WAITING FOR MATCH DETAILS'}
</strong>
                    </div>

                    {match.inningsScores?.length > 0 ? (
                      <div className="match-innings-list">
                        {match.inningsScores.map(renderInnings)}
                      </div>
                    ) : (
                      <p className="match-no-score">
  {match.status === 'completed'
    ? 'Match completed. No scorecard available.'
    : match.status === 'upcoming'
      ? 'Match not started'
      : 'Waiting for score...'}
</p>
                    )}

                    {match.result && (
                      <div className="match-result">
                        <span className="match-result-label">
                          MATCH RESULT
                        </span>
                        <strong>{match.result.message}</strong>
                      </div>
                    )}

                    {previousGames.length > 0 && (
                      <div className="game-history">
                        <button
                          className="history-toggle"
                          onClick={() => toggleHistory(match.id)}
                        >
                          {showHistory ? 'Hide' : 'View'} Previous Games
                          ({previousGames.length})
                        </button>

                        {showHistory && (
                          <div className="history-list">
                            {previousGames.map(game => (
                              <div
                                className="history-game"
                                key={game.game}
                              >
                                <strong>Game {game.game}</strong>

                                {game.innings.map(innings => (
                                  <div
                                    className="history-innings"
                                    key={innings.innings}
                                  >
                                    <span>{innings.team}</span>
                                    <span>
                                      {innings.runs}/{innings.wickets}
                                      {' '}({innings.overs} overs)
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <p>{match.venue}</p>

                    <div className="match-card-actions">
                      <button
                        onClick={() => onSelectMatch(match.id)}
                        disabled={isSelected}
                      >
                        {isSelected
                          ? 'Currently Selected'
                          : 'View Match →'}
                      </button>

                      {isAdmin && match.status === 'upcoming' && (
                        <>
                          <button
                            className="edit-match-button"
                            onClick={() => startEditing(match)}
                          >
                            Edit Match
                          </button>

                          <button
                            className="delete-match-button"
                            onClick={() => onDeleteMatch(match)}
                          >
                            Delete Match
                          </button>
                        </>
                      )}
                    </div>
                  </>
                )}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
