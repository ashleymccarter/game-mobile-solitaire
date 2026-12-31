# Klondike Solitaire

## [▶ Play the game](https://ashleymccarter.github.io/game-mobile-solitaire/)

An installable, offline Klondike Solitaire for the phone browser. Plain HTML, CSS
and JavaScript: no build step, no dependencies, no ads.

## How to play

- Tap a card to move it to the best spot, or drag it where you want.
- Tap the stock to draw. Choose draw 1 or draw 3.
- **Cards** changes the pattern and color of the card backs.
- Undo takes back moves.
- When no face-down cards are left and the game can be finished, press **Finish**.

## Develop

    npm start   # then open http://localhost:8080
    npm test

See [ARCHITECTURE.md](ARCHITECTURE.md) for how the code is laid out.

## Deploy

Push to `main`; GitHub Actions runs the tests and publishes `site/`.

One-time setup: **Settings > Pages > Source: GitHub Actions**. On a free plan the
repository must be public.

## Install on Android

Open [the game](https://ashleymccarter.github.io/game-mobile-solitaire/) in Chrome (not this
GitHub page, or Chrome installs GitHub instead), then menu > **Add to Home screen** > **Install**.

## Privacy

Your game and stats stay in `localStorage` on the device. There are no network
requests beyond loading the site itself.
