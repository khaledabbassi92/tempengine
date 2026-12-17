"""Entry point for HOLLOW WARD (psychological horror visual novel)."""
import sys
import traceback


def main() -> int:
    try:
        import pygame  # noqa: F401
    except ImportError:
        print("Pygame is not installed. Run:  pip install -r requirements.txt")
        return 1
    from engine.game import Game

    game = Game()
    try:
        game.run()
    except Exception:  # keep a readable trace on crashes instead of a silent window close
        traceback.print_exc()
        return 2
    finally:
        game.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())
