import { SAMPLES, COVERS, type Sample } from '../schema/demos';
import { useProjectStore } from '../state/projectStore';
import { resetFileHandle } from '../state/persistence';

// Opens a sample in place of the current course. Asks first. Says whether it did.
export function openSample(s: Sample): boolean {
  if (!confirm(`Open the sample course "${s.title}"? The course open now is kept, under File, Go back.`)) return false;
  resetFileHandle();
  useProjectStore.getState().setProject(s.make());
  return true;
}

// The picture cards on the Welcome window.
export function SampleCourses({ onOpen }: { onOpen: () => void }) {
  return (
    <section className="samples" aria-labelledby="samples-heading">
      <h2 id="samples-heading">Or open a sample course and take it apart</h2>
      <div className="samples-grid">
        {SAMPLES.map((s) => (
          <button key={s.id} type="button" className="samples-card" onClick={() => { if (openSample(s)) onOpen(); }}>
            <img src={COVERS[s.id]} alt="" width={320} height={180} />
            <b>{s.title}</b>
            <span>{s.about}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
