# Momentum Study Timer — Chrome / Edge Extension (Manifest V3)

Displays your Momentum study timer as a compact, draggable floating overlay across other websites — **only when you explicitly install and toggle it on**.

## Install (Load Unpacked)
1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode** (top-right switch).
3. Click **Load unpacked** and select this `extensions/momentum-timer` folder.
4. Click the Momentum Timer icon in your browser toolbar and toggle **Show floating overlay on other sites**.

## Permissions Used
- `storage`: Saves your local timer state & overlay toggle preference.
- Content scripts sync state ONLY with Momentum (`https://momentem-ai-frontend.vercel.app` and `http://localhost:3000`) and render the user-controlled floating Shadow-DOM timer pill when enabled.
