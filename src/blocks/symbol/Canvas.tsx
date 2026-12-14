import { CanvasRendererProps, RuntimeRendererProps } from '../blockApi';
import { useProjectStore } from '../../state/projectStore';
import { expandInstance } from '../../engine/symbols';
import { GroupCanvas } from '../group/Canvas';
import { GroupRuntime } from '../group/Runtime';

// A linked copy on the authoring canvas: the symbol's objects as they look
// in this copy (its size, its words). It is moved and sized as one object;
// the symbol itself is edited on its own stage.
export function SymbolCanvas({ block, selected }: CanvasRendererProps) {
  const project = useProjectStore((s) => s.project);
  const e = expandInstance(project, block);
  if (!e) {
    return <div className="symbol-missing">Symbol not found</div>;
  }
  return (
    <div className="symbol-copy" data-symbol-copy="" style={{ width: '100%', height: '100%', position: 'relative' }}>
      <GroupCanvas block={e.group} selected={selected} onUpdateProps={() => {}} />
    </div>
  );
}

// The player never sees a copy (resolveMasters turns each into a group);
// this is only a fallback for a stray one.
export function SymbolRuntime(props: RuntimeRendererProps) {
  const e = expandInstance(props.runtime.project, props.block);
  return e ? <GroupRuntime {...props} block={e.group} /> : null;
}
