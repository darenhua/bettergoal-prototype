// Which model an agent runs: a monochrome mark (attribution only, not this product's brand). Shared by the subagent pane and /about.
import { siClaude, siOpenai, siGooglegemini } from 'simple-icons';

const LOGO = { neon: siGooglegemini.path, claude: siClaude.path, codex: siOpenai.path };
export const logo = (role, px = 12) => `<svg class="logo" width="${px}" height="${px}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${LOGO[role]}"/></svg>`;
