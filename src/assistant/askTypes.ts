// What a one-shot question to the AI service carries, and how it can fail.
// Kept apart from ask.ts so the service files can use it without a loop.

export interface ModelImage {
  mediaType: 'image/jpeg' | 'image/png';
  // base64, without the data: prefix
  data: string;
}

export interface AskRequest {
  system: string;
  text: string;
  images?: ModelImage[];
  // How hard the model should think, where the service has such a setting.
  effort?: 'low' | 'medium' | 'high';
}

// The service answered, but not with something that can be used.
export class AskError extends Error {
  constructor(public kind: 'refused' | 'cut' | 'empty' | 'unreadable', message: string) { super(message); this.name = 'AskError'; }
}
