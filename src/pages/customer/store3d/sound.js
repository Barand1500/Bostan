/*
 * Sesler dosyasız, Web Audio ile üretilir: ayak sesi, kapı zili, ürünü alma, arabaya düşme, hafif market uğultusu.
 * Varsayılan kapalı; açılınca (kullanıcının dokunuşuyla) ses motoru kurulur.
 */
export default class Sound {
  constructor() {
    this.on = false;
    this.ctx = null;
    this.master = null;
    this.amb = null;
    this.noiseBuf = null;
    this.stepSide = 0;
  }

  enable(on) {
    this.on = on;
    if (on && !this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { this.on = false; return; }
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (!this.ctx) return;
    if (on) this.ctx.resume?.();
    this.ambient(on);
  }

  noise(dur, { type = 'lowpass', freq = 1000, q = 0.7, gain = 0.3, attack = 0.004, at = 0, out = null } = {}) {
    const c = this.ctx;
    const t = c.currentTime + at;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out || this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
    return f;
  }

  tone(freq, dur, { type = 'sine', gain = 0.2, at = 0, to = null, flat = false, vib = 0, out = null } = {}) {
    const c = this.ctx;
    const t = c.currentTime + at;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    // vib: perde titremesi (düdük); flat: ses sonuna dek düz kalır (okuyucu bibi gibi), sonra kesilir
    if (vib) {
      const lfo = c.createOscillator();
      lfo.frequency.value = 7;
      const lg = c.createGain();
      lg.gain.value = vib;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
    }
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    if (flat) g.gain.setValueAtTime(gain, t + dur - 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out || this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  ambient(on) {
    if (!this.ctx) return;
    if (on && !this.amb) {
      const c = this.ctx;
      const src = c.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 380;
      const g = c.createGain();
      g.gain.value = 0;
      g.gain.linearRampToValueAtTime(0.05, c.currentTime + 1.2);
      src.connect(f).connect(g).connect(this.master);
      src.start();
      this.amb = { src, g };
    } else if (!on && this.amb) {
      const { src, g } = this.amb;
      g.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.3);
      src.stop(this.ctx.currentTime + 0.35);
      this.amb = null;
    }
  }

  /**
   * Dans müziği: davul, bas ve oyuncaklı bir ezgi; sonda "ta-da" akoru. Kendi kanalından çalar, dönen stop() ile
   * yarıda kesilir (kısa bir sönümle). Ses kapalıysa null.
   */
  groove({ at = 0, beats = 8, bpm = 120 } = {}) {
    if (!this.on || !this.ctx) return null;
    const c = this.ctx;
    const out = c.createGain();
    out.gain.value = 1;
    out.connect(this.master);
    const b = 60 / bpm;
    const h = b / 2;
    const bass = [110, 110, 130.81, 146.83, 110, 110, 164.81, 146.83];
    const tune = [659.25, 0, 783.99, 659.25, 0, 587.33, 523.25, 0];
    for (let i = 0; i < beats; i++) {
      const t = at + i * b;
      this.tone(120, 0.16, { gain: 0.34, to: 42, at: t, out });                                       // davul
      if (i % 2) this.noise(0.13, { type: 'bandpass', freq: 1900, q: 0.9, gain: 0.13, at: t, out });     // trampet
      this.noise(0.04, { type: 'highpass', freq: 7200, gain: 0.05, at: t + h, out });                    // zil
      this.tone(bass[i % 8], h * 0.9, { type: 'triangle', gain: 0.13, at: t, out });
      this.tone(bass[i % 8] * 1.5, h * 0.8, { type: 'triangle', gain: 0.07, at: t + h, out });
      const n = tune[i % 8];
      if (n) this.tone(n, h * 0.85, { type: 'square', gain: 0.022, at: t + h, out });
    }
    const end = at + beats * b;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, j) => this.tone(f, 0.75, { type: 'triangle', gain: 0.06, at: end + j * 0.03, out }));
    this.noise(0.6, { type: 'highpass', freq: 5200, gain: 0.07, attack: 0.01, at: end, out });
    let stopped = false;
    return () => {
      if (stopped || !this.ctx) return;
      stopped = true;
      const n = c.currentTime;
      out.gain.setValueAtTime(out.gain.value, n);
      out.gain.linearRampToValueAtTime(0, n + 0.25);
      setTimeout(() => out.disconnect(), 400);
    };
  }

