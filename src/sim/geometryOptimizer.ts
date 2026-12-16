import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface MergeStaticOptions {
  /** Return true for any Object3D (and its entire subtree) that must stay dynamic/interactive and NOT be merged */
  shouldSkip?: (obj: THREE.Object3D) => boolean;
  /** Freeze matrixAutoUpdate = false on merged meshes for zero per-frame CPU matrix cost (default: true) */
  freezeMatrices?: boolean;
  /** Preserve individual mesh castShadow flags by bucketing on castShadow too (default: true) */
  bucketByShadow?: boolean;
  /** Minimum number of meshes in a bucket before merging (default: 2) */
  minBucketSize?: number;
}

export interface MergeStaticResult {
  mergedMeshes: number;
  originalMeshes: number;
  drawCallsSaved: number;
}

const _invRootMat = new THREE.Matrix4();
const _relMat = new THREE.Matrix4();

/**
 * Swaps triangle vertex indices (i+1, i+2) across all attributes of a non-indexed BufferGeometry
 * so mirrored sub-meshes (negative-determinant transforms) retain outward front-face winding.
 */
export function flipGeometryWinding(geo: THREE.BufferGeometry): void {
  const posAttr = geo.attributes.position;
  if (!posAttr || posAttr.count < 3) return;
  const count = posAttr.count;
  for (const attrName of Object.keys(geo.attributes)) {
    const attr = geo.attributes[attrName] as THREE.BufferAttribute;
    if (!attr || !attr.array) continue;
    const itemSize = attr.itemSize;
    const arr = attr.array as Float32Array | Uint16Array | Uint32Array | Int16Array | Int32Array | Uint8Array;
    for (let i = 0; i + 2 < count; i += 3) {
      const idx1 = (i + 1) * itemSize;
      const idx2 = (i + 2) * itemSize;
      for (let k = 0; k < itemSize; k++) {
        const tmp = arr[idx1 + k];
        arr[idx1 + k] = arr[idx2 + k];
        arr[idx2 + k] = tmp;
      }
    }
    attr.needsUpdate = true;
  }
}

/**
 * Normalizes a BufferGeometry into a clean non-indexed clone transformed by `matrix`,
 * retaining only the exact requested attribute set so `mergeGeometries` never fails.
 */
function prepareGeometryForMerge(
  src: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
  keepNormal: boolean,
  keepUv: boolean,
  keepColor: boolean,
): THREE.BufferGeometry | null {
  if (!src.attributes.position || src.attributes.position.count === 0) return null;

  const nonIdx = src.index ? src.toNonIndexed() : src.clone();

  // Strip morph targets and extra attributes that break BufferGeometryUtils.mergeGeometries
  nonIdx.morphAttributes = {};
  nonIdx.clearGroups();

  const posCount = nonIdx.attributes.position.count;
  const allowed = new Set<string>(['position']);
  if (keepNormal) allowed.add('normal');
  if (keepUv) allowed.add('uv');
  if (keepColor) allowed.add('color');

  for (const attrName of Object.keys(nonIdx.attributes)) {
    if (!allowed.has(attrName)) {
      nonIdx.deleteAttribute(attrName);
    }
  }

  // Dequantize any non-Float32Array (e.g. KHR_mesh_quantization Int16/Uint16) or InterleavedBufferAttribute
  // BEFORE applyMatrix4 so vertex transforms never truncate into integer buffers and mergeGeometries always matches!
  for (const attrName of allowed) {
    const attr = nonIdx.attributes[attrName];
    if (!attr) continue;
    const isColor = attrName === 'color';
    const targetItemSize = isColor ? 3 : attr.itemSize;
    const needsFloat =
      (attr as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ||
      !((attr as THREE.BufferAttribute).array instanceof Float32Array) ||
      (isColor && attr.itemSize !== 3);
    if (needsFloat) {
      const arr = new Float32Array(posCount * targetItemSize);
      for (let i = 0; i < posCount; i++) {
        arr[i * targetItemSize] = attr.getX(i);
        if (targetItemSize > 1) arr[i * targetItemSize + 1] = attr.getY(i);
        if (targetItemSize > 2) arr[i * targetItemSize + 2] = attr.getZ(i);
        if (targetItemSize > 3) arr[i * targetItemSize + 3] = attr.getW(i);
      }
      nonIdx.setAttribute(attrName, new THREE.BufferAttribute(arr, targetItemSize));
    }
  }

  if (keepUv && !nonIdx.attributes.uv) {
    nonIdx.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posCount * 2), 2));
  }
  if (keepColor && !nonIdx.attributes.color) {
    const white = new Float32Array(posCount * 3);
    white.fill(1.0);
    nonIdx.setAttribute('color', new THREE.BufferAttribute(white, 3));
  }

  nonIdx.applyMatrix4(matrix);

  // Negative-determinant transforms (mirrored wings/fins/fuselage halves) invert triangle winding when baked into a +1 det mesh!
  if (matrix.determinant() < 0) {
    flipGeometryWinding(nonIdx);
  }

  if (keepNormal && !nonIdx.attributes.normal) {
    nonIdx.computeVertexNormals();
  }

  return nonIdx;
}

