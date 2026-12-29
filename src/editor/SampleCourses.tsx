import { SAMPLES, COVERS, type Sample } from '../schema/demos';
import { useProjectStore } from '../state/projectStore';
import { resetFileHandle } from '../state/persistence';
import { courseOpened, openingSample } from './courseLibrary';

// Opens a sample in place of the current course, which stays in My courses.
export function openSample(s: Sample): void {
  resetFileHandle();
  openingSample();
  useProjectStore.getState().setProject(s.make());
  courseOpened(s.title);
}

// The picture cards on the Welcome window.
export function SampleCourses({ onOpen }: { onOpen: () => void }) {
  return (
    <section className="samples" aria-labelledby="samples-heading">
      <h2 id="samples-heading">Or open a sample course and take it apart</h2>
      <div className="samples-grid">
        {SAMPLES.map((s) => (
          <button key={s.id} type="button" className="samples-card" onClick={() => { openSample(s); onOpen(); }}>
            <img src={COVERS[s.id]} alt="" width={320} height={180} />
            <b>{s.title}</b>
            <span>{s.about}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
