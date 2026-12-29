import { useUiStore } from '../state/uiStore';
import { Modal } from './Modal';

// Help > Keyboard shortcuts (and Shift+? anywhere outside a text field).
// Every key listed here is handled in App.tsx or EditorCanvas.tsx; keep the
// two in step.
const GROUPS: { title: string; keys: [string, string][] }[] = [
  { title: 'File and search', keys: [
    ['Ctrl+S', 'Save the project file'], ['Ctrl+Shift+S', 'Save as a new file'], ['Ctrl+Enter', 'Preview from this slide'],
    ['Ctrl+K', 'Search commands'], ['Ctrl+H', 'Find and replace text'], ['F7', 'Spelling'], ['F1', 'Tutorials; during one, go to its bar and back'], ['Shift+?', 'Show this list']
  ] },
  { title: 'Edit', keys: [
    ['Ctrl+Z', 'Undo'], ['Ctrl+Y', 'Redo (Ctrl+Shift+Z too)'],
    ['Ctrl+C', 'Copy'], ['Ctrl+X', 'Cut'], ['Ctrl+V', 'Paste onto the selected layer'], ['Ctrl+D', 'Duplicate'],
    ['Ctrl+Shift+C', 'Copy the look of an object'], ['Ctrl+Shift+V', 'Paste that look onto the selection'],
    ['Ctrl+A', 'Select everything on the layer'], ['Enter', 'Type in the selected text'], ['Esc', 'Finish typing, then let go of the selection'],
    ['Delete', 'Delete the selection']
  ] },
  { title: 'Slides', keys: [
    ['Ctrl+M', 'New slide after this one'], ['Page Up, Page Down', 'Slide before or after'],
    ['Alt+Up, Alt+Down', 'Move the slide or slides, with the Slides panel in use'],
    ['Ctrl+click, Shift+click', 'Select several slides, in the Slides panel or Story view'], ['Shift+Up, Shift+Down', 'Select more slides, with the Slides panel in use'], ['Ctrl+A', 'Select every slide, with the Slides panel in use'], ['Tab', 'Next object, with the slide in use']
  ] },
  { title: 'Arrange', keys: [
    ['Arrow keys', 'Nudge by 1 pixel'], ['Shift+Arrow keys', 'Nudge by 16 pixels'],
    ['Ctrl+G', 'Group'], ['Ctrl+Shift+G', 'Ungroup'],
    ['Shift+click', 'Add to or take from the selection'], ['Double-click a group', 'Select an object inside it']
  ] },
  { title: 'Panels', keys: [
    ['F6, Shift+F6', 'Next or previous part of the editor: top bar, ribbon, slides, slide, timeline, settings, status bar'],
    ['Alt+click a layer eye', 'Show only that layer'], ['Esc', 'Close Preview, Story view or a dialog; put the format painter down']
  ] }
];

export function ShortcutsDialog() {
  const open = useUiStore((s) => s.tool === 'shortcuts');
  if (!open) return null;
  const close = () => useUiStore.getState().setTool(null);
  const mac = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);
  const show = (k: string) => (mac ? k.replace(/Ctrl\+/g, 'Cmd+').replace(/Alt\+/g, 'Option+') : k);
  return (
    <Modal title="Keyboard shortcuts" onClose={close} width="640px">
      <div className="ks" tabIndex={0} role="group" aria-label="Shortcuts, scroll for more">
        {GROUPS.map((g) => (
          <section key={g.title} className="ks-group">
            <h3 className="ks-title">{g.title}</h3>
            <dl className="ks-list">
              {g.keys.map(([k, what]) => (
                <div key={k} className="ks-row">
                  <dt><kbd>{show(k)}</kbd></dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}
