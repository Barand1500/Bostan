import * as THREE from 'three';
import { yawOf } from './layout';

/*
 * Reyon dönüşünün three.js tarafı (layout.js: toWorld). Raflar, tabelalar, ürünler ve etiketler reyonun kanonik
 * çerçevesinde (döndürülmemiş haliyle) kurulur; burada dünyaya çevrilir. Dönmemiş reyonda hiçbir şey yapılmaz.
 */

/** Kanonik geometriyi dünyaya taşıyan matris; dönmemiş reyonda null */
export function aisleMatrix(a) {
  if (!a?.rot) return null;
  return new THREE.Matrix4().makeTranslation(a.xc, 0, a.zf)
    .multiply(new THREE.Matrix4().makeRotationY(yawOf(a)))
    .multiply(new THREE.Matrix4().makeTranslation(-a.xc, 0, -a.zf));
}

/** Geometriyi reyonun dönüşüyle çevirir (aynı geometriyi döndürür) */
export function toAisle(g, a, m = aisleMatrix(a)) {
  if (m) g.applyMatrix4(m);
  return g;
}

/** Kanonik çerçevede kurulmuş bir nesneyi (grup) reyonun yerine oturtur */
export function placeInAisle(obj, a) {
  if (!a?.rot) return;
  const th = yawOf(a);
  const c = Math.cos(th);
  const s = Math.sin(th);
  // p = A - R·A (A: ön ucun ortası)
  obj.position.set(a.xc - (a.xc * c + a.zf * s), 0, a.zf - (-a.xc * s + a.zf * c));
  obj.rotation.set(0, th, 0);
  obj.updateMatrixWorld(true); // seçme ışını ilk karede de doğru yere çarpsın
}
