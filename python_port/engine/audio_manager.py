"""Audio architecture: UI sounds, one-shot SFX (with panning), looping beds, heartbeat pulses,
and random ambient dread events."""

import math
import random
import zlib
from array import array
import pygame
from engine.config import ASSETS_DIR
from engine import procedural_audio as pa

AMBIENT_EVENTS = [
    ("whisper", 3, (0.35, 0.7)),
    ("footsteps", 3, (0.4, 0.7)),
    ("thump", 2, (0.5, 0.9)),
    ("creak", 2, (0.4, 0.7)),
    ("voice_hum", 1, (0.4, 0.6)),
]
LOOP_CHANNELS = 4


class AudioManager:
    def __init__(self, settings):
        self.settings = settings
        self.enabled = False
        self.sounds = {}
        self.loops = {}
        self.events_on = False
        self.event_timer = 8.0
        self._last_event = None
        self.heartbeat_bpm = 0
        self._hb_timer = 0.0
        self._hb_phase = 0
        self.spatial_orbit = False
        self._orbit_t = 0.0
        try:
            if not pygame.mixer.get_init():
                pygame.mixer.init()
            pygame.mixer.set_num_channels(24)
            pygame.mixer.set_reserved(LOOP_CHANNELS)
            self.enabled = True
            self._build_heartbeat_sound()
        except pygame.error as exc:
            print(f"[audio] disabled: {exc}")

    def _build_heartbeat_sound(self):
        sr = 22050
        n = int(sr * 0.24)
        samples = array("h", [0] * n)
        for i in range(n):
            t = i / sr
            freq = 54.0 - 24.0 * (t / 0.24)
            env = min(1.0, t / 0.015) * math.exp(-t * 14.0)
            samples[i] = int(max(-1.0, min(1.0, math.sin(2 * math.pi * freq * t) * env * 0.8)) * 32000)
        try:
            self.sounds["heartbeat"] = pygame.mixer.Sound(buffer=samples.tobytes())
        except pygame.error:
            pass

    def preload(self):
        names = list(pa.SOUND_LIBRARY)
        for i, name in enumerate(names):
            yield name, i, len(names)
            if self.enabled:
                self._load(name)
        yield "", len(names), len(names)

    def _load(self, name):
        try:
            for ext in (".ogg", ".wav", ".mp3"):
                p = ASSETS_DIR / "audio" / (name + ext)
                if p.is_file():
                    self.sounds[name] = pygame.mixer.Sound(str(p))
                    return
            cache = ASSETS_DIR / "audio" / "_generated" / (name + ".wav")
            if not cache.is_file():
                gen, _ = pa.SOUND_LIBRARY[name]
                samples = gen(random.Random(zlib.crc32(name.encode())))
                cache.parent.mkdir(parents=True, exist_ok=True)
                pa.write_wav(cache, samples)
            self.sounds[name] = pygame.mixer.Sound(str(cache))
        except (OSError, pygame.error) as exc:
            print(f"[audio] could not load '{name}': {exc}")

    def _category(self, name):
        return pa.SOUND_LIBRARY.get(name, (None, "sfx"))[1]

    def _volume(self, category):
        s = self.settings
        return s["master_volume"] * (s["music_volume"] if category == "music" else s["sfx_volume"])

    @staticmethod
    def _set_channel(ch, vol, pan=0.0):
        ch.set_volume(vol * (1 - max(0.0, pan)), vol * (1 + min(0.0, pan)))

    def apply_volumes(self):
        for name, (ch, gain) in self.loops.items():
            self._set_channel(ch, self._volume(self._category(name)) * gain)

    def set_scene_audio_fx(self, fx=None):
        fx = fx or {}
        self.heartbeat_bpm = int(fx.get("heartbeatBpm", 0) or 0)
        self.spatial_orbit = bool(fx.get("spatialOrbit", False))

    def trigger_heartbeat(self, intensity=0.6):
        self.play("heartbeat", min(1.0, intensity))

    def play(self, name, volume=1.0, pan=0.0):
        snd = self.sounds.get(name)
        if not (self.enabled and snd):
            return None
        ch = snd.play()
        if ch:
            self._set_channel(ch, self._volume(self._category(name)) * volume, pan)
        return ch

    def play_loop(self, name, gain=1.0, fade_ms=3500):
        snd = self.sounds.get(name)
        if not (self.enabled and snd) or name in self.loops or len(self.loops) >= LOOP_CHANNELS:
            return
        ch = pygame.mixer.Channel(len(self.loops))
        ch.play(snd, loops=-1, fade_ms=fade_ms)
        self.loops[name] = (ch, gain)
        self.apply_volumes()

    def fade_out_all(self, ms=1000):
        self.heartbeat_bpm = 0
        self.spatial_orbit = False
        if not self.enabled:
            return
        for ch, _ in self.loops.values():
            ch.fadeout(ms)
        self.loops.clear()
        self.events_on = False
        pygame.mixer.fadeout(ms)

    def start_menu_ambience(self):
        self.set_scene_audio_fx({})
        self.play_loop("drone", 0.9)
        self.play_loop("wind", 0.55)
        self.events_on = True
        self.event_timer = random.uniform(6, 11)

    def update(self, dt):
        self._orbit_t += dt
        if not self.enabled:
            return

        if self.spatial_orbit:
            for idx, (name, (ch, gain)) in enumerate(self.loops.items()):
                pan = math.sin(self._orbit_t * (0.45 + idx * 0.23)) * 0.65
                self._set_channel(ch, self._volume(self._category(name)) * gain, pan)

        if self.heartbeat_bpm > 0:
            interval = 60.0 / self.heartbeat_bpm
            self._hb_timer -= dt
            if self._hb_timer <= 0:
                if self._hb_phase == 0:
                    self.trigger_heartbeat(0.85)
                    self._hb_timer = 0.22
                    self._hb_phase = 1
                else:
                    self.trigger_heartbeat(0.55)
                    self._hb_timer = max(0.25, interval - 0.22)
                    self._hb_phase = 0

        if not self.events_on:
            return
        self.event_timer -= dt
        if self.event_timer <= 0:
            self.event_timer = random.uniform(10, 26)
            pool = [e for e in AMBIENT_EVENTS if e[0] != self._last_event]
            name, _, (lo, hi) = random.choices(pool, weights=[e[1] for e in pool])[0]
            self._last_event = name
            self.play(name, random.uniform(lo, hi), pan=random.uniform(-0.9, 0.9))
