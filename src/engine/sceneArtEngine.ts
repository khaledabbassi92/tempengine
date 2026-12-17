import { INTERNAL_H as H, INTERNAL_W as W } from './config';
import {
  SeededRandom,
  approach,
  clamp,
  createOffscreenCanvas,
  createRadialGlowCanvas,
  createVignetteCanvas,
  hashString,
} from './gfx';
import type {
  LightingMode,
  ParticleMode,
  ScenePresentation,
  StorySceneDef,
} from './storyRuntime';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  speed: number;
}

export class SceneArtEngine {
  private time = 0;
  private mouseX = W * 0.5;
  private mouseY = H * 0.45;
  private smoothMouseX = W * 0.5;
  private smoothMouseY = H * 0.45;
  private camX = 0;
  private camY = 0;
  private shakeX = 0;
  private shakeY = 0;
  private currentShake = 0;

  private blinkTimer = 4.5;
  private isBlinking = false;
  private blinkDuration = 0;

  private cachedKey = '';
  private baseCanvas: HTMLCanvasElement | null = null;
  private secretCanvas: HTMLCanvasElement | null = null;
  private loadedImages = new Map<string, HTMLImageElement | 'loading' | 'failed'>();

  private vignetteBase = createVignetteCanvas(W, H, 70, 235, [0.5, 0.48], 1.55);
  private flashlightGlow = createRadialGlowCanvas(260, [220, 228, 215], 0.92, 1.35);
  private redBeaconGlow = createRadialGlowCanvas(280, [200, 25, 22], 0.8, 1.8);
  private tealGlow = createRadialGlowCanvas(240, [110, 165, 150], 0.75, 1.8);
  private amberGlow = createRadialGlowCanvas(220, [215, 155, 75], 0.75, 1.8);

  private darknessBuffer = createOffscreenCanvas(W, H);
  private particles: Particle[] = [];
  private particleMode: ParticleMode = 'dust';
  private rng = new SeededRandom(9001);

  public secretDiscovered = false;
  private secretRevealAlpha = 0;

  public resetForScene(sceneKey: string, scene: StorySceneDef, storyId: string): void {
    const p = scene.presentation ?? {};
    const env = this.resolveEnvironment(sceneKey, scene);
    const cacheId = `${storyId}:${sceneKey}:${env}`;

    this.secretDiscovered = false;
    this.secretRevealAlpha = 0;
    this.blinkTimer = 3.2 + Math.random() * 3.5;
    this.isBlinking = false;

    if (this.cachedKey !== cacheId) {
      this.cachedKey = cacheId;
      this.buildProceduralBackdrop(env, p);
    }

    const desiredParticles = p.particles ?? this.defaultParticlesForEnv(env);
    this.initParticles(desiredParticles);

    if (scene.background) {
      const imgKey = `${storyId}/${scene.background}`;
      if (!this.loadedImages.has(imgKey)) {
        this.loadedImages.set(imgKey, 'loading');
        const img = new Image();
        img.onload = () => this.loadedImages.set(imgKey, img);
        img.onerror = () => this.loadedImages.set(imgKey, 'failed');
        img.src = `/assets/stories/${imgKey}`;
      }
    }
  }

  public addShake(amount: number): void {
    this.currentShake = Math.max(this.currentShake, amount);
  }

  public setPointer(x: number, y: number): void {
    this.mouseX = clamp(x, 0, W);
    this.mouseY = clamp(y, 0, H);
  }

  private resolveEnvironment(sceneKey: string, scene: StorySceneDef): string {
    if (scene.presentation?.environment) return scene.presentation.environment;
    if (scene.background) {
      return scene.background.replace(/\.(jpg|jpeg|png|webp)$/i, '').toLowerCase();
    }
    return sceneKey.toLowerCase();
  }

  private defaultParticlesForEnv(env: string): ParticleMode {
    if (env.includes('courtyard') || env.includes('gate')) return 'upward_rain';
    if (env.includes('chapel') || env.includes('crypt') || env.includes('door')) return 'embers';
    if (env.includes('woods') || env.includes('tunnel')) return 'spores';
    if (env.includes('ending')) return 'ash';
    return 'dust';
  }

