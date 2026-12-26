import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useProjectStore } from '../state/projectStore';
import { THEME_SLOTS, THEME_SLOT_LABELS, describeThemeRef, describeVariant, parseThemeRef, refHex, themeColorsOf, themeRef } from '../shared/theme';

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
    </label>
  );
}

// A field whose content contains buttons (pickers, grids). Rendered as a
// <div>, NOT a <label>: the browser forwards clicks on a label's
// non-interactive area to its first labelable descendant - with a button
// grid inside, any stray click (tile gaps, the caption, the click that
// closes a native color popup) would silently "press" the first tile.
export function ButtonField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      {children}
    </div>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="field-row">{children}</div>;
}

export function TextInput(props: {
  value: string; onChange: (v: string) => void; placeholder?: string; disabled?: boolean; ariaLabel?: string;
}) {
  return (
    <input
      className="input"
      type="text"
      aria-label={props.ariaLabel}
      value={props.value}
      placeholder={props.placeholder}
      onChange={(e) => props.onChange(e.target.value)}
      disabled={props.disabled}
    />
  );
}

export function NumberInput(props: {
  value: number | ''; onChange: (v: number) => void; min?: number; max?: number; step?: number; disabled?: boolean; ariaLabel?: string; placeholder?: string;
}) {
  // What is being typed. A number on its way to the one meant ("4" of "48",
  // or an emptied box) can be below the minimum: it waits here, so the
  // caller's clamp does not rewrite the box between two keystrokes.
  const [draft, setDraft] = useState<string | null>(null);
  const { value, min } = props;
  // Undo, another object or a caller that rounds: the real value wins.
  useEffect(() => { setDraft((d) => (d !== null && Number(d) !== value ? null : d)); }, [value]);
  return (
    <input
      className="input input-number"
      type="number"
      aria-label={props.ariaLabel}
      placeholder={props.placeholder}
      value={draft ?? value}
      min={props.min}
      max={props.max}
      step={props.step}
      onChange={(e) => {
        const v = Number(e.target.value);
        setDraft(e.target.value);
        if (min === undefined || v >= min) props.onChange(v);
      }}
      onBlur={() => setDraft(null)}
      disabled={props.disabled}
    />
  );
}

// A slider with a live numeric readout. Used where a value lives on a
// continuous scale (font weight, opacity) and a spinner would be fiddlier
// than dragging. `format` labels the current value.
export function RangeInput(props: {
  value: number; onChange: (v: number) => void;
  min: number; max: number; step?: number; disabled?: boolean;
  format?: (v: number) => string; ariaLabel?: string;
}) {
  return (
    <div className="range-input">
      <input
        className="range-slider"
        aria-label={props.ariaLabel}
        type="range"
        value={props.value}
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        disabled={props.disabled}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
      <span className="range-value">{props.format ? props.format(props.value) : props.value}</span>
    </div>
  );
}

export function TextArea(props: {
  value: string; onChange: (v: string) => void; rows?: number; placeholder?: string; disabled?: boolean;
}) {
  return (
    <textarea
      className="input textarea"
      rows={props.rows ?? 4}
      value={props.value}
      placeholder={props.placeholder}
      onChange={(e) => props.onChange(e.target.value)}
      disabled={props.disabled}
    />
  );
}