  play(name) {
    if (!this.on || !this.ctx) return;
    switch (name) {
      case 'step': {
        this.stepSide ^= 1;
        this.noise(0.09, { freq: this.stepSide ? 620 : 520, gain: 0.16 });
        this.tone(this.stepSide ? 92 : 84, 0.07, { gain: 0.08 });
        break;
      }
      case 'chime':
        this.tone(659.25, 0.9, { gain: 0.16 });
        this.tone(523.25, 1.2, { gain: 0.16, at: 0.32 });
        break;
      case 'door':
        this.noise(0.7, { type: 'bandpass', freq: 900, q: 0.6, gain: 0.07, attack: 0.25 });
        break;
      case 'pick':
        this.tone(520, 0.12, { gain: 0.12, to: 880 });
        this.noise(0.05, { type: 'highpass', freq: 2400, gain: 0.05 });
        break;
      case 'drop':
        this.tone(150, 0.18, { gain: 0.3, to: 70 });
        this.noise(0.12, { type: 'bandpass', freq: 2600, q: 3, gain: 0.12, at: 0.03 });
        this.noise(0.08, { type: 'bandpass', freq: 3400, q: 4, gain: 0.07, at: 0.11 });
        break;
      case 'back':
        this.tone(700, 0.12, { gain: 0.08, to: 420 });
        break;
      case 'ui':
        this.tone(880, 0.06, { gain: 0.06 });
        break;
      case 'alarm':
        // güvenlik kapısı gibi: dıt dıt dıt
        for (let i = 0; i < 3; i++) this.tone(1175, 0.12, { type: 'square', gain: 0.045, at: i * 0.19 });
        break;
      case 'arrive':
        this.tone(784, 0.18, { gain: 0.1 });
        this.tone(1046.5, 0.3, { gain: 0.1, at: 0.12 });
        break;
      case 'dingdong':
        // anons gongu: yumuşak iki ton (sol, mi bemol), çan gibi üst sesleriyle sönerek
        [[783.99, 0], [622.25, 0.5]].forEach(([f, at]) => {
          this.tone(f, 1.9, { gain: 0.1, at });
          this.tone(f * 2, 0.7, { gain: 0.022, at });
          this.tone(f * 3.01, 0.28, { gain: 0.008, at });
        });
        break;
      case 'blip':
        // anons yazısı: çok kısa, kısık tık; perde hafifçe oynar
        this.tone(560 + Math.random() * 90, 0.045, { type: 'triangle', gain: 0.03 });
        break;
      case 'beep':
        // kasa okuyucusu: kısa, temiz "bip"
        this.tone(1870, 0.09, { type: 'square', gain: 0.035, flat: true });
        this.tone(1870, 0.09, { gain: 0.05, flat: true });
        break;
      case 'tick':
        // hızlı okutma: kısık, kısa bip
        this.tone(1870, 0.045, { type: 'square', gain: 0.018, flat: true });
        break;
      case 'print':
        // fiş yazıcısı: kısa vızıltılar
        for (let i = 0; i < 6; i++) this.noise(0.05, { type: 'bandpass', freq: 3200, q: 2.2, gain: 0.05, attack: 0.005, at: i * 0.06 });
        this.tone(220, 0.36, { type: 'sawtooth', gain: 0.012 });
        break;
      case 'total':
        // toplam: iki bip, ardından fiş yazıcısı
        this.tone(1870, 0.08, { gain: 0.05, flat: true });
        this.tone(2350, 0.12, { gain: 0.05, flat: true, at: 0.13 });
        for (let i = 0; i < 9; i++) this.noise(0.05, { type: 'bandpass', freq: 3200, q: 2.2, gain: 0.05, attack: 0.005, at: 0.32 + i * 0.06 });
        break;
      case 'stamp':
        // kaşe: tok bir vuruş
        this.tone(130, 0.2, { gain: 0.32, to: 60 });
        this.noise(0.09, { freq: 900, gain: 0.2 });
        break;
      case 'horn':
        // yılbaşı düdüğü (kaynana zırlağı): vızıltılı, perdesi titreyen kısa üfleme
        this.tone(430, 0.55, { type: 'sawtooth', gain: 0.03, to: 470, vib: 14 });
        this.tone(860, 0.5, { type: 'square', gain: 0.008, to: 940, vib: 28 });
        break;
      case 'reverse':
        // kurye aracı geri geri: tek, kısık uyarı bipi
        this.tone(1180, 0.3, { type: 'square', gain: 0.016, flat: true });
        break;
      case 'thud':
        // araç kapısı kapanır: tok, kısa
        this.tone(105, 0.16, { gain: 0.26, to: 58 });
        this.noise(0.1, { freq: 700, gain: 0.12 });
        break;
      case 'evReverse':
        // elektrikli araç geri geri: yumuşak, iki tonlu
        this.tone(880, 0.16, { type: 'sine', gain: 0.03, flat: true });
        this.tone(1320, 0.12, { type: 'sine', gain: 0.018, at: 0.16, flat: true });
        break;
      case 'motoHorn':
        // motosiklet kornası: ince, iki kısa
        [0, 0.16].forEach(at => this.tone(620, 0.09, { type: 'square', gain: 0.018, at, flat: true }));
        break;
      case 'honk':
        // dostça iki kısa korna
        [0, 0.2].forEach(at => {
          this.tone(392, 0.12, { type: 'sawtooth', gain: 0.022, at, flat: true });
          this.tone(494, 0.12, { type: 'square', gain: 0.016, at, flat: true });
        });
        break;
      case 'applause':
        // dansın sonunda seyirci alkışı: düzensiz, üst üste binen el çırpmaları
        for (let i = 0; i < 30; i++) {
          const at = Math.pow(Math.random(), 1.4) * 1.9;
          this.noise(0.05, { type: 'bandpass', freq: 1000 + Math.random() * 1500, q: 1.3, gain: 0.05 + Math.random() * 0.06, attack: 0.002, at });
        }
        break;
      case 'bells':
        // yılbaşı kapı zili: çıngıraklar
        for (let i = 0; i < 7; i++) {
          const f = 2200 + Math.random() * 1400;
          this.tone(f, 0.32, { gain: 0.03, at: i * 0.07 + Math.random() * 0.03 });
          this.tone(f * 1.5, 0.18, { gain: 0.012, at: i * 0.07 });
        }
        break;
      default:
    }
  }

  dispose() {
    this.ambient(false);
    this.ctx?.close?.();
    this.ctx = null;
  }
}
