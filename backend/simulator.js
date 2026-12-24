import { TEAMS, latestBall, saveBall, inningsOver } from './match.js';
import { broadcast } from './websocket.js';
import { settle } from './predictions.js';
import { addCommentary } from './commentary.js';
function newInnings(prev) {
  const second = prev?.innings === 1;
  return {
    game: prev ? prev.game + (second ? 0 : 1) : 1,
    innings: second ? 2 : 1,
    target: second ? prev.runs + 1 : null,
    runs: 0, wickets: 0, legalBalls: 0, striker: 0, nonStriker: 1
  };
}

export function bowl() {
  const prev = latestBall();
  const s = !prev || inningsOver(prev) ? newInnings(prev) : prev;
  const team = s.innings - 1;
  const player = (t, i) => `${TEAMS[t].split(' ')[1].slice(0, -1)} ${i + 1}`;

  const chance = Math.random();
  const extra = chance < 0.04 ? 'wide' : chance < 0.06 ? 'noball' : null;
  const wicket = !extra && chance > 0.95;
  const options = [0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 4, 4, 6];
  const batRuns = extra || wicket ? 0 : options[Math.floor(Math.random() * options.length)];
  const totalRuns = batRuns + (extra ? 1 : 0);

  const legalBalls = s.legalBalls + (extra ? 0 : 1);
  const runs = s.runs + totalRuns;
  let { striker, nonStriker } = s;

  const ball = {
    type: 'ball', matchId: 'demo', game: s.game, innings: s.innings, target: s.target,
    over: Math.floor(s.legalBalls / 6) + 1, ball: (s.legalBalls % 6) + 1,
    team: TEAMS[team], batter: player(team, striker),
    bowler: player(1 - team, 10 - (Math.floor(s.legalBalls / 6) % 5)),
    batRuns, extra, totalRuns, wicket, runs, wickets: s.wickets + (wicket ? 1 : 0), legalBalls,
    overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
    runRate: legalBalls ? Number((runs * 6 / legalBalls).toFixed(2)) : 0
  };

  if (wicket) striker = Math.min(10, Math.max(striker, nonStriker) + 1);
  if (batRuns % 2) [striker, nonStriker] = [nonStriker, striker];
  if (!extra && legalBalls % 6 === 0) [striker, nonStriker] = [nonStriker, striker];

  const result = wicket ? 'OUT!' : extra || `${batRuns} run(s)`;
    const saved = saveBall({ ...ball, striker, nonStriker, commentary: `${ball.bowler} to ${ball.batter}: ${result}` });
  settle(saved);
    broadcast('demo', saved);
    addCommentary(saved).catch(console.error);
  return saved;
}