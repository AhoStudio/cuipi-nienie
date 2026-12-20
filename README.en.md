# Cuipi Nienie · 脆皮捏捏

[中文](README.md)

Squeeze crispy-shelled squishy toys in your browser: pop a cherry tomato, crack a pistachio chocolate bar, or slowly flatten the rice balls in a bag of osmanthus wine. Play with a mouse, a touch screen, or your own hands through the webcam.

<p>
  <img src="assets/thumbnails/tomato.png" width="80" alt="Cherry tomato">
  <img src="assets/thumbnails/chocolate.png" width="80" alt="Pistachio chocolate">
  <img src="assets/thumbnails/apple.png" width="80" alt="Red apple slices">
  <img src="assets/thumbnails/egg.png" width="80" alt="Bursting egg">
  <img src="assets/thumbnails/seal.png" width="80" alt="Seal milk candy">
  <img src="assets/thumbnails/osmanthus.png" width="80" alt="Osmanthus wine">
</p>

The game UI is in Chinese.

## Quick start

On the GitHub repository page, choose **Code → Download ZIP** and extract the whole archive. Don't run anything from inside the ZIP.

Start a local server as described below. Opening `app/index.html` directly also works, but then the 3D engine and hand model are loaded from the internet and some browsers block the webcam.

### Windows

Double-click **`start.bat`** in the project root. The game opens in your browser.

- Choose 「先用鼠标试试」 (try with the mouse) and press and hold a toy.
- Double-clicking `start.bat` again reopens the running game instead of starting a second server.
- If port 8765 is taken, the launcher tries the next ports and prints the new address.
- Close the launcher window to stop the server.

### macOS / Linux

Requires Python 3.7 or newer. From the project root, run:

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory app
```

Then open <http://127.0.0.1:8765/>.

## How to play

- **Switch toys** with the menu in the top-right corner.
- **Mouse / touch**: press and hold a toy to squeeze it. On touch devices, tap 「先用手指试试」 first.
- **Red apple slices**: choose 1 to 5 slices at the bottom. Hold the left and right sides with two fingers and pull them apart slowly; with a stack, grab the edge of the bottom slice to stretch the whole stack. On a computer, hold **Shift** and drag one side with the mouse. Each slice keeps its stretched length and dents after release; 「重新叠放」 resets the stack.
- **Webcam gestures**: click 「打开摄像头」 and allow camera access. Make a fist and open it to pick up the toy, aim your thumb where you want to squeeze, then close your hand slowly. For the apple, pick it up with both hands the same way and pull outwards.

Video frames are processed locally in your browser and never uploaded. Mouse and touch modes work offline. Gesture mode needs an internet connection to load MediaPipe from jsDelivr; the hand model itself is bundled.

## Publish with GitHub Pages

The project is a static site, so GitHub Pages can host it as is. Friends can open the link on a phone and play with touch or the camera.

1. Go to **Settings → Pages** in the repository.
2. Under **Source**, choose **Deploy from a branch**, pick your branch and **/(root)**, then save.
3. After a minute or two the page shows a link like `https://<user>.github.io/<repo>/`.

