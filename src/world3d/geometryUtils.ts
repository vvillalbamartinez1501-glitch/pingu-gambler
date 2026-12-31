import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Freezes local matrices on a static object (or subtree) so Three.js
 * does not recompute matrix transforms for unchanging geometry every frame.
 */
export function freezeStaticObject(obj: THREE.Object3D): void {
  obj.updateMatrix();
  obj.matrixAutoUpdate = false;
}

export function freezeStaticSubtree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    obj.updateMatrix();
    obj.matrixAutoUpdate = false;
  });
}

/**
 * Clones a geometry, applies an optional transform matrix, normalizes to non-indexed
 * with consistent attributes (position, normal, uv), and returns it ready for merging.
 */
export function prepGeoForMerge(
  source: THREE.BufferGeometry,
  matrix?: THREE.Matrix4,
  vertexColor?: THREE.ColorRepresentation
): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source.clone();
  if (matrix) {
    g.applyMatrix4(matrix);
  }
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  // Strip unused attributes if any, keep position + normal (+ uv if present)
  if (vertexColor !== undefined) {
    const count = g.getAttribute('position').count;
    const col = new THREE.Color(vertexColor);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    // Vertex-colored merged meshes don't need UVs
    g.deleteAttribute('uv');
  }
  return g;
}

/**
 * Safely merges an array of BufferGeometries and disposes all intermediate clones.
 */
export function mergeAndDispose(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // Ensure consistent attribute set (all have or don't have uv/color)
  const allHaveUv = geometries.every((g) => g.getAttribute('uv') !== undefined);
  if (!allHaveUv) {
    for (const g of geometries) {
      if (g.getAttribute('uv')) g.deleteAttribute('uv');
    }
  }
  const merged = mergeGeometries(geometries, false);
  for (const g of geometries) {
    g.dispose();
  }
  if (!merged) {
    throw new Error('Failed to merge geometries');
  }
  return merged;
}

/**
 * Helper to compose a Matrix4 from position, euler rotation, and scale without
 * cluttering call sites.
 */
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();

export function makeMatrix(
  px = 0,
  py = 0,
  pz = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1
): THREE.Matrix4 {
  _pos.set(px, py, pz);
  _euler.set(rx, ry, rz);
  _quat.setFromEuler(_euler);
  _scale.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_pos, _quat, _scale);
}

/**
 * Batch collector for merging static meshes that share the same Material.
 * Turns dozens of static meshes (walls, columns, trim, chairs, frames) into 1 draw call per material.
 */
export class StaticMeshBatcher {
  private readonly buckets = new Map<
    THREE.Material,
    { geos: THREE.BufferGeometry[]; castShadow: boolean; receiveShadow: boolean }
  >();

  public add(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    matrix: THREE.Matrix4,
    castShadow = false,
    receiveShadow = false
  ): void {
    let bucket = this.buckets.get(material);
    if (!bucket) {
      bucket = { geos: [], castShadow, receiveShadow };
      this.buckets.set(material, bucket);
    } else {
      bucket.castShadow = bucket.castShadow || castShadow;
      bucket.receiveShadow = bucket.receiveShadow || receiveShadow;
    }
    bucket.geos.push(prepGeoForMerge(geometry, matrix));
  }

  public buildInto(parent: THREE.Object3D): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    for (const [material, bucket] of this.buckets.entries()) {
      if (bucket.geos.length === 0) continue;
      const merged = mergeAndDispose(bucket.geos);
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = bucket.receiveShadow;
      freezeStaticObject(mesh);
      parent.add(mesh);
      meshes.push(mesh);
    }
    this.buckets.clear();
    return meshes;
  }
}