export function SelectInput(props: {
  value: string; onChange: (v: string) => void;
  options: { value: string; label: string }[];
  disabled?: boolean; ariaLabel?: string;
}) {
  return (
    <select className="input" aria-label={props.ariaLabel} value={props.value} onChange={(e) => props.onChange(e.target.value)} disabled={props.disabled}>
      {props.options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

export function CheckboxInput(props: {
  checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean;
  // Several objects that differ: neither on nor off. A click turns it on.
  mixed?: boolean;
}) {
  return (
    <label className={`checkbox ${props.disabled ? 'disabled' : ''}`}>
      <input
        type="checkbox"
        ref={(el) => { if (el) el.indeterminate = !!props.mixed; }}
        checked={props.checked}
        onChange={(e) => props.onChange(e.target.checked)}
        disabled={props.disabled}
      />
      <span>{props.label}</span>
    </label>
  );
}

// The one way an uploaded file becomes a stored asset: embedded in the
// project as a data URL. The panel picker, canvas drops and picture
// placeholders all go through here.
export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function ImagePicker(props: { src: string; onChange: (src: string) => void; accept?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const browse = () => inputRef.current?.click();
  return (
    <div className="image-picker">
      {/* Clicking anywhere on the drop area opens the file dialog. */}
      <button type="button" className="picker-drop" onClick={browse}>
        {props.src
          ? (props.src.startsWith('data:') ? 'Embedded file - click to replace' : 'Click to replace file')
          : 'Click to browse for a file...'}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={props.accept ?? 'image/*'}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          void readFileAsDataUrl(file).then(props.onChange);
          e.target.value = '';
        }}
      />
      <TextInput value={props.src.startsWith('data:') ? '' : props.src} onChange={props.onChange} placeholder="...or paste a URL" />
      {props.src && (
        <button className="btn btn-ghost" onClick={() => props.onChange('')}>Clear</button>
      )}
    </div>
  );
}


// themeRefs (default on): the theme color menu sets a reference to the
// theme slot ("theme:accent1/3") instead of copying its hex, so the object
// follows the theme. Turn it off for colors read outside the slide (the
// course accent, player colors) and for the theme's own slots.
export function ColorInput(props: { value: string; onChange: (v: string) => void; disabled?: boolean; ariaLabel?: string; themeRefs?: boolean; themeMenu?: boolean; placeholder?: string }) {
  // Swatch picker (the browser's native popup, including its built-in
  // eyedropper) plus a hex text field.
  //
  // The picker fires 'input' continuously while the author drags a slider
  // or moves the eyedropper. Three rules keep that safe AND live:
  //
  // 1. One undo step per interaction. React's synthetic onChange on
  //    <input type="color"> is an alias for 'input', so a naive
  //    onChange={commit} pushes a full-project history snapshot (two deep
  //    clones of a document that embeds data-URL media) on EVERY tick of
  //    an eyedropper drag - that render/clone storm is what froze and
  //    crashed the tab. Instead the first tick opens a store gesture
  //    (records once, then suppresses record()), live ticks commit
  //    throttled and history-free, and the NATIVE 'change' event (fires
  //    once, when the popup closes or the eyedropper picks) commits the
  //    final value and closes the gesture.
  // 2. Live ticks are throttled (~90ms) so the canvas previews the fill in
  //    real time without cloning the project at pointer-move rate.
  // 3. Never write to the input element while its picker is open. The
  //    element is uncontrolled; external value changes sync through a ref
  //    only between interactions.
  const theme = useProjectStore((s) => s.project.theme);
  const ref = parseThemeRef(props.value);
  const value = ref ? refHex(ref, theme).toLowerCase() : props.value;
  const hex = /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#888888';
  const [local, setLocal] = useState<string | null>(null);
  const shown = local ?? value;
  const [menuOpen, setMenuOpen] = useState(false);
  const allowRefs = props.themeRefs !== false;

  // Brand palette: the course accent plus any custom brand colours, offered
  // as one-click swatches in every colour picker.
  const swatches = useMemo(
    () => [...new Set([theme?.accent, ...(theme?.palette ?? [])].filter(Boolean) as string[])],
    [theme]
  );

  const colorRef = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(props.onChange);
  onChangeRef.current = props.onChange;
  const inGesture = useRef(false);
  const lastLiveCommit = useRef(0);

  const liveTick = (v: string) => {
    if (!inGesture.current) {
      inGesture.current = true;
      useProjectStore.getState().beginGesture();
    }
    const now = performance.now();
    if (now - lastLiveCommit.current > 90) {
      lastLiveCommit.current = now;
      // The gesture suppresses the caller's record(), so this repaints the
      // canvas without growing undo history.
      onChangeRef.current(v);
    }
  };

  useEffect(() => {
    const el = colorRef.current;
    if (!el) return;
    const onNativeChange = () => {
      setLocal(null);
      onChangeRef.current(el.value);
      if (inGesture.current) {
        inGesture.current = false;
        useProjectStore.getState().endGesture();
      }
    };
    el.addEventListener('change', onNativeChange);
    return () => {
      el.removeEventListener('change', onNativeChange);
      // Unmount mid-interaction: never leave record() suppressed.
      if (inGesture.current) {
        inGesture.current = false;
        useProjectStore.getState().endGesture();
      }
    };
  }, []);

  // Sync external value changes (undo, another field) into the swatch,
  // but only while no interaction is in flight.
  useEffect(() => {
    const el = colorRef.current;
    if (el && local === null && el.value !== hex) el.value = hex;
  }, [hex, local]);

  return (
    <div className="color-field">
      <div className={`color-input ${props.disabled ? 'disabled' : ''}`}>
        <input
          ref={colorRef}
          type="color"
          aria-label={props.ariaLabel}
          defaultValue={hex}
          disabled={props.disabled}
          onInput={(e) => {
            const v = (e.target as HTMLInputElement).value;
            setLocal(v);
            liveTick(v);
          }}
        />
        <input
          className="input"
          aria-label={props.ariaLabel ? `${props.ariaLabel} (hex)` : undefined}
          value={shown}
          disabled={props.disabled}
          onChange={(e) => setLocal(e.target.value)}
          onBlur={() => {
            if (local !== null) {
              props.onChange(local);
              setLocal(null);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && local !== null) {
              props.onChange(local);
              setLocal(null);
            }
          }}
          placeholder={props.placeholder ?? '#3ddc97'}
        />
      </div>
      {ref && allowRefs && (
        <span className="theme-ref-chip" title="Follows the course theme. Pick any other color to unlink it.">
          Theme: {describeThemeRef(ref, theme)}
        </span>
      )}
      {!props.disabled && props.themeMenu !== false && (
        // Inside a <label>, a click on a gap would open the native picker.
        <div className="theme-menu-wrap" onClick={(e) => e.preventDefault()}>
          <button
            type="button"
            className="btn btn-ghost theme-menu-btn"
            aria-expanded={menuOpen}
            aria-label={props.ariaLabel ? `Theme colors for ${props.ariaLabel}` : 'Theme colors'}
            onClick={() => setMenuOpen((o) => !o)}
          >Theme colors</button>
          {menuOpen && (
            <ThemeColorMenu
              current={ref ? themeRef(ref.slot, ref.row) : null}
              currentHex={shown}
              allowRefs={allowRefs}
              onPick={(v) => { setLocal(null); setMenuOpen(false); props.onChange(v); }}
              onClose={() => setMenuOpen(false)}
            />
          )}
        </div>
      )}
      {!props.disabled && props.themeMenu !== false && swatches.length > 0 && (
        <div className="brand-swatches" role="group" aria-label="Brand colors">
          {swatches.map((c) => (
            <button
              key={c}
              type="button"
              className={`brand-swatch ${shown.toLowerCase() === c.toLowerCase() ? 'active' : ''}`}
              style={{ background: c }}
              title={`Brand color ${c}`}
              onClick={() => { setLocal(null); props.onChange(c); }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// Storyline's color menu: one column per theme color, its own color on top
// and five tints and shades below it. Picking one sets a theme reference
// (or its hex, where references are off).
function ThemeColorMenu(props: { current: string | null; currentHex: string; allowRefs: boolean; onPick: (v: string) => void; onClose: () => void }) {
  const theme = useProjectStore((s) => s.project.theme);
  const colors = themeColorsOf(theme);
  const box = useRef<HTMLDivElement>(null);
  // The ribbon shelf and the side panels clip what overflows them, so the
  // menu opens in the browser's top layer, next to its button and always
  // inside the window. Browsers without popovers get position: fixed alone.
  useLayoutEffect(() => {
    const el = box.current;
    const btn = el?.parentElement?.querySelector('.theme-menu-btn');
    const win = el?.ownerDocument.defaultView;
    if (!el || !btn || !win) return;
    if (typeof el.showPopover === 'function') {
      el.setAttribute('popover', 'manual');
      el.showPopover();
    }
    const place = () => {
      const b = btn.getBoundingClientRect();
      const gap = 4, edge = 8;
      const w = el.offsetWidth, h = el.offsetHeight;
      const below = b.bottom + gap;
      const top = below + h <= win.innerHeight - edge ? below : b.top - gap - h;
      el.style.left = `${Math.max(edge, Math.min(b.left, win.innerWidth - w - edge))}px`;
      el.style.top = `${Math.max(edge, Math.min(top, win.innerHeight - h - edge))}px`;
    };
    place();
    win.addEventListener('resize', place);
    win.addEventListener('scroll', place, true);
    return () => { win.removeEventListener('resize', place); win.removeEventListener('scroll', place, true); };
  }, []);
  useEffect(() => {
    const down = (e: PointerEvent) => { if (box.current && !box.current.parentElement?.contains(e.target as Node)) props.onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); props.onClose(); } };
    // The panel can be in a window of its own.
    const doc = box.current?.ownerDocument ?? document;
    doc.addEventListener('pointerdown', down, true);
    doc.addEventListener('keydown', key, true);
    box.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"], button')?.focus();
    return () => { doc.removeEventListener('pointerdown', down, true); doc.removeEventListener('keydown', key, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="theme-menu" ref={box} role="group" aria-label="Theme colors">
      <div className="theme-menu-grid">
        {[0, 1, 2, 3, 4, 5].map((row) => THEME_SLOTS.map((slot) => {
          const hex = refHex({ slot, row }, theme, colors);
          const label = row ? `${THEME_SLOT_LABELS[slot]}, ${describeVariant(colors[slot], row)}` : THEME_SLOT_LABELS[slot];
          const value = props.allowRefs ? themeRef(slot, row) : hex;
          const on = props.allowRefs ? props.current === value : props.currentHex.toLowerCase() === hex.toLowerCase();
          return (
            <button
              key={`${slot}-${row}`}
              type="button"
              className={`theme-menu-swatch${row === 0 ? ' base' : ''}${on ? ' active' : ''}`}
              style={{ background: hex }}
              title={`${label} (${hex})`}
              aria-label={label}
              aria-pressed={on}
              data-theme-slot={slot}
              data-theme-row={row}
              onClick={() => props.onPick(value)}
            />
          );
        }))}
      </div>
    </div>
  );
}

