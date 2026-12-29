import { tut } from './tutorials/targets';
import { useState } from 'react';
import { selectedIds, useProjectStore, useSelectedBlock } from '../state/projectStore';
import { BLOCKS } from '../blocks/registry';
import { CheckboxInput, Field, NumberInput, Row, SelectInput, TextInput } from './fields';
import { EffectsPanel } from './EffectsPanel';
import { AnimatePanel } from './AnimatePanel';
import { BlockAudioSection } from './BlockAudioSection';

import { Section } from './Section';
import type { Block, ImageProps } from '../schema/types';
import { CharacterSection } from './CharacterSection';
// The block editing home: a tabbed right-side panel restoring the original
// Properties / Effects / Animate split. The ribbon keeps quick actions; the
// deep editing (block options, shadow/reflection/states, entrance/exit
// stacks, motion paths, per-block audio) lives here where it has room.

type BlockTab = 'properties' | 'effects' | 'animate';

// How many effects (shadow, reflection, state styles) and animations
// (entrance, exit, motion, emphasis) a block carries, for the sub-tab counts.
export function blockTabCounts(block: Block | null | undefined): { effects: number; animate: number } {
  if (!block) return { effects: 0, animate: 0 };
  const t = block.timing;
  const anim = (spec?: { type?: string }) => (spec && spec.type && spec.type !== 'none' ? 1 : 0);
  return {
    effects: (block.shadow ? 1 : 0) + (block.glow ? 1 : 0) + (block.softEdge ? 1 : 0) + (block.reflection ? 1 : 0) + Object.keys(block.stateStyles ?? {}).length,
    // Emphasis is set on the Animate tab, so it counts there.
    animate: anim(t?.animIn) + anim(t?.animOut) + (t?.animInStack?.length ?? 0) + (t?.animOutStack?.length ?? 0) + (block.motion ? 1 : 0) + (block.emphasis && block.emphasis !== 'none' ? 1 : 0)
  };
}

