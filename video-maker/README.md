# Video Maker

Turn a script and a voice-over into a short, branded MP4 video. Everything runs in the browser; no file
or voice recording is uploaded anywhere.

## Who it is for

Video Maker is for people who explain things to others in a few minutes: teachers and tutors, trainers
and team leads, subject-matter experts and creators, and students. A typical video is one idea (a lesson,
a concept, a how-to, a quick quiz) of one to a few minutes, shared on YouTube, Shorts, LinkedIn or in a
presentation.

It is not a general video editor. There is no footage editing, transitions between clips or screen
recording. The ready-made layouts (Lesson Introduction, Learning Objectives, Concept Explainer,
Quick Quiz, Step-by-Step, AI Knowledge Term) all follow this teaching use.

Open it at `/video-maker/` on the site.

## Layout of this folder

| Path                      | What it is                                                                                               |
| ------------------------- | -------------------------------------------------------------------------------------------------------- |
| `index.html`, `style.css` | The page and its styles. Shared styles and the site header come from `../common.css` and `../header.js`. |
| `src/main.js`             | Entry point. Loaded as an ES module; it wires every other module together.                               |
| `src/state.js`            | One object, `state`, that holds everything that changes while the app runs.                              |
| `src/*.js`                | One module per part of the app (see the first line of each file).                                        |
| `layouts/`                | Ready-made card layouts (see below).                                                                     |
| `images/`                 | Pictures used by the layouts.                                                                            |
| `LIB/`                    | Third-party code: `mp4-muxer` (MIT). Keep its license file next to it.                                   |

### Modules

`dom` (page helpers) → `render` (scene drawing) → `script` (script to scenes) → `scenes-panel` (Scenes
step) → `playback` / `recorder` (audio) → `card-render`, `layout-editor`, `toolbar`, `controls` (Design
step) → `canvas-input` (mouse and keyboard on the preview) → `export` (MP4, card image) → `wizard`
(steps, size, layouts) → `project` (save and load a whole project).

New code should read and write shared values as `state.NAME`, and import what it needs from the module
that owns it. Do not add global variables.

## Timing scenes to the voice-over

`src/timing.js` (no browser calls) and `timeScenes()` in `src/script.js`. It runs when audio is
uploaded, when a recording stops, when scenes are rebuilt with audio present, and from the
**Re-time scenes from the audio** button. The status line says which method was used.

1. **Sentence matching.** `findPauses()` lists the gaps of 0.3 s or more in the audio. Each sentence
   (and the title line, tried with and without) gets an expected length: its syllables divided by the
   speaking speed. `matchPieces()` picks which pauses separate the sentences so every sentence is as
   close as it can be to its expected length, preferring longer pauses, and re-estimates the speed
   four times. A scene starts where its first sentence starts, and each key point appears (0.4 s early)
   at the time its own sentence is spoken (`scene.sT`).
2. **Fallback, `bounds()`.** Used when there are too few pauses, the script is too long, or the fit is
   poor (`MAX_FIT`). Each scene gets a share of the audio by word count, snapped to a pause, and key
   points are spread evenly through the scene.

It needs a short pause between sentences. On a 2:53 recording of an 11-paragraph, 25-sentence script,
all 11 scene starts matched a forced-alignment reference to within 0.1 s. It is English-tuned (syllable
counting), and one voice has been tested.

## Layouts

Step 2 shows one card per entry in `layouts/index.json`, followed by Blank and Load. Each entry has an
`id`, a `name`, a `description` and a `sample`: the heading and the script (a list of paragraphs) that
fill the "Script and voice-over" step when the layout is chosen. A sample only replaces an empty box or
the previous layout's sample, so text you typed or pasted is never overwritten. Blank has no sample.
Every layout has one file per shape, named
`<id>-portrait.json`, `<id>-landscape.json` and `<id>-square.json`; the app picks the shape from the
video size you chose and scales it to fit. `blank.json` is a single file.

| id                    | Name                | For                                                       |
| --------------------- | ------------------- | --------------------------------------------------------- |
| `ai-knowledge-term`   | AI Knowledge Term   | Term number, name, description, picture and key takeaway. |
| `lesson-intro`        | Lesson Introduction | Course, lesson number, title and a "You will learn" box.  |
| `learning-objectives` | Learning Objectives | Heading and three numbered goals.                         |
| `concept-explainer`   | Concept Explainer   | Concept name with Definition and Example panels.          |
| `quick-quiz`          | Quick Quiz          | A topic card, then a question scene and an answer scene for each question (see below). |
| `step-by-step`        | Step-by-Step        | A task name with three numbered steps.                    |

