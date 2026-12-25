
import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

import MatchDashboard from './components/MatchDashboard.jsx';
import Scoreboard from './components/Scoreboard.jsx';
import Login from './components/login.jsx';
import Predictions from './components/Predictions.jsx';
import Feed from './components/Feed.jsx';
import Chat from './components/Chat.jsx';
import Ask from './components/Ask.jsx';
import Insights from './components/Insights.jsx';

const TABS = [
  { name: 'Live', icon: '🏏' },
  { name: 'Play', icon: '🎯' },
  { name: 'Stats', icon: '📊' },
  { name: 'Chat', icon: '💬' }
];

const firstTheme = () =>
  localStorage.getItem('theme') ||
  (window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light');

const EMPTY_MATCH = {
  team1: '',
  team2: '',
  venue: '',
  match_type: 'T20'
};

export default function App() {
  const [matches, setMatches] = useState([]);
  const [matchId, setMatchId] = useState('demo');
  const [balls, setBalls] = useState([]);
  const [chat, setChat] = useState([]);
  const [conn, setConn] = useState('Connecting…');
  const [msg, setMsg] = useState('');
  const [tab, setTab] = useState('Live');
  const [theme, setTheme] = useState(firstTheme);

  const [logged, setLogged] = useState(
    !!sessionStorage.getItem('token')
  );

  const [role, setRole] = useState(
    sessionStorage.getItem('role') || ''
  );

  const [notificationPermission, setNotificationPermission] = useState(
    window.Notification?.permission || 'unsupported'
  );

  // Match operation states
  const [starting, setStarting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState(false);

  const [newMatch, setNewMatch] = useState(EMPTY_MATCH);

  const liveFrom = useRef(Infinity);
  const last = balls.at(-1);

  const boardKey = last
    ? `${matchId}-${last.game}-${last.innings}-${last.over}-${last.legalBalls % 6 === 0}`
    : matchId;

  const run = task => {
    setMsg('');

    return task().catch(error => {
      setMsg(error.message || 'Something went wrong');
    });
  };

  // Load matches and refresh every 3 seconds
  useEffect(() => {
    let stopped = false;

    const loadMatches = async () => {
      try {
        const data = await api('/matches');

        if (stopped) return;

        const updatedMatches = data.matches || [];

        setMatches(updatedMatches);

        if (
          updatedMatches.length &&
          !updatedMatches.some(match => match.id === matchId)
        ) {
          setMatchId(updatedMatches[0].id);
        }
      } catch (error) {
        if (!stopped) {
          setMsg(error.message || 'Unable to load matches');
        }
      }
    };

    loadMatches();

    const interval = setInterval(loadMatches, 3000);

    return () => {
      stopped = true;
      clearInterval(interval);
    };
  }, [matchId]);

  // Apply and save theme
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme(previous =>
      previous === 'dark' ? 'light' : 'dark'
    );
  };

  // Connect to selected match
  useEffect(() => {
    let ws;
    let timer;
    let stopped = false;
    let seq = 0;

    setBalls([]);
    setChat([]);
    setConn('Connecting…');

    async function connect() {
      try {
        const data = await api('/matches');

        if (stopped) return;

        const selected = data.matches.find(
          match => match.id === matchId
        );

        if (!selected) {
          setConn('Match unavailable');
          return;
        }

        const latest = selected.latest?.seq || 0;

        liveFrom.current = latest;
        seq = Math.max(0, latest - 150);

        openSocket();
      } catch (error) {
        if (!stopped) {
          setConn('Connection failed');
          setMsg(error.message);
        }
      }
    }

    function openSocket() {
      if (stopped) return;

      ws = new WebSocket(
        `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${seq}`
      );

      ws.onopen = () => {
        if (!stopped) setConn('Live');
      };

      ws.onclose = () => {
        if (stopped) return;

        setConn('Reconnecting…');
        timer = setTimeout(openSocket, 2000);
      };

      ws.onerror = () => {
        if (!stopped) setConn('Connection error');
      };

      ws.onmessage = event => {
        try {
          const message = JSON.parse(event.data);

          if (
            message.type === 'ball' &&
            message.seq > seq
          ) {
            seq = message.seq;

            setBalls(previous =>
              [...previous, message].slice(-160)
            );
          }

          if (message.type === 'chat') {
            setChat(previous =>
              [message, ...previous].slice(0, 60)
            );
          }

          if (message.type === 'commentary') {
            setBalls(previous =>
              previous.map(ball =>
                ball.seq === message.seq
                  ? { ...ball, commentary: message.text }
                  : ball
              )
            );
          }
        } catch {
          console.error('Invalid WebSocket message');
        }
      };
    }

    connect();

    return () => {
      stopped = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, [matchId]);

  // Wicket notifications
  useEffect(() => {
    if (
      !last?.wicket ||
      last.seq <= liveFrom.current ||
      window.Notification?.permission !== 'granted'
    ) return;

    try {
      new Notification('Wicket!', {
        body: `${last.team} ${last.runs}/${last.wickets}`
      });
    } catch (error) {
      console.error('Unable to display wicket notification:', error);
    }
  }, [last?.seq]);

  // Request browser notification permission
  async function enableNotifications() {
    if (!('Notification' in window)) {
      setNotificationPermission('unsupported');
      setMsg('This browser does not support notifications.');
      return;
    }

    try {
      const permission = await Notification.requestPermission();

      setNotificationPermission(permission);

      if (permission === 'granted') {
        setMsg('Wicket notifications enabled!');

        new Notification('Krikbuzz Live', {
          body: 'You will now receive wicket notifications.'
        });
      } else if (permission === 'denied') {
        setMsg(
          'Notifications blocked. Allow them in Chrome site settings.'
        );
      } else {
        setMsg('Notification permission was not granted.');
      }
    } catch (error) {
      setMsg(error.message || 'Unable to enable notifications.');
    }
  }

  // Selected match
  const selectedMatch = matches.find(
    match => match.id === matchId
  );

  // Update new match form
  const updateNewMatch = event => {
    const { name, value } = event.target;

    setNewMatch(previous => ({
      ...previous,
      [name]: value
    }));
  };

  // Create a new match
  const createMatch = async event => {
    event.preventDefault();

    if (creating) return;

    if (
      !newMatch.team1.trim() ||
      !newMatch.team2.trim() ||
      !newMatch.venue.trim()
    ) {
      setMsg('Please fill in all match details.');
      return;
    }

    if (
      newMatch.team1.trim().toLowerCase() ===
      newMatch.team2.trim().toLowerCase()
    ) {
      setMsg('Both teams must have different names.');
      return;
    }

    setCreating(true);
    setMsg('');

    try {
      const result = await api('/matches', {
        team1: newMatch.team1.trim(),
        team2: newMatch.team2.trim(),
        venue: newMatch.venue.trim(),
        match_type: newMatch.match_type
      });

      const data = await api('/matches');

      setMatches(data.matches || []);

      if (result.match?.id) {
        setMatchId(result.match.id);
      }

      setNewMatch({ ...EMPTY_MATCH });

      setMsg(
        `${newMatch.team1} vs ${newMatch.team2} created successfully!`
      );
    } catch (error) {
      setMsg(error.message || 'Unable to create match.');
    } finally {
      setCreating(false);
    }
  };

  // Edit an upcoming match (ADMIN ONLY)
  const editMatch = async (id, updatedDetails) => {
    if (role !== 'admin' || !logged) {
      throw new Error('Only admins can edit matches.');
    }

    if (editing) {
      throw new Error('Another match update is already in progress.');
    }

    const match = matches.find(item => item.id === id);

    if (!match) {
      throw new Error('Match not found.');
    }

    if (match.status !== 'upcoming') {
      throw new Error('Only upcoming matches can be edited.');
    }

    setEditing(true);
    setMsg('');

    try {
      const token = sessionStorage.getItem('token');

      const response = await fetch(
        `/api/matches/${encodeURIComponent(id)}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...(token && {
              Authorization: `Bearer ${token}`
            })
          },
          body: JSON.stringify(updatedDetails)
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Unable to update match.');
      }

      const data = await api('/matches');

      setMatches(data.matches || []);

      setMsg(
        `${result.match.team1} vs ${result.match.team2} updated successfully!`
      );

      return result;
    } finally {
      setEditing(false);
    }
  };

  // Delete an upcoming match (ADMIN ONLY)
  const deleteMatch = async match => {
    if (role !== 'admin' || !logged || deleting) return;

    if (match.status !== 'upcoming') {
      setMsg('Only upcoming matches can be deleted.');
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to delete ${match.team1} vs ${match.team2}?\n\nThis action cannot be undone.`
    );

    if (!confirmed) return;

    setDeleting(true);
    setMsg('');

    try {
      const token = sessionStorage.getItem('token');

      const response = await fetch(
        `/api/matches/${encodeURIComponent(match.id)}`,
        {
          method: 'DELETE',
          headers: {
            ...(token && {
              Authorization: `Bearer ${token}`
            })
          }
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Unable to delete match.');
      }

      const data = await api('/matches');
      const updatedMatches = data.matches || [];

      setMatches(updatedMatches);

      if (matchId === match.id) {
        setMatchId(updatedMatches[0]?.id || 'demo');
      }

      setMsg(
        `${match.team1} vs ${match.team2} deleted successfully!`
      );
    } catch (error) {
      setMsg(error.message || 'Unable to delete match.');
    } finally {
      setDeleting(false);
    }
  };

  // Start match
  const startSelectedMatch = () => {
    if (!selectedMatch || role !== 'admin' || starting) return;

    setStarting(true);

    run(async () => {
      await api(`/matches/${matchId}/start`, {});

      const data = await api('/matches');
      setMatches(data.matches || []);

      setMsg(
        `${selectedMatch.team1} vs ${selectedMatch.team2} started successfully!`
      );
    }).finally(() => {
      setStarting(false);
    });
  };

  // End match
  const endSelectedMatch = () => {
    if (!selectedMatch || role !== 'admin' || starting) return;

    if (!window.confirm('Are you sure you want to end this match?')) {
      return;
    }

    setStarting(true);

    run(async () => {
      await api(`/matches/${matchId}/end`, {});

      const data = await api('/matches');
      setMatches(data.matches || []);

      setMsg(
        `${selectedMatch.team1} vs ${selectedMatch.team2} ended successfully!`
      );
    }).finally(() => {
      setStarting(false);
    });
  };

  // Logout
  const logout = () => {
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('role');
    sessionStorage.removeItem('user');

    setLogged(false);
    setRole('');
    setMsg('You have been logged out');
    setTab('Live');
  };

  return (
    <>
      <header className="app-header">
        <div className="app-brand">
          <span className="brand-icon">🏏</span>

          <div>
            <h1>Krikbuzz <span>Live</span></h1>
            <p>YOUR MATCH. YOUR MOMENT.</p>
          </div>
        </div>

        <div className="header-match">
          <label htmlFor="match-select">SELECT MATCH</label>

          <select
            id="match-select"
            value={matchId}
            onChange={event => setMatchId(event.target.value)}
            disabled={!matches.length}
          >
            {!matches.length && (
              <option value="demo">Loading matches...</option>
            )}

            {matches.map(match => (
              <option key={match.id} value={match.id}>
                {match.team1} vs {match.team2} — {String(match.status || 'unknown').toUpperCase()}
              </option>
            ))}
          </select>

          {selectedMatch && (
            <p>
              {selectedMatch.venue} · {selectedMatch.match_type}
            </p>
          )}
        </div>

        <button
          className="notification-btn"
          onClick={enableNotifications}
          disabled={
            notificationPermission === 'granted' ||
            notificationPermission === 'denied' ||
            notificationPermission === 'unsupported'
          }
        >
          {notificationPermission === 'granted'
            ? '🔔 Notifications Enabled'
            : notificationPermission === 'denied'
              ? '🔕 Notifications Blocked'
              : notificationPermission === 'unsupported'
                ? 'Notifications Unsupported'
                : '🔔 Enable Wicket Notifications'}
        </button>
      </header>

      <div className="app-connection">
        <span className={`connection-dot ${
          conn === 'Live' ? 'connected' : ''
        }`} />

        {conn}

        {selectedMatch && (
          <span> · {selectedMatch.status}</span>
        )}
      </div>

      {/* Admin Create Match Form */}
      {logged && role === 'admin' && (
        <section className="admin-controls create-match-section">
          <h2>Create New Match</h2>

          <form onSubmit={createMatch} className="create-match-form">
            <label htmlFor="team1">Team 1</label>
            <input
              id="team1"
              name="team1"
              type="text"
              placeholder="Enter first team"
              value={newMatch.team1}
              onChange={updateNewMatch}
              maxLength={100}
              required
            />

            <label htmlFor="team2">Team 2</label>
            <input
              id="team2"
              name="team2"
              type="text"
              placeholder="Enter second team"
              value={newMatch.team2}
              onChange={updateNewMatch}
              maxLength={100}
              required
            />

            <label htmlFor="venue">Venue</label>
            <input
              id="venue"
              name="venue"
              type="text"
              placeholder="Enter stadium or venue"
              value={newMatch.venue}
              onChange={updateNewMatch}
              maxLength={200}
              required
            />

            <label htmlFor="match_type">Match Type</label>
            <select
              id="match_type"
              name="match_type"
              value={newMatch.match_type}
              onChange={updateNewMatch}
            >
              <option value="T20">T20</option>
              <option value="ODI">ODI</option>
            </select>

            <button
              type="submit"
              className="admin-start-btn"
              disabled={creating}
            >
              {creating ? 'Creating Match...' : '+ Create Match'}
            </button>
          </form>
        </section>
      )}

      {/* Admin Start / End Controls */}
      {logged && role === 'admin' && selectedMatch && (
        <div className="admin-controls">
          {selectedMatch.status === 'upcoming' && (
            <button
              className="admin-start-btn"
              onClick={startSelectedMatch}
              disabled={starting}
            >
              {starting ? 'Starting Match...' : '▶ Start Match'}
            </button>
          )}

          {selectedMatch.status === 'live' && (
            <button
              className="admin-end-btn"
              onClick={endSelectedMatch}
              disabled={starting}
            >
              {starting ? 'Ending Match...' : '■ End Match'}
            </button>
          )}

          {selectedMatch.status === 'completed' && (
            <p>Match Completed</p>
          )}
        </div>
      )}

      {/* Match Dashboard */}
      <MatchDashboard
        matches={matches}
        selectedMatchId={matchId}
        onSelectMatch={id => setMatchId(id)}
        isAdmin={logged && role === 'admin'}
        onDeleteMatch={deleteMatch}
        onEditMatch={editMatch}
      />

      <Scoreboard
        balls={balls}
        conn={conn}
        setMsg={setMsg}
      />

      <nav className="app-nav" aria-label="Main navigation">
        {TABS.map(item => (
          <button
            key={item.name}
            className={tab === item.name ? 'active' : ''}
            aria-current={
              tab === item.name ? 'page' : undefined
            }
            onClick={() => setTab(item.name)}
          >
            <span>{item.icon}</span>
            {item.name}
          </button>
        ))}

        <button
          className="theme-toggle"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          {theme === 'dark' ? '☀️' : '🌙'}
        </button>
      </nav>

      <main>
        {msg && (
          <p className="app-message" role="alert">
            {msg}

            <button
              onClick={() => setMsg('')}
              aria-label="Dismiss message"
            >
              ×
            </button>
          </p>
        )}

        <div hidden={tab !== 'Live'}>
          <Feed balls={balls} />
        </div>

        <div hidden={tab !== 'Play'}>
          {!logged ? (
            <Login
              run={run}
              onLogin={user => {
                setLogged(true);
                setRole(user.role);
              }}
            />
          ) : (
            <Predictions
              boardKey={boardKey}
              run={run}
              setMsg={setMsg}
              matchId={matchId}
            />
          )}
        </div>

        <div hidden={tab !== 'Stats'}>
          <Insights
            balls={balls}
            inningsScores={selectedMatch?.inningsScores ?? []}
            games={selectedMatch?.games ?? []}
          />

          <Ask run={run} matchId={matchId} />
        </div>

        <div hidden={tab !== 'Chat'}>
          {!logged ? (
            <Login
              run={run}
              onLogin={user => {
                setLogged(true);
                setRole(user.role);
              }}
            />
          ) : (
            <Chat messages={chat} run={run} />
          )}
        </div>

        {logged && (
          <div className="account-actions">
            <span>Signed in</span>

            <button
              className="ghost"
              onClick={logout}
            >
              Log out
            </button>
          </div>
        )}
      </main>
    </>
  );
}
