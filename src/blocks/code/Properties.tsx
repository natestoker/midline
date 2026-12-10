import type { PropertiesRendererProps } from '../blockApi';
import type { CodeProps } from '../../schema/types';
import { useRef, useState } from 'react';
import { Field } from '../../editor/fields';
import { buildSite, folderBytes, readFolder } from '../../shared/webFolder';

const mb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// What the block shows: its own code, a web page at an address, or a folder
// packed into the course (Storyline's web object, both kinds).
function WebSource({ props, onUpdateProps }: { props: CodeProps; onUpdateProps: PropertiesRendererProps['onUpdateProps'] }) {
  const pick = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const mode = props.web?.kind ?? 'code';
  const folder = props.web?.kind === 'folder' ? props.web : null;
  const unused = folder ? Object.keys(folder.files).length - buildSite(folder).used.size : 0;
  return (
    <>
      <Field label="Shows">
        <select className="input" aria-label="Code block shows" value={mode} onChange={(e) => {
          const v = e.target.value;
          if (v === 'folder') { pick.current?.click(); return; }
          onUpdateProps((p: CodeProps) => { p.web = v === 'url' ? { kind: 'url', url: p.web?.kind === 'url' ? p.web.url : 'https://' } : undefined; });
        }}>
          <option value="code">Its own HTML, CSS and JavaScript</option>
          <option value="url">A web page (address)</option>
          <option value="folder">A web object folder (packed in the course)</option>
        </select>
      </Field>
      <input
        ref={pick} type="file" hidden aria-label="Web object folder"
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={async (e) => {
          // Copy first: clearing the input empties its live FileList.
          const list = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (!list.length) return;
          try {
            const site = await readFolder(list);
            onUpdateProps((p: CodeProps) => { p.web = { kind: 'folder', ...site }; });
            setMsg('');
          } catch (err) { setMsg(err instanceof Error ? err.message : 'Could not read that folder.'); }
        }}
      />
      {props.web?.kind === 'url' && (
        <Field label="Address">
          <input className="input" aria-label="Web object address" value={props.web.url} placeholder="https://example.com" onChange={(e) => { const url = e.target.value; onUpdateProps((p: CodeProps) => { p.web = { kind: 'url', url }; }); }} />
        </Field>
      )}
      {folder && (
        <>
          <p className="hint">
            Folder <b>{folder.name}</b>: {Object.keys(folder.files).length} files, {mb(folderBytes(folder))}. Opens <code>{folder.entry}</code>.
            {unused > 0 && ` ${unused} file${unused === 1 ? ' is' : 's are'} never named by the pages, so a script may build its path at run time; check it in Preview.`}
          </p>
          <button type="button" className="btn btn-sm" onClick={() => pick.current?.click()}>Choose another folder</button>
        </>
      )}
      {props.web && (
        <label className="checkbox">
          <input type="checkbox" checked={props.webTrusted ?? false} onChange={(e) => { const v = e.target.checked; onUpdateProps((p: CodeProps) => { p.webTrusted = v || undefined; }); }} />
          Trust it with the course page (storage, cookies, the player)
        </label>
      )}
      {msg && <p className="hint" role="alert">{msg}</p>}
    </>
  );
}

function CodeArea(props: { value: string; onChange: (v: string) => void; rows?: number }) {
  return (
    <textarea
      className="input code-area"
      spellCheck={false}
      rows={props.rows ?? 6}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
    />
  );
}

export function CodeProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const props = block.props as CodeProps;
  if (props.web) return <WebSource props={props} onUpdateProps={onUpdateProps} />;
  return (
    <>
      <WebSource props={props} onUpdateProps={onUpdateProps} />
      <Field label="HTML">
        <CodeArea value={props.html} onChange={(v) => onUpdateProps((p: CodeProps) => { p.html = v; })} />
      </Field>
      <Field label="CSS (scoped to this block)">
        <CodeArea value={props.css} onChange={(v) => onUpdateProps((p: CodeProps) => { p.css = v; })} rows={4} />
      </Field>
      <Field label="JavaScript">
        <CodeArea value={props.js} onChange={(v) => onUpdateProps((p: CodeProps) => { p.js = v; })} rows={8} />
      </Field>
      <p className="hint">
        In scope: <code>root</code> (this block&apos;s element), <code>gsap</code>, and{' '}
        <code>forge</code> with setVariable(name, value), getVariable(name),
        onVariableChange(fn), complete(), goToSlide(n). Runs once when the block
        mounts at runtime; wrapped in an IIFE automatically.
      </p>
    </>
  );
}
