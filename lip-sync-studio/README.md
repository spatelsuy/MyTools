# Lip-Sync Avatar Studio

Makes smiling cartoon avatars talk from an audio file. Runs fully in the browser: the audio is never uploaded.

**Features:** natural blinking, head movement, mouth shapes that follow vowels and consonants,
transparent or coloured background, export to PNG, GIF, video with sound, and a transparent player page that works in any browser.

## Files
| File | Purpose |
|---|---|
| `index.html` | Page layout |
| `css/style.css` | Styles |
| `js/avatars.js` | The 8 avatars (embedded images, eye and mouth positions) |
| `js/render.js` | Drawing: blinking, mouth shapes, head movement |
| `js/audio.js` | Audio analysis (FFT) that turns speech into mouth shapes |
| `js/gif.js` | GIF encoder |
| `js/app.js` | Controls, playback and exports |

## Adding an avatar
Add an entry to `js/avatars.js` with the image (`src`), `eyes` (x, y, rx, ry per eye) and `mouth` (x, y, w, h), all in image pixels.

## Artwork
Check the licence/terms of the tool that created the cartoon images before public release.
