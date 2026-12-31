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
3. Open **Clip** to trim the selected segment and adjust its speed and volume. Use **Audio** to add music and set its volume separately.
4. Drag the music strip to move it or drag either edge to trim it. **In / Out** selects seconds from the song. **Start / End** sets its placement on the timeline. Music and captions keep their timeline positions when you cut video, so check their timing after a cut.
5. Choose **Text → Add text** at the playhead. Drag the caption in Preview and set the duration, size and color in the Text panel.
6. Click **Export**, choose your settings and click **Export video**. The file goes to your browser downloads unless you choose direct saving.

For horizontal footage, **Long video** sets a 1920 × 1080 canvas. Square and 4:5 frames are also available. The canvas settings apply to the entire video. Speed changes also change audio pitch. Muting the preview leaves export volume unchanged.

## Lower the video sound for one section

To lower the original audio between 40 and 50 seconds, split at **00:40** and **00:50**. Click the middle segment on the video track and drag **Clip volume** in either **Clip** or **Audio**. The other segments and background music keep their levels. Use **Audio → Apply volume to all clips** only when you want the same volume throughout.

For slow motion or fast playback, change **Clip speed** on the selected segment. For camera movement, choose **Clip → Motion** and adjust **Amount** to zoom or pan over that segment. The canvas settings stay the same for the other clips.

Click the number beside a slider to type a precise value, such as **1.25** for zoom or **42.5** for volume. Press **Enter** or click elsewhere to apply it. Press **Esc** to cancel.

## Ease into slow motion

1. Split at both ends of the action, select the middle clip and turn on **Clip → Speed ramp**. A normal clip starts at **1×**, eases down to **0.4×**, then returns to **1×**. If you already set a different clip speed, it becomes the target.
2. Adjust **Target speed** for slower or faster action. **In (s)** and **Out (s)** set each transition in playback seconds. Set either to zero for an instant change. The editor shortens transitions to fit short clips.
3. Click or drag on the curve to check the timing. The chart shows the new clip duration. Turn off **Speed ramp** for a constant target speed, or choose **Reset to 1×** for normal playback.

With the default 0.6-second transitions, five seconds of footage play for 11.6 seconds. The original sound follows the picture. Music and captions stay on the project clock, so check their timing after changing speed.

## Filters and fades

- **Filters** shows eight looks using the current video frame. Pick a thumbnail and adjust **Intensity**. **Original** bypasses the filter, while **Reset** also restores intensity to 100%. Filters affect the video and its blurred background. Captions keep their colors.
- **Clip → Fade** controls the fade from black and back to black. Choose **Full video** for the beginning and end of the whole edit or **This clip** for the selected segment. Splitting keeps the fades on the original outer edges. Video fades include captions and leave the original audio unchanged.
- **Audio → Music fade** adjusts the soundtrack independently. Fade times follow the trimmed music at its chosen playback speed. If the video ends first, the music fades out at the video end.

Enter durations in seconds. Zero disables a fade. If the two durations exceed the available time, both shrink proportionally to fit. Filters and fades are included in MP4 and WebM exports.

## Export options

| Setting | Choices |
| --- | --- |
| File | MP4 with H.264, or WebM with VP9 |
| Audio | Automatic source copy or mix. The export panel shows the codec and rate. |
| Resolution | 1080p or 1440p, oriented to match the canvas |
| Frame rate | 30, 50, 60 or 120 fps |

Codec support depends on Windows, the browser and the hardware. If encoding fails, try a lower frame rate or switch formats. For long recordings, use **Save directly to disk** when available to limit memory use. The editor supports multiple video clips, one background music track and multiple timed text layers.

### Audio and picture quality

- **Original audio** copies compatible audio packets without recompression. This works for a single unedited soundtrack at full volume starting at zero. To use a song by itself, set **Clip volume** to zero for all video clips. MP4 supports direct copy of MP3, AAC, FLAC and Opus in Framecut. WebM supports Opus.
- **Audio target** applies when mixing, trimming or changing sound. The stereo mix targets the music file's measured average bitrate. Actual rates can vary with the codec and duration. MP4 uses AAC where supported and Opus for other supported rates. A lossless source such as PCM WAV or FLAC uses FLAC for an MP4 mix. WebM mixes use Opus up to 510 kbps. Some players have limited support for MP4 audio beyond AAC.
- A full, continuous video with matching dimensions, codec and constant frame rate can keep its original video packets, even when split for volume adjustments. Framecut renders edited video from the source frames at the requested resolution. Zooming and re-encoding can reduce fine detail.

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

Framecut uses HTML, CSS and vanilla JavaScript. Preview and export share the same canvas composition. Mediabunny and WebCodecs process the original media. The mixer adapts to the output sample rate and limits peaks when the combined tracks would clip.

Bundled assets include [Mediabunny](https://www.npmjs.com/package/mediabunny/v/1.66.8) and its [FLAC encoder](https://www.npmjs.com/package/@mediabunny/flac-encoder/v/1.66.8) under [MPL 2.0](assets/Mediabunny.LICENSE), [libFLAC](assets/libFLAC.LICENSE), [Lucide icons](assets/Lucide.LICENSE) and [Inter](assets/Inter.LICENSE).