  private initParticles(mode: ParticleMode): void {
    this.particleMode = mode;
    this.particles = [];
    if (mode === 'none') return;
    const count = mode === 'upward_rain' ? 110 : mode === 'embers' ? 55 : 65;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: Math.random() * W,
        y: Math.random() * H,
        vx:
          mode === 'upward_rain'
            ? -18 + Math.random() * 10
            : -8 + Math.random() * 16,
        vy:
          mode === 'upward_rain'
            ? -(340 + Math.random() * 260)
            : mode === 'embers'
              ? -(14 + Math.random() * 28)
              : mode === 'ash'
                ? 8 + Math.random() * 16
                : -4 + Math.random() * 8,
        size: mode === 'upward_rain' ? 1.5 : 1 + Math.random() * 2.5,
        alpha: 0.2 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
        speed: 0.6 + Math.random() * 1.4,
      });
    }
  }

  private buildProceduralBackdrop(env: string, p: ScenePresentation): void {
    const pad = 64;
    const sw = W + pad * 2;
    const sh = H + pad * 2;
    const canvas = createOffscreenCanvas(sw, sh);
    const ctx = canvas.getContext('2d')!;

    const secret = createOffscreenCanvas(sw, sh);
    const sctx = secret.getContext('2d')!;

    const seed = hashString(env);
    const rng = new SeededRandom(seed);

    const bgHex = p.palette?.bg ?? '#070a0b';
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, sw, sh);

    // Subtle atmospheric radial gradient backdrop
    const atmos = ctx.createRadialGradient(sw * 0.52, sh * 0.42, 40, sw * 0.5, sh * 0.5, sw * 0.68);
    atmos.addColorStop(0, p.palette?.fog ?? 'rgba(28, 44, 42, 0.45)');
    atmos.addColorStop(0.55, 'rgba(10, 14, 15, 0.72)');
    atmos.addColorStop(1, 'rgba(2, 3, 4, 1)');
    ctx.fillStyle = atmos;
    ctx.fillRect(0, 0, sw, sh);

    // Architectural painting per environment
    if (env.includes('hospital') && !env.includes('hall')) {
      this.paintEmergencyWard(ctx, sctx, sw, sh, rng);
    } else if (env.includes('nurse') || env.includes('station')) {
      this.paintNurseStation(ctx, sctx, sw, sh, rng);
    } else if (env.includes('hall') || env.includes('corridor')) {
      this.paintHospitalHall(ctx, sctx, sw, sh, rng);
    } else if (env.includes('demon_close') || env.includes('contact')) {
      this.paintDemonClose(ctx, sctx, sw, sh, rng);
    } else if (env.includes('courtyard')) {
      this.paintCourtyard(ctx, sctx, sw, sh, rng);
    } else if (env.includes('ambulance')) {
      this.paintAmbulance(ctx, sctx, sw, sh, rng);
    } else if (env.includes('gate')) {
      this.paintGate(ctx, sctx, sw, sh, rng);
    } else if (env.includes('stairs')) {
      this.paintStairs(ctx, sctx, sw, sh, rng);
    } else if (env.includes('isolation')) {
      this.paintIsolation(ctx, sctx, sw, sh, rng);
    } else if (env.includes('tunnel')) {
      this.paintTunnel(ctx, sctx, sw, sh, rng);
    } else if (env.includes('woods')) {
      this.paintWoods(ctx, sctx, sw, sh, rng);
    } else if (env.includes('hut')) {
      this.paintHut(ctx, sctx, sw, sh, rng);
    } else if (env.includes('roof')) {
      this.paintRoof(ctx, sctx, sw, sh, rng);
    } else if (env.includes('chapel')) {
      this.paintChapel(ctx, sctx, sw, sh, rng);
    } else if (env.includes('crypt')) {
      this.paintCrypt(ctx, sctx, sw, sh, rng);
    } else if (env.includes('door') || env.includes('finale')) {
      this.paintStoneDoor(ctx, sctx, sw, sh, rng);
    } else if (env.includes('ending')) {
      this.paintEnding(ctx, sctx, sw, sh, env, rng);
    } else {
      this.paintGenericCorridor(ctx, sctx, sw, sh, rng);
    }

    // Organic grime & surface noise pass
    for (let i = 0; i < 420; i++) {
      const gx = rng.randrange(sw);
      const gy = rng.randrange(sh);
      const gr = rng.uniform(1, 5);
      ctx.fillStyle =
        rng.random() < 0.7
          ? `rgba(0, 0, 0, ${rng.uniform(0.08, 0.25)})`
          : `rgba(170, 185, 175, ${rng.uniform(0.02, 0.07)})`;
      ctx.fillRect(gx, gy, gr, gr * 0.7);
    }

    this.baseCanvas = canvas;
    this.secretCanvas = secret;
  }

  private paintPerspectiveRoom(
    ctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    vpx: number,
    vpy: number,
    wallCol: string,
    floorCol: string,
    trimCol: string,
  ): void {
    const bw = 320;
    const bh = 210;
    const x0 = vpx - bw / 2;
    const y0 = vpy - bh / 2;
    const x1 = vpx + bw / 2;
    const y1 = vpy + bh / 2;

    // Ceiling
    ctx.fillStyle = '#090c0c';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(sw, 0);
    ctx.lineTo(x1, y0);
    ctx.lineTo(x0, y0);
    ctx.closePath();
    ctx.fill();

    // Floor
    ctx.fillStyle = floorCol;
    ctx.beginPath();
    ctx.moveTo(0, sh);
    ctx.lineTo(sw, sh);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x0, y1);
    ctx.closePath();
    ctx.fill();

    // Left / Right walls
    ctx.fillStyle = wallCol;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(x0, y0);
    ctx.lineTo(x0, y1);
    ctx.lineTo(0, sh);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(sw, 0);
    ctx.lineTo(x1, y0);
    ctx.lineTo(x1, y1);
    ctx.lineTo(sw, sh);
    ctx.closePath();
    ctx.fill();

    // Back wall
    ctx.fillStyle = '#0d1313';
    ctx.fillRect(x0, y0, bw, bh);

    // Architectural perspective lines
    ctx.strokeStyle = trimCol;
    ctx.lineWidth = 2;
    ctx.strokeRect(x0, y0, bw, bh);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(x0, y0);
    ctx.moveTo(sw, 0);
    ctx.lineTo(x1, y0);
    ctx.moveTo(0, sh);
    ctx.lineTo(x0, y1);
    ctx.moveTo(sw, sh);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  private paintEmergencyWard(
    ctx: CanvasRenderingContext2D,
    sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    rng: SeededRandom,
  ): void {
    this.paintPerspectiveRoom(ctx, sw, sh, sw * 0.56, sh * 0.44, '#141e1d', '#11100f', '#22312e');
    // Double hospital doors at far end
    const dx = sw * 0.56 - 78;
    const dy = sh * 0.44 - 75;
    ctx.fillStyle = '#1b2625';
    ctx.fillRect(dx, dy, 156, 180);
    ctx.fillStyle = '#070b0b';
    ctx.fillRect(dx + 14, dy + 22, 54, 62);
    ctx.fillRect(dx + 88, dy + 22, 54, 62);

    // Empty hospital beds (silhouettes)
    for (const bx of [sw * 0.24, sw * 0.78]) {
      ctx.fillStyle = '#0a0d0e';
      ctx.fillRect(bx - 70, sh * 0.58, 140, 26);
      ctx.fillRect(bx - 64, sh * 0.53, 12, 65);
      ctx.fillRect(bx + 52, sh * 0.55, 10, 60);
      // Hanging IV drip stand
      ctx.strokeStyle = '#1e2726';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx + 85, sh * 0.36);
      ctx.lineTo(bx + 85, sh * 0.68);
      ctx.stroke();
    }

    // Secret hidden behind door glass: faint pale hand & eyes
    sctx.fillStyle = 'rgba(170, 195, 185, 0.45)';
    sctx.beginPath();
    sctx.ellipse(dx + 41, dy + 52, 12, 16, 0, 0, Math.PI * 2);
    sctx.fill();
    sctx.fillStyle = 'rgba(190, 30, 30, 0.85)';
    sctx.fillRect(dx + 36, dy + 48, 3, 3);
    sctx.fillRect(dx + 44, dy + 48, 3, 3);
    void rng;
  }

  private paintNurseStation(
    ctx: CanvasRenderingContext2D,
    sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    rng: SeededRandom,
  ): void {
    this.paintPerspectiveRoom(ctx, sw, sh, sw * 0.48, sh * 0.45, '#131919', '#141210', '#242e2c');
    // Overturned desk & cracked observation glass
    ctx.fillStyle = '#191d1c';
    ctx.fillRect(sw * 0.25, sh * 0.54, sw * 0.48, 145);
    ctx.strokeStyle = '#2e3836';
    ctx.lineWidth = 2;
    ctx.strokeRect(sw * 0.28, sh * 0.24, sw * 0.42, 195);

    // Dead CRT monitor & radio box
    ctx.fillStyle = '#090b0c';
    ctx.fillRect(sw * 0.35, sh * 0.44, 98, 72);
    ctx.fillStyle = '#132422';
    ctx.fillRect(sw * 0.35 + 8, sh * 0.44 + 8, 82, 52);

    // Radio unit with red LED
    ctx.fillStyle = '#1b1d1c';
    ctx.fillRect(sw * 0.56, sh * 0.48, 76, 40);
    ctx.fillStyle = '#c82828';
    ctx.beginPath();
    ctx.arc(sw * 0.56 + 14, sh * 0.48 + 14, 3, 0, Math.PI * 2);
    ctx.fill();

    // Hidden cracked photograph & brass key glint on drawer
    sctx.fillStyle = 'rgba(215, 185, 120, 0.7)';
    sctx.fillRect(sw * 0.48, sh * 0.58, 22, 8);
    sctx.fillStyle = 'rgba(210, 200, 185, 0.65)';
    sctx.fillRect(sw * 0.52, sh * 0.57, 30, 38);
    void rng;
  }

  private paintHospitalHall(
    ctx: CanvasRenderingContext2D,
    sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    rng: SeededRandom,
  ): void {
    this.paintPerspectiveRoom(ctx, sw, sh, sw * 0.58, sh * 0.44, '#131d1b', '#141210', '#23322f');
    // Side doors & floor tiles
    for (let i = 1; i <= 5; i++) {
      const k = i / 6;
      const lx = sw * 0.58 * k;
      ctx.strokeStyle = 'rgba(35, 45, 42, 0.65)';
      ctx.beginPath();
      ctx.moveTo(lx, sh * (0.2 + k * 0.15));
      ctx.lineTo(lx, sh * (0.85 - k * 0.25));
      ctx.stroke();
    }
    // Security monitor reflection on right wall
    ctx.fillStyle = '#080b0b';
    ctx.fillRect(sw * 0.76, sh * 0.28, 130, 90);
    ctx.fillStyle = '#152523';
    ctx.fillRect(sw * 0.76 + 6, sh * 0.28 + 6, 118, 78);

    // Hidden figure standing in monitor reflection
    sctx.fillStyle = 'rgba(5, 5, 7, 0.9)';
    sctx.beginPath();
    sctx.ellipse(sw * 0.76 + 65, sh * 0.28 + 32, 14, 19, 0, 0, Math.PI * 2);
    sctx.fill();
    sctx.fillRect(sw * 0.76 + 48, sh * 0.28 + 50, 34, 34);
    sctx.fillStyle = 'rgba(195, 25, 25, 0.9)';
    sctx.fillRect(sw * 0.76 + 59, sh * 0.28 + 29, 3, 3);
    sctx.fillRect(sw * 0.76 + 68, sh * 0.28 + 29, 3, 3);
    void rng;
  }

  private paintDemonClose(
    ctx: CanvasRenderingContext2D,
    sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    rng: SeededRandom,
  ): void {
    ctx.fillStyle = '#040405';
    ctx.fillRect(0, 0, sw, sh);
    const rad = ctx.createRadialGradient(sw * 0.5, sh * 0.42, 20, sw * 0.5, sh * 0.42, sw * 0.45);
    rad.addColorStop(0, 'rgba(72, 12, 14, 0.55)');
    rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, sw, sh);

    // Subtle shifting face contours in darkness
    sctx.strokeStyle = 'rgba(175, 40, 40, 0.4)';
    sctx.lineWidth = 2;
    sctx.beginPath();
    sctx.ellipse(sw * 0.5, sh * 0.4, 95, 130, 0, 0, Math.PI * 2);
    sctx.stroke();
    void rng;
  }

  private paintCourtyard(
    ctx: CanvasRenderingContext2D,
    sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    rng: SeededRandom,
  ): void {
    // Storm sky
    const sky = ctx.createLinearGradient(0, 0, 0, sh * 0.65);
    sky.addColorStop(0, '#040709');
    sky.addColorStop(1, '#101a1c');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, sw, sh * 0.65);

    // Wet asphalt
    ctx.fillStyle = '#0b0e10';
    ctx.fillRect(0, sh * 0.62, sw, sh * 0.38);

    // Leaning dark trees along horizon
    ctx.fillStyle = '#040607';
    for (let i = 0; i < 24; i++) {
      const tx = (i / 23) * sw + rng.uniform(-18, 18);
      const th = rng.uniform(160, 290);
      ctx.beginPath();
      ctx.moveTo(tx - 16, sh * 0.63);
      ctx.lineTo(tx + rng.uniform(-18, 18), sh * 0.63 - th);
      ctx.lineTo(tx + 18, sh * 0.63);
      ctx.closePath();
      ctx.fill();
    }

    // Abandoned car silhouettes
    ctx.fillStyle = '#080a0c';
    ctx.fillRect(sw * 0.14, sh * 0.57, 210, 62);
    ctx.fillRect(sw * 0.18, sh * 0.51, 120, 42);

    // Hidden eyes between the trees
    sctx.fillStyle = 'rgba(205, 35, 35, 0.85)';
    sctx.beginPath();
    sctx.arc(sw * 0.78, sh * 0.48, 3, 0, Math.PI * 2);
    sctx.arc(sw * 0.78 + 14, sh * 0.48, 3, 0, Math.PI * 2);
    sctx.fill();
  }

  private paintAmbulance(
    ctx: CanvasRenderingContext2D,
    sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    rng: SeededRandom,
  ): void {
    this.paintPerspectiveRoom(ctx, sw, sh, sw * 0.5, sh * 0.48, '#17191a', '#121314', '#2c3133');
    // Rear double window frame looking out into night
    ctx.fillStyle = '#05080a';
    ctx.fillRect(sw * 0.36, sh * 0.28, sw * 0.28, 175);
    // Straps hanging from ceiling
    ctx.strokeStyle = '#332d28';
    ctx.lineWidth = 4;
    for (const sx of [sw * 0.42, sw * 0.58]) {
      ctx.beginPath();
      ctx.moveTo(sx, sh * 0.12);
      ctx.lineTo(sx + 8, sh * 0.34);
      ctx.stroke();
    }
    // Flare gun glint under bench
    sctx.fillStyle = 'rgba(210, 80, 45, 0.8)';
    sctx.fillRect(sw * 0.65, sh * 0.74, 38, 14);
    void rng;
  }

  private paintGate(
    ctx: CanvasRenderingContext2D,
    sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    rng: SeededRandom,
  ): void {
    ctx.fillStyle = '#050809';
    ctx.fillRect(0, 0, sw, sh);
    // Guard tower silhouette
    ctx.fillStyle = '#0a0e10';
    ctx.fillRect(sw * 0.72, sh * 0.16, 110, 320);
    ctx.fillStyle = '#182422';
    ctx.fillRect(sw * 0.72 + 18, sh * 0.19, 74, 48);

    // Chain-link bars
    ctx.strokeStyle = '#1e2426';
    ctx.lineWidth = 3;
    for (let x = 80; x < sw - 80; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, sh * 0.22);
      ctx.lineTo(x, sh * 0.86);
      ctx.stroke();
    }
    // Silhouette in guard tower window
    sctx.fillStyle = 'rgba(5, 5, 6, 0.95)';
    sctx.beginPath();
    sctx.arc(sw * 0.72 + 55, sh * 0.19 + 22, 12, 0, Math.PI * 2);
    sctx.fill();
    sctx.fillRect(sw * 0.72 + 39, sh * 0.19 + 34, 32, 24);
    void rng;
  }

  private paintStairs(
    ctx: CanvasRenderingContext2D,
    sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    rng: SeededRandom,
  ): void {
    ctx.fillStyle = '#08090a';
    ctx.fillRect(0, 0, sw, sh);
    // Concrete steps descending
    for (let i = 0; i < 12; i++) {
      const y = sh * 0.34 + i * 32;
      const w = sw * (0.3 + i * 0.05);
      ctx.fillStyle = `rgb(${22 - i}, ${22 - i}, ${24 - i})`;
      ctx.fillRect(sw * 0.5 - w / 2, y, w, 24);
    }
    // Handrail
    ctx.strokeStyle = '#2c2f30';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(sw * 0.24, sh * 0.88);
    ctx.lineTo(sw * 0.42, sh * 0.34);
    ctx.stroke();

    // Hidden wall graffiti revealed by flashlight: NOT A PRISON
    sctx.save();
    sctx.font = 'bold 28px "IBM Plex Mono", monospace';
    sctx.fillStyle = 'rgba(175, 32, 32, 0.78)';
    sctx.translate(sw * 0.16, sh * 0.42);
    sctx.rotate(-0.07);
    sctx.fillText('NOT A PRISON', 0, 0);
    sctx.restore();
    void rng;
  }

  private paintIsolation(
    ctx: CanvasRenderingContext2D,
    sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    rng: SeededRandom,
  ): void {
    this.paintPerspectiveRoom(ctx, sw, sh, sw * 0.5, sh * 0.46, '#131819', '#0e1112', '#263133');
    // Mirrors along walls + central facing mirror
    ctx.fillStyle = '#090e10';
    ctx.fillRect(sw * 0.42, sh * 0.22, sw * 0.16, 220);
    ctx.strokeStyle = '#475557';
    ctx.lineWidth = 3;
    ctx.strokeRect(sw * 0.42, sh * 0.22, sw * 0.16, 220);

    // Metal box beneath mirror
    ctx.fillStyle = '#1b2021';
    ctx.fillRect(sw * 0.46, sh * 0.62, 100, 44);

    // Hidden smiling reflection behind player in the mirror
    sctx.fillStyle = 'rgba(190, 205, 200, 0.45)';
    sctx.beginPath();
    sctx.ellipse(sw * 0.5, sh * 0.36, 26, 36, 0, 0, Math.PI * 2);
    sctx.fill();
    sctx.strokeStyle = 'rgba(180, 22, 22, 0.85)';
    sctx.lineWidth = 3;
    sctx.beginPath();
    sctx.arc(sw * 0.5, sh * 0.37, 13, 0.2, Math.PI - 0.2);
    sctx.stroke();
    void rng;
  }

  private paintTunnel(
    ctx: CanvasRenderingContext2D,
    sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    rng: SeededRandom,
  ): void {
    ctx.fillStyle = '#040606';
    ctx.fillRect(0, 0, sw, sh);
    // Concentric wet tunnel rings
    for (let i = 0; i < 12; i++) {
      const r = 460 - i * 34;
      ctx.strokeStyle = `rgba(38, 52, 50, ${0.18 + i * 0.03})`;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(sw * 0.5, sh * 0.48, r, Math.PI, 0);
      ctx.stroke();
    }
    // Wet reflection water line
    ctx.fillStyle = '#081011';
    ctx.fillRect(0, sh * 0.68, sw, sh * 0.32);

    // Hidden tallies inside tunnel wall
    sctx.strokeStyle = 'rgba(165, 160, 150, 0.5)';
    sctx.lineWidth = 2;
    for (let i = 0; i < 15; i++) {
      const x = sw * 0.22 + i * 8;
      sctx.beginPath();
      sctx.moveTo(x, sh * 0.45);
      sctx.lineTo(x, sh * 0.49);
      sctx.stroke();
    }
    void rng;
  }

  private paintWoods(
    ctx: CanvasRenderingContext2D,
    sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    rng: SeededRandom,
  ): void {
    ctx.fillStyle = '#040608';
    ctx.fillRect(0, 0, sw, sh);
    // Distant hospital glowing windows like watchful eyes
    ctx.fillStyle = 'rgba(145, 185, 165, 0.45)';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(sw * 0.42 + i * 26, sh * 0.46, 12, 18);
    }
    // Leaning pine trunks
    ctx.fillStyle = '#030405';
    for (let i = 0; i < 20; i++) {
      const x = (i / 19) * sw;
      const lean = (x < sw * 0.5 ? 1 : -1) * rng.uniform(25, 80);
      ctx.beginPath();
      ctx.moveTo(x - 22, sh);
      ctx.lineTo(x + lean, 0);
      ctx.lineTo(x + lean + 20, 0);
      ctx.lineTo(x + 22, sh);
      ctx.closePath();
      ctx.fill();
    }
    // Eyes in trees
    sctx.fillStyle = 'rgba(205, 40, 35, 0.85)';
    sctx.fillRect(sw * 0.26, sh * 0.42, 4, 4);
    sctx.fillRect(sw * 0.26 + 14, sh * 0.42, 4, 4);
  }

  private paintHut(
    ctx: CanvasRenderingContext2D,
    sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    rng: SeededRandom,
  ): void {
    this.paintPerspectiveRoom(ctx, sw, sh, sw * 0.5, sh * 0.45, '#17120e', '#110d0a', '#2b2119');
    // Wooden desk + cassette recorder
    ctx.fillStyle = '#1b140f';
    ctx.fillRect(sw * 0.34, sh * 0.58, sw * 0.32, 120);
    ctx.fillStyle = '#0c0d0e';
    ctx.fillRect(sw * 0.45, sh * 0.52, 110, 46);
    // Cassette reels
    ctx.strokeStyle = '#a89f91';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sw * 0.45 + 34, sh * 0.52 + 23, 9, 0, Math.PI * 2);
    ctx.arc(sw * 0.45 + 76, sh * 0.52 + 23, 9, 0, Math.PI * 2);
    ctx.stroke();

    sctx.fillStyle = 'rgba(215, 200, 175, 0.65)';
    sctx.font = '14px "IBM Plex Mono", monospace';
    sctx.fillText('TOMORROW', sw * 0.45 + 16, sh * 0.52 - 12);
    void rng;
  }

  private paintRoof(
    ctx: CanvasRenderingContext2D,
    sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    rng: SeededRandom,
  ): void {
    const sky = ctx.createLinearGradient(0, 0, 0, sh * 0.72);
    sky.addColorStop(0, '#040608');
    sky.addColorStop(1, '#121a20');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, sw, sh * 0.72);
    ctx.fillStyle = '#0c0e10';
    ctx.fillRect(0, sh * 0.72, sw, sh * 0.28);
    // Parapet & ventilation units
    ctx.fillStyle = '#07090b';
    ctx.fillRect(0, sh * 0.69, sw, 26);
    ctx.fillRect(sw * 0.14, sh * 0.56, 120, 95);
    // Helicopter silhouette in storm clouds
    sctx.fillStyle = 'rgba(180, 200, 210, 0.4)';
    sctx.beginPath();
    sctx.ellipse(sw * 0.65, sh * 0.22, 46, 18, 0, 0, Math.PI * 2);
    sctx.fill();
    void rng;
  }

  private paintChapel(
    ctx: CanvasRenderingContext2D,
    sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    rng: SeededRandom,
  ): void {
    ctx.fillStyle = '#070607';
    ctx.fillRect(0, 0, sw, sh);
    // Pointed gothic arch silhouette
    ctx.strokeStyle = '#292220';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(sw * 0.34, sh * 0.75);
    ctx.quadraticCurveTo(sw * 0.36, sh * 0.24, sw * 0.5, sh * 0.12);
    ctx.quadraticCurveTo(sw * 0.64, sh * 0.24, sw * 0.66, sh * 0.75);
    ctx.stroke();

    // Altar & ledger
    ctx.fillStyle = '#141110';
    ctx.fillRect(sw * 0.38, sh * 0.62, sw * 0.24, 105);
    ctx.fillStyle = '#2d241e';
    ctx.fillRect(sw * 0.46, sh * 0.58, 92, 24);

    // Underwater candles in font
    sctx.fillStyle = 'rgba(220, 165, 95, 0.7)';
    for (let i = 0; i < 4; i++) {
      sctx.beginPath();
      sctx.arc(sw * 0.43 + i * 42, sh * 0.55, 5, 0, Math.PI * 2);
      sctx.fill();
    }
    void rng;
  }

  private paintCrypt(
    ctx: CanvasRenderingContext2D,
    sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    rng: SeededRandom,
  ): void {
    ctx.fillStyle = '#050405';
    ctx.fillRect(0, 0, sw, sh);
    // Stone archway + sealed door
    ctx.fillStyle = '#141112';
    ctx.fillRect(sw * 0.38, sh * 0.2, sw * 0.24, sh * 0.58);
    ctx.strokeStyle = '#382a28';
    ctx.lineWidth = 4;
    ctx.strokeRect(sw * 0.38, sh * 0.2, sw * 0.24, sh * 0.58);

    // Three lock sigils: memory, blood, invitation
    for (const [lx, ly] of [
      [sw * 0.44, sh * 0.42],
      [sw * 0.5, sh * 0.35],
      [sw * 0.56, sh * 0.42],
    ]) {
      sctx.strokeStyle = 'rgba(185, 42, 38, 0.85)';
      sctx.lineWidth = 2;
      sctx.beginPath();
      sctx.arc(lx, ly, 14, 0, Math.PI * 2);
      sctx.stroke();
    }
    void rng;
  }

  private paintStoneDoor(
    ctx: CanvasRenderingContext2D,
    sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    rng: SeededRandom,
  ): void {
    ctx.fillStyle = '#040304';
    ctx.fillRect(0, 0, sw, sh);
    // Monolithic breathing door with crimson fissures
    ctx.fillStyle = '#141011';
    ctx.fillRect(sw * 0.32, sh * 0.12, sw * 0.36, sh * 0.78);
    ctx.strokeStyle = '#701818';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sw * 0.5, sh * 0.14);
    ctx.lineTo(sw * 0.48, sh * 0.42);
    ctx.lineTo(sw * 0.52, sh * 0.65);
    ctx.lineTo(sw * 0.5, sh * 0.88);
    ctx.stroke();

    sctx.fillStyle = 'rgba(185, 28, 28, 0.6)';
    sctx.fillRect(sw * 0.495, sh * 0.14, 4, sh * 0.74);
    void rng;
  }

  private paintEnding(
    ctx: CanvasRenderingContext2D,
    sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    env: string,
    rng: SeededRandom,
  ): void {
    if (env.includes('sealed')) {
      const grad = ctx.createLinearGradient(0, 0, 0, sh);
      grad.addColorStop(0, '#10181b');
      grad.addColorStop(1, '#050708');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, sw, sh);
      // Dawn windows with lingering reflection
      ctx.fillStyle = 'rgba(180, 200, 205, 0.18)';
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(sw * 0.22 + i * 180, sh * 0.22, 110, 210);
      }
      sctx.fillStyle = 'rgba(5, 5, 6, 0.85)';
      sctx.beginPath();
      sctx.ellipse(sw * 0.22 + 55, sh * 0.34, 18, 24, 0, 0, Math.PI * 2);
      sctx.fill();
    } else if (env.includes('bargain')) {
      const grad = ctx.createLinearGradient(0, 0, 0, sh);
      grad.addColorStop(0, '#1b1d20');
      grad.addColorStop(1, '#070809');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, sw, sh);
    } else if (env.includes('cycle')) {
      ctx.fillStyle = '#020203';
      ctx.fillRect(0, 0, sw, sh);
      sctx.fillStyle = 'rgba(200, 30, 30, 0.85)';
      sctx.fillRect(sw * 0.48, sh * 0.42, 4, 4);
      sctx.fillRect(sw * 0.52, sh * 0.42, 4, 4);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, sh);
      grad.addColorStop(0, '#1a1214');
      grad.addColorStop(1, '#060506');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, sw, sh);
      // Dawn road vanishing point
      ctx.fillStyle = '#101012';
      ctx.beginPath();
      ctx.moveTo(sw * 0.47, sh * 0.52);
      ctx.lineTo(sw * 0.53, sh * 0.52);
      ctx.lineTo(sw * 0.82, sh);
      ctx.lineTo(sw * 0.18, sh);
      ctx.closePath();
      ctx.fill();
    }
    void rng;
  }

  private paintGenericCorridor(
    ctx: CanvasRenderingContext2D,
    _sctx: CanvasRenderingContext2D,
    sw: number,
    sh: number,
    rng: SeededRandom,
  ): void {
    this.paintPerspectiveRoom(ctx, sw, sh, sw * 0.5, sh * 0.46, '#141a1a', '#111010', '#2b3432');
    void rng;
  }

  public update(dt: number, threat: number, scene: StorySceneDef): void {
    this.time += dt;
    this.smoothMouseX = approach(this.smoothMouseX, this.mouseX, 8, dt);
    this.smoothMouseY = approach(this.smoothMouseY, this.mouseY, 8, dt);

    const cam = scene.presentation?.camera ?? {};
    const drift = cam.drift ?? 1.0;
    const targetCamX =
      (-(this.smoothMouseX - W / 2) / W) * 32 * drift +
      Math.sin(this.time * 0.42) * 6 * drift;
    const targetCamY =
      (-(this.smoothMouseY - H / 2) / H) * 18 * drift +
      Math.cos(this.time * 0.57) * 4 * drift;

    this.camX = approach(this.camX, targetCamX, 4, dt);
    this.camY = approach(this.camY, targetCamY, 4, dt);

    // Camera micro-shake
    const baseShake = (cam.shake ?? 0) + (threat >= 4 ? (threat - 3) * 0.9 : 0);
    this.currentShake = Math.max(baseShake, this.currentShake - dt * 6);
    if (this.currentShake > 0.05) {
      this.shakeX = (Math.random() - 0.5) * 2 * this.currentShake;
      this.shakeY = (Math.random() - 0.5) * 2 * this.currentShake;
    } else {
      this.shakeX = 0;
      this.shakeY = 0;
    }

    // Blink / glitch cycle for character entities
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0 && !this.isBlinking) {
      this.isBlinking = true;
      this.blinkDuration = 0.14;
      this.blinkTimer = 3.5 + Math.random() * 5.0;
    }
    if (this.isBlinking) {
      this.blinkDuration -= dt;
      if (this.blinkDuration <= 0) this.isBlinking = false;
    }

    // Update particles
    for (const pt of this.particles) {
      pt.x += (pt.vx + Math.sin(this.time * pt.speed + pt.phase) * 7) * dt;
      pt.y += pt.vy * dt;
      if (pt.x < -10) pt.x = W + 10;
      if (pt.x > W + 10) pt.x = -10;
      if (pt.y < -10) pt.y = H + 10;
      if (pt.y > H + 10) pt.y = -10;
    }

    // Secret illumination near center/right region when flashlight sweeps
    const distFromSecret = Math.hypot(this.smoothMouseX - W * 0.5, this.smoothMouseY - H * 0.42);
    if (scene.presentation?.hiddenDetail && distFromSecret < 220) {
      this.secretDiscovered = true;
      this.secretRevealAlpha = approach(this.secretRevealAlpha, 1, 5, dt);
    } else {
      this.secretRevealAlpha = approach(this.secretRevealAlpha, 0, 3, dt);
    }
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    scene: StorySceneDef,
    storyId: string,
    threat: number,
    apparitionAlpha: number,
  ): void {
    const p = scene.presentation ?? {};
    const cam = p.camera ?? {};
    const breathZoom = 1 + (cam.breath ?? 0.014) * Math.sin(this.time * 0.7);
    const zoom = (cam.zoom ?? 1.0) * breathZoom;
    const dutch = (cam.dutch ?? 0) * (Math.PI / 180);

    ctx.save();
    ctx.fillStyle = '#030405';
    ctx.fillRect(0, 0, W, H);

    ctx.translate(W / 2 + this.camX + this.shakeX, H / 2 + this.camY + this.shakeY);
    if (dutch !== 0) ctx.rotate(dutch);
    ctx.scale(zoom, zoom);
    ctx.translate(-W / 2, -H / 2);

    // 1. Background (custom image if provided and loaded, else procedural environment)
    const imgKey = scene.background ? `${storyId}/${scene.background}` : '';
    const loaded = imgKey ? this.loadedImages.get(imgKey) : undefined;
    if (loaded instanceof HTMLImageElement) {
      ctx.drawImage(loaded, -40, -24, W + 80, H + 48);
    } else if (this.baseCanvas) {
      ctx.drawImage(this.baseCanvas, -64, -64);
    }

    // 2. Hidden layer (revealed weakly normally, strongly under flashlight)
    if (this.secretCanvas) {
      ctx.save();
      ctx.globalAlpha = 0.16;
      ctx.drawImage(this.secretCanvas, -64, -64);
      ctx.restore();
    }

    // 3. Entity / Character Silhouette
    if (scene.character || p.characterFx || apparitionAlpha > 0.02) {
      this.drawEntity(ctx, scene, threat, apparitionAlpha);
    }

    ctx.restore();

    // 4. Particles (screen-space depth)
    this.drawParticles(ctx);

    // 5. Dynamic Lighting & Cursor Flashlight
    this.drawLighting(ctx, p.lighting?.mode ?? 'flicker_lamp', p, threat);

    // 6. Threat edge pulse
    if (threat >= 2) {
      const pulse = 0.5 + 0.5 * Math.sin(this.time * (1.2 + threat * 0.45));
      const alpha = Math.min(0.28, threat * (0.025 + 0.022 * pulse));
      const edge = ctx.createRadialGradient(W / 2, H / 2, W * 0.25, W / 2, H / 2, W * 0.65);
      edge.addColorStop(0, 'rgba(0,0,0,0)');
      edge.addColorStop(1, `rgba(120, 8, 8, ${alpha.toFixed(3)})`);
      ctx.fillStyle = edge;
      ctx.fillRect(0, 0, W, H);
    }

    // 7. Subtle hidden detail caption when illuminated
    if (p.hiddenDetail && this.secretRevealAlpha > 0.05) {
      ctx.save();
      ctx.globalAlpha = this.secretRevealAlpha * 0.82;
      ctx.font = '12px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#c9b8a8';
      ctx.textAlign = 'center';
      ctx.fillText(p.hiddenDetail, this.smoothMouseX, clamp(this.smoothMouseY - 38, 88, H - 120));
      ctx.restore();
    }
  }

  private drawEntity(
    ctx: CanvasRenderingContext2D,
    scene: StorySceneDef,
    threat: number,
    apparitionAlpha: number,
  ): void {
    const fx = scene.presentation?.characterFx;
    const isExplicit = Boolean(scene.character || fx);
    const baseAlpha = isExplicit ? 0.92 : clamp(apparitionAlpha * 1.4, 0, 0.78);
    if (baseAlpha <= 0.02) return;

    const pose = fx?.pose ?? (this.isBlinking && fx?.glitchOnBlink ? 'tilted' : 'standing');
    const dist = fx?.distance ?? (isExplicit ? 0.22 : 0.45);
    const scale = 1.25 - dist * 0.65;
    const sway = Math.sin(this.time * 1.3) * 4;
    const jitter = this.isBlinking && fx?.glitchOnBlink ? (Math.random() - 0.5) * 28 : 0;

    const cx = (isExplicit ? W * 0.72 : Math.floor(this.time * 1.5) % 2 === 0 ? W * 0.8 : W * 0.2) + sway + jitter;
    const cy = H * 0.55;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.globalAlpha = baseAlpha;

    // Head tilt
    const headTilt = pose === 'tilted' ? 0.38 : Math.sin(this.time * 0.7) * 0.04;

    // Body / Gown silhouette
    ctx.fillStyle = '#030405';
    ctx.beginPath();
    ctx.moveTo(-42, -110);
    ctx.lineTo(42, -110);
    ctx.lineTo(68, 220);
    ctx.lineTo(-68, 220);
    ctx.closePath();
    ctx.fill();

    // Long arms
    ctx.beginPath();
    ctx.moveTo(-42, -104);
    ctx.lineTo(-64, 95);
    ctx.lineTo(-50, 98);
    ctx.lineTo(-32, -80);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(42, -104);
    ctx.lineTo(64, 95);
    ctx.lineTo(50, 98);
    ctx.lineTo(32, -80);
    ctx.fill();

    // Head
    ctx.save();
    ctx.translate(0, -135);
    ctx.rotate(headTilt);
    ctx.fillStyle = '#040507';
    ctx.beginPath();
    ctx.ellipse(0, -24, 29, 42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glowing eyes when threat >= 3 or eyeGlow
    if (fx?.eyeGlow !== false && (threat >= 2 || isExplicit)) {
      const eyeAlpha = clamp(0.45 + threat * 0.1 + 0.15 * Math.sin(this.time * 3.1));
      ctx.fillStyle = `rgba(185, 22, 22, ${eyeAlpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(-10, -26, 2.8, 0, Math.PI * 2);
      ctx.arc(10, -26, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    if (this.particleMode === 'none') return;
    ctx.save();
    for (const pt of this.particles) {
      if (this.particleMode === 'upward_rain') {
        ctx.strokeStyle = `rgba(165, 185, 195, ${(pt.alpha * 0.45).toFixed(2)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x + 1.5, pt.y + 18);
        ctx.stroke();
      } else if (this.particleMode === 'embers') {
        ctx.fillStyle = `rgba(220, 75, 40, ${pt.alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (this.particleMode === 'spores') {
        ctx.fillStyle = `rgba(130, 180, 155, ${(pt.alpha * 0.65).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(215, 210, 198, ${(pt.alpha * 0.45).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawLighting(
    ctx: CanvasRenderingContext2D,
    mode: LightingMode,
    p: ScenePresentation,
    threat: number,
  ): void {
    const dctx = this.darknessBuffer.getContext('2d')!;
    dctx.globalCompositeOperation = 'source-over';
    dctx.clearRect(0, 0, W, H);

    // Base darkness veil
    let baseDark = 0.72;
    if (mode === 'flashlight_only') baseDark = 0.88;
    else if (mode === 'eclipse') baseDark = 0.85;
    else if (mode === 'dawn_wash') baseDark = 0.35;

    dctx.fillStyle = `rgba(2, 3, 4, ${baseDark})`;
    dctx.fillRect(0, 0, W, H);
    dctx.drawImage(this.vignetteBase, 0, 0);

    // Punch out cursor flashlight hole
    const radius = p.lighting?.flashlightRadius ?? 255;
    const pulse = 1 + 0.025 * Math.sin(this.time * 2.5);
    const r = radius * pulse;
    dctx.globalCompositeOperation = 'destination-out';
    dctx.drawImage(this.flashlightGlow, this.smoothMouseX - r, this.smoothMouseY - r, r * 2, r * 2);

    // Punch out secondary environment light
    if (mode === 'searchlight') {
      const sx = W * 0.5 + Math.sin(this.time * 0.85) * 420;
      const sy = H * 0.38 + Math.cos(this.time * 0.6) * 110;
      dctx.drawImage(this.flashlightGlow, sx - 260, sy - 260, 520, 520);
    } else if (mode === 'candlelight') {
      const cr = 210 + Math.sin(this.time * 9.0) * 12;
      dctx.drawImage(this.flashlightGlow, W * 0.5 - cr, H * 0.52 - cr, cr * 2, cr * 2);
    } else if (mode === 'emergency_strobe') {
      const strobe = Math.sin(this.time * (p.lighting?.strobeSpeed ?? 4.2)) > 0.25 ? 1 : 0.2;
      if (strobe > 0.5) {
        dctx.drawImage(this.flashlightGlow, W * 0.56 - 290, H * 0.3 - 290, 580, 580);
      }
    }

    ctx.drawImage(this.darknessBuffer, 0, 0);

    // Additive atmosphere light blooms
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (mode === 'emergency_strobe') {
      const s = 0.25 + 0.75 * Math.max(0, Math.sin(this.time * (p.lighting?.strobeSpeed ?? 4.2)));
      ctx.globalAlpha = 0.36 * s;
      ctx.drawImage(this.redBeaconGlow, W * 0.56 - 280, H * 0.26 - 280);
    } else if (mode === 'candlelight') {
      ctx.globalAlpha = 0.28 + 0.06 * Math.sin(this.time * 11);
      ctx.drawImage(this.amberGlow, W * 0.5 - 220, H * 0.52 - 220);
    } else if (mode === 'uv_scan' || mode === 'flicker_lamp') {
      const flick = threat >= 4 && Math.sin(this.time * 19) > 0.85 ? 0.08 : 0.24;
      ctx.globalAlpha = flick;
      ctx.drawImage(this.tealGlow, W * 0.55 - 240, H * 0.34 - 240);
    }
    ctx.restore();
  }
}
