import { useEffect, useRef, useState } from 'react';
import type { RuntimeRendererProps } from '../blockApi';
import type { ButtonProps, StateDecor } from '../../schema/types';
import { buttonStyle, buttonDecor } from './Canvas';
import { fontStack } from '../../shared/fonts';

// The player wrapper owns the click (runtime.clickBlock). The button is
// purely visual so the whole hit area matches the block bounds.
export function ButtonRuntime({ block, stateStyle, runtime }: RuntimeRendererProps) {
  const base = block.props as ButtonProps;
  const props = stateStyle
    ? { ...base, fill: stateStyle.fill ?? base.fill, textColor: stateStyle.textColor ?? base.textColor }
    : base;
  const now = stateStyle?.decor;
  // When a state with its own shapes ends, those shapes play their wipe out
  // before they go (a hover bar that wipes off to the right).
  const [leaving, setLeaving] = useState<StateDecor[] | null>(null);
  const prev = useRef<StateDecor[] | undefined>(undefined);
  useEffect(() => {
    const was = prev.current;
    prev.current = now;
    if (was && was !== now && was.some((d) => d.wipeOut)) {
      setLeaving(was.filter((d) => d.wipeOut));
      const ms = Math.max(...was.map((d) => (d.dur ?? 0.75) * 1000));
      const id = window.setTimeout(() => setLeaving(null), ms);
      return () => window.clearTimeout(id);
    }
    if (now) setLeaving(null);
    return undefined;
  }, [now]);
  if (base.control) return <ControlFace props={props} on={runtime.getBlockState(block.id) === 'selected'} />;
  return (
    <div className="btn-face" style={buttonStyle(props)}>
      {now ? stateDecor(now, 'in') : buttonDecor(props)}
      {!now && leaving ? stateDecor(leaving, 'out') : null}
      <span style={{ position: 'relative' }}>{props.label}</span>
    </div>
  );
}

// A wipe from (in) or toward (out) one side, as a clip-path animation.
function stateDecor(decor: StateDecor[], phase: 'in' | 'out') {
  return decor.map((d, i) => {
    const side = phase === 'in' ? d.wipeIn : d.wipeOut;
    const animation = side ? `ml-wipe-${phase}-${side} ${d.dur ?? 0.75}s linear both` : undefined;
    return (
      <span key={`${phase}${i}`} aria-hidden="true" style={{ position: 'absolute', left: `${d.x}%`, top: `${d.y}%`, width: `${d.w}%`, height: `${d.h}%`, background: d.fill, pointerEvents: 'none', animation }} />
    );
  });
}

// A check box or radio button: the mark, then the label. The mark is drawn
// here, so it shows Selected without any state styling.
export function ControlFace({ props, on }: { props: ButtonProps; on: boolean }) {
  const color = props.textColor ?? '#1c211d';
  const accent = props.fill ?? 'var(--player-accent, #2f9e6e)';
  const size = Math.round(props.fontSize * 1.15);
  return (
    <div className={`btn-block-ctl-face ${props.control}${on ? ' on' : ''}`} style={{ color, fontSize: props.fontSize, fontFamily: props.fontFamily ? fontStack(props.fontFamily) : undefined, fontWeight: props.fontWeight ?? 500, letterSpacing: props.letterSpacing }}>
      <span className="btn-block-ctl-mark" aria-hidden="true" style={{ width: size, height: size, borderColor: on ? accent : 'currentColor', background: on && props.control === 'checkbox' ? accent : 'transparent' }}>
        {on && props.control === 'checkbox' && (
          <svg viewBox="0 0 24 24" width="80%" height="80%" fill="none" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
        )}
        {on && props.control === 'radio' && <span className="btn-block-ctl-dot" style={{ background: accent }} />}
      </span>
      <span className="btn-block-ctl-label">{props.label}</span>
    </div>
  );
}
