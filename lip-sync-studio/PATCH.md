# Add "Record from microphone" to Lip-Sync Avatar Studio

One new file and four small edits. Your existing changes (credit note, counter hooks) are not touched.

## 1. New file
Copy `live.js` to `lip-sync-studio/js/live.js`.

## 2. `lip-sync-studio/index.html`: audio buttons
Replace this line:
```html
<div class="row"><label class="file">Choose audio file<input type="file" id="file" accept="audio/*"></label></div>
```
with:
```html
<div class="row">
    <label class="file">Choose audio file<input type="file" id="file" accept="audio/*"></label>
    <button class="b alt" id="rec" type="button">● Record from microphone</button>
    <span id="rect" aria-live="polite"></span>
    <button class="b alt" id="saverec" type="button" hidden>Save recording</button>
  </div>
  <p class="hint">Recording: the avatar follows your voice live. Nothing is uploaded.</p>
```

## 3. `lip-sync-studio/index.html`: script tag
Add this line just BEFORE `<script src="js/app.js"></script>`:
```html
<script src="js/live.js"></script>
```

## 4. `lip-sync-studio/js/app.js`: one line in `function loop()`
Replace:
```js
const P=playing&&env?poseAt(t):demoMode?demoPose(t):REST;
```
with:
```js
const P=live.on?live.pose:playing&&env?poseAt(t):demoMode?demoPose(t):REST;
```

## 5. `lip-sync-studio/css/style.css`: add at the end
```css
.ls [hidden]{display:none!important}
.ls #rec.on{background:#c62828;color:#fff}
.ls #rect{font-variant-numeric:tabular-nums;color:var(--mute);min-width:3ch}
.ls .hint{margin:6px 0 14px;font-size:13px;color:var(--mute)}
```

## How it works
- Press Record, allow the microphone, and speak: the selected avatar lip-syncs live.
- Press Stop: the recording loads like an uploaded file. Play, GIF, PNG, video and the transparent player all work on it.
- "Save recording" downloads the audio. Recording stops by itself after 5 minutes.
- Nothing is played back during recording, so there is no echo. Nothing is uploaded.
- It needs HTTPS (your site has it) or localhost, and microphone permission.

## Optional: count it
To count recordings, add `'record'` to the `lip-sync-studio` list in the Worker (`EVENTS`), redeploy, and add `['rec','record']` to the hooks list.
