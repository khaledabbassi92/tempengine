"""Procedural placeholder sound design (pure Python, no numpy).

Every sound the game needs is synthesised on first launch and cached as WAV in
assets/audio/_generated/.  To replace any of them with real audio, drop a file named
<sound_name>.ogg / .wav / .mp3 into assets/audio/ - real files always win.
"""
import math
import sys
import wave
from array import array

SR = 22050
TAU = math.pi * 2


def _noise(n, rng):
    return [rng.random() * 2 - 1 for _ in range(n)]


def lowpass(x, cutoff):
    a = 1 - math.exp(-TAU * cutoff / SR)
    y, out = 0.0, [0.0] * len(x)
    for i, v in enumerate(x):
        y += a * (v - y)
        out[i] = y
    return out


def highpass(x, cutoff):
    return [a - b for a, b in zip(x, lowpass(x, cutoff))]


def bandpass(x, f0, q):
    w0 = TAU * f0 / SR
    alpha = math.sin(w0) / (2 * q)
    a0 = 1 + alpha
    b0, b2 = alpha / a0, -alpha / a0
    a1, a2 = -2 * math.cos(w0) / a0, (1 - alpha) / a0
    x1 = x2 = y1 = y2 = 0.0
    out = [0.0] * len(x)
    for i, v in enumerate(x):
        y = b0 * v + b2 * x2 - a1 * y1 - a2 * y2
        x2, x1, y2, y1 = x1, v, y1, y
        out[i] = y
    return out


def normalize(x, peak=0.9):
    m = max(max(x), -min(x)) or 1.0
    k = peak / m
    return [v * k for v in x]


def reverb(x, tail=1.2, wet=0.4):
    """Cheap Schroeder-style comb reverb."""
    n = len(x) + int(SR * tail)
    dry = list(x) + [0.0] * (n - len(x))
    acc = [0.0] * n
    for d in [int(SR * t) for t in (0.0297, 0.0371, 0.0437)]:
        buf = [0.0] * n
        for i in range(n):
            buf[i] = dry[i] + (buf[i - d] * 0.64 if i >= d else 0.0)
        for i in range(n):
            acc[i] += buf[i]
    return [dry[i] + wet * acc[i] / 3 for i in range(n)]


def make_loop(x, fade):
    """Crossfade the tail into the head so the result loops seamlessly."""
    n = len(x) - fade
    out = x[:n]
    for i in range(fade):
        w = i / fade
        out[i] = x[i] * w + x[n + i] * (1 - w)
    return out


def write_wav(path, samples):
    pcm = array("h", [int(max(-1.0, min(1.0, v)) * 32000) for v in samples])
    if sys.byteorder == "big":
        pcm.byteswap()
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


# ----------------------------------------------------------------------------- loops
def gen_drone(rng):
    dur = 12
    n = SR * dur
    partials = [(500, .34), (660, .25), (990, .13), (996, .11), (1500, .05), (21600, .006)]
    body = [0.0] * n
    for i in range(n):
        ph = TAU * i / n
        swell = 0.78 + 0.22 * math.sin(2 * ph + 1.0)
        body[i] = sum(a * math.sin(k * ph) for k, a in partials) * swell
    fade = SR
    bed = make_loop(lowpass(_noise(n + fade, rng), 160), fade)
    bed = [v * 5.0 for v in bed]
    return normalize([b + c for b, c in zip(body, bed)], 0.85)


def gen_wind(rng):
    n, fade = SR * 10, SR
    raw = _noise(n + fade, rng)
    a = lowpass(lowpass(raw, 500), 380)
    b = bandpass(raw, 700, 6)
    loop = make_loop([x * 3.0 + y * 0.6 for x, y in zip(a, b)], fade)
    m = len(loop)
    out = [v * (0.4 + 0.6 * (0.5 + 0.5 * math.sin(TAU * 3 * i / m)) ** 1.6) for i, v in enumerate(loop)]
    return normalize(out, 0.8)


# ----------------------------------------------------------------------------- UI
def gen_hover(rng):
    n = int(SR * 0.12)
    nz = lowpass(_noise(n, rng), 1400)
    return normalize([(nz[i] * 0.9 + math.sin(TAU * 150 * i / SR) * 0.6) * math.exp(-i / SR * 36)
                      for i in range(n)], 0.5)


def gen_click(rng):
    n = int(SR * 0.3)
    nz = highpass(_noise(n, rng), 900)
    return normalize([math.sin(TAU * 62 * i / SR) * math.exp(-i / SR * 15)
                      + nz[i] * 0.7 * math.exp(-i / SR * 75) for i in range(n)], 0.8)


def gen_back(rng):
    n = int(SR * 0.22)
    ph, out = 0.0, []
    for i in range(n):
        t = i / SR
        ph += TAU * (230 - 700 * t) / SR
        out.append(math.sin(ph) * math.exp(-t * 14))
    return normalize(out, 0.6)


def gen_deny(rng):
    n = int(SR * 0.18)
    saw = [((i * 70 / SR) % 1) * 2 - 1 for i in range(n)]
    return normalize([v * math.exp(-i / SR * 14) for i, v in enumerate(lowpass(saw, 380))], 0.6)


def gen_tick(rng):
    n = int(SR * 0.04)
    nz = highpass(_noise(n, rng), 1200)
    return normalize([nz[i] * math.exp(-i / SR * 110) for i in range(n)], 0.4)


def gen_static(rng):
    n = int(SR * 0.34)
    nz = [round(v * 3) / 3 for v in _noise(n, rng)]
    gated = [nz[i] * (1.0 if math.sin(TAU * 37 * i / SR) > -0.25 else 0.1) * (1 - i / n) for i in range(n)]
    return normalize(highpass(gated, 1500), 0.55)


