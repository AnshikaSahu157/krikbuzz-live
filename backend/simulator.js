
import {
  getMatchTeams,
  getMatchMaxBalls,
  latestBall,
  saveBall,
  inningsOver
} from './match.js';

import { broadcast } from './websocket.js';
import { settle } from './predictions.js';
import { addCommentary } from './commentary.js';

// Start a new innings
function newInnings(prev) {
  const second = prev?.innings === 1;

  return {
    game: prev ? prev.game + (second ? 0 : 1) : 1,
    innings: second ? 2 : 1,
    target: second ? prev.runs + 1 : null,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    striker: 0,
    nonStriker: 1
  };
}

// Bowl one delivery
export async function bowl(matchId = 'demo') {
  // Get teams and match format
  const [teams, maxBalls] = await Promise.all([
    getMatchTeams(matchId),
    getMatchMaxBalls(matchId)
  ]);

  // Get previous delivery
  const prev = await latestBall(matchId);

  // Start a new innings if necessary
  const s = !prev || inningsOver(prev)
    ? newInnings(prev)
    : prev;

  const team = s.innings - 1;

  // Generate player names from actual team names
  const player = (t, i) => {
    const words = teams[t].trim().split(/\s+/);
    const teamName = words[words.length - 1].replace(/s$/i, '');

    return `${teamName} ${i + 1}`;
  };

  // Generate delivery
  const chance = Math.random();

  const extra = chance < 0.04
    ? 'wide'
    : chance < 0.06
      ? 'noball'
      : null;

  const wicket = !extra && chance > 0.95;

  const options = [
    0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 4, 4, 6
  ];

  const batRuns = extra || wicket
    ? 0
    : options[Math.floor(Math.random() * options.length)];

  const totalRuns = batRuns + (extra ? 1 : 0);

  // Extras do not count as legal balls
  const legalBalls = s.legalBalls + (extra ? 0 : 1);

  const runs = s.runs + totalRuns;

  let { striker, nonStriker } = s;

  // Create ball information
  const ball = {
    type: 'ball',
    matchId,

    game: s.game,
    innings: s.innings,
    target: s.target,

    over: Math.floor(s.legalBalls / 6) + 1,
    ball: (s.legalBalls % 6) + 1,

    team: teams[team],

    batter: player(team, striker),
    bowler: player(
      1 - team,
      10 - (Math.floor(s.legalBalls / 6) % 5)
    ),

    batRuns,
    extra,
    totalRuns,
    wicket,

    runs,
    wickets: s.wickets + (wicket ? 1 : 0),

    legalBalls,

    overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,

    runRate: legalBalls
      ? Number((runs * 6 / legalBalls).toFixed(2))
      : 0,

    maxBalls
  };

  // Update striker and non-striker
  if (wicket) {
    striker = Math.min(
      10,
      Math.max(striker, nonStriker) + 1
    );
  }

  if (batRuns % 2) {
    [striker, nonStriker] = [nonStriker, striker];
  }

  // Change ends after every completed over
  if (!extra && legalBalls % 6 === 0) {
    [striker, nonStriker] = [nonStriker, striker];
  }

  const result = wicket
    ? 'OUT!'
    : extra || `${batRuns} run(s)`;

  // Save delivery first
  const saved = await saveBall({
    ...ball,
    striker,
    nonStriker,
    commentary: `${ball.bowler} to ${ball.batter}: ${result}`
  }, matchId);

  // Settle predictions before broadcasting
  await settle(saved);

  broadcast(matchId, saved);

  // AI commentary runs separately
  addCommentary(saved).catch(error => {
    console.error('AI commentary error:', error);
  });

  return saved;
}
