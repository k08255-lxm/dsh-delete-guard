import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { buildClientSource } from '../scripts/build-client.mjs';

test('Built client.js matches src/client/*, has zero unsafe DOM APIs, and registers all DSH UI slots', () => {
  const expected = buildClientSource();
  const actual = readFileSync(resolve('client.js'), 'utf8');
  assert.equal(actual, expected, 'client.js must match scripts/build-client.mjs output');

  // Strict DOM safety checks
  assert.doesNotMatch(actual, /\binnerHTML\b/);
  assert.doesNotMatch(actual, /\bouterHTML\b/);
  assert.doesNotMatch(actual, /\bdangerouslySetInnerHTML\b/);
  assert.doesNotMatch(actual, /\beval\s*\(/);

  // Execute inside sandboxed VM with mock __ModuleLoader__
  let loadedModule = null;
  const mockReact = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    Fragment: Symbol('Fragment'),
    useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
    useEffect: () => {},
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useRef: (v) => ({ current: v }),
    useSyncExternalStore: (_sub, get) => get(),
  };
  const sandbox = {
    window: {
      location: { href: 'http://127.0.0.1:43120/', origin: 'http://127.0.0.1:43120' },
      __ModuleLoader__: {
        load(spec) {
          assert.equal(spec.id, 'dsh-delete-guard');
          loadedModule = spec.factory((id) => {
            if (id === 'react') return mockReact;
            if (id === 'react-dom') return { createPortal: (node) => node };
            throw new Error(`Unexpected require: ${id}`);
          });
        },
      },
    },
    fetch: async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ ok: true, config: {} }) }),
    URL,
  };
  vm.runInNewContext(actual, sandbox, { filename: 'client.js' });

  assert.ok(loadedModule && typeof loadedModule.apply === 'function');
  assert.deepEqual([...loadedModule.inject], ['slots', 'locale']);

  // Verify slot registrations
  const registeredSlots = [];
  const mockCtx = {
    effect: (fn) => fn(),
    inject: () => {},
    locale: {
      register: () => () => {},
      bind: () => (key) => key,
    },
    slots: {
      inject: (_name, fn) => fn(),
      register: (spec, comp) => {
        registeredSlots.push({ name: spec.name, id: spec.id || spec.key, hasComponent: typeof comp === 'function' });
        return () => {};
      },
    },
  };
  loadedModule.apply(mockCtx);

  const slotNames = registeredSlots.map((s) => s.name);
  assert.ok(slotNames.includes('sidebar.panellist'));
  assert.ok(slotNames.includes('main'));
  assert.ok(slotNames.includes('settings.section'));
  assert.ok(slotNames.includes('settings.section.icon'));
  assert.ok(slotNames.includes('plugins.bundle.config'));
  assert.ok(slotNames.includes('plugins.row.config'));
  assert.ok(slotNames.includes('conversation.input.right'));
  assert.ok(registeredSlots.every((s) => s.hasComponent));

  // Verify helper logic
  const merged = loadedModule.mergeCatalogGroups(
    { groups: [{ id: 'custom-gw', name: 'Custom GW', models: [{ id: 'm1', name: 'M1' }] }] },
    { groups: [{ id: 'deepseek-official', name: 'DeepSeek', models: [{ id: 'deepseek-v4-flash', name: 'V4 Flash' }] }] },
  );
  assert.equal(merged[0].id, 'deepseek-official');
  assert.equal(merged[1].id, 'custom-gw');

  assert.equal(
    loadedModule.summarizeRoute({ reviewerBackend: 'dsh', dshModelMode: 'custom', dshProvider: 'openai', dshModel: 'gpt-5.4-mini' }, (k) => k),
    'DSH · openai/gpt-5.4-mini',
  );
  assert.equal(
    loadedModule.summarizeRoute({ reviewerBackend: 'codex', codexModel: 'codex-auto-review' }, (k) => k),
    'Codex · codex-auto-review',
  );
  assert.equal(
    loadedModule.computePosture({ enableDestructiveFuse: true, reviewOnAnyDelete: true }, (k) => k).tone,
    'armed',
  );
});
