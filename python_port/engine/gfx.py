"""Small procedural-graphics helpers shared by the engine and UI."""
import math
import pygame


def clamp(v, lo=0.0, hi=1.0):
    return lo if v < lo else hi if v > hi else v


def lerp(a, b, t):
    return a + (b - a) * t


def lerp_color(c1, c2, t):
    return tuple(int(lerp(a, b, t)) for a, b in zip(c1, c2))


def smoothstep(t):
    t = clamp(t)
    return t * t * (3 - 2 * t)


def approach(cur, target, rate, dt):
    """Frame-rate independent exponential smoothing."""
    return cur + (target - cur) * (1 - math.exp(-rate * dt))


def _small_size(diameter):
    return max(16, min(diameter, 72))


def radial_gradient(radius, color, peak_alpha=255, power=1.5):
    """Square SRCALPHA surface, alpha fading smoothly from the centre to the edge."""
    d = radius * 2
    n = _small_size(d)
    small = pygame.Surface((n, n), pygame.SRCALPHA)
    c = (n - 1) / 2
    for y in range(n):
        for x in range(n):
            r = math.hypot(x - c, y - c) / c
            a = smoothstep(1 - r) ** power if r < 1 else 0.0
            small.set_at((x, y), (color[0], color[1], color[2], int(peak_alpha * a)))
    return pygame.transform.smoothscale(small, (d, d))


def glow_sprite(radius, color, power=2.0):
    """Opaque RGB sprite meant for BLEND_RGB_ADD (black = no light)."""
    d = radius * 2
    n = _small_size(d)
    small = pygame.Surface((n, n), 0, 32)
    c = (n - 1) / 2
    for y in range(n):
        for x in range(n):
            r = math.hypot(x - c, y - c) / c
            a = (1 - r) ** power if r < 1 else 0.0
            small.set_at((x, y), (int(color[0] * a), int(color[1] * a), int(color[2] * a)))
    return pygame.transform.smoothscale(small, (d, d))


def brightness_levels(sprite, levels=10):
    """Pre-darkened copies of an additive sprite (additive blits ignore set_alpha)."""
    out = []
    for i in range(levels):
        s = sprite.copy()
        v = int(255 * i / (levels - 1))
        s.fill((v, v, v), special_flags=pygame.BLEND_RGB_MULT)
        out.append(s)
    return out


def alpha_levels(sprite, levels=10):
    """Copies of an SRCALPHA sprite with the alpha channel scaled."""
    out = []
    for i in range(levels):
        s = sprite.copy()
        v = int(255 * i / (levels - 1))
        s.fill((255, 255, 255, v), special_flags=pygame.BLEND_RGBA_MULT)
        out.append(s)
    return out


def vignette(size, inner_alpha, outer_alpha, center=(0.5, 0.5), power=2.0):
    nx, ny = 64, 36
    small = pygame.Surface((nx, ny), pygame.SRCALPHA)
    for y in range(ny):
        for x in range(nx):
            r = math.hypot(x / (nx - 1) - center[0], y / (ny - 1) - center[1]) / 0.72
            a = inner_alpha + (outer_alpha - inner_alpha) * clamp(r) ** power
            small.set_at((x, y), (0, 0, 0, int(a)))
    return pygame.transform.smoothscale(small, size)


def horizontal_gradient(size, color, left_alpha, right_alpha):
    w, h = size
    s = pygame.Surface(size, pygame.SRCALPHA)
    for x in range(w):
        t = smoothstep(x / max(1, w - 1))
        a = int(lerp(left_alpha, right_alpha, t))
        pygame.draw.line(s, (*color, a), (x, 0), (x, h))
    return s


_spaced_cache = {}


def render_spaced(font, text, color, spacing):
    """Letter-spaced text (pygame fonts have no tracking). Cached; do not mutate the result
    except via set_alpha right before a blit."""
    key = (id(font), text, tuple(color), spacing)
    s = _spaced_cache.get(key)
    if s is not None:
        return s
    glyphs = [font.render(ch, True, color) for ch in text]
    w = sum(g.get_width() for g in glyphs) + spacing * max(0, len(text) - 1)
    s = pygame.Surface((max(1, w), font.get_height()), pygame.SRCALPHA)
    x = 0
    for g in glyphs:
        s.blit(g, (x, 0))
        x += g.get_width() + spacing
    _spaced_cache[key] = s
    return s


def wrap_text(font, text, max_width):
    lines, line = [], ""
    for word in text.split():
        test = (line + " " + word).strip()
        if font.size(test)[0] <= max_width:
            line = test
        else:
            lines.append(line)
            line = word
    if line:
        lines.append(line)
    return lines
