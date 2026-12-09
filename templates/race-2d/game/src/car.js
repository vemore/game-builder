// Physics of a kart on the track, without any dependency (tested in plain Node). The player's kart
// and the rivals use the same code: the rivals only get their pedals from a small driver
// (rivalPedals).
//
// A kart rolls along the ground (`track.groundAt`) at speed `vx` (px/s, along x). Climbing slows it,
// going down speeds it up. On a crest or at the top of a ramp, when the ground falls away faster
// than gravity could pull the kart down, it takes off; in the air it falls with `gravity` and lands
// back on the ground. `jump` makes a little hop to clear an obstacle.

/** A kart standing still on the ground at `x`. */
export function createCar(track, x) {
  return {
    x,
    y: track.groundAt(x),
    vx: 0,
    vy: 0,
    onGround: true,
    angle: Math.atan(track.slopeAt(x)),
    boost: 0, // seconds of boost left
    stun: 0, // seconds of crash left (no engine)
    airTime: 0,
    finished: false,
  };
}

/**
 * Advance a kart by `dt` seconds.
 * @param car     the kart (changed in place)
 * @param pedals  { gas: 0..1, brake: 0..1, jump: boolean (pressed this frame) }
 * @param track   buildTrack() result
 * @param p       { topSpeed, acceleration, gravity, jumpPower } (px/s, px/s², px/s², px/s)
 * @returns       'jump' | 'land' | 'takeoff' | null: what happened, for sounds and dust
 */
export function stepCar(car, pedals, track, p, dt) {
  let event = null;
  const boosted = car.boost > 0;
  car.boost = Math.max(0, car.boost - dt);
  car.stun = Math.max(0, car.stun - dt);
  const top = p.topSpeed * (boosted ? 1.45 : 1);
  const accel = p.acceleration * (boosted ? 1.8 : 1);
  const gas = car.stun > 0 ? 0 : pedals.gas;
  const brake = car.stun > 0 ? 0 : pedals.brake;

  // Engine and brakes (a little control in the air too, like in kart games).
  const grip = car.onGround ? 1 : 0.35;
  if (gas > 0 && car.vx < top) car.vx = Math.min(top, car.vx + accel * gas * grip * dt);
  else if (brake > 0) car.vx = Math.max(-top * 0.3, car.vx - accel * 1.6 * brake * grip * dt);
  else if (car.onGround) {
    // Rolling friction, and back down to the top speed after a boost or a downhill run.
    const drag = (car.vx > top ? accel * 0.9 : accel * 0.35) * dt;
    car.vx = Math.abs(car.vx) <= drag ? 0 : car.vx - Math.sign(car.vx) * drag;
  }
  if (car.vx > top && car.onGround && gas > 0) car.vx = Math.max(top, car.vx - accel * 0.9 * dt);

  if (car.onGround) {
    // Slopes: climbing slows the kart, going down speeds it up.
    const slope = track.slopeAt(car.x);
    car.vx -= p.gravity * 0.45 * Math.sin(Math.atan(slope)) * dt;
    const before = car.y;
    car.x += car.vx * dt;
    const ground = track.groundAt(car.x);
    const vyGround = (ground - before) / dt;
    // Take off when the ground falls away faster than gravity pulls (crest, end of a ramp).
    if (vyGround - car.vy > p.gravity * dt * 1.6 && vyGround > 0) {
      car.onGround = false;
      car.airTime = 0;
      car.y = before + car.vy * dt;
      event = 'takeoff';
    } else {
      car.y = ground;
      car.vy = vyGround;
    }
    if (car.onGround && pedals.jump && car.stun <= 0) {
      car.onGround = false;
      car.airTime = 0;
      car.vy = Math.min(car.vy, 0) - p.jumpPower;
      event = 'jump';
    }
  } else {
    car.airTime += dt;
    car.vy += p.gravity * dt;
    car.x += car.vx * dt;
    car.y += car.vy * dt;
    const ground = track.groundAt(car.x);
    if (car.y >= ground) {
      car.y = ground;
      car.onGround = true;
      // Landing on a slope keeps the speed along it; a hard landing loses a little.
      car.vy = 0;
      car.vx *= car.airTime > 0.6 ? 0.92 : 0.98;
      event = 'land';
    }
  }
  car.x = Math.max(0, Math.min(track.length, car.x));
  if (car.x <= 0 && car.vx < 0) car.vx = 0;

  // The kart leans with the ground, and noses down slowly in the air.
  const want = car.onGround
    ? Math.atan(track.slopeAt(car.x))
    : Math.max(-0.6, Math.min(0.6, Math.atan2(car.vy, Math.max(80, Math.abs(car.vx))) * 0.6));
  car.angle += (want - car.angle) * Math.min(1, dt * (car.onGround ? 14 : 3));
  return event;
}

/** True when a kart at (x, y) runs into an obstacle standing at `ox` (`w` x `h` px on the ground). */
export function hitsObstacle(car, ox, w, h, track, halfLength = 22) {
  if (Math.abs(car.x - ox) > halfLength + w / 2) return false;
  // Above the obstacle (jumping over it): no crash.
  return car.y > track.groundAt(ox) - h + 6;
}

/**
 * Pedals of a rival: full gas, and a hop when an obstacle comes close (the distance grows with the
 * speed, so the hop clears it). A low `skill` (0..1) makes a rival jump a little late.
 */
export function rivalPedals(car, obstacles, skill = 1) {
  const reach = 40 + Math.max(0, car.vx) * (0.16 + (1 - skill) * 0.05);
  const ahead = obstacles.some((o) => o.x > car.x + 10 && o.x - car.x < reach);
  return { gas: 1, brake: 0, jump: car.onGround && ahead };
}
