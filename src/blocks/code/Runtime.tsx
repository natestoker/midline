import { createSlApi } from '../../runtime/slApi';
import { useEffect, useMemo, useRef } from 'react';
import { buildSite } from '../../shared/webFolder';
import gsap from 'gsap';
import type { RuntimeRendererProps } from '../blockApi';
import type { CodeProps } from '../../schema/types';
import { createForge } from '../../engine/forge';

// Runtime code block. Author JS runs in-page (the author is trusted; this
// is the same power Storyline's Execute JavaScript grants) inside an IIFE
// with a scoped API. CSS is prefixed to the block wrapper so styles cannot
// leak into the course chrome.

// A web object: a page at an address, or a packed folder. Locked down
// (scripts and forms only, its own origin) unless the author trusts it.
const SANDBOX = 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads';
function WebObjectFrame({ block }: { block: RuntimeRendererProps['block'] }) {
  const props = block.props as CodeProps;
  const web = props.web!;
  const srcDoc = useMemo(() => (web.kind === 'folder' ? buildSite(web).html : undefined), [web]);
  return (
    <iframe
      className="web-object-frame"
      title={block.accLabel || block.name || 'Web object'}
      src={web.kind === 'url' ? web.url : undefined}
      srcDoc={srcDoc}
      sandbox={props.webTrusted ? `${SANDBOX} allow-same-origin` : SANDBOX}
      allow="fullscreen; autoplay; clipboard-write"
      allowFullScreen
      loading="lazy"
      style={{ width: '100%', height: '100%', border: 0, display: 'block', background: 'transparent' }}
    />
  );
}

export function CodeRuntime(p: RuntimeRendererProps) {
  if ((p.block.props as CodeProps).web) return <WebObjectFrame block={p.block} />;
  return <CodeBlock {...p} />;
}

function CodeBlock({ block, runtime }: RuntimeRendererProps) {
  const props = block.props as CodeProps;
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    root.innerHTML = props.html || '';

    let style: HTMLStyleElement | null = null;
    if (props.css) {
      style = document.createElement('style');
      const scope = `[data-code-block="${block.id}"]`;
      // Naive but effective scoping: prefix each top-level selector.
      style.textContent = props.css.replace(
        /(^|\})\s*([^@{}][^{]*)\{/g,
        (_m, brace, sel) => `${brace} ${sel.split(',').map((s: string) => `${scope} ${s.trim()}`).join(', ')} {`
      );
      document.head.appendChild(style);
    }

    const offs: Array<() => void> = [];
    const forge = {
      ...createForge(runtime),
      onVariableChange: (fn: (name: string, value: unknown) => void) => {
        let prev: Record<string, unknown> = { ...runtime.getSnapshot().variables };
        const off = runtime.subscribe(() => {
          const now = runtime.getSnapshot().variables;
          for (const v of runtime.project.variables) {
            if (now[v.id] !== prev[v.id]) fn(v.name, now[v.id]);
          }
          prev = { ...now };
        });
        offs.push(off);
      }
    };

    if (props.js) {
      try {
        // IIFE-wrapped per house convention; root/forge/gsap in scope.
        // Storyline's JavaScript API is in scope too (object(), getVar() ...).
        const sl = createSlApi({ runtime, stage: () => root.closest<HTMLElement>('.player-stage') });
        const names = Object.keys(sl);
        const fn = new Function('root', 'forge', 'gsap', ...names, `(function () {\n${props.js}\n})();`);
        fn(root, forge, gsap, ...names.map((n) => sl[n]));
      } catch (err) {
        console.error('Midline code block error', err);
        root.innerHTML = `<div style="font:12px monospace;color:#c0392b;padding:8px">Code block error: ${String(err)}</div>`;
      }
    }

    return () => {
      offs.forEach((off) => off());
      style?.remove();
      gsap.killTweensOf(root.querySelectorAll('*'));
      root.innerHTML = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [block.id]);

  return <div ref={rootRef} data-code-block={block.id} className="code-runtime" />;
}
