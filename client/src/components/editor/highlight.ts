import { common, createLowlight } from 'lowlight';

/** Loaded on demand: only editors and documents containing code need the grammars. */
export const lowlight = createLowlight(common);
export const LANGUAGES = lowlight.listLanguages().sort();
