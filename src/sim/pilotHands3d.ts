/**
 * Articulated 3D Nomex Flight-Gloved Pilot Hands for Spatial Chair-Flying.
 *
 * - Anatomically scaled 1:1 to the Su-30MKI cockpit (~6.6 cm palm, ~14.2 cm hand length)
 *   using scale-invariant normalization against MediaPipe's palmScale.
 * - Cohesive sculpted Nomex flight-glove silhouette: dorsal palm shell, thumb thenar pad,
 *   molded carbon knuckle protector, flight-suit wrist cuff, and tapered overlapping fingers.
 * - Ergonomic mode-aware posture:
 *     * GRIP_THROTTLE: left hand rests horizontally palm-down over the twin AL-31FP throttles.
 *     * GRIP_STICK: right hand wraps pistol-grip around the Flanker center stick shaft.
 *     * REACH: hand tilts forward toward the instrument panel so index fingertip touches switches.
 * - Zero per-frame heap allocations (all scratch vectors & quaternions pre-allocated).
 */
import * as THREE from 'three';
import type { TrackedHandState } from './handTracker';
import type { Vec3 } from './types';

// Standard 21-joint hand bone connections (MediaPipe Hands topology) with sculpted glove radii (m)
const HAND_BONES: ReadonlyArray<[number, number, number]> = [
  // [startIdx, endIdx, radiusM]
  // Thumb
  [0, 1, 0.0105], [1, 2, 0.0096], [2, 3, 0.0084], [3, 4, 0.0074],
  // Index
  [0, 5, 0.0095], [5, 6, 0.0082], [6, 7, 0.0074], [7, 8, 0.0066],
  // Middle
  [0, 9, 0.0098], [9, 10, 0.0084], [10, 11, 0.0076], [11, 12, 0.0067],
  // Ring
  [0, 13, 0.0092], [13, 14, 0.0078], [14, 15, 0.0070], [15, 16, 0.0062],
  // Pinky
  [0, 17, 0.0085], [17, 18, 0.0070], [18, 19, 0.0063], [19, 20, 0.0056],
  // Palm transverse arch
  [5, 9, 0.0095], [9, 13, 0.0095], [13, 17, 0.0088],
];

// Ergonomic orientation quaternions in cockpit local space (+X right, +Y up, -Z forward)
const QUAT_THROTTLE_GRIP = new THREE.Quaternion().setFromEuler(
  new THREE.Euler(-1.26, 0.16, -0.14, 'YXZ'),
);
const QUAT_STICK_GRIP = new THREE.Quaternion().setFromEuler(
  new THREE.Euler(-0.36, 1.08, -0.26, 'YXZ'),
);
const QUAT_REACH_LEFT = new THREE.Quaternion().setFromEuler(
  new THREE.Euler(-0.62, -0.22, -0.08, 'YXZ'),
);
const QUAT_REACH_RIGHT = new THREE.Quaternion().setFromEuler(
  new THREE.Euler(-0.62, 0.22, 0.08, 'YXZ'),
);

const _upAxis = new THREE.Vector3(0, 1, 0);
const _pA = new THREE.Vector3();
const _pB = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _sideAxis = new THREE.Vector3();
const _normalAxis = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _basisMat = new THREE.Matrix4();
const _targetAnchor = new THREE.Vector3();
const _localPt = new THREE.Vector3();
const _indexLocalOffset = new THREE.Vector3();
const _handOffset = new THREE.Vector3();

interface SingleGloveRig {
  side: 'left' | 'right';
  group: THREE.Group;
  nomexMat: THREE.MeshStandardMaterial;
  carbonMat: THREE.MeshStandardMaterial;
  leatherMat: THREE.MeshStandardMaterial;
  joints: THREE.Mesh[];
  bones: THREE.Mesh[];
  palmPlate: THREE.Mesh;
  thenarPad: THREE.Mesh;
  knuckleBar: THREE.Mesh;
  wristCuff: THREE.Mesh;
  tipRing: THREE.Mesh;
  tipRingMat: THREE.MeshBasicMaterial;
  smoothedJoints: THREE.Vector3[];
  currentPoseQuat: THREE.Quaternion;
  opacityCurrent: number;
}

export interface PilotHandsRig {
  root: THREE.Group;
  update: (params: {
    left: TrackedHandState;
    right: TrackedHandState;
    stickAnchorLocal: THREE.Vector3;
    throttleAnchorLocal: THREE.Vector3;
    leftHoverTarget: Vec3 | null;
    rightHoverTarget: Vec3 | null;
    dt: number;
    visible: boolean;
  }) => void;
}

