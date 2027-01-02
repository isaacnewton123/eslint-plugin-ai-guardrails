import type { Linter } from 'eslint';
import { RECOMMENDED_RULES, TYPESCRIPT_FILE_GLOBS, createLegacyConfig } from './presets';

export { TYPESCRIPT_FILE_GLOBS, RECOMMENDED_RULES };

const recommendedConfig: Linter.LegacyConfig = createLegacyConfig(RECOMMENDED_RULES);

export default recommendedConfig;
