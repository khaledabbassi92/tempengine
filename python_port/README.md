# HOLLOW WARD

### A reusable, data-driven branching horror game engine

HOLLOW WARD is a Python 3.9+ / Pygame framework for building atmospheric, image-led horror stories. The engine is separate from each story's content. **THE DEMON** is the included playable example.

## Run

```powershell
python -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements.txt
python main.py
```

On macOS/Linux, activate with `source .venv/bin/activate`.

## Controls

- Mouse: move flashlight & select choices
- W/S or Up/Down: select choices
- Enter / Space / click: reveal text or choose
- Tab: toggle Case Log
- F5: save
- Esc: return to the main menu
- F11: fullscreen

## Engine architecture

- `engine/story_runtime.py`: story loading, validation, conditional choices, variables, inventory, flags, history and endings.
- `engine/scene_art.py`: procedural multi-layer horror environments, cursor flashlight, hidden environmental details, particles, and animated entity silhouettes.
- `engine/transition_manager.py`: 7 configurable cinematic transitions (`fade`, `iris_collapse`, `vhs_tear`, `shutter_slam`, `phosphor_burn`, `blood_veil`, `static_cut`).
- `ui/story_scene.py`: reusable visual-novel presentation, text reveal (`typewriter`, `signal_decode`, `whisper_fade`, `tremble`), timed cues, threat pressure, Case Log, and image loading.
- `engine/save_manager.py`: atomic save slots.
- `engine/audio_manager.py` and `engine/procedural_audio.py`: music, ambience, procedural SFX, synthesized heartbeat pulses, and spatial orbiting.
- `engine/renderer.py`: fixed 1280x720 render canvas, scaling, film grain, scanlines, VHS tearing, chromatic aberration, and flashes.
- `ui/`: menus and reusable interface widgets.
- `data/the_demon.json`: complete example story with per-scene and per-choice `presentation` configs; no story branches are hardcoded in Python.
- `assets/stories/the_demon/`: put optional story-specific art here.
- `assets/audio/`: replace procedural sounds with named `.ogg`, `.wav` or `.mp3` files.

## Data-driven presentation schema

Every scene in a story JSON can include a `presentation` object:

- `environment`, `locationLabel`, `hiddenDetail`
- `lighting`: `{ "mode": "emergency_strobe | flicker_lamp | flashlight_only | searchlight | candlelight | eclipse | uv_scan | dawn_wash", "flashlightRadius": 240 }`
- `particles`: `"dust" | "upward_rain" | "embers" | "spores" | "ash" | "static_motes" | "none"`
- `camera`: `{ "drift": 1.0, "breath": 0.016, "zoom": 1.0, "shake": 0.0, "dutch": 0.0 }`
- `transitionIn`: `"fade" | "iris_collapse" | "vhs_tear" | "shutter_slam" | "phosphor_burn" | "blood_veil" | "static_cut"`
- `characterFx`: `{ "pose": "standing | tilted | kneeling | looming", "distance": 0.25, "glitchOnBlink": true, "eyeGlow": true }`
- `textFx`: `{ "mode": "typewriter | signal_decode | whisper_fade | tremble", "speed": 1.6 }`
- `audioFx`: `{ "heartbeatBpm": 96, "spatialOrbit": true }`
- `cues`: `[{ "atReveal": 0.5, "sound": "whisper", "pan": -0.6, "glitch": 0.35, "flash": "#680909", "apparition": 0.9, "whisperOverlay": "..." }]`

Choices can also include a `presentation` object with `weight` (`"calm" | "dread" | "forbidden" | "echo"`), `hoverWhisper`, `exitTransition`, `onChooseSound`, and `onChooseGlitch`.

## Tests

```powershell
python -m unittest discover -s tests -v
```
