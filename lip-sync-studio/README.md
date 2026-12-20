# Lip-Sync Avatar Studio

Makes smiling cartoon avatars talk from an audio file. Runs fully in the browser: the audio is never uploaded.

**Features:** natural blinking, head movement, mouth shapes that follow vowels and consonants,
transparent or coloured background, a choice of photo size,
export to PNG, GIF, video with sound, and a transparent player page that works in any browser.

## Using it
1. Pick an avatar and a **Photo size** (Close-up, Upper body or Full).
2. Choose an audio file (up to 60 minutes, at least 0.1 seconds) and press **Play**, press **Record from microphone** to speak live, or click **Male voice** / **Female voice** under **Try with a sample voice** to hear a demo instantly.
3. Export a PNG, GIF (silent, first 30 seconds), video with sound, or the transparent player.

## How the lip-sync works
The mouth is driven by the new **LPC** method (`js/audio-v2.js`). It finds the vowel formants (F1, F2) of each
25 ms of speech with linear predictive coding, blends six vowel shapes, shows teeth for s / sh / f, and closes
the lips for m / b / p. The original FFT method (`js/audio.js`) is kept in the project but is not used by default.

**Bringing back the method switch.** The "Lip-sync method" buttons (Original, New (LPC), Compare side by side)
are commented out in `index.html`. To show them again, un-comment the three blocks marked
`Lip-sync method` in that file: the caption and the second preview in the preview area, and the
"Lip-sync method" button group below the photo size. `js/app.js` detects them automatically: it then analyses
the audio with both methods when a file loads, so you can switch between them, or compare them side by side,
while the audio plays. With the buttons commented out, only the LPC method is analysed.

## Files
| File | Purpose |
|---|---|
| `index.html` | Page layout |
| `add-avatar.html` | Helper page for adding a new avatar (**upcoming**, not published yet; see below) |
| `css/style.css` | Styles |
| `js/avatars.js` | The avatars (embedded images, eye and mouth positions) |
| `js/render.js` | Drawing: blinking, mouth shapes, head movement, photo size |
| `js/audio.js` | Original audio analysis (FFT). Kept for the optional method switch; not used by default |
| `js/audio-v2.js` | LPC audio analysis that turns speech into mouth shapes. This is the default method |
| `js/live.js` | Record from the microphone: the avatar lip-syncs live, and the recording is then loaded like an uploaded file |
| `js/gif.js` | GIF encoder |
| `js/app.js` | Controls, playback and exports |

## Adding an avatar

### 1. Prepare the image
- **Size and shape:** use a portrait with the same proportions as the existing ones, **374 × 502 px**. The default crop, the head's pivot point and the three Photo size options are positions on that size. A different size needs its own `crop` and `pivot` (see below) and the Photo size options may not fit.
- **Background:** transparent (PNG or WebP). This is what lets the background choice and the transparent exports work.
- **Pose:** head in the upper part, shoulders running off the bottom edge, eyes **open**, a **small closed smile**. The code covers the painted eyes and mouth with a skin-coloured patch and draws new ones, so a large open mouth or teeth in the original would show through.
- **Skin colour:** the patch colour is found automatically from the pixels around each eye and the mouth, looking for skin tones (red above about 140 and clearly above blue). If none are found it falls back to light peach, which would look wrong on very dark or very pale skin. The darkest avatar so far (Woman · Afro) works.

