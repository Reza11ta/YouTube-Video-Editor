<img src="assets/intro.svg" width="155" align="right" alt="">

# Framecut

A local video editor for YouTube videos and Shorts. Cut gameplay, mix a soundtrack, position captions and export a finished video in your desktop browser.

## Run on Windows

1. [Download the project](https://github.com/Reza11ta/YouTube-Video-Editor/archive/refs/heads/main.zip) and extract the ZIP, or clone this repository.
2. Open **index.html** in a recent version of **Chrome** or **Microsoft Edge**. Keep the assets folder beside it.
3. Drop a video onto the window or click **Import media**. H.264 MP4 with AAC audio is a good starting point.

All processing runs locally. The editor works offline without installation, a build step or a server. **Export before closing or refreshing the tab.** The browser remembers the theme. The editable timeline lives only in the open tab.

## Make a Short

1. Choose **Canvas → Shorts** for a 1080 × 1920 frame, 2.51× zoom and a blurred background. The full video fades in over 0.12 seconds and out over 1.5 seconds. Music settings stay unchanged. Drag the picture to keep the subject in view. Choose **Solid** for a custom background color.
2. Click the ruler or type a time in the preview clock. Press **S** at both ends of an unwanted section, click that section and press **Delete**. The remaining clips move together. Use **Keep only** to isolate one clip.
3. Open **Clip** for numeric source trims and playback speed. Use **Audio** to add music, listen to it on its own and set the two volume levels independently.
4. Drag the music strip to move it or drag either edge to trim it. **In / Out** selects seconds from the song. **Start / End** sets its placement on the timeline. Music and captions keep their timeline positions when you cut video, so check their timing after a cut.
5. Choose **Text → Add text** at the playhead. Drag the caption in Preview and set the duration, size and color in the Text panel.
6. Click **Export**, choose your settings and click **Export video**. The file goes to your browser downloads unless you choose direct saving.

For horizontal footage, **Long video** sets a 1920 × 1080 canvas. Square and 4:5 frames are also available. The canvas settings apply to the entire video. Speed changes also change audio pitch. Muting the preview leaves export volume unchanged.

## Filters and fades

- **Filters** shows eight looks using the current video frame. Pick a thumbnail and adjust **Intensity**. **Original** bypasses the filter, while **Reset** also restores intensity to 100%. Filters affect the video and its blurred background. Captions keep their colors.
- **Clip → Fade** controls the fade from black and back to black. Choose **Full video** for the beginning and end of the whole edit or **This clip** for the selected segment. Splitting keeps the fades on the original outer edges. Video fades include captions and leave the original audio unchanged.
- **Audio → Music fade** adjusts the soundtrack independently. Fade times follow the trimmed music at its chosen playback speed. If the video ends first, the music fades out at the video end.

Enter durations in seconds. Zero disables a fade. If the two durations exceed the available time, both shrink proportionally to fit. Filters and fades are included in MP4 and WebM exports.

## Export options

| Setting | Choices |
| --- | --- |
| File | MP4 with H.264 and AAC, or WebM with VP9 and Opus |
| Resolution | 1080p or 1440p, oriented to match the canvas |
| Frame rate | 30, 50, 60 or 120 fps |

Codec support depends on Windows, the browser and the hardware. If encoding fails, try a lower frame rate or switch formats. For long recordings, use **Save directly to disk** when available to limit memory use. The editor supports multiple video clips, one background music track and multiple timed text layers.

## Keyboard shortcuts

| Action | Keys |
| --- | --- |
| Play or pause | Space |
| Step backward or forward | ← or → |
| Jump one second | Shift + ← or → |
| Jump to start or end | Home or End |
| Split at the playhead | S |
| Remove selection | Delete |
| Undo or redo | Ctrl + Z or Ctrl + Y |

## How it works

Framecut uses HTML, CSS and vanilla JavaScript. Preview and export share the same canvas composition. [Mediabunny](https://github.com/Vanilagy/mediabunny) and WebCodecs decode source media and encode each output frame. The audio mixer combines both tracks on a 48 kHz stereo clock.

Bundled assets include [Mediabunny](assets/Mediabunny.LICENSE), [Lucide icons](assets/Lucide.LICENSE) and [Inter](assets/Inter.LICENSE).
