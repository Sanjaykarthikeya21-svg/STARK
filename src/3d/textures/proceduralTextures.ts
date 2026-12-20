import * as THREE from 'three';
import { PALETTE_RGB255, type PaletteToken } from '../../design/palette';

export interface ProceduralTextureSet {
  stoneAlbedo: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  stoneRoughness: THREE.CanvasTexture;
  woodAlbedo: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  metalBrushed: THREE.CanvasTexture;
  metalBump: THREE.CanvasTexture;
  terrainAlbedo: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  runeEmissive: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * Math.max(0, Math.min(1, t)));
}

function cssMix(a: PaletteToken, b: PaletteToken, t: number, alpha = 1): string {
  const ca = PALETTE_RGB255[a];
  const cb = PALETTE_RGB255[b];
  const r = lerpChannel(ca.r, cb.r, t);
  const g = lerpChannel(ca.g, cb.g, t);
  const bl = lerpChannel(ca.b, cb.b, t);
  return `rgba(${r}, ${g}, ${bl}, ${alpha})`;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for procedural texture.');
  }
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextureSet(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // 1. Mossy Sand Stone (Albedo, Bump, Roughness)
  const [stoneC, stoneCtx] = makeCanvas(256);
  const [stoneBC, stoneBCtx] = makeCanvas(256);
  const [stoneRC, stoneRCtx] = makeCanvas(256);

  stoneCtx.fillStyle = cssMix('sand', 'plum', 0.42);
  stoneCtx.fillRect(0, 0, 256, 256);
  stoneBCtx.fillStyle = cssMix('ivory', 'plum', 0.5);
  stoneBCtx.fillRect(0, 0, 256, 256);
  stoneRCtx.fillStyle = cssMix('ivory', 'plum', 0.22);
  stoneRCtx.fillRect(0, 0, 256, 256);

  // Subtle carved ashlar stone speckles & desaturated lavender moss patches
  for (let i = 0; i < 620; i += 1) {
    const x = hash2D(i, 1, 11) * 256;
    const y = hash2D(i, 2, 11) * 256;
    const rad = 2 + hash2D(i, 3, 11) * 14;
    const kind = hash2D(i, 4, 11);
    if (kind < 0.42) {
      stoneCtx.fillStyle = cssMix('sand', 'ivory', 0.28, 0.24);
      stoneBCtx.fillStyle = cssMix('white', 'ivory', 0.4, 0.16);
      stoneRCtx.fillStyle = cssMix('lavender', 'plum', 0.2, 0.14);
    } else if (kind < 0.72) {
      stoneCtx.fillStyle = cssMix('plum', 'lavender', 0.35, 0.22);
      stoneBCtx.fillStyle = cssMix('plum', 'lavender', 0.15, 0.2);
      stoneRCtx.fillStyle = cssMix('ivory', 'white', 0.5, 0.18);
    } else {
      // Desaturated lavender-sand lichen / moss reading cleanly in palette
      stoneCtx.fillStyle = cssMix('lavender', 'sand', 0.32, 0.2);
      stoneBCtx.fillStyle = cssMix('ivory', 'lavender', 0.3, 0.15);
      stoneRCtx.fillStyle = cssMix('white', 'ivory', 0.2, 0.25);
    }
    stoneCtx.beginPath();
    stoneCtx.arc(x, y, rad, 0, Math.PI * 2);
    stoneCtx.fill();

    stoneBCtx.beginPath();
    stoneBCtx.arc(x, y, rad * 0.8, 0, Math.PI * 2);
    stoneBCtx.fill();

    stoneRCtx.beginPath();
    stoneRCtx.arc(x, y, rad, 0, Math.PI * 2);
    stoneRCtx.fill();
  }

  // Chiselled edge bevel & fine micro-fissures
  stoneCtx.strokeStyle = cssMix('plum', 'lavender', 0.18, 0.42);
  stoneCtx.lineWidth = 2;
  stoneBCtx.strokeStyle = cssMix('plum', 'plum', 0, 0.65);
  stoneBCtx.lineWidth = 3;
  for (let i = 0; i < 16; i += 1) {
    const x0 = hash2D(i, 7, 23) * 256;
    const y0 = hash2D(i, 8, 23) * 256;
    const x1 = x0 + (hash2D(i, 9, 23) - 0.5) * 70;
    const y1 = y0 + (hash2D(i, 10, 23) - 0.5) * 70;
    stoneCtx.beginPath();
    stoneCtx.moveTo(x0, y0);
    stoneCtx.lineTo(x1, y1);
    stoneCtx.stroke();
    stoneBCtx.beginPath();
    stoneBCtx.moveTo(x0, y0);
    stoneBCtx.lineTo(x1, y1);
    stoneBCtx.stroke();
  }

  // 2. Ancient Timber / Chest Wood
  const [woodC, woodCtx] = makeCanvas(256);
  const [woodBC, woodBCtx] = makeCanvas(256);
  woodCtx.fillStyle = cssMix('plum', 'sand', 0.34);
  woodCtx.fillRect(0, 0, 256, 256);
  woodBCtx.fillStyle = cssMix('ivory', 'plum', 0.5);
  woodBCtx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 2) {
    const wave = Math.sin(y * 0.085) * 0.5 + 0.5;
    const noise = hash2D(y, 5, 31);
    const t = wave * 0.55 + noise * 0.45;
    woodCtx.fillStyle = cssMix('plum', 'sand', 0.16 + t * 0.38, 0.55);
    woodCtx.fillRect(0, y, 256, 2);
    woodBCtx.fillStyle = cssMix('plum', 'ivory', 0.25 + t * 0.5, 0.55);
    woodBCtx.fillRect(0, y, 256, 2);
  }
  // Plank seams
  for (let row = 0; row < 4; row += 1) {
    const sy = row * 64;
    woodCtx.fillStyle = cssMix('plum', 'plum', 0, 0.72);
    woodCtx.fillRect(0, sy, 256, 3);
    woodBCtx.fillStyle = cssMix('plum', 'plum', 0, 0.9);
    woodBCtx.fillRect(0, sy, 256, 4);
  }

  // 3. Brushed Lavender Metal (for padlock & chest bands)
  const [metalC, metalCtx] = makeCanvas(256);
  const [metalBC, metalBCtx] = makeCanvas(256);
  metalCtx.fillStyle = cssMix('lavender', 'plum', 0.22);
  metalCtx.fillRect(0, 0, 256, 256);
  metalBCtx.fillStyle = cssMix('ivory', 'plum', 0.5);
  metalBCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 420; i += 1) {
    const y = hash2D(i, 1, 59) * 256;
    const x = hash2D(i, 2, 59) * 256;
    const w = 36 + hash2D(i, 3, 59) * 110;
    const bright = hash2D(i, 4, 59) > 0.45;
    metalCtx.fillStyle = bright
      ? cssMix('lavender', 'ivory', 0.42, 0.22)
      : cssMix('plum', 'lavender', 0.3, 0.25);
    metalCtx.fillRect(x, y, w, 1.5);
    metalBCtx.fillStyle = bright
      ? cssMix('white', 'ivory', 0.3, 0.22)
      : cssMix('plum', 'lavender', 0.2, 0.22);
    metalBCtx.fillRect(x, y, w, 1.5);
  }

  // 4. Island Terrain (Sand / Plum / Lavender moss ground)
  const [terrC, terrCtx] = makeCanvas(256);
  const [terrBC, terrBCtx] = makeCanvas(256);
  terrCtx.fillStyle = cssMix('plum', 'lavender', 0.34);
  terrCtx.fillRect(0, 0, 256, 256);
  terrBCtx.fillStyle = cssMix('ivory', 'plum', 0.5);
  terrBCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 820; i += 1) {
    const x = hash2D(i, 1, 83) * 256;
    const y = hash2D(i, 2, 83) * 256;
    const r = 3 + hash2D(i, 3, 83) * 20;
    const pick = hash2D(i, 4, 83);
    if (pick < 0.45) {
      terrCtx.fillStyle = cssMix('plum', 'sand', 0.28, 0.18);
      terrBCtx.fillStyle = cssMix('ivory', 'plum', 0.3, 0.14);
    } else if (pick < 0.8) {
      terrCtx.fillStyle = cssMix('lavender', 'plum', 0.45, 0.22);
      terrBCtx.fillStyle = cssMix('plum', 'lavender', 0.3, 0.16);
    } else {
      terrCtx.fillStyle = cssMix('sand', 'lavender', 0.38, 0.16);
      terrBCtx.fillStyle = cssMix('white', 'ivory', 0.3, 0.12);
    }
    terrCtx.beginPath();
    terrCtx.arc(x, y, r, 0, Math.PI * 2);
    terrCtx.fill();
    terrBCtx.beginPath();
    terrBCtx.arc(x, y, r * 0.85, 0, Math.PI * 2);
    terrBCtx.fill();
  }

  // 5. Engraved Rune Glow Texture for the Padlock Face
  const [runeC, runeCtx] = makeCanvas(256);
  runeCtx.fillStyle = cssMix('plum', 'plum', 0, 1);
  runeCtx.fillRect(0, 0, 256, 256);
  runeCtx.translate(128, 128);

  // Outer carved circle ring
  runeCtx.strokeStyle = cssMix('lavender', 'ivory', 0.55, 0.85);
  runeCtx.lineWidth = 4;
  runeCtx.beginPath();
  runeCtx.arc(0, 0, 86, 0, Math.PI * 2);
  runeCtx.stroke();

  runeCtx.strokeStyle = cssMix('ivory', 'white', 0.5, 0.95);
  runeCtx.lineWidth = 2;
  runeCtx.beginPath();
  runeCtx.arc(0, 0, 74, 0, Math.PI * 2);
  runeCtx.stroke();

  // Radial rune ticks
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    runeCtx.strokeStyle =
      i % 3 === 0
        ? cssMix('white', 'ivory', 0.2, 0.95)
        : cssMix('lavender', 'ivory', 0.45, 0.72);
    runeCtx.lineWidth = i % 3 === 0 ? 4 : 2;
    runeCtx.beginPath();
    runeCtx.moveTo(Math.cos(a) * 62, Math.sin(a) * 62);
    runeCtx.lineTo(Math.cos(a) * (i % 3 === 0 ? 96 : 82), Math.sin(a) * (i % 3 === 0 ? 96 : 82));
    runeCtx.stroke();
  }

  // Central geometric keyhole rune
  runeCtx.strokeStyle = cssMix('ivory', 'white', 0.65, 1);
  runeCtx.lineWidth = 4;
  runeCtx.beginPath();
  runeCtx.moveTo(0, -48);
  runeCtx.lineTo(38, 0);
  runeCtx.lineTo(0, 48);
  runeCtx.lineTo(-38, 0);
  runeCtx.closePath();
  runeCtx.stroke();

  runeCtx.fillStyle = cssMix('white', 'ivory', 0.2, 1);
  runeCtx.beginPath();
  runeCtx.arc(0, -8, 12, 0, Math.PI * 2);
  runeCtx.fill();
  runeCtx.beginPath();
  runeCtx.moveTo(-6, -2);
  runeCtx.lineTo(6, -2);
  runeCtx.lineTo(10, 28);
  runeCtx.lineTo(-10, 28);
  runeCtx.closePath();
  runeCtx.fill();

  // 6. Soft Contact Shadow Radial Plane
  const [shadowC, shadowCtx] = makeCanvas(128);
  const grad = shadowCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, cssMix('plum', 'plum', 0, 0.78));
  grad.addColorStop(0.55, cssMix('plum', 'plum', 0, 0.36));
  grad.addColorStop(1, cssMix('plum', 'plum', 0, 0));
  shadowCtx.fillStyle = grad;
  shadowCtx.fillRect(0, 0, 128, 128);

  const stoneAlbedo = configureTexture(stoneC, true, aniso, 1, 1);
  const stoneBump = configureTexture(stoneBC, false, aniso, 1, 1);
  const stoneRoughness = configureTexture(stoneRC, false, aniso, 1, 1);
  const woodAlbedo = configureTexture(woodC, true, aniso, 1.5, 1.5);
  const woodBump = configureTexture(woodBC, false, aniso, 1.5, 1.5);
  const metalBrushed = configureTexture(metalC, true, aniso, 1, 1);
  const metalBump = configureTexture(metalBC, false, aniso, 1, 1);
  const terrainAlbedo = configureTexture(terrC, true, aniso, 8, 8);
  const terrainBump = configureTexture(terrBC, false, aniso, 8, 8);
  const runeEmissive = configureTexture(runeC, true, aniso, 1, 1);
  runeEmissive.wrapS = THREE.ClampToEdgeWrapping;
  runeEmissive.wrapT = THREE.ClampToEdgeWrapping;

  const contactShadow = configureTexture(shadowC, true, aniso, 1, 1);
  contactShadow.wrapS = THREE.ClampToEdgeWrapping;
  contactShadow.wrapT = THREE.ClampToEdgeWrapping;

  return {
    stoneAlbedo,
    stoneBump,
    stoneRoughness,
    woodAlbedo,
    woodBump,
    metalBrushed,
    metalBump,
    terrainAlbedo,
    terrainBump,
    runeEmissive,
    contactShadow,
    dispose: () => {
      stoneAlbedo.dispose();
      stoneBump.dispose();
      stoneRoughness.dispose();
      woodAlbedo.dispose();
      woodBump.dispose();
      metalBrushed.dispose();
      metalBump.dispose();
      terrainAlbedo.dispose();
      terrainBump.dispose();
      runeEmissive.dispose();
      contactShadow.dispose();
    },
  };
}