export function buildPilotHands3D(): PilotHandsRig {
  const root = new THREE.Group();
  root.renderOrder = 6;

  const jointGeo = new THREE.SphereGeometry(0.0074, 8, 8);
  const boneGeo = new THREE.CylinderGeometry(0.92, 1.04, 1, 8);
  const palmGeo = new THREE.BoxGeometry(0.056, 0.056, 0.019);
  const thenarGeo = new THREE.SphereGeometry(0.017, 8, 8);
  const knuckleGeo = new THREE.BoxGeometry(0.059, 0.013, 0.022);
  const cuffGeo = new THREE.CylinderGeometry(0.022, 0.026, 0.058, 10);
  const ringGeo = new THREE.TorusGeometry(0.013, 0.0019, 8, 24);

  const buildSingleGlove = (side: 'left' | 'right'): SingleGloveRig => {
    const group = new THREE.Group();
    group.visible = false;

    // Dedicated semi-transparent tactical Nomex olive-sage PBR materials per glove
    const nomexMat = new THREE.MeshStandardMaterial({
      color: 0x4c5d50,
      roughness: 0.74,
      metalness: 0.14,
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
    });

    const carbonMat = new THREE.MeshStandardMaterial({
      color: 0x1e262f,
      roughness: 0.34,
      metalness: 0.66,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });

    const leatherMat = new THREE.MeshStandardMaterial({
      color: 0x2c333a,
      roughness: 0.58,
      metalness: 0.20,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    const joints: THREE.Mesh[] = [];
    const smoothedJoints: THREE.Vector3[] = [];
    for (let i = 0; i < 21; i++) {
      const m = new THREE.Mesh(jointGeo, i === 4 || i === 8 ? leatherMat : nomexMat);
      const scale = i === 0 ? 1.35 : i % 4 === 0 ? 0.85 : 1.02;
      m.scale.setScalar(scale);
      m.renderOrder = 7;
      group.add(m);
      joints.push(m);
      smoothedJoints.push(new THREE.Vector3(side === 'left' ? -0.35 : 0.05, -0.36, -0.50));
    }

    const bones: THREE.Mesh[] = [];
    for (let i = 0; i < HAND_BONES.length; i++) {
      const m = new THREE.Mesh(boneGeo, i >= 20 ? nomexMat : leatherMat);
      m.renderOrder = 7;
      group.add(m);
      bones.push(m);
    }

    // Sculpted Nomex palm body, thumb thenar pad, molded carbon knuckle armor & flight-suit cuff
    const palmPlate = new THREE.Mesh(palmGeo, nomexMat);
    palmPlate.renderOrder = 7;

    const thenarPad = new THREE.Mesh(thenarGeo, leatherMat);
    thenarPad.scale.set(0.95, 1.35, 0.75);
    thenarPad.renderOrder = 7;

    const knuckleBar = new THREE.Mesh(knuckleGeo, carbonMat);
    knuckleBar.renderOrder = 8;

    const wristCuff = new THREE.Mesh(cuffGeo, nomexMat);
    wristCuff.renderOrder = 6;

    group.add(palmPlate, thenarPad, knuckleBar, wristCuff);

    const tipRingMat = new THREE.MeshBasicMaterial({
      color: 0x34f595,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      depthTest: false,
    });
    const tipRing = new THREE.Mesh(ringGeo, tipRingMat);
    tipRing.renderOrder = 14;
    group.add(tipRing);

    root.add(group);
    return {
      side,
      group,
      nomexMat,
      carbonMat,
      leatherMat,
      joints,
      bones,
      palmPlate,
      thenarPad,
      knuckleBar,
      wristCuff,
      tipRing,
      tipRingMat,
      smoothedJoints,
      currentPoseQuat: (side === 'left' ? QUAT_THROTTLE_GRIP : QUAT_STICK_GRIP).clone(),
      opacityCurrent: 0,
    };
  };

  const leftGlove = buildSingleGlove('left');
  const rightGlove = buildSingleGlove('right');

  const updateGlove = (
    glove: SingleGloveRig,
    hand: TrackedHandState,
    hotasAnchor: THREE.Vector3,
    hoverTarget: Vec3 | null,
    dt: number,
    masterVisible: boolean,
  ): void => {
    const show = masterVisible && hand.detected && Boolean(hand.landmarks21);
    const blend = 1 - Math.exp(-38 * Math.min(dt, 0.04));
    const isGrippingHotas = hand.mode === 'GRIP_STICK' || hand.mode === 'GRIP_THROTTLE';
    const targetOpacity = show ? (isGrippingHotas ? 0.64 : 0.78) : 0;

    glove.opacityCurrent += (targetOpacity - glove.opacityCurrent) * Math.min(1, blend * 0.7);
    if (glove.opacityCurrent < 0.02) {
      glove.group.visible = false;
      return;
    }
    glove.group.visible = true;

    // Apply clean mode-tuned semi-transparency so instruments remain readable beneath gloved hands
    glove.nomexMat.opacity = glove.opacityCurrent * 0.94;
    glove.leatherMat.opacity = glove.opacityCurrent * 0.98;
    glove.carbonMat.opacity = Math.min(0.90, glove.opacityCurrent * 1.12);

    const lm = hand.landmarks21;
    if (!lm || lm.length < 21) return;

    // Select ergonomic target orientation quaternion for current hand mode
    const goalQuat = isGrippingHotas
      ? glove.side === 'left'
        ? QUAT_THROTTLE_GRIP
        : QUAT_STICK_GRIP
      : glove.side === 'left'
        ? QUAT_REACH_LEFT
        : QUAT_REACH_RIGHT;
    glove.currentPoseQuat.slerp(goalQuat, Math.min(1, blend * 0.85));

    // CRITICAL: Compute palm centroid from the EXACT SAME raw `lm` array (never mix filtered imagePalm with raw lm!)
    // Eliminates finger-stretching/exploding artifacts during fast hand sweeps.
    const rawPalmX = (lm[0].x + lm[5].x + lm[9].x + lm[17].x) * 0.25;
    const rawPalmY = (lm[0].y + lm[5].y + lm[9].y + lm[17].y) * 0.25;
    const rawPalmZ = (lm[0].z + lm[5].z + lm[9].z + lm[17].z) * 0.25;
    const palmScale = Math.hypot(lm[9].x - lm[0].x, lm[9].y - lm[0].y);
    const unitScale = 0.064 / Math.max(0.09, palmScale);
    const zUnitScale = unitScale * 0.92;

    // Compute oriented index fingertip offset from raw palm center so REACH places fingertip right on switch!
    const idxLm = lm[8];
    _indexLocalOffset
      .set(
        (idxLm.x - rawPalmX) * unitScale,
        -(idxLm.y - rawPalmY) * unitScale,
        (idxLm.z - rawPalmZ) * zUnitScale,
      )
      .applyQuaternion(glove.currentPoseQuat);

    if (isGrippingHotas) {
      _targetAnchor.copy(hotasAnchor);
      if (glove.side === 'left') {
        // Rest left Nomex glove palm-down directly over the twin AL-31FP throttle handles
        _targetAnchor.x += 0.004;
        _targetAnchor.y += 0.036;
        _targetAnchor.z += 0.008;
      } else {
        // Wrap right Nomex glove snugly around the upper half of the sculpted Flanker center stick
        _targetAnchor.x += 0.018;
        _targetAnchor.y += 0.032;
        _targetAnchor.z += 0.004;
      }
    } else {
      // In REACH mode, align index fingertip with cockpitIndexTip (+ 42% magnetic glide onto hovered switch)
      const tipGoalX = hoverTarget
        ? hand.cockpitIndexTip.x + (hoverTarget.x - hand.cockpitIndexTip.x) * 0.42
        : hand.cockpitIndexTip.x;
      const tipGoalY = hoverTarget
        ? hand.cockpitIndexTip.y + (hoverTarget.y - hand.cockpitIndexTip.y) * 0.42
        : hand.cockpitIndexTip.y;
      const tipGoalZ = hoverTarget
        ? hand.cockpitIndexTip.z + (hoverTarget.z - hand.cockpitIndexTip.z) * 0.42
        : hand.cockpitIndexTip.z;
      _targetAnchor.set(
        tipGoalX - _indexLocalOffset.x,
        tipGoalY - _indexLocalOffset.y,
        tipGoalZ - _indexLocalOffset.z,
      );
    }

    for (let i = 0; i < 21; i++) {
      const p = lm[i];
      _localPt.set(
        (p.x - rawPalmX) * unitScale,
        -(p.y - rawPalmY) * unitScale,
        (p.z - rawPalmZ) * zUnitScale,
      );
      // Slight ergonomic wrap compression around grip cylinder in HOTAS mode
      if (isGrippingHotas && i >= 5) {
        const fingerOrder = (i - 1) % 4; // 0=MCP, 1=PIP, 2=DIP, 3=TIP
        if (fingerOrder >= 2) {
          _localPt.z -= 0.010 * (fingerOrder - 1);
        }
      }
      _localPt.applyQuaternion(glove.currentPoseQuat);

      _handOffset.set(_targetAnchor.x + _localPt.x, _targetAnchor.y + _localPt.y, _targetAnchor.z + _localPt.z);
      glove.smoothedJoints[i].lerp(_handOffset, blend);
      glove.joints[i].position.copy(glove.smoothedJoints[i]);
    }

    // Position connecting phalange & metacarpal bone segments cleanly with slight overlap (no stick-figure gaps)
    for (let i = 0; i < HAND_BONES.length; i++) {
      const [aIdx, bIdx, radius] = HAND_BONES[i];
      _pA.copy(glove.smoothedJoints[aIdx]);
      _pB.copy(glove.smoothedJoints[bIdx]);
      _dir.subVectors(_pB, _pA);
      const len = _dir.length();
      const boneMesh = glove.bones[i];
      if (len < 0.002) {
        boneMesh.visible = false;
        continue;
      }
      boneMesh.visible = true;
      _mid.addVectors(_pA, _pB).multiplyScalar(0.5);
      boneMesh.position.copy(_mid);
      _dir.divideScalar(len);
      _quat.setFromUnitVectors(_upAxis, _dir);
      boneMesh.quaternion.copy(_quat);
      boneMesh.scale.set(radius, len * 1.06, radius);
    }

    // Build orthonormal palm frame (Y = wrist->middleMCP, X = indexMCP->pinkyMCP, Z = palm normal)
    _pA.copy(glove.smoothedJoints[0]); // wrist
    _pB.copy(glove.smoothedJoints[9]); // middle MCP
    _dir.subVectors(_pB, _pA);
    const palmLen = Math.max(0.02, _dir.length());
    _dir.divideScalar(palmLen);

    _sideAxis.subVectors(glove.smoothedJoints[17], glove.smoothedJoints[5]);
    if (_sideAxis.lengthSq() < 1e-6) {
      _sideAxis.set(1, 0, 0);
    } else {
      _sideAxis.normalize();
    }
    _normalAxis.crossVectors(_sideAxis, _dir).normalize();
    _sideAxis.crossVectors(_dir, _normalAxis).normalize();
    _basisMat.makeBasis(_sideAxis, _dir, _normalAxis);
    _quat.setFromRotationMatrix(_basisMat);

    // Sculpted dorsal palm shell
    _mid.addVectors(_pA, _pB).multiplyScalar(0.5);
    glove.palmPlate.position.copy(_mid);
    glove.palmPlate.quaternion.copy(_quat);

    // Thumb thenar muscle pad between wrist(0) and thumb MCP(2)
    _mid.addVectors(glove.smoothedJoints[0], glove.smoothedJoints[2]).multiplyScalar(0.5);
    glove.thenarPad.position.copy(_mid);
    glove.thenarPad.quaternion.copy(_quat);

    // Molded carbon-fiber knuckle protector across index(5) -> pinky(17)
    _mid.addVectors(glove.smoothedJoints[5], glove.smoothedJoints[17]).multiplyScalar(0.5);
    glove.knuckleBar.position.copy(_mid);
    glove.knuckleBar.quaternion.copy(_quat);

    // Flight-suit wrist cuff extending aft along forearm
    glove.wristCuff.position.copy(_pA).addScaledVector(_dir, -0.030);
    glove.wristCuff.quaternion.copy(_quat);

    // Subtle fingertip proximity contact halo (only visible in REACH mode)
    const tipPos = glove.smoothedJoints[8];
    glove.tipRing.position.copy(tipPos);
    glove.tipRing.lookAt(0, 0, 0);
    if (!isGrippingHotas) {
      glove.tipRing.visible = true;
      if (hand.pinching) {
        glove.tipRingMat.color.setHex(0xf59e0b);
        glove.tipRingMat.opacity = 0.95;
        glove.tipRing.scale.setScalar(0.75);
      } else if (hoverTarget) {
        glove.tipRingMat.color.setHex(0x34f595);
        glove.tipRingMat.opacity = 0.92;
        glove.tipRing.scale.setScalar(1.06);
      } else {
        glove.tipRingMat.color.setHex(0x38bdf8);
        glove.tipRingMat.opacity = 0.45;
        glove.tipRing.scale.setScalar(0.90);
      }
    } else {
      glove.tipRing.visible = false;
    }
  };

  return {
    root,
    update: ({
      left,
      right,
      stickAnchorLocal,
      throttleAnchorLocal,
      leftHoverTarget,
      rightHoverTarget,
      dt,
      visible,
    }) => {
      root.visible = visible;
      if (!visible) return;
      updateGlove(leftGlove, left, throttleAnchorLocal, leftHoverTarget, dt, visible);
      updateGlove(rightGlove, right, stickAnchorLocal, rightHoverTarget, dt, visible);
    },
  };
}
