import type { Project } from '../types';
import { createDemoProject } from '../factory';
import { createSpacePizzaProject } from '../demoSpacePizza';
import { createExtinguisherProject } from './extinguisher';
import { createHotelProject } from './hotel';
import { createAllergensProject } from './allergens';
import { createExpensesProject } from './expenses';
import { COVERS } from './covers';

// Every sample course, in the order the Welcome window and the File menu show
// them. The covers are pictures of the title slides, taken by
// scripts/build-sample-covers.mjs.
export interface Sample { id: keyof typeof COVERS; title: string; about: string; words: string; make: () => Project }

export const SAMPLES: Sample[] = [
  { id: 'phishing', title: 'Phishing Awareness', about: 'Hidden hotspots, tabs, a quiz', words: 'security email', make: createDemoProject },
  { id: 'extinguisher', title: 'Fire Extinguisher Basics', about: '3D model, steps in order, drag and drop', words: 'safety swiss poster', make: createExtinguisherProject },
  { id: 'hotel', title: 'The Overbooked Hotel', about: 'Branching story with three endings', words: 'customer service scenario comic character', make: createHotelProject },
  { id: 'allergens', title: 'Allergies on the Menu', about: 'Click to reveal, random quiz questions', words: 'food restaurant chalkboard question bank', make: createAllergensProject },
  { id: 'expenses', title: 'Your First Expense Report', about: 'Software training: watch, try, test', words: 'screen simulation app soft pastel', make: createExpensesProject },
  { id: 'pizza', title: 'Galactic Pizza', about: 'Timer, slider, five question types', words: 'space planets storyline delivery academy', make: createSpacePizzaProject }
];
export { COVERS };
