# Blil

Random blurry pictures: hazy, over-exposed, motion-blurred, washed out, in one or two colours.

Open `index.html` in a current browser. There is nothing to install or build.

- **Randomize** (or `R`) draws a new picture. The dice beside a section re-rolls only that section, and a lock keeps one setting as it is. Locking *Scene* keeps the kind of scene but still draws new shapes; locking *Shapes* keeps the exact drawing.
- **Undo / redo**: `Ctrl+Z`, `Ctrl+Shift+Z`.
- **Picture** (optional): add, drop or paste one, then drag it on the canvas. It never leaves the browser.
- **Type** (optional): write words, or roll the dice beside Type to invent some. Drag them on the canvas. *Crisp / smeared* sets how much of the camera's movement they catch. Randomize restyles the words but never changes them.
- **Export**: PNG, JPEG or WebP, up to 4096 px on the long side.
- The address holds every setting, so a bookmark brings a picture back. An added photo is not part of it.

## How it works

| File | Job |
| --- | --- |
| `src/scenes.js` | Places the subject (random blobs, guitar, lights, figure, flowers, stage, cloth) and the camera's path |
| `src/type.js` | Typefaces, layout and invented words |
| `src/params.js` | Every control, its range, and how the dice choose values |
| `src/shaders.js` | GLSL for each pass |
| `src/renderer.js` | Runs the passes: backdrop, shapes, compose, motion, blur, grade |
| `src/app.js` | Interface, history, photo input, export |
| `src/random.js` | Seeded randomness and colour maths |

Light is carried in two channels, one per printing colour. Colour is applied only in the last pass.

Most typefaces come from Google Fonts, all with Hebrew letters, and each is fetched only when it is used. Your words are not sent, but Google sees that a font was requested. The ones under *From this computer* are local, so a link using them can look different elsewhere. Offline, the web typefaces fall back to a local one.
