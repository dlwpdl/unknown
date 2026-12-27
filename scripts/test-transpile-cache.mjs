// Preloaded by `npm test`: many test files transpile the same screens, so the output is kept in .expo/cache keyed by TypeScript version, options and source.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';

const ts = createRequire(import.meta.url)('typescript');
const dir = new URL('../.expo/cache/test-transpile/', import.meta.url);
mkdirSync(dir, { recursive: true });

function transpileModule(source, options) {
  if (options?.transformers) return ts.transpileModule(source, options);
  const file = new URL(createHash('sha256').update(JSON.stringify([ts.version, options, source])).digest('hex'), dir);
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { /* not cached yet */ }
  const output = ts.transpileModule(source, options);
  if (!output.diagnostics?.length) {
    const partial = new URL(`${file.href}.${process.pid}`);
    writeFileSync(partial, JSON.stringify(output));
    renameSync(partial, file); // atomic: test files run in parallel
  }
  return output;
}

export default Object.create(ts, { transpileModule: { value: transpileModule } });

registerHooks({
  resolve: (specifier, context, next) => specifier === 'typescript' && context.parentURL?.endsWith('.test.mjs')
    ? { url: import.meta.url, shortCircuit: true }
    : next(specifier, context),
});