export function BlockPanel() {
  const [tab, setTab] = useState<BlockTab>('properties');
  const block = useSelectedBlock();
  const counts = blockTabCounts(block);
  return (
    <>
      <div className="tabs" role="tablist" aria-label="Object settings">
        {(['properties', 'effects', 'animate'] as const).map((t) => {
          const count = t === 'effects' ? counts.effects : t === 'animate' ? counts.animate : 0;
          return (
            <button key={t} {...(t === 'effects' && tut('block-effects'))} role="tab" aria-selected={tab === t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
              {t === 'properties' ? 'Properties' : t === 'effects' ? 'Effects' : 'Animate'}
              {count > 0 && <span className="rtab-count">{count}</span>}
            </button>
          );
        })}
      </div>
      {tab === 'effects' && <EffectsPanel />}
      {tab === 'animate' && <AnimatePanel />}
      {tab === 'properties' && <PropertiesTab />}
    </>
  );
}

function PropertiesTab() {
  const block = useSelectedBlock();
  const selection = useProjectStore((s) => s.selection);
  const updateBlock = useProjectStore((s) => s.updateBlock);

  if (selectedIds(selection).length >= 2) {
    return (
      <div className="panel-scroll">
        <p className="hint">Several objects are selected. Change their look together on the Format tab, and line them up on the Arrange tab. Select one object to see all of its options here.</p>
        <ButtonSetForMany ids={selectedIds(selection)} />
      </div>
    );
  }
  if (!block) {
    return (
      <div className="panel-scroll">
        <p className="hint">Select a block on the canvas (or a bar in the timeline) to edit its name, position, and options here.</p>
      </div>
    );
  }

  const def = BLOCKS[block.type];
  return (
    <div className="panel-scroll">

      <Field label="Name">
        <TextInput
          value={block.name ?? ''}
          placeholder={def.label}
          onChange={(v) => updateBlock(block.id, (b) => { b.name = v || undefined; })}
        />
      </Field>

      {block.type === 'image' && (block.props as ImageProps).character && (
        <Section id="character" title="Character" keywords="character person open peeps skin hair beard facial hair glasses clothes shirt pants scrubs colors recolor credit artist edit reconfigure save library saved reuse" defaultOpen>
          <CharacterSection key={block.id} block={block} />
        </Section>
      )}

      {/* The block's own options come first and open; the rest fold away. */}
      <Section id={`options.${block.type}`} title={`${def.label} options`} keywords="text label style font color fill border autofit shrink columns direction rotate stacked right-to-left rtl recolor grayscale brightness contrast crop flip mirror rounded corners" defaultOpen>
        <def.Properties
          block={block}
          onUpdateProps={(fn, history = true) => updateBlock(block.id, (b) => fn(b.props), history)}
        />
      </Section>

      <Section id="layout" title="Layout" keywords="position size x y width height rotation" summary={`${Math.round(block.x)}, ${Math.round(block.y)} · ${Math.round(block.w)} × ${Math.round(block.h)}${block.rotation ? ` · ${block.rotation}°` : ''}`}>
        <Row>
          <Field label="X"><NumberInput value={Math.round(block.x)} onChange={(v) => updateBlock(block.id, (b) => { b.x = v; })} /></Field>
          <Field label="Y"><NumberInput value={Math.round(block.y)} onChange={(v) => updateBlock(block.id, (b) => { b.y = v; })} /></Field>
        </Row>
        <Row>
          <Field label="W"><NumberInput value={Math.round(block.w)} min={20} onChange={(v) => updateBlock(block.id, (b) => { b.w = Math.max(20, v); })} /></Field>
          <Field label="H"><NumberInput value={Math.round(block.h)} min={20} onChange={(v) => updateBlock(block.id, (b) => { b.h = Math.max(20, v); })} /></Field>
        </Row>
        <Field label="Rotation">
          <NumberInput
            value={block.rotation ?? 0} step={15}
            onChange={(v) => updateBlock(block.id, (b) => { b.rotation = v ? ((v % 360) + 360) % 360 : undefined; })}
          />
        </Field>
      </Section>

      <Section id="accessibility" title="Accessibility" keywords="screen reader aria alt" summary={`Screen reader: ${block.aria === 'include' ? 'included' : block.aria === 'exclude' ? 'excluded' : 'auto'}`}>
        <Field label="Screen reader">
          <SelectInput
            value={block.aria ?? 'auto'}
            options={[{ value: 'auto', label: 'Auto' }, { value: 'include', label: 'Include' }, { value: 'exclude', label: 'Exclude' }]}
            onChange={(v) => updateBlock(block.id, (b) => { b.aria = v === 'auto' ? undefined : (v as 'include' | 'exclude'); })}
          />
        </Field>
      </Section>

      <DragSection block={block} />
      <ButtonSetSection block={block} />

      <Section id="audio" title="Audio" keywords="sound narration" summary={block.audio?.src ? 'Attached' : 'None'}>
        <BlockAudioSection block={block} />
      </Section>
    </div>
  );
}

// Set names used on the selected slide, in order of first use.
function useSlideSets(): string[] {
  return useProjectStore((s) => {
    const slide = s.project.slides.find((sl) => sl.id === s.selection.slideId);
    const names: string[] = [];
    const visit = (blocks: Block[]) => blocks.forEach((b) => {
      if (b.buttonSet && !names.includes(b.buttonSet)) names.push(b.buttonSet);
      if (b.type === 'group') visit((b.props as { blocks: Block[] }).blocks);
    });
    slide?.layers.forEach((l) => visit(l.blocks));
    return names.join('\n');
  }).split('\n').filter(Boolean);
}
const nextSetName = (sets: string[]) => { let i = sets.length + 1; while (sets.includes(`Set ${i}`)) i++; return `Set ${i}`; };

// Button set: selecting one member returns the others to Normal.
function ButtonSetSection({ block }: { block: Block }) {
  const updateBlock = useProjectStore((s) => s.updateBlock);
  const sets = useSlideSets();
  const NEW = '\u0000new';
  return (
    <Section id="buttonset" title="Button set" keywords="button set radio group exclusive selected toggle" summary={block.buttonSet ?? 'None'}>
      <Field label="Set">
        <SelectInput
          value={block.buttonSet ?? ''}
          options={[{ value: '', label: 'None' }, ...sets.map((n) => ({ value: n, label: n })), { value: NEW, label: 'New set' }]}
          onChange={(v) => updateBlock(block.id, (b) => { b.buttonSet = v === NEW ? nextSetName(sets) : v || undefined; })}
        />
      </Field>
      {block.buttonSet && (
        <Field label="Set name">
          <TextInput value={block.buttonSet} onChange={(v) => {
            const old = block.buttonSet;
            const name = v.trim();
            if (!name || name === old) return;
            // Renaming renames the set for every member on the slide.
            const ids = useProjectStore.getState().project.slides.find((sl) => sl.layers.some((l) => l.blocks.some((x) => x.id === block.id)))?.layers.flatMap((l) => l.blocks).filter((x) => x.buttonSet === old).map((x) => x.id) ?? [block.id];
            ids.forEach((id, i) => updateBlock(id, (b) => { b.buttonSet = name; }, i === 0));
          }} />
        </Field>
      )}
      <p className="hint">Selecting one object in a set turns the others in the set back to Normal, like radio buttons.</p>
    </Section>
  );
}

// With several objects selected: put them all in a new button set.
function ButtonSetForMany({ ids }: { ids: string[] }) {
  const updateBlock = useProjectStore((s) => s.updateBlock);
  const sets = useSlideSets();
  return (
    <button type="button" className="btn" onClick={() => { const name = nextSetName(sets); ids.forEach((id, i) => updateBlock(id, (b) => { b.buttonSet = name; }, i === 0)); }}>
      Make a button set
    </button>
  );
}

// Drag options, shown once a drag over or drop on trigger drags this block.
function DragSection({ block }: { block: Block }) {
  const updateBlock = useProjectStore((s) => s.updateBlock);
  const dragged = useProjectStore((s) => s.project.slides.some((sl) => sl.triggers.some((t) => (t.event === 'onDragOver' || t.event === 'onDropOn') && t.sourceBlockId === block.id)));
  if (!dragged) return null;
  const set = (key: 'returnIfMissed' | 'snap', on: boolean) => updateBlock(block.id, (b) => {
    const d = { ...b.drag, [key]: on || undefined };
    b.drag = d.returnIfMissed || d.snap ? d : undefined;
  });
  const summary = [block.drag?.returnIfMissed && 'returns if missed', block.drag?.snap && 'snaps'].filter(Boolean).join(', ') || 'stays where dropped';
  return (
    <Section id="drag" title="Drag and drop" keywords="drag drop target snap return freeform" summary={summary}>
      <CheckboxInput label="Return to start if not dropped on a target" checked={!!block.drag?.returnIfMissed} onChange={(v) => set('returnIfMissed', v)} />
      <CheckboxInput label="Snap to the center of the target" checked={!!block.drag?.snap} onChange={(v) => set('snap', v)} />
    </Section>
  );
}