/**
 * AAA 3D Technical-Artist Static Geometry Batcher:
 * Walks a static THREE.Group, buckets all eligible static child Meshes sharing the same
 * Material + Shadow/RenderOrder flags, bakes their exact local-to-root transforms, and
 * merges each bucket into ONE draw call via `mergeGeometries` with ZERO visual difference!
 */
export function mergeStaticSubtree(
  root: THREE.Object3D,
  options: MergeStaticOptions = {},
): MergeStaticResult {
  const {
    shouldSkip,
    freezeMatrices = true,
    bucketByShadow = true,
    minBucketSize = 2,
  } = options;

  root.updateMatrixWorld(true);
  _invRootMat.copy(root.matrixWorld).invert();

  interface BucketEntry {
    mesh: THREE.Mesh;
    relMatrix: THREE.Matrix4;
  }
  interface Bucket {
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    renderOrder: number;
    entries: BucketEntry[];
  }

  const buckets = new Map<string, Bucket>();

  const walk = (node: THREE.Object3D): void => {
    // CRITICAL: skip entire subtrees under hidden parent groups (e.g. retracted landing gear groups) or dynamic skip nodes!
    if (node !== root && (!node.visible || shouldSkip?.(node))) return;

    // Never merge InstancedMesh, SkinnedMesh, Line, Points, or hidden placeholder meshes
    const isPlainMesh =
      (node as THREE.Mesh).isMesh &&
      !(node as THREE.InstancedMesh).isInstancedMesh &&
      !(node as THREE.SkinnedMesh).isSkinnedMesh;

    if (isPlainMesh && node.visible) {
      const mesh = node as THREE.Mesh;
      // Only merge single-material non-morphed meshes with valid geometry
      if (
        !Array.isArray(mesh.material) &&
        mesh.material &&
        mesh.geometry &&
        mesh.geometry.attributes.position &&
        (!mesh.morphTargetInfluences || mesh.morphTargetInfluences.length === 0)
      ) {
        const mat = mesh.material;
        const key = bucketByShadow
          ? `${mat.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${mesh.renderOrder}`
          : `${mat.uuid}|${mesh.renderOrder}`;
        let b = buckets.get(key);
        if (!b) {
          b = {
            material: mat,
            castShadow: mesh.castShadow,
            receiveShadow: mesh.receiveShadow,
            renderOrder: mesh.renderOrder,
            entries: [],
          };
          buckets.set(key, b);
        }
        _relMat.multiplyMatrices(_invRootMat, mesh.matrixWorld);
        b.entries.push({
          mesh,
          relMatrix: _relMat.clone(),
        });
      }
    }

    // Snapshot children array before traversal
    const children = node.children;
    for (let i = 0; i < children.length; i++) {
      walk(children[i]);
    }
  };

  walk(root);

  let mergedMeshes = 0;
  let originalMeshes = 0;

  for (const bucket of buckets.values()) {
    if (bucket.entries.length < minBucketSize) continue;

    let anyNormal = false;
    let anyUv = false;
    let anyColor = false;
    for (const e of bucket.entries) {
      const g = e.mesh.geometry;
      if (g.attributes.normal) anyNormal = true;
      if (g.attributes.uv) anyUv = true;
      if (g.attributes.color) anyColor = true;
    }

    const prepared: THREE.BufferGeometry[] = [];
    const consumed: THREE.Mesh[] = [];

    for (const e of bucket.entries) {
      const prep = prepareGeometryForMerge(e.mesh.geometry, e.relMatrix, anyNormal, anyUv, anyColor);
      if (prep) {
        prepared.push(prep);
        consumed.push(e.mesh);
      }
    }

    if (prepared.length < minBucketSize) {
      for (const g of prepared) g.dispose();
      continue;
    }

    const mergedGeo = mergeGeometries(prepared, false);
    for (const g of prepared) g.dispose();
    if (!mergedGeo) continue;

    mergedGeo.computeBoundingSphere();

    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.renderOrder = bucket.renderOrder;
    mergedMesh.frustumCulled = true;
    if (freezeMatrices) {
      mergedMesh.updateMatrix();
      mergedMesh.matrixAutoUpdate = false;
    }

    root.add(mergedMesh);

    // Detach original static meshes (keep child groups if they still hold non-merged dynamic children!)
    for (const orig of consumed) {
      if (orig.children.length === 0) {
        orig.parent?.remove(orig);
      } else {
        // Rare case: mesh had dynamic children attached -> turn it into an invisible pivot
        orig.visible = false;
      }
    }

    mergedMeshes++;
    originalMeshes += consumed.length;
  }

  return {
    mergedMeshes,
    originalMeshes,
    drawCallsSaved: Math.max(0, originalMeshes - mergedMeshes),
  };
}

