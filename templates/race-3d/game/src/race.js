// Race rules (GB-118): checkpoints, laps, times. Pure logic, no three.js: it runs under Node tests.
//
// The race is told, every frame, which sample of the track the car is closest to. The progress
// only grows when the car moves along the track in its direction; a lap counts when the start
// line is crossed forward AND every checkpoint was passed in order. Driving backwards over the
// line, or jumping over part of the track, never counts a lap.

/** A jump of more than this many samples between two frames is a move (respawn, shortcut), not driving. */
const MAX_STEP = 12;
/** The car going the wrong way for this long (seconds) shows the warning. */
const WRONG_WAY_AFTER = 2;

/**
 * @param {object} opts
 * @param {number} opts.samples      number of samples of the track (closed loop)
 * @param {number} [opts.checkpoints] checkpoints K per lap (the last one is the start line)
 * @param {number} opts.laps         laps to drive
 */
export function createRace({ samples, checkpoints = 8, laps }) {
  const n = samples;
  const K = Math.max(2, checkpoints);
  const at = (k) => Math.round((k * n) / K); // sample index of checkpoint k (K = the line)
  const race = {
    n,
    K,
    laps,
    lapsDone: 0,
    /** Next checkpoint to pass: 1..K-1, then K = the start line. */
    nextCheckpoint: 1,
    /** Sample index to go back to after a spin-out: the last checkpoint passed (0 = the line). */
    lastCheckpointIndex: 0,
    lapTimes: [],
    totalTime: 0,
    bestLap: null,
    finished: false,
    wrongWay: false,
    /** Distance along the lap in samples (negative just after backing over the line). */
    s: 0,
    /** The lap being driven, 1-based (stays on the last lap once finished). */
    get lap() {
      return Math.min(laps, race.lapsDone + 1);
    },
    /** 0..1 within the current lap. */
    get progress() {
      return Math.max(0, Math.min(1, race.s / n));
    },
  };
  let prev = null;
  let lapStart = 0;
  let wrongTime = 0;

  /** The car was moved (start, respawn): the next update has no history. */
  race.relocate = (index) => {
    prev = index;
    race.s = at(race.nextCheckpoint - 1);
    wrongTime = 0;
    race.wrongWay = false;
  };

  /**
   * @param {number} index sample of the track the car is closest to
   * @param {number} dt    seconds since the last update (0 while the race has not started)
   * @returns {{checkpoint?: number, lap?: number, lapTime?: number, finished?: boolean, wrongWay?: boolean}}
   */
  race.update = (index, dt) => {
    const events = {};
    if (race.finished) return events;
    race.totalTime += dt;
    if (prev === null) prev = index;
    // Signed shortest move along the loop, in samples.
    let d = (((index - prev) % n) + n) % n;
    if (d > n / 2) d -= n;
    prev = index;
    if (Math.abs(d) > MAX_STEP) d = 0; // teleport or shortcut: no credit
    race.s += d;

    if (d < -0.01) wrongTime += dt;
    else if (d > 0.01) wrongTime = 0;
    const wrong = wrongTime >= WRONG_WAY_AFTER;
    if (wrong && !race.wrongWay) events.wrongWay = true;
    race.wrongWay = wrong;

    // Checkpoints are passed in order.
    while (race.nextCheckpoint < K && race.s >= at(race.nextCheckpoint)) {
      events.checkpoint = race.nextCheckpoint;
      race.lastCheckpointIndex = at(race.nextCheckpoint) % n;
      race.nextCheckpoint++;
    }
    // The start line: all checkpoints done, then a forward crossing.
    if (race.nextCheckpoint === K && race.s >= n) {
      race.s -= n;
      race.lapsDone++;
      const lapTime = race.totalTime - lapStart;
      lapStart = race.totalTime;
      race.lapTimes.push(lapTime);
      race.bestLap = race.bestLap === null ? lapTime : Math.min(race.bestLap, lapTime);
      race.nextCheckpoint = 1;
      race.lastCheckpointIndex = 0;
      events.lap = race.lapsDone;
      events.lapTime = lapTime;
      if (race.lapsDone >= laps) {
        race.finished = true;
        events.finished = true;
      }
    }
    return events;
  };

  return race;
}