The root `index.html` redirects to `app/`. [GitHub Pages docs](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Testing local changes on a phone

Put the phone and the computer on the same Wi-Fi. Mobile browsers only allow the camera over a trusted HTTPS connection, so you need a local certificate first.

1. Install [mkcert](https://github.com/FiloSottile/mkcert#installation) and find your computer's Wi-Fi IPv4 address. In `tools/mobile`, run (replace the example address with yours):

   ```sh
   mkcert -cert-file cert.pem -key-file key.pem 192.168.1.20
   ```

2. Run `mkcert -CAROOT` and install the public root certificate `rootCA.pem` from that folder on your test phone, then trust it. Keep the private key on your computer. [Mobile setup](https://github.com/FiloSottile/mkcert#mobile-devices)
3. In `tools/mobile`, run `python3 phone_server.py`, or double-click `tools/mobile/start-phone.bat` on Windows. Open the address it prints on your phone (port `8443` by default). Allow private-network access if your firewall asks.

Certificate files (`*.pem`) are excluded by `.gitignore`.

## Project structure

```text
.
├── start.bat                 One-click launcher for Windows
├── index.html                GitHub Pages entry, redirects to app/
├── app/                      The game itself (deploy this folder)
│   ├── index.html            Game page
│   ├── style.css
│   ├── gesture-debug.html    Standalone hand-tracking diagnostics page
│   ├── src/
│   │   ├── main.js           Startup, toy selection, reset and main loop
│   │   ├── feedback.js       Sound and vibration feedback
│   │   ├── framing.js        Camera framing
│   │   ├── input/            Mouse, touch, keyboard and webcam gestures
│   │   ├── physics/          Pressing, soft-body mesh, clay, wax shell and materials
│   │   └── toys/             The six toys; catalog.js holds their settings
│   ├── previews/             Standalone single-file model previews (apple, osmanthus)
│   └── vendor/               Three.js and the hand landmark model, with licenses
├── assets/                   Art and modeling sources (not loaded by the game)
│   ├── thumbnails/           Toy thumbnails
│   ├── apple/                Apple slice GLB and concept art
│   ├── osmanthus/            Osmanthus GLB and reference images
│   │   └── modeling/         Python modeling pipeline and preview-page sources
│   └── seal/                 Seal candy reference image
├── tools/
│   ├── local_server.ps1      Local server used by start.bat
│   └── mobile/               HTTPS server for testing on a phone
└── tests/                    Physics and model regression tests
```

## Development

### Changing toys

Names, colors, backgrounds and hints live in [`app/src/toys/catalog.js`](app/src/toys/catalog.js). Each toy's shape, drawing and interaction are in the matching file or folder under `app/src/toys/`.

To tune hand tracking, open [`app/gesture-debug.html`](app/gesture-debug.html) through the local server.

### Model previews

- [`app/previews/osmanthus.html`](app/previews/osmanthus.html): the osmanthus preview, also embedded in the game. Generated by the modeling script; don't edit it by hand.
- [`app/previews/apple-model.html`](app/previews/apple-model.html): a single-file apple preview you can download and open on its own.
- [`app/src/toys/apple/preview.html`](app/src/toys/apple/preview.html): the development version of the apple preview. It loads the game's source files directly, so a refresh shows the current model and materials.

### Running tests

Requires Node.js (20 or newer recommended); there are no dependencies to install. From the project root:

```sh
npm test
```

or simply `node --test`. The tests cover the soft-body physics, apple stretching, tomato skin shards and the osmanthus model.

### Rebuilding the osmanthus model

`assets/osmanthus/osmanthus.glb` and `app/previews/osmanthus.html` are already built. Rebuild only after changing the modeling sources. From the project root:

```sh
python3 -m pip install -r assets/osmanthus/modeling/requirements.txt
python3 assets/osmanthus/modeling/build.py
```

- A rebuild updates both the GLB and the preview page.
- If you only changed shaders or preview logic, add `--viewer-only` to reuse the existing GLB.
- On Windows you can use `py -3` instead of `python3`.
- The model's label text needs a Chinese font. By default the script looks for the Windows Kaiti fonts (`STKAITI.TTF`, `simkai.ttf`). Otherwise set the `CUIPI_FONT` environment variable to the full path of a Chinese font file before running.

## License

**No commercial use.** The code and assets are released under the [PolyForm Noncommercial License 1.0.0](LICENSE): you may use, modify and share them for noncommercial purposes, as long as you include the license and copyright notice. Commercial use requires prior written permission from AhoStudio. Third-party components (including the files in `app/vendor/` and the Three.js code embedded in the preview pages) keep their own licenses, listed below.

## Third-party components

- **Three.js r160 (0.160.0)** and RoomEnvironment, MIT License. [Bundled license](app/vendor/three-r160/LICENSE) · [Upstream](https://github.com/mrdoob/three.js/tree/r160)
- **MediaPipe Tasks Vision 0.10.14**, loaded on demand from jsDelivr. The bundled Hand Landmarker model (float16, version 1) is licensed under Apache License 2.0. [Bundled license](app/vendor/hand-landmarker/LICENSE) · [Model card](https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full) · [MediaPipe license](https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE)
