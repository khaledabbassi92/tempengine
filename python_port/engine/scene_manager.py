"""Scene base class and a simple manager that swaps scenes through configurable transitions."""


class Scene:
    uses_backdrop = False

    def __init__(self, game):
        self.game = game

    def on_enter(self): ...
    def on_exit(self): ...
    def handle_event(self, event): ...
    def update(self, dt): ...
    def draw(self, surface): ...


class SceneManager:
    def __init__(self, game):
        self.game = game
        self.current = None

    def set_initial(self, scene):
        self.current = scene
        scene.on_enter()

    def change(self, factory, out=0.5, inn=0.7, glitch=False, style="fade"):
        def swap():
            if self.current:
                self.current.on_exit()
            self.current = factory()
            self.current.on_enter()

        started = self.game.transitions.start(swap, out, inn, style=style)
        if started and glitch:
            self.game.postfx.trigger_glitch(0.4)
        return started

    def handle_event(self, event):
        if self.current:
            self.current.handle_event(event)

    def update(self, dt):
        if self.current:
            self.current.update(dt)

    def draw(self, surface):
        if self.current:
            self.current.draw(surface)
