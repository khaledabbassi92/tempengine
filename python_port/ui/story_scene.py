"""Reusable data-driven visual-novel scene with configurable lighting, transitions, cues, text effects, and case log."""

import math
import random
import pygame
from engine.config import ASSETS_DIR, INTERNAL_W as W, INTERNAL_H as H
from engine.scene_art import SceneArtEngine
from engine.scene_manager import Scene
from engine.story_runtime import Story, StoryError


STATIC_GLYPHS = "#%@*+=~-"


class StoryScene(Scene):
    uses_backdrop = False

    def __init__(self, game, story_file=None, loaded=False):
        super().__init__(game)
        self.story = Story(story_file or (ASSETS_DIR.parent / "data" / "the_demon.json"))
        self.state = self.story.new_state()
        self.art = SceneArtEngine()
        self.font = game.fonts.get("ui", 24)
        self.name_font = game.fonts.get("ui", 19, bold=True)
        self.small = game.fonts.get("mono", 14)
        self.title_font = game.fonts.get("title", 38, bold=True)

        self.time = 0.0
        self.selected = 0
        self.reveal = 0.0
        self.transition_t = 1.0
        self._ambience = None
        self.presence_timer = 14.0
        self.apparition = 0.0
        self._fired_cues = set()
        self._hover_whisper = ""
        self._subliminal = ""
        self._subliminal_t = 0.0
        self._saved_t = 0.0
        self._log_open = False

        if loaded:
            payload = game.saves.load()
            if payload and payload.get("story") == self.story.data.get("id"):
                candidate = payload.get("state", {})
                if candidate.get("scene") in self.story.data["scenes"]:
                    self.state = candidate
        if not self.state.get("visits"):
            self.story.enter(self.state)

        self._setup_scene()

    def _setup_scene(self):
        scene = self.story.current(self.state)
        scene["_id"] = self.state["scene"]
        self.art.reset_for_scene(self.state["scene"], scene, self.story.data.get("id", "story"))
        self._fired_cues.clear()
        self._hover_whisper = ""
        self._subliminal = ""
        self._subliminal_t = 0.0

    def on_enter(self):
        self._sync_audio()

    def _sync_audio(self):
        scene = self.story.current(self.state)
        ambience = tuple(scene.get("ambience", [])[:2])
        if ambience != self._ambience:
            self.game.audio.fade_out_all(600)
            for sound in ambience:
                self.game.audio.play_loop(sound, 0.45, fade_ms=800)
            self._ambience = ambience
        if hasattr(self.game.audio, "set_scene_audio_fx"):
            self.game.audio.set_scene_audio_fx(scene.get("presentation", {}).get("audioFx"))
        for sound in scene.get("audio", []):
            self.game.audio.play(sound, 0.85)

    def _menu(self):
        from ui.main_menu import MainMenu
        self.game.audio.fade_out_all(700)
        self.game.scenes.change(lambda: MainMenu(self.game), out=0.7, inn=1.0)

    def _save(self):
        self.game.saves.save(self.state, self.story.data.get("id", "story"))
        self.game.audio.play("click", 0.5)
        self._saved_t = 1.5

    def _select(self, index, choices):
        if index != self.selected and 0 <= index < len(choices):
            self.selected = index
            c = choices[index]
            pres = c.get("presentation") or {}
            self._hover_whisper = pres.get("hoverWhisper", "")
            weight = pres.get("weight")
            if weight == "forbidden" and hasattr(self.game.audio, "trigger_heartbeat"):
                self.game.audio.trigger_heartbeat(0.45)
                self.art.add_shake(1.4)
            else:
                self.game.audio.play("hover", 0.6)

    def _apply_choice_now(self, index, cpres):
        try:
            scene = self.story.choose(self.state, index)
        except StoryError:
            self.game.audio.play("deny")
            return

        self.selected, self.time, self.reveal, self.transition_t = 0, 0.0, 0.0, 0.0
        self._ambience = None
        self._setup_scene()
        self._sync_audio()

        if cpres.get("onChooseSound"):
            self.game.audio.play(cpres["onChooseSound"], 0.8)
        if cpres.get("onChooseGlitch"):
            self.game.postfx.trigger_glitch(0.3, cpres["onChooseGlitch"])

        if scene.get("jumpscare"):
            self.game.postfx.trigger_glitch(0.7, 1.4)
            if hasattr(self.game.postfx, "trigger_flash"):
                self.game.postfx.trigger_flash((107, 8, 8), 0.45)
            self.art.add_shake(7.5)
            self.game.audio.play("sting")

        self._save()

    def _choose(self, index):
        if self.story.current(self.state).get("ending"):
            self._menu()
            return
        choices = self.story.available_choices(self.state)
        if index < 0 or index >= len(choices):
            self.game.audio.play("deny")
            return

        picked = choices[index]
        cpres = picked.get("presentation") or {}
        next_scene = self.story.data["scenes"].get(picked["goto"], {})
        style = cpres.get("exitTransition") or (next_scene.get("presentation") or {}).get("transitionIn") or "fade"

        transitions = getattr(self.game, "transitions", None)
        if transitions and not transitions.blocking:
            out_t = 0.16 if style == "static_cut" else 0.42
            in_t = 0.25 if style == "static_cut" else 0.65
            transitions.start(lambda: self._apply_choice_now(index, cpres), out=out_t, inn=in_t, hold=0.05, style=style)
        else:
            self._apply_choice_now(index, cpres)

    def _choice_rects(self, choices):
        count = len(choices)
        if not count:
            return []
        height = 46
        top = 505 + max(0, (200 - count * 50) // 2)
        return [pygame.Rect(235, top + i * 50, 810, height) for i in range(count)]

    def handle_event(self, event):
        choices = self.story.available_choices(self.state)
        ending = bool(self.story.current(self.state).get("ending"))
        if event.type == pygame.KEYDOWN:
            if event.key == pygame.K_TAB:
                self._log_open = not self._log_open
                return
            if self._log_open:
                if event.key == pygame.K_ESCAPE:
                    self._log_open = False
                return
            if event.key == pygame.K_ESCAPE:
                self._menu()
            elif event.key == pygame.K_F5:
                self._save()
            elif event.key in (pygame.K_UP, pygame.K_w) and choices:
                self._select((self.selected - 1) % len(choices), choices)
            elif event.key in (pygame.K_DOWN, pygame.K_s) and choices:
                self._select((self.selected + 1) % len(choices), choices)
            elif event.key in (pygame.K_1, pygame.K_2, pygame.K_3, pygame.K_4) and choices and not ending:
                idx = event.key - pygame.K_1
                if self.reveal >= 1.0 and idx < len(choices):
                    self._select(idx, choices)
                    self._choose(idx)
            elif event.key in (pygame.K_RETURN, pygame.K_SPACE):
                if self.reveal < 1.0 and not ending:
                    self.reveal = 1.0
                else:
                    self._choose(0 if ending else self.selected)
        elif event.type == pygame.MOUSEMOTION:
            pos = self.game.to_internal(event.pos)
            self.art.set_pointer(pos[0], pos[1])
            if not self._log_open:
                for i, rect in enumerate(self._choice_rects(choices)):
                    if rect.collidepoint(pos):
                        self._select(i, choices)
        elif event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
            pos = self.game.to_internal(event.pos)
            if pygame.Rect(1000, 16, 110, 42).collidepoint(pos):
                self._log_open = not self._log_open
            elif self._log_open:
                self._log_open = False
            elif pygame.Rect(1120, 16, 130, 42).collidepoint(pos):
                self._save()
            elif ending:
                self._menu()
            elif self.reveal < 1.0:
                self.reveal = 1.0
            else:
                for i, rect in enumerate(self._choice_rects(choices)):
                    if rect.collidepoint(pos):
                        self._choose(i)
                        break

    def update(self, dt):
        self.time += dt
        self._saved_t = max(0.0, self._saved_t - dt)
        if self._subliminal_t > 0:
            self._subliminal_t -= dt
            if self._subliminal_t <= 0:
                self._subliminal = ""

        scene = self.story.current(self.state)
        pres = scene.get("presentation") or {}
        speed = (pres.get("textFx") or {}).get("speed", 1.65)
        self.reveal = min(1.0, self.reveal + dt * speed)
        self.transition_t = min(0.8, self.transition_t + dt)

        for idx, cue in enumerate(pres.get("cues") or []):
            if idx in self._fired_cues:
                continue
            by_rev = "atReveal" in cue and self.reveal >= cue["atReveal"]
            by_t = "atTime" in cue and self.time >= cue["atTime"]
            if by_rev or by_t:
                self._fired_cues.add(idx)
                if cue.get("sound"):
                    self.game.audio.play(cue["sound"], cue.get("volume", 0.75), cue.get("pan", 0.0))
                if cue.get("glitch"):
                    self.game.postfx.trigger_glitch(0.28, cue["glitch"])
                if cue.get("flash") and hasattr(self.game.postfx, "trigger_flash"):
                    self.game.postfx.trigger_flash(cue["flash"], 0.45)
                if cue.get("apparition"):
                    self.apparition = max(self.apparition, cue["apparition"])
                if cue.get("whisperOverlay"):
                    self._subliminal = cue["whisperOverlay"]
                    self._subliminal_t = 0.85

        if scene.get("threat_tick"):
            value = self.state["variables"].get("demon", 1)
            self.state["variables"]["demon"] = min(5, value + dt * 0.02)

        threat = self.story.demon_level(self.state)
        self.presence_timer -= dt
        self.apparition = max(0.0, self.apparition - dt)
        if self.presence_timer <= 0 and threat >= 2:
            self.presence_timer = random.uniform(17.0, 34.0) / max(1.0, threat * 0.45)
            self.apparition = random.uniform(0.45, 1.1) if threat >= 3 else 0.0
            self.game.audio.play(random.choice(["footsteps", "whisper", "creak"]), 0.55)
            if threat >= 4 and random.random() < 0.28:
                self.game.postfx.trigger_glitch(0.22, 0.8)

        self.art.update(dt, threat, scene)

    def draw(self, surface):
        scene = self.story.current(self.state)
        threat = self.story.demon_level(self.state)
        self.art.draw(surface, scene, self.story.data.get("id", "story"), threat, self.apparition, self.small)

        if threat:
            alpha = min(48, int(threat * (5 + 4 * (math.sin(self.time * (1 + threat * 0.35)) + 1))))
            tint = pygame.Surface((W, H), pygame.SRCALPHA)
            pygame.draw.rect(tint, (80, 0, 0, alpha), (0, 0, W, H), 28)
            surface.blit(tint, (0, 0))

        header = pygame.Surface((W, 62), pygame.SRCALPHA)
        header.fill((3, 3, 4, 220))
        surface.blit(header, (0, 0))

        pres = scene.get("presentation") or {}
        loc = pres.get("locationLabel")
        head_str = f"{self.story.data.get('title', 'STORY').upper()}" + (f"  -  {loc}" if loc else "")
        surface.blit(self.small.render(head_str, True, (170, 153, 137)), (42, 22))

        status = f"THREAT {threat}/5  |  FEAR {int(self.state['variables'].get('fear', 0))}  |  ITEMS {len(self.state['inventory'])}"
        status_surf = self.small.render(status, True, (155, 125, 115))
        surface.blit(status_surf, (W - status_surf.get_width() - 310, 22))

        log_lbl = f"TAB  LOG ({len(self.state['history'])})"
        surface.blit(self.small.render(log_lbl, True, (185, 170, 155)), (1005, 22))
        save_lbl = "SAVED" if self._saved_t > 0 else "F5  SAVE"
        surface.blit(self.small.render(save_lbl, True, (200, 90, 80) if self._saved_t > 0 else (185, 170, 155)), (1145, 22))

        if self._subliminal:
            sub = self.title_font.render(self._subliminal.upper(), True, (200, 35, 35))
            surface.blit(sub, (W // 2 - sub.get_width() // 2, 165))

        panel = pygame.Surface((W - 100, 218), pygame.SRCALPHA)
        panel.fill((3, 3, 4, 226))
        surface.blit(panel, (50, 270))

        speaker = scene.get("speaker", "")
        if speaker:
            surface.blit(self.name_font.render(speaker.upper(), True, (184, 48, 43)), (88, 291))
        if self._hover_whisper:
            wh = self.small.render(f'"{self._hover_whisper}"', True, (185, 70, 65))
            surface.blit(wh, (W - 88 - wh.get_width(), 291))

        text_fx = pres.get("textFx") or {}
        raw_text = scene.get("text", "")
        shown = raw_text[: int(len(raw_text) * self.reveal)]
        if self.reveal < 1.0 and text_fx.get("mode") == "signal_decode":
            tail = "".join(STATIC_GLYPHS[(int(self.time * 16) + i) % len(STATIC_GLYPHS)] for i in range(3))
            shown = shown + tail

        lines, line = [], ""
        for word in shown.split():
            candidate = (line + " " + word).strip()
            if self.font.size(candidate)[0] > 1080 and line:
                lines.append(line)
                line = word
            else:
                line = candidate
        if line:
            lines.append(line)
        y = 332 if speaker else 310
        for line in lines[:4]:
            surface.blit(self.font.render(line, True, (224, 215, 201)), (88, y))
            y += 37

        choices = self.story.available_choices(self.state)
        ending = scene.get("ending")
        if ending:
            label = self.title_font.render(ending.get("title", "ENDING"), True, (190, 42, 38))
            surface.blit(label, (W // 2 - label.get_width() // 2, 535))
            prompt = self.small.render("CLICK OR PRESS ENTER TO RETURN TO THE MAIN MENU", True, (190, 180, 168))
            surface.blit(prompt, (W // 2 - prompt.get_width() // 2, 640))
        else:
            for i, (choice, rect) in enumerate(zip(choices, self._choice_rects(choices))):
                active = i == self.selected
                weight = (choice.get("presentation") or {}).get("weight")
                box = pygame.Surface(rect.size, pygame.SRCALPHA)
                fill = (88, 12, 12, 232) if (active and weight == "forbidden") else ((72, 14, 14, 225) if active else (4, 4, 5, 220))
                box.fill(fill)
                surface.blit(box, rect.topleft)
                pygame.draw.rect(surface, (165, 38, 34) if active else (58, 50, 44), rect, 1)
                label = self.font.render(choice["text"], True, (238, 226, 211) if active else (165, 154, 143))
                surface.blit(label, (rect.x + 20, rect.y + (rect.height - label.get_height()) // 2))

        if self.state["inventory"]:
            inventory = "CARRYING: " + "  /  ".join(self.state["inventory"])
            surface.blit(self.small.render(inventory[:130], True, (165, 145, 125)), (52, H - 25))

        if self._log_open:
            overlay = pygame.Surface((460, H - 90), pygame.SRCALPHA)
            overlay.fill((6, 6, 8, 240))
            pygame.draw.rect(overlay, (65, 58, 52, 200), (0, 0, 460, H - 90), 1)
            overlay.blit(self.name_font.render("CASE LOG", True, (216, 208, 194)), (24, 20))
            ly = 56
            for entry in self.state["history"][-10:]:
                ch = entry.get("choice", "")
                txt = self.small.render(f"> {ch}"[:54], True, (184, 72, 68))
                overlay.blit(txt, (24, ly))
                ly += 28
            surface.blit(overlay, (W - 490, 70))

        if self.transition_t < 0.8:
            veil = pygame.Surface((W, H), pygame.SRCALPHA)
            veil.fill((0, 0, 0, int(145 * math.sin(math.pi * self.transition_t / 0.8))))
            surface.blit(veil, (0, 0))