To add one: save a layout from the Design step ("Save layout"), make the three shape files, name them as
above, and add an entry (with its `sample`) to `index.json`.

## Quick Quiz scenes

The Quick Quiz layout only designs the opening card (a topic card). Its scenes are drawn by code in
`src/quiz-render.js`, and the script is read by `src/quiz.js`. Write one paragraph per scene:

```text
Question 1: A pizza is cut into four equal slices and you eat one. Which fraction did you eat? A, one half. B, one quarter. C, one third. D, four quarters.

Answer 1: The answer is B, one quarter. One slice out of four equal slices is written as one over four.
```

- A paragraph that starts `Question N:` or `Answer N:` becomes a quiz scene titled "Question N" or
  "Answer N". Anything else is a normal scene.
- **Question scene:** the text before `A,` is the question. Options are read in order as `A,`, `B,`, `C,`
  and so on, up to `F` (two to six options). Each option is a point box; it appears as the
  voice-over reaches it.
- **Answer scene:** the letter and its option (shown as "B: one quarter"), then the explanation.
- On the Scenes step a quiz scene shows one line per box, so you can add or remove an option. Point
  boxes can be moved and rotated like those in other scenes.
- If the options are not found in order (A, B, ...), the scene keeps its "Question N" title but is drawn
  as a normal scene (numbered boxes).
- A scene's type (`kind`: `q` or `a`) is saved in the project file.

## Run it locally

Serve the repo root (not this folder) with any static web server, for example:

```bash
python -m http.server 4173
```

Open <http://localhost:4173/video-maker/>. The page must be opened through a web server, not as a
`file://` page, because it loads ES modules and layout files.

## Animated GIFs

`src/media.js` decodes every frame of a GIF with the browser's `ImageDecoder` (Chrome and Edge) and
keeps each frame's delay. `gifSync()` in `src/render.js` paints the frame for the current time into a
canvas, so the preview, Play and the MP4 export all show the same frame at the same time, and the GIF
repeats while its scene is on screen. Frames are scaled down to 1080 px on the longest side, and a GIF
that would need more than 300 MB uses its first frame only (the status line says so). A single-frame
GIF, or a browser without `ImageDecoder` (for example Firefox), shows the first frame. The original
file is what a saved project keeps.

## Video voice-over

On the Script and voice-over step, the voice-over upload also takes a video (for example MP4 or WebM). Its
sound is the voice-over, exactly as for an audio file, and the video itself plays behind the opening card and
every scene from 0:00, carrying on from one scene to the next. It is `state.GBG` (`{ o, off, op }`), drawn by
`gbgDraw()` in `src/render.js`. The picture is muted (the sound comes from the voice-over), so playback and the
MP4 export need nothing extra for audio. Uploading or recording another voice-over, or removing it, drops the
video. A saved project keeps the video inside its `audio` entry, and `gbg` holds only the settings.

On the Design step, a "Video behind the card and every scene" panel shows when a video voice-over is loaded. Click
its thumbnail to size it (10 to 300%) and drag it on the preview; opacity is there too. That size and place
(`state.GBG.gp`) is the default for every scene, and "Use this size and place in all scenes" there clears the
per-scene settings. Choosing a scene's own size on the Scenes step copies the default into that scene first
(`scene.gp`), so each scene can then differ.


On the Scenes step, open "More options" in a scene card to untick "Show the shared picture or video in this
scene" (`off`; the sound keeps playing), set its opacity (`scene.gop`), or size and place it: click its
thumbnail, set Size (10 to 300%) and drag it on the preview. Each scene keeps its own size and place
(`scene.gp`); `gproxy()` in `src/render.js` lets the existing drag and Size code work on it. "Use this size and
place in all scenes" copies one scene setting to the rest. A scene\u0027s own background pictures are drawn on top
of it.

## Browser support

Best in current Chrome or Edge. MP4 export uses `VideoEncoder` and `AudioEncoder`, and animated GIFs use
`ImageDecoder`; other browsers may fall back or not support them.

## File formats

- **Layout** (`layouts/*.json`, "Save layout"): `bg`, `size`, `theme`, `scene` flags and `els` (text, rect
  and image items). An image `src` is a path relative to this folder or a `data:` URL. The old keyword
  `"illus"` still loads and means `images/illustration.png`.
- **Project** ("Save project"): `format: "video-maker-project"`, `version`, `size`, `layout`, `script`,
  `settings`, `audio` and `scenes`. Backgrounds and audio are embedded as `data:` URLs, so the file is
  self-contained.
