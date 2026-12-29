// Save as Storyline, from the File menu and from the save report. A course
// opened from a .story file is saved over that file, so everything not
// edited here goes back as Storyline wrote it. When the file is not in this
// browser any more, the save starts from a blank Storyline project instead
// and the report offers to take the original.
import type { Project } from '../schema/types';
import type { StoryExportResult } from '../publish/storyExport';
import { findOriginal, isOriginal, rememberOriginal } from '../state/storyOriginals';
import { inLanguage } from '../engine/languages';
import { useUiStore } from '../state/uiStore';
import { notifyFailure } from './notify';

export async function saveAsStory(shown: Project, picked?: File): Promise<void> {
  // Storyline's own form for a second language is not known, so the file gets
  // the original language and the report says what stayed behind.
  const others = (shown.languages ?? []).map((l) => l.name);
  const project = inLanguage(shown, null);
  const ui = useUiStore.getState();
  try {
    const src = project.storySource;
    if (picked && src) {
      if (!(await isOriginal(picked, src.hash))) {
        notifyFailure('That is a different file', `${picked.name} is not the file this course was opened from (${src.fileName}), or it has been saved again since. Pick the copy that was opened.`);
        return;
      }
      void rememberOriginal(src.hash, picked);
    }
    ui.setToast({ message: 'Saving for Storyline\u2026' });
    const original = src ? picked ?? (await findOriginal(src.hash)) : null;
    let result: StoryExportResult | null = null;
    let couldNot = '';
    if (src && original) {
      const { saveOverStory } = await import('../publish/storyMerge');
      // A file that can't be written into still gets saved, the older way,
      // and the report says so.
      try { result = await saveOverStory(project, original); } catch (err) { couldNot = err instanceof Error ? err.message : 'unknown reason'; }
    }
    const needsOriginal = !!src && !original;
    if (!result) {
      const { exportStory } = await import('../publish/storyExport');
      result = await exportStory(project);
      if (couldNot) result.warnings.unshift(`the original file could not be written into (${couldNot}), so this one starts from a blank Storyline project: player settings, masters and anything Midline has no equivalent for are missing`);
    }
    if (others.length) result.warnings.unshift(`only the original language is in this file: ${others.join(', ')} ${others.length === 1 ? 'stays' : 'stay'} in your Midline project`);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(result.blob);
    // A course that kept its title is saved under the name of the file it came from.
    a.download = `${(src?.title && src.title === project.title ? src.fileName.replace(/\.story$/i, '') : project.title || 'course').replace(/[\\/:*?"<>|]/g, '_')}.story`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    useUiStore.getState().setStoryImportReport({
      fileName: a.download, slides: result.slides, warnings: result.warnings, kept: result.kept, saved: true,
      ...(result.original ? { original: result.original } : {}), ...(needsOriginal ? { needsOriginal: src!.fileName } : {})
    });
  } catch (err) {
    notifyFailure('The Storyline file could not be saved', err instanceof Error ? err.message : 'Try again. If it keeps happening, save the project from the File menu so nothing is lost.');
  }
}
