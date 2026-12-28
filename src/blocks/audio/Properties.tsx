import type { PropertiesRendererProps } from '../blockApi';
import { useState } from 'react';
import type { AudioProps } from '../../schema/types';
import { CheckboxInput, Field, ImagePicker, TextArea, TextInput } from '../../editor/fields';
import { VoiceRecorder } from '../../editor/VoiceRecorder';
import { AudioBaker } from '../../editor/AudioBaker';
import { useProjectStore } from '../../state/projectStore';
import { useUiStore } from '../../state/uiStore';

export function AudioProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const props = block.props as AudioProps;
  const timed = Boolean(block.timing);
  const captioned = useProjectStore((s) => Boolean(s.project.slides.find((x) => x.id === s.selection.slideId)?.timeline?.captionsVtt));
  const [speaking, setSpeaking] = useState(false);
  const [remade, setRemade] = useState(false);
  return (
    <>
      <Field label="Label (shown on the canvas and timeline)">
        <TextInput value={props.label ?? ''} placeholder="Audio" onChange={(v) => onUpdateProps((p: AudioProps) => { p.label = v || undefined; })} />
      </Field>
      <Field label="Source (URL or upload)">
        <ImagePicker accept="audio/*" src={props.src} onChange={(v) => onUpdateProps((p: AudioProps) => { p.src = v; delete p.spoken; })} />
      </Field>
      <VoiceRecorder onRecorded={(dataUrl) => onUpdateProps((p: AudioProps) => { p.src = dataUrl; delete p.spoken; })} />
      <button type="button" className="btn" disabled={!props.src} title="Change the volume, trim silence, cut rumble and quiet the background" onClick={() => useUiStore.getState().setTool('audioEdit')}>Edit audio</button>
      <Field label="Voice script">
        <TextArea value={props.voiceScript ?? ''} rows={5} placeholder="What the voice says" onChange={(v) => onUpdateProps((p: AudioProps) => { p.voiceScript = v || undefined; })} />
      </Field>
      <button type="button" className="btn" aria-expanded={speaking} disabled={!speaking && !props.voiceScript?.trim()} onClick={() => setSpeaking(!speaking)}>Make audio from the script</button>
      {speaking && (
        <AudioBaker
          text={props.voiceScript ?? ''}
          bakeLabel="Make and replace the audio"
          emptyHint="Write the script first."
          onBaked={(r) => { onUpdateProps((p: AudioProps) => { p.src = r.dataUrl; p.spoken = props.voiceScript; }); setRemade(true); }}
        />
      )}
      {remade && captioned && <p className="hint" role="status">This slide's captions were timed to the old audio. Check them under Captions in the Slide settings.</p>}
      <p className="hint">Only you see the script. Changing it doesn't change the audio until you make it again.</p>
      <Field label="Transcript">
        <TextArea value={props.transcript ?? ''} rows={5} placeholder="The words of this clip, for learners to read" onChange={(v) => onUpdateProps((p: AudioProps) => { p.transcript = v || undefined; })} />
      </Field>
      {props.spoken?.trim() && props.transcript !== props.spoken && (
        <button type="button" className="btn" onClick={() => onUpdateProps((p: AudioProps) => { p.transcript = p.spoken; })}>Use the words the voice says</button>
      )}
      <p className="hint">Learners open it from the player's Transcript tab, which shows on every slide with a transcript.</p>
      <CheckboxInput
        label="Hidden in player (narration track)"
        checked={props.hideInPlayer ?? false}
        onChange={(v) => onUpdateProps((p: AudioProps) => { p.hideInPlayer = v || undefined; })}
      />
      {!props.hideInPlayer && (
        <CheckboxInput label="Show controls" checked={props.controls} onChange={(v) => onUpdateProps((p: AudioProps) => { p.controls = v; })} />
      )}
      {timed ? (
        <p className="hint">On the timeline this plays automatically when its bar is reached, follows the seekbar, and pauses with the slide - like any timed object. Drag its bar to set when it starts. To caption it, open Captions in the Slide settings.</p>
      ) : (
        <CheckboxInput label="Autoplay" checked={props.autoplay} onChange={(v) => onUpdateProps((p: AudioProps) => { p.autoplay = v; })} />
      )}
    </>
  );
}
