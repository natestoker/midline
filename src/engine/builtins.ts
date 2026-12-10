// Storyline's built-in variables that Midline can answer, for trigger
// conditions and %Name% references in text. Names match Storyline's so a
// .story round trip keeps them. All read-only.

export type BuiltInType = 'number' | 'boolean' | 'string';
export interface BuiltInDef { name: string; label: string; type: BuiltInType }

export const BUILT_INS: BuiltInDef[] = [
  { name: 'Project.Progress', label: 'Course progress (% of slides viewed)', type: 'number' },
  { name: 'Project.SlidesViewed', label: 'Slides viewed', type: 'number' },
  { name: 'Project.TotalSlides', label: 'Total slides', type: 'number' },
  { name: 'Project.SlideNumber', label: 'Slide number', type: 'number' },
  { name: 'Project.SlideTitle', label: 'Slide title', type: 'string' },
  { name: 'Project.SceneNumber', label: 'Scene number', type: 'number' },
  { name: 'Project.ScenesViewed', label: 'Scenes visited', type: 'number' },
  { name: 'Project.TotalScenes', label: 'Total scenes', type: 'number' },
  { name: 'Project.ElapsedTime', label: 'Time in the course (ms)', type: 'number' },
  { name: 'Scene.Progress', label: 'Scene progress (% of its slides viewed)', type: 'number' },
  { name: 'Scene.SlidesViewed', label: 'Slides viewed in this scene', type: 'number' },
  { name: 'Scene.TotalSlides', label: 'Slides in this scene', type: 'number' },
  { name: 'Scene.SlideNumber', label: 'Slide number in this scene', type: 'number' },
  { name: 'Scene.ElapsedTime', label: 'Time in this scene (ms)', type: 'number' },
  { name: 'Slide.ElapsedTime', label: 'Time on this slide (ms)', type: 'number' },
  { name: 'Menu.Progress', label: 'Menu progress (% of slides viewed)', type: 'number' },
  { name: 'Menu.SlidesViewed', label: 'Menu slides viewed', type: 'number' },
  { name: 'Menu.TotalSlides', label: 'Menu total slides', type: 'number' },
  { name: 'Menu.SlideNumber', label: 'Menu slide number', type: 'number' },
  { name: 'Menu.SlideTitle', label: 'Menu slide title', type: 'string' },
  { name: 'Question.Correct', label: 'Last question answered right', type: 'boolean' },
  { name: 'Player.DisplayCaptions', label: 'Captions are on', type: 'boolean' }
];

const BY_NAME = new Map(BUILT_INS.map((b) => [b.name, b]));
export const builtInDef = (name: string): BuiltInDef | undefined => BY_NAME.get(name);
