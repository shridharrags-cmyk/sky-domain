import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFollowTrackCommand,
  computeTouchStickOutput,
  ManualPsmController,
} from './flightControlAssist';
import { createAirbornePlayerState } from './flightPhysics';

test('computeTouchStickOutput applies smooth radial deadzone and full-throw precision curve', () => {
  // Inside 6.5% deadzone of 64px radius (< 4.16px) -> zero output
  const dead = computeTouchStickOutput(2.5, -2.0, 64);
  assert.equal(dead.x, 0);
  assert.equal(dead.y, 0);
  assert.equal(dead.fullAftPull, false);

  // Mid-throw gives gentle fine aiming (< linear magnitude because of expo)
  const mid = computeTouchStickOutput(32, 0, 64);
  assert.ok(mid.x > 0.15 && mid.x < 0.48, `Expected fine mid-stick curve, got ${mid.x}`);
  assert.equal(mid.y, 0);

  // Full aft pull (downward +Y on screen) hits ~1.0 and triggers fullAftPull Cobra cue
  const fullBack = computeTouchStickOutput(0, 80, 64);
  assert.equal(Math.round(fullBack.knobY), 64);
  assert.ok(fullBack.y > 0.98, `Expected full aft pull ~1.0, got ${fullBack.y}`);
  assert.equal(fullBack.fullAftPull, true);
});

test('computeFollowTrackCommand steers toward target on right and closes distance with auto-throttle', () => {
  const player = createAirbornePlayerState('lohegaon');
  player.pos = { x: 0, y: 1200, z: 0 };
  player.yaw = 0; // facing -Z (North)
  player.pitch = 0;
  player.roll = 0;
  player.speedMs = 240;
  player.vel = { x: 0, y: 0, z: -240 };

  // Bandit is 2500m ahead-right and higher
  const target = {
    id: 1,
    callsign: 'CRIMSON-1',
    isFriendly: false,
    pos: { x: 900, y: 1550, z: -2300 },
    vel: { x: 0, y: 0, z: -210 },
    speedMs: 210,
  };

  const sol = computeFollowTrackCommand(player, target, 100);
  assert.ok(sol.rollCmd > 0.25, `Expected positive right bank command, got ${sol.rollCmd}`);
  assert.ok(sol.pitchCmd > 0.1, `Expected climb pitch command, got ${sol.pitchCmd}`);
  assert.equal(sol.throttleCmd, 1.15, 'Far hostile intercept should engage WEP afterburner');
  assert.equal(sol.wantAirbrake, false);
  assert.ok(sol.rangeM > 2400);
});

test('computeFollowTrackCommand deploys airbrake and cuts throttle when closing fast on six, and guards terrain', () => {
  const player = createAirbornePlayerState('lohegaon');
  player.pos = { x: 0, y: 150, z: 0 };
  player.yaw = 0;
  player.pitch = -0.25;
  player.roll = 0;
  player.speedMs = 310;
  player.vel = { x: 0, y: -60, z: -300 };

  // Slow bandit 300m directly ahead near the deck
  const target = {
    id: 2,
    callsign: 'BANDIT-2',
    isFriendly: false,
    pos: { x: 0, y: 120, z: -300 },
    vel: { x: 0, y: 0, z: -180 },
    speedMs: 180,
  };

  const sol = computeFollowTrackCommand(player, target, 100);
  assert.equal(sol.statusLabel, 'BREAK FLOOR', 'Terrain floor guard must override dive into ground');
  assert.ok(sol.pitchCmd >= 0.65, `Expected hard pull-up pitch command, got ${sol.pitchCmd}`);
  assert.equal(sol.wantAirbrake, true, 'Fast closure inside 420m should trigger airbrake');
  assert.ok(sol.throttleCmd <= 0.45, `Expected reduced throttle to avoid overshoot, got ${sol.throttleCmd}`);
});

test('ManualPsmController lets pilot pull true 90°+ Pugachev Cobra directly with stick and brake airspeed', () => {
  const player = createAirbornePlayerState('lohegaon');
  player.pos = { x: 0, y: 1200, z: 0 };
  player.yaw = 0;
  player.pitch = 0.04;
  player.roll = 0;
  player.speedMs = 250;
  player.vel = { x: 0, y: 0, z: -250 };

  const psm = new ManualPsmController();
  psm.engageFromPlayer(player);
  assert.equal(psm.isEngaged(), true);

  // Pilot pulls full aft stick for 0.85 seconds (simulating manual stick Cobra pull!)
  let peakAoa = 0;
  for (let i = 0; i < 52; i++) {
    psm.step(
      player,
      { pitchStick: 1.0, rollStick: 0, yawStick: 0, throttle: 0.3, airbrake: true },
      true,
      1 / 60,
      'lohegaon',
    );
    peakAoa = Math.max(peakAoa, player.aoaDeg);
  }

  assert.ok(
    peakAoa >= 65,
    `Expected manual stick PSM Cobra to exceed 65° AoA without gimbal lock, got ${peakAoa.toFixed(1)}°`,
  );
  assert.ok(
    player.speedMs < 225,
    `Expected high-AoA flat-plate Cobra braking to shed airspeed from 250 m/s, got ${player.speedMs.toFixed(1)} m/s`,
  );

  // Pilot releases stick & punches afterburner -> nose smoothly weathervanes back down onto velocity vector
  for (let i = 0; i < 120; i++) {
    psm.step(
      player,
      { pitchStick: 0, rollStick: 0, yawStick: 0, throttle: 1.15, airbrake: false },
      true,
      1 / 60,
      'lohegaon',
    );
  }
  assert.ok(
    Math.abs(player.aoaDeg) < 28,
    `Expected nose to recover smoothly toward flight path on stick release, got ${player.aoaDeg.toFixed(1)}°`,
  );
});
