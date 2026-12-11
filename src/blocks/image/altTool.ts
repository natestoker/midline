import type { ComponentType } from 'react';

// A place for the editor to put its "Write with AI" button under the alt
// text field. The block files are shared with the player, which must not
// carry the AI code, so the editor fills this in when it starts and the
// player leaves it empty.
export interface AltToolProps { blockId: string; src: string; onAlt: (alt: string) => void }
export const altTextTool: { Component: ComponentType<AltToolProps> | null } = { Component: null };
