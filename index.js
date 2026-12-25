export { name, inject, apply } from './lib/host.mjs';
export { PLUGIN_ID, PLUGIN_CORDIS_ID, PLUGIN_VERSION, resolvePaths } from './lib/paths.mjs';
export { DEFAULT_CONFIG, readConfig, writeConfig, updateConfig } from './lib/config.mjs';
export { evaluateDestructiveFuse, detectAnyDelete, inspectDshExecution } from './lib/detector.mjs';
export { evaluateDshPreExecute } from './lib/engine.mjs';