# ----------------------------------------------------------------------------- environment
def gen_buzz(rng):
    n = int(SR * 0.9)
    out, gate, k = [], 1.0, 0
    for i in range(n):
        if i % 440 == 0:
            gate = 0.25 + 0.75 * rng.random()
        t = i / SR
        v = sum(math.sin(TAU * 100 * h * t) / h for h in range(1, 6)) * gate
        if rng.random() < 0.002:
            k = 90
        if k > 0:
            v += (rng.random() * 2 - 1) * 1.6
            k -= 1
        out.append(v * math.sin(math.pi * i / n) ** 0.6)
    return normalize(lowpass(out, 3500), 0.5)


def gen_whisper(rng):
    dur = 2.8
    n = int(SR * dur)
    raw = _noise(n, rng)
    f1, f2 = bandpass(raw, 1700, 3.0), bandpass(raw, 3100, 4.0)
    mix = [a + 0.6 * b for a, b in zip(f1, f2)]
    env = [0.0] * n
    t = 0.2
    while t < dur - 0.3:
        length, amp = rng.uniform(0.12, 0.38), rng.uniform(0.4, 1.0)
        s = int(t * SR)
        e = min(n, s + int(length * SR))
        for i in range(s, e):
            env[i] = max(env[i], amp * math.sin(math.pi * (i - s) / (e - s)) ** 2)
        t += length + rng.uniform(0.04, 0.22)
    return normalize(reverb([m * e for m, e in zip(mix, env)], 1.4, 0.55), 0.6)


def gen_voice_hum(rng):
    n = int(SR * 4.5)
    ph, saw = 0.0, []
    for i in range(n):
        t = i / SR
        ph += (118 + 6 * math.sin(TAU * 0.4 * t) + 3 * math.sin(TAU * 5.1 * t)) / SR
        saw.append((ph % 1) * 2 - 1)
    f1, f2 = bandpass(saw, 520, 5), bandpass(saw, 1100, 5)
    out = [(a + 0.5 * b) * math.sin(math.pi * i / n) ** 2 for i, (a, b) in enumerate(zip(f1, f2))]
    return normalize(reverb(out, 1.6, 0.6), 0.5)


def gen_thump(rng):
    n = int(SR * 1.6)
    nz = lowpass(_noise(n, rng), 140)
    out = [0.0] * n
    for t0, amp in ((0.0, 1.0), (0.34, 0.55)):
        s = int(t0 * SR)
        for i in range(n - s):
            t = i / SR
            out[s + i] += amp * (math.sin(TAU * 46 * t) * math.exp(-t * 6) + nz[i] * 0.6 * math.exp(-t * 9))
    return normalize(reverb(out, 1.1, 0.5), 0.8)


def gen_footsteps(rng):
    """Slow, dragging footsteps somewhere down a corridor."""
    n = int(SR * 4.6)
    out = [0.0] * n
    for k in range(7):
        s = int((0.1 + k * 0.62 + rng.uniform(-0.05, 0.05)) * SR)
        amp = 1.0 - k * 0.09
        m = min(int(SR * 0.45), n - s)
        nz = lowpass(_noise(m, rng), 500)
        drag = lowpass(_noise(m, rng), 900)
        for i in range(m):
            t = i / SR
            out[s + i] += amp * (nz[i] * 1.6 * math.exp(-t * 26) + math.sin(TAU * 78 * t) * 0.8 * math.exp(-t * 20)
                                 + drag[i] * 0.9 * math.sin(math.pi * i / m) ** 1.5 * 0.5)
    return normalize(reverb(out, 1.2, 0.4), 0.7)


def gen_creak(rng):
    n = int(SR * 2.2)
    ph, walk, out = 0.0, 0.0, []
    for i in range(n):
        t = i / SR
        walk += (rng.random() - 0.5) * 0.4
        walk *= 0.999
        ph += TAU * (150 + 70 * math.sin(TAU * 0.55 * t) + walk) / SR
        v = math.sin(ph) + 0.6 * math.sin(2 * ph) + 0.4 * math.sin(3 * ph)
        out.append(v * math.sin(math.pi * t / 2.2) ** 1.5 * (0.6 + 0.4 * math.sin(TAU * 7 * t)))
    return normalize(reverb(bandpass(out, 900, 1.5), 0.8, 0.3), 0.5)


def gen_sting(rng):
    """Dissonant cluster for sudden scares (used from Phase 2 on)."""
    n = int(SR * 1.6)
    nz = lowpass(_noise(n, rng), 3000)
    out = []
    for i in range(n):
        t = i / SR
        glide = 1 - 0.03 * t
        v = sum(math.sin(TAU * f * glide * t) for f in (233.1, 246.9, 311.1, 349.2)) * 0.25
        out.append((v + nz[i] * 0.4 * math.exp(-t * 6)) * min(1, t * 60) * math.exp(-t * 2.2))
    return normalize(reverb(out, 2.0, 0.5), 0.8)


# name -> (generator, volume category: "music" uses the music slider, else the SFX slider)
SOUND_LIBRARY = {
    "hover": (gen_hover, "sfx"), "click": (gen_click, "sfx"), "back": (gen_back, "sfx"),
    "deny": (gen_deny, "sfx"), "tick": (gen_tick, "sfx"), "static": (gen_static, "sfx"),
    "buzz": (gen_buzz, "sfx"), "whisper": (gen_whisper, "sfx"), "voice_hum": (gen_voice_hum, "sfx"),
    "thump": (gen_thump, "sfx"), "footsteps": (gen_footsteps, "sfx"), "creak": (gen_creak, "sfx"),
    "sting": (gen_sting, "sfx"),
    "drone": (gen_drone, "music"), "wind": (gen_wind, "music"),
}
