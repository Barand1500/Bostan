import * as THREE from 'three';
import * as art from './art';

/*
 * Ayarlar > 3D Mağaza temasının sahneye uygulanması: duvar ve tavan rengi, zemin türü ve rengi,
 * ışık havası (ışık rengi ve gücü, sis, gökyüzü). resolveTheme() çıktısıyla çalışır (utils/magaza3d.js).
 * Hem kurulumda hem canlı önizlemede kullanılır: malzemeler yeniden kurulmaz, yalnızca değerleri değişir.
 */

// Zemin malzemesi: cilalı beton biraz parlar, parke ve karo yumuşak kalır
export const FLOOR_LOOK = {
  karo: { roughness: 0.62, env: 0.5 },
  parke: { roughness: 0.56, env: 0.45 },
  beton: { roughness: 0.4, env: 0.7 },
  mozaik: { roughness: 0.5, env: 0.55 },
};

/*
 * Işık havası. fog: sis ve arka plan (uzaktaki zemin bu renge yumuşakça kaybolur);
 * lamp: tavandaki ışık şeritleri; sun: yönlü ışığın rengi, gücü ve konumu.
 */
export const MOODS = {
  gunduz: { hemi: [0xffffff, 0xece6db, 0.95], sun: [0xffffff, 0.9, [-6, 14, 9]], fog: 0xf1eee8, env: 0.8, exposure: 1.02, lamp: 0xffffff },
  sicak: { hemi: [0xfff3e3, 0xeadcc8, 0.93], sun: [0xffe4bf, 0.86, [-8, 12, 8]], fog: 0xf3ebe0, env: 0.74, exposure: 1.01, lamp: 0xfff1dc },
  aksam: { hemi: [0xffeedd, 0xdccbb8, 0.84], sun: [0xffbe8a, 0.62, [-14, 6, 7]], fog: 0xe8ddd0, env: 0.66, exposure: 0.99, lamp: 0xffe9c9 },
};

const floorTex = (th, aniso) => {
  const t = new THREE.CanvasTexture(art.themeFloorCanvas(th.floor, th.floorColor));
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
};

const skyTex = (mood) => {
  const t = new THREE.CanvasTexture(art.themeSkyCanvas(mood));
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
};

/** Kurulumda: zemin ve gökyüzü dokuları (world.js) */
export function themeTextures(th, aniso) {
  return { floor: floorTex(th, aniso), sky: skyTex(th.light) };
}

/**
 * Duvar, tavan, zemin, tavan ışıkları ve gökyüzü. world: buildWorld() çıktısı ({ materials, floor, sky }).
 * Doku yalnızca zemin türü/rengi ya da ışık havası değişince yeniden çizilir; eskisi bırakılır.
 */
export function applyWorldTheme(world, th, aniso = 4) {
  const M = world.materials;
  M.wall?.color.set(th.wall);
  M.ceiling?.color.set(th.ceiling);
  const mood = MOODS[th.light] || MOODS.gunduz;
  M.light?.color.setHex(mood.lamp);
  const fm = world.floor?.material;
  if (fm) {
    const key = `${th.floor}|${th.floorColor}`;
    if (world.floorKey !== key) {
      const old = fm.map;
      fm.map = floorTex(th, aniso);
      old?.dispose();
      world.floorKey = key;
    }
    const look = FLOOR_LOOK[th.floor] || FLOOR_LOOK.karo;
    fm.roughness = look.roughness;
    fm.envMapIntensity = look.env;
    fm.needsUpdate = true;
  }
  const sm = world.sky?.material;
  if (sm && world.skyKey !== th.light) {
    const old = sm.map;
    sm.map = skyTex(th.light);
    old?.dispose();
    sm.needsUpdate = true;
    world.skyKey = th.light;
  }
}

/** Işık havası: yarımküre ve yönlü ışık, sis, arka plan, ortam yansıması ve pozlama (engine.js) */
export function applyLightMood(eng, mood) {
  const m = MOODS[mood] || MOODS.gunduz;
  if (eng.hemi) {
    eng.hemi.color.setHex(m.hemi[0]);
    eng.hemi.groundColor.setHex(m.hemi[1]);
    eng.hemi.intensity = m.hemi[2];
  }
  if (eng.sun) {
    eng.sun.color.setHex(m.sun[0]);
    eng.sun.intensity = m.sun[1];
    eng.sun.position.set(...m.sun[2]);
  }
  const s = eng.scene;
  if (s.background?.isColor) s.background.setHex(m.fog); else s.background = new THREE.Color(m.fog);
  s.fog?.color.setHex(m.fog);
  s.environmentIntensity = m.env;
  eng.renderer.toneMappingExposure = m.exposure;
}
