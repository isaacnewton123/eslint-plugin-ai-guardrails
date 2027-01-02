import type { Linter } from 'eslint';
import { RECOMMENDED_RULES, TYPESCRIPT_FILE_GLOBS, createLegacyConfig } from './presets';

/** Re-exported TypeScript file globs and recommended preset rule defaults. */
export { TYPESCRIPT_FILE_GLOBS, RECOMMENDED_RULES };

const recommendedConfig: Linter.LegacyConfig = createLegacyConfig(RECOMMENDED_RULES);

/** Legacy ESLint v8 recommended configuration preset for TypeScript files. */
export default recommendedConfig;