/**
 * Freezes matrixAutoUpdate on all static meshes & groups inside a subtree to eliminate
 * thousands of redundant CPU 4x4 matrix multiplications every frame.
 */
export function freezeStaticHierarchy(
  root: THREE.Object3D,
  shouldSkip?: (obj: THREE.Object3D) => boolean,
): void {
  root.updateMatrixWorld(true);
  const walk = (node: THREE.Object3D): void => {
    if (node !== root && shouldSkip?.(node)) return;
    if (node !== root) {
      node.updateMatrix();
      node.matrixAutoUpdate = false;
    }
    for (let i = 0; i < node.children.length; i++) {
      walk(node.children[i]);
    }
  };
  walk(root);
}

/**
 * Marks every BufferGeometry and Material inside a cached GLB template scene with `userData.sharedCache = true`
 * so `disposeDynamicRig()` never destroys shared GPU VBOs still referenced by live or future aircraft instances.
 */
export function markSubtreeSharedCache(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) {
      mesh.geometry.userData = mesh.geometry.userData ?? {};
      mesh.geometry.userData.sharedCache = true;
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m) {
          m.userData = m.userData ?? {};
          m.userData.sharedCache = true;
        }
      }
    }
  });
}

/**
 * Cleanly disposes geometries and non-shared materials of a removed dynamic rig (e.g., cleared enemy aircraft)
 * to prevent WebGL geometry/program memory leaks across waves and sortie restarts!
 */
export function disposeDynamicRig(
  root: THREE.Object3D,
  opts: { disposeGeometries?: boolean; disposeMaterials?: boolean } = {},
): void {
  const { disposeGeometries = true, disposeMaterials = true } = opts;
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (disposeGeometries && mesh.geometry && !mesh.geometry.userData?.sharedCache && !seenGeo.has(mesh.geometry)) {
      seenGeo.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    if (disposeMaterials && mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m && !m.userData?.sharedCache && !seenMat.has(m)) {
          seenMat.add(m);
          m.dispose();
        }
      }
    }
  });
}
