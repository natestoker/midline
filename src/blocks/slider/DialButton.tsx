import type { Block } from '../../schema/types';
import { useProjectStore } from '../../state/projectStore';
import { canBecomeDial, toDial } from './convert';

export function DialButton({ block }: { block: Block }) {
  if (!canBecomeDial(block)) return null;
  return (
    <button className="btn" onClick={() => useProjectStore.getState().updateBlock(block.id, toDial)} title="Makes it a dial: the learner turns it to set a number, as with Storyline's Convert to Dial">
      Convert to dial
    </button>
  );
}
