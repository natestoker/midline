import { textPropsOf } from './shapeText';
import type { Block, BlockType } from '../schema/types';

const TYPE_LABEL: Record<BlockType, string> = {
  text: 'Text', image: 'Image', statement: 'Statement', multipleChoice: 'Multiple choice', matching: 'Matching',
  button: 'Button', hotspot: 'Hotspot', shape: 'Shape', video: 'Video', audio: 'Audio',
  textEntry: 'Text entry', code: 'Code', group: 'Group',
  fillBlank: 'Fill in the blank', progress: 'Progress bar', timer: 'Timer',
  dragDrop: 'Drag and drop', tabs: 'Tabs / accordion',
  flashcards: 'Flashcards', sequence: 'Sequence', slider: 'Slider', checklist: 'Checklist',
  varDisplay: 'Score / value', labeledGraphic: 'Labeled graphic', scenario: 'Scenario',
  results: 'Results', likert: 'Likert scale', marker: 'Marker', table: 'Table', cursor: 'Mouse pointer', zoomRegion: 'Zoom region', model3d: '3D model', panorama: '360-degree picture', symbol: 'Symbol'
};

// A block's shown name: the author's label if set, else a humanized type.
export function blockDisplayName(block: Block): string {
  if (block.name && block.name.trim()) return block.name.trim();
  // Audio blocks carry a friendly label in props; use it on bars/canvas.
  if (block.type === 'audio') {
    const label = (block.props as { label?: string }).label;
    if (label && label.trim()) return label.trim();
  }
  return TYPE_LABEL[block.type] ?? block.type;
}

// What a learner's screen reader calls a clickable object. Its visible words
// come first, so "Start the course" is announced as that and not as the
// author's object name ("Start button button"); WCAG 2.5.3, label in name.
// Objects with no words (hotspots, pictures, plain shapes) keep their name.
export function blockAccessibleName(block: Block): string {
  const p = block.props as { label?: string };
  const raw = block.type === 'button' ? p.label ?? '' : textPropsOf(block)?.html ?? '';
  const text = raw
    .replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
  return text || blockDisplayName(block);
}
