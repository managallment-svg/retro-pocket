# Pocket

A small static site for playing Game Boy Advance homebrew in the browser.

- `index.html` - the library
- `g/<slug>/` - one page per game, auto-launches
- `games.json` - the game list
- `build.py` - regenerates the pages (python3 build.py)

Adding a game: drop the ROM in `roms/`, a cover in `covers/`, add an entry to `games.json`, run `python3 build.py`.

Only openly licensed homebrew is hosted here.
