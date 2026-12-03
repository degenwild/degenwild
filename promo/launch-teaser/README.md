# DEGENWILD launch teaser

The finished files are in this folder:

| File | Format | Use |
|---|---|---|
| `DEGENWILD-teaser-16x9.mp4` | 1920×1080, 60 fps, H.264 (CRF 14), AAC 320k, −14 LUFS | X, YouTube, Discord (Nitro) |
| `DEGENWILD-teaser-9x16.mp4` | 1080×1920, 60 fps, same encode | X vertical, TikTok, Reels, Shorts |
| `DEGENWILD-teaser-16x9-discord.mp4` | 1280×720, 30 fps, under 10 MB | Discord uploads without Nitro |
| `DEGENWILD-teaser-9x16-discord.mp4` | 720×1280, 30 fps, under 10 MB | Vertical for Discord/phones |

The MP4s are git-ignored (35 MB each). They live only in this folder on disk.

The cut is 24 s long and timed to a 120 BPM grid:

| Time | Section | What's on screen |
|---|---|---|
| 0–3 s | Intro | Logo slam, then "THE GAME IS ABOUT TO CHANGE." |
| 3–8 s | Coinflip | Music drop and "CALL YOUR FLIP." over the lobby (side picker and stakes), a coin close-up, then a real flip landing |
| 8–13 s | Jackpot | The live jackpot page, then a real replayed round with "ONE WINNER." and, as the winner lands, "THE ENTIRE POT." |
| 13–18 s | Ecosystem | Whale mode, Top Wagers and the $WILD leaderboard with "COMPETE. CLIMB. DOMINATE.", then a punch-cut montage |
| 18–20 s | Build | Riser and heartbeat, the coin spinning up in silhouette, subliminal UI flashes |
| 20–24 s | Final | Logo impact with "THE PVP ARENA ON SOLANA", "$WILD · LIVE TONIGHT" and degenwild.app |

## How it is made

Everything lives in this folder. Nothing in the app was changed.

1. **`capture/record.mjs`** records the live site (degenwild.app) with Playwright.
   - It is read-only. It never connects a wallet or sends a transaction. It only clicks UI state: the side picker, the quick amounts, the replay buttons and the tabs.
   - The page runs in slow motion (`warp.js` plus CDP animation playback rate) while device-pixel screenshots are taken. That gives 3840×2160 frames for the landscape cut, and the real mobile layout at 1080×1920 for the vertical cut.
   - Takes: `lobby`, `flip` (replay of a settled coinflip), `jackpot`, `spin` (replay of the busiest recent round), `whale`, `wagers`, `board`, `leaderboard`.
2. **`capture/build.mjs`** maps the slow-motion wall clock back to real time. It writes 60 fps JPEG sequences and `takes.json` (duration and cue times) to `remotion/public/frames/<land|vert>/`.
3. **`sound/sfx.py`** synthesises all sound effects with the Python standard library only: impacts, sub booms, whooshes, the riser, coin rings and spin, wheel ticks, the mechanical servo, glitches, shimmer and drone. Since nothing is sampled, nothing needs a licence.
4. **`remotion/`** is the composition (Remotion 4, React).
   - `src/Teaser.tsx` holds the timeline and sound cues.
   - `src/cams.ts` holds the camera moves per shot.
   - `src/fx.tsx` holds the slams, sparks, smoke, the 3D coin and the logo.
   - It renders two compositions from one timeline: `Teaser` (16:9) and `TeaserVertical` (9:16, recomposed: mobile-layout footage, stacked text and a larger logo).
   - Footage is used as frame sequences, so the coin flip and wheel spin can be speed-ramped frame-accurately.
5. **`remotion/master.mjs`** loudness-normalises the audio (two-pass loudnorm to −14 LUFS, −1 dBTP) without re-encoding the video, then writes the Discord copy.

## Reproduce

Run these from the repo root on Linux/WSL. Playwright and ffmpeg-static are reused from `app/scripts/trailer` (`npm install` there once).

The WSL Chromium build needs extra libraries, so set this in each shell first:

```bash
export LD_LIBRARY_PATH=$HOME/.cache/ms-playwright/libs/root/usr/lib/x86_64-linux-gnu
```

Record the landscape takes (4K):

```bash
cd promo/launch-teaser/capture && node record.mjs raw-4k
```

Record the vertical takes (mobile layout):

```bash
cd promo/launch-teaser/capture && MOBILE=1 node record.mjs raw-v
```

Optional: re-shoot the fast parts (coin flip, wheel spin) at deeper slow motion:

```bash
cd promo/launch-teaser/capture && ONLY=flip,spin K=10 K_WHEEL=10 K_FAST=45 node record.mjs raw-4k2
```

Build the landscape frame sequences:

```bash
cd promo/launch-teaser/capture && node build.mjs raw-4k ../remotion/public/frames/land
```

If you made the re-shoot, build it over the top (it replaces only the flip and spin takes):

```bash
cd promo/launch-teaser/capture && node build.mjs raw-4k2 ../remotion/public/frames/land
```

Build the vertical frame sequences:

```bash
cd promo/launch-teaser/capture && node build.mjs raw-v ../remotion/public/frames/vert
```

Generate the sound effects:

```bash
python3 promo/launch-teaser/sound/sfx.py
```

Install the Remotion project:

```bash
cd promo/launch-teaser/remotion && npm ci
```

Render both compositions:

```bash
cd promo/launch-teaser/remotion && npm run render
```

Master the audio and write the final files:

```bash
cd promo/launch-teaser/remotion && node master.mjs
```

To preview and tweak, start Remotion Studio:

```bash
cd promo/launch-teaser/remotion && npx remotion studio src/index.ts
```

To change wording, edit the `Slam` lines in `src/Teaser.tsx`. The end card is in `Final`; "$WILD · LIVE TONIGHT" is there, for example.

Raw captures (`capture/raw*`), frame sequences (`remotion/public/frames`) and renders (`remotion/out`) are large and git-ignored. Re-create them with the commands above.

## Music and licences

- **Music:** "Phonk Song [preview]" by Seth_Makes_Sounds, on Freesound, CC0 (public domain): https://freesound.org/people/Seth_Makes_Sounds/sounds/704410/. It runs at 120 BPM. The cut starts it 45.0 s in, so its drop (48.0 s) lands on "CALL YOUR FLIP." at 3.0 s. It comes back from the next phrase (64.0 s) on the final logo hit.
- **Sound effects:** synthesised in `sound/sfx.py` (no third-party audio).
- **Visuals:** real captures of degenwild.app, the site's own coin art and logo. Nothing is AI-generated.
- **Font:** Barlow Condensed (SIL Open Font License), via `@remotion/google-fonts`.
