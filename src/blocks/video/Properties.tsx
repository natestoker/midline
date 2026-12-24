import { videoMuted, videoStart, type VideoStart } from './playback';
import type { PropertiesRendererProps } from '../blockApi';
import type { VideoProps } from '../../schema/types';
import { CheckboxInput, Field, ImagePicker, SelectInput, TextArea, TextInput } from '../../editor/fields';
import { videoEmbed } from './embed';
import { cuesToVtt, srtToVtt } from '../../editor/transcribe';
import { CaptionMaker } from '../../editor/CaptionMaker';
import { useUiStore } from '../../state/uiStore';
import { hasVideoEdits } from './edit';

export function VideoProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const props = block.props as VideoProps;

  // Read an uploaded .vtt/.srt file as text and store it. SRT is converted to
  // VTT (comma decimal separators -> dots, plus the WEBVTT header) so authors
  // can drop in either format.
  const onCaptionFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      let text = String(reader.result);
      if (/\.srt$/i.test(file.name) || !/^WEBVTT/.test(text.trim())) {
        text = srtToVtt(text);
      }
      onUpdateProps((p: VideoProps) => { p.captionsVtt = text; });
    };
    reader.readAsText(file);
  };

  const embed = videoEmbed(props.src);
  return (
    <>
      <Field label="Source (URL or upload)">
        <ImagePicker accept="video/*" src={props.src} onChange={(v) => onUpdateProps((p: VideoProps) => { p.src = v; })} />
      </Field>
      {embed
        ? <p className="hint">{embed.kind === 'youtube' ? 'YouTube' : 'Vimeo'} video. It plays in the platform's own player and needs a connection. Captions come from the platform, and play, pause and "finishes playing" triggers don't reach it.</p>
        : <p className="hint">A YouTube or Vimeo link works here too.</p>}
      {!embed && (
        <>
          <button type="button" className="btn" disabled={!props.src} title="Trim the start and end, crop the picture, and set volume, brightness and contrast" onClick={() => useUiStore.getState().setTool('videoEdit')}>Edit video</button>
          {hasVideoEdits(props) && <p className="hint">This video has edits (trim, crop, volume or look). The file itself is unchanged.</p>}
        </>
      )}
      <Field label="Poster image (shown before play)">
        <ImagePicker accept="image/*" src={props.poster ?? ''} onChange={(v) => onUpdateProps((p: VideoProps) => { p.poster = v || undefined; })} />
      </Field>
      <CheckboxInput label="Show controls" checked={props.controls} onChange={(v) => onUpdateProps((p: VideoProps) => { p.controls = v; })} />
      {embed
        ? <CheckboxInput label="Autoplay (muted)" checked={props.autoplay} onChange={(v) => onUpdateProps((p: VideoProps) => { p.autoplay = v; })} />
        : (
          <>
            <Field label="Start">
              <SelectInput
                ariaLabel="Start"
                value={videoStart(block)}
                options={[
                  { value: 'auto', label: 'Automatically' },
                  { value: 'click', label: 'When clicked' },
                  { value: 'trigger', label: 'By a trigger' }
                ]}
                onChange={(v) => onUpdateProps((p: VideoProps) => {
                  p.autoplay = (v as VideoStart) === 'auto';
                  p.startOn = v === 'auto' ? undefined : (v as 'click' | 'trigger');
                })}
              />
            </Field>
            {videoStart(block) === 'trigger' && <p className="hint">Add a trigger with the Play media action to start it.</p>}
            <CheckboxInput label="Muted" checked={videoMuted(props)} onChange={(v) => onUpdateProps((p: VideoProps) => { p.muted = v; })} />
            {videoStart(block) === 'auto' && !videoMuted(props) && <p className="hint">Browsers hold the sound back until the learner's first click in the course. Until then the video plays muted.</p>}
          </>
        )}
      <CheckboxInput label="Loop" checked={props.loop} onChange={(v) => onUpdateProps((p: VideoProps) => { p.loop = v; })} />
      {!embed && !props.controls && (
        <CheckboxInput label="Click the video to play or pause" checked={props.pauseOnClick ?? false} onChange={(v) => onUpdateProps((p: VideoProps) => { p.pauseOnClick = v || undefined; })} />
      )}

      {!embed && <>
      <div className="divider" />
      <h4 className="panel-subtitle">Captions (WebVTT)</h4>
      {props.src && (
        <CaptionMaker
          sources={[{ src: props.src, offset: 0 }]}
          hasCaptions={Boolean(props.captionsVtt?.trim())}
          onDone={(cues, lang) => onUpdateProps((p: VideoProps) => {
            p.captionsVtt = cuesToVtt(cues) || undefined;
            if (p.captionsVtt) { p.captionsLang = lang.id; p.captionsLabel = lang.label; }
          })}
        />
      )}
      <label className="field">
        <span className="field-label">Upload .vtt or .srt</span>
        <input
          className="input"
          type="file"
          accept=".vtt,.srt,text/vtt"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) onCaptionFile(f); e.target.value = ''; }}
        />
      </label>
      <Field label="…or paste caption cues">
        <TextArea
          value={props.captionsVtt ?? ''}
          rows={5}
          placeholder={'WEBVTT\n\n00:00.000 --> 00:03.000\nWelcome to the course.'}
          onChange={(v) => onUpdateProps((p: VideoProps) => { p.captionsVtt = v || undefined; })}
        />
      </Field>
      {props.captionsVtt && (
        <div className="field-row">
          <Field label="Label">
            <TextInput value={props.captionsLabel ?? ''} placeholder="English" onChange={(v) => onUpdateProps((p: VideoProps) => { p.captionsLabel = v || undefined; })} />
          </Field>
          <Field label="Language">
            <TextInput value={props.captionsLang ?? ''} placeholder="en" onChange={(v) => onUpdateProps((p: VideoProps) => { p.captionsLang = v || undefined; })} />
          </Field>
        </div>
      )}
      </>}
      <p className="hint">Uploads embed inside the published file. Keep video short or host it and paste the URL. Captions need controls on (the CC button toggles them).</p>
    </>
  );
}
