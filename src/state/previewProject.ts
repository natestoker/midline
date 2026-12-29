import { createContext, useContext } from 'react';
import type { Project } from '../schema/types';
import { useProjectStore } from './projectStore';

// Slide pictures normally show the open course. A course cover or an earlier
// version is another project, with its own theme, symbols and variables:
// whoever draws one wraps it in PreviewProject.Provider.
export const PreviewProject = createContext<Project | null>(null);

export function usePreviewProject<T>(pick: (p: Project) => T): T {
  const other = useContext(PreviewProject);
  const open = useProjectStore((s) => (other ? null : pick(s.project)));
  return other ? pick(other) : (open as T);
}