### 2. Mark the face with the helper page (upcoming)
> **Upcoming:** the helper page is not published yet. Until it is, measure the numbers yourself as described under
> [Without the helper page](#without-the-helper-page). The steps below describe how it will work.

Open `add-avatar.html` (a link from the main page is not needed; type the address or open the file through your local server).

1. **Choose the image.** It is fitted into 374 × 502. A warning appears if its shape is very different.
2. **Drag a box around each feature**, choosing **Eye 1**, **Eye 2** or **Mouth** first. After each box the next one is selected for you. Draw the eye boxes tight around the visible eye (the whites and iris); draw the mouth box around the painted mouth, including the corners. Drawing a box again replaces it, and **Clear marks** starts over.
3. **Check the preview.** It uses the real drawing code, so it shows exactly what the main page will. Use the sliders to try mouth open and round or wide, closed eyes, and the three photo sizes. Look for:
   - the old painted mouth showing through (make the mouth box larger),
   - an eyelid spilling onto the eyebrow or cheek (make the eye box smaller),
   - a skin patch that doesn't match the face.
4. **Copy** the entry (or **Download as text file**).

### 3. Add it to the list
Open `js/avatars.js`. Put a comma after the last entry if it is missing, then paste the new line just before the closing `];`. Reload the main page: the avatar appears in the list with its thumbnail. No other change is needed.

An entry looks like this:

```js
{"name": "Man · Beard", "src": "data:image/webp;base64,…",
 "eyes": [{"x": 101, "y": 206.5, "rx": 22, "ry": 19.5}, {"x": 196.5, "y": 209, "rx": 25.5, "ry": 20}],
 "mouth": {"x": 148.5, "y": 280.5, "w": 63, "h": 29}},
```

| Field | Meaning (all in image pixels) |
|---|---|
| `name` | Label under the thumbnail |
| `src` | The image as a base64 data URL (WebP is smallest, about 35–45 KB) |
| `eyes` | One entry per eye: `x`, `y` = centre, `rx`, `ry` = half the width and half the height |
| `mouth` | `x`, `y` = centre, `w`, `h` = full width and height of the painted mouth |
| `photo` (optional) | `true` for a real or near-real photo: the mouth is left transparent, see "Real photos" below. Default: off |
| `crop` (optional) | `{x, y, s}`: the square window for Close-up. Default `{x:17, y:40, s:340}` |
| `pivot` (optional) | `[x, y]`: the point the head tilts around, at the neck. Default `[187, 380]` |
| `tilt` (optional) | Head tilt in degrees, for a portrait where the head is not upright. Negative = right side higher, positive = left side higher. Rotates the drawn mouth to match (eyelids are not rotated). Default: `0` |

### Real photos (transparent mouth)
For a cartoon, the code paints a skin-coloured patch over the original mouth and draws a new one. On a real or close-to-real photo that patch would look fake, so add `"photo": true` to the entry (the upcoming helper page has a **Real photo (transparent mouth)** tick box that does this). Then:
- **Nothing is painted over the lips.** With the mouth closed, the photo is shown exactly as it is.
- **When the mouth opens**, only a soft dark opening is drawn on top, with upper teeth and a tongue. The photo's own lips and skin stay visible around it. A lower lip in the photo's own lip colour is drawn under the opening, so it sits between two lips.
- **Mark the mouth box around the lips**, not around the whole lower face. A small box that sits on the lip line gives the most natural opening. The eyes still use a skin-coloured eyelid for blinks, so their boxes should be tight around the eye.
- It is an overlay, not a re-rendered mouth, so it suits small movements best. Lighting and angle matter: a front-facing photo with a closed, relaxed mouth works best.

### 4. Check it in the page
1. Click **Try with a sample voice** (Male or Female) and watch the mouth shapes.
2. Wait for a blink: the eyelid should cover the whole eye.
3. Try all three photo sizes.
4. Watch the head sway. If it rotates around the wrong point, add a `pivot` at the neck.
5. Export a transparent PNG and check the edges are clean.

### Without the helper page
Measure the numbers yourself in any image editor that shows the pointer position, convert the image with Python (`Pillow`):

```python
import base64, io
from PIL import Image
im = Image.open("new.png").convert("RGBA").resize((374, 502))
buf = io.BytesIO(); im.save(buf, "WEBP", quality=80)
print("data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode())
```

and write the entry by hand.

## Limits
- Audio from 0.1 seconds to 60 minutes. Very long files can use a lot of memory while they decode.
- The GIF uses the first 30 seconds and has no sound.
- Video and the transparent player are recorded in real time, so keep the tab visible while they record.
- Microphone recording stops by itself after 5 minutes. It needs HTTPS (or localhost) and microphone permission, and nothing is uploaded. The live mouth uses the original FFT rules from `js/audio.js`; once you press Stop, playback and exports use the LPC method.

## Artwork
The avatars are AI-generated with ChatGPT (OpenAI) and are not covered by the MIT licence.
See [`ARTWORK-NOTICE.md`](ARTWORK-NOTICE.md).

## Licence
The source code is released under the MIT licence (see [`LICENSE`](LICENSE)).
The avatar images are the exception: see [Artwork](#artwork).

