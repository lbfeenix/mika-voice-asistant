import { readFile, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { disableEmbeddedVoice } from './world-map-voice.mjs';

const app = process.cwd();
const { build, preview } = await import(
  pathToFileURL(path.join(app, 'node_modules/vite/dist/node/index.js'))
);
const bridge = await readFile(new URL('./world-map-bridge.js', import.meta.url), 'utf8');
const registry = JSON.parse(
  await readFile(new URL('../data/world_map_settings.json', import.meta.url), 'utf8'),
);
const { KEY_SETUP_KEYS } = await import(pathToFileURL(path.join(app, 'src/keySetupCore.mjs')));
const keyFields = Object.values(registry.keys).flatMap((key) => key.fields);
const browserFields = Object.values(registry.keys)
  .filter((key) => key.browser)
  .flatMap((key) => key.fields);
const readOptional = (file) =>
  readFile(file).catch((error) => {
    if (error.code === 'ENOENT') return Buffer.alloc(0);
    throw error;
  });
const fingerprint = createHash('sha256');
fingerprint.update(bridge);
fingerprint.update(await readFile(new URL(import.meta.url)));
fingerprint.update(await readFile(new URL('./world-map-voice.mjs', import.meta.url)));
fingerprint.update(JSON.stringify(registry));
for (const field of browserFields) fingerprint.update(`${field}=${process.env[field] || ''}\n`);
for (const file of ['.env', '.env.local', '.env.production', '.env.production.local']) {
  try {
    const info = await stat(path.join(app, file));
    fingerprint.update(`${file}:${info.size}:${info.mtimeMs}\n`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
const signature = fingerprint.digest('hex');
const signaturePath = path.join(app, 'dist', 'mika-visual-build.txt');
const configuration = {
  root: app,
  configFile: path.join(app, 'vite.config.js'),
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  plugins: [
    {
      name: 'mika-visual-workspace',
      enforce: 'pre',
      configurePreviewServer(vite) {
        vite.middlewares.use('/mika-visual-health', (_request, response) => {
          response.setHeader('Content-Type', 'text/plain; charset=utf-8');
          response.end('Mika world map');
        });
        vite.middlewares.use('/mika-visual-key-status', (_request, response) => {
          response.setHeader('Content-Type', 'application/json');
          response.setHeader('Cache-Control', 'no-store');
          const configured = Object.fromEntries(
            keyFields.map((field) => [field, Boolean(process.env[field]?.trim())]),
          );
          const keys = Object.entries(registry.keys).map(([id, entry]) => {
            const upstream = KEY_SETUP_KEYS.find((key) => key.id === id);
            return {
              id,
              title: upstream?.title || entry.label,
              unlocks: upstream?.unlocks || entry.label,
              getUrl: upstream?.getUrl,
              envVars: entry.fields,
              tier: upstream?.tier || 'free',
              clientExposed: Boolean(entry.browser),
              set: entry.fields.every((field) => configured[field]),
            };
          });
          response.end(
            JSON.stringify({
              configured,
              keys,
              airQualityField: Boolean(process.env.AIR_QUALITY_FIELD_DIR?.trim()),
            }),
          );
        });
      },
      transform(code, id) {
        const source = path.relative(app, path.normalize(id)).split(path.sep).join('/');
        const replace = (before, after) => {
          if (!code.includes(before)) throw new Error(`Unsupported world map source: ${source}`);
          return code.replace(before, after);
        };
        if (source === 'src/main.js') {
          const start = '.then((app) => app.start())';
          return replace(
            start,
            `${start}.then((components) => {\n  if (window.parent !== window && new URLSearchParams(location.search).get('embed') === '1') {\n    window.mikaMapApplication = components;\n  }\n  return components;\n})`,
          );
        }
        if (source === 'src/standalone/startupChrome.js') {
          return replace(
            'initializeSettings: initKeySetup,',
            'initializeSettings: (options) => initKeySetup({ ...options, fetchImpl: window.mikaProviderFetch }),',
          );
        }
        if (source === 'src/voice/commands.js') return disableEmbeddedVoice(code);
        if (source === 'src/ui/views/panels/Omnibar.vue') {
          return replace(
            '<UiButton class="omnibar-mic"',
            '<UiButton v-if="voice.controls" class="omnibar-mic"',
          )
            .replace('return reader.value.rows(text, {', 'const result = reader.value.rows(text, {')
            .replace(
              'workflows: workflows.value,\n  });\n});\nconst items =',
              `workflows: workflows.value,
  });
  if (voice.controls) return result;
  const rows = result.rows.filter((row) => !['mic', 'ask', 'sel-ask', 'view-ask'].includes(row.kind));
  return { rows, defaultIndex: rows.indexOf(result.rows[result.defaultIndex]) };
});
const items =`,
            )
            .replace(
              ':aria-label="t(\'Search places, layers and things on the map, or ask GEV\')"',
              ":aria-label=\"voice.controls ? t('Search places, layers and things on the map, or ask GEV') : t('Search places, layers and things on the map')\"",
            )
            .replace(
              ':placeholder="t(\'Search places, layers, flights… or ask GEV  ·  > for commands\')"',
              ":placeholder=\"voice.controls ? t('Search places, layers, flights… or ask GEV  ·  > for commands') : t('Search places, layers, flights…  ·  > for commands')\"",
            );
        }
        if (source === 'src/keySetup.js') {
          return replace("t('your local .env')", "t('your local configuration')").replace(
            'hidden: status.setCount >= status.total,',
            'hidden: status.setCount >= status.total && !window.mikaProviderFetch,',
          );
        }
        if (source === 'src/ui/layerPanel.js') {
          return replace(
            'ariaDisabled: transitioning || (unavailable && !layer.enabled),',
            'ariaDisabled: transitioning || (unavailable && !layer.enabled) || Boolean(globalThis.mikaMapLayerDisabled?.(layer.id)),',
          ).replace(
            'title: keyGuidance,\n    ariaLabel,',
            "title: keyGuidance || (globalThis.mikaMapLayerDisabled?.(layer.id) ? 'Access key required. Open Provider Settings.' : ''),\n    ariaLabel,",
          );
        }
        if (source === 'src/ui/streetLevelRowControls.js') {
          return replace(
            'id: `sl-provider-${provider.id}`,',
            "id: `sl-provider-${provider.id}`,\n    disabled: provider.disabled || Boolean(globalThis.mikaMapProviderDisabled?.(provider.id === 'google' ? 'google-maps' : provider.id)),",
          );
        }
        if (source === 'src/ui/news/NewsFeed.vue') {
          return replace(
            "{ value: 'local', label: t('Local') },",
            "{ value: 'local', label: t('Local'), disabled: Boolean(globalThis.mikaMapProviderDisabled?.('worldnewsapi')) },",
          );
        }
        if (source === 'src/app/embed.js') {
          return replace(
            'if (layer.enabled && !wanted.has(layer.id))',
            'if (layer.enabled && !wanted.has(layer.id) && !globalThis.mikaMapPreserveLayer?.(layer.id))',
          )
            .replace(
              "windowRef.document.body.classList.add('ui-embed');",
              "if (typeof windowRef.mikaProviderFetch !== 'function') windowRef.document.body.classList.add('ui-embed');",
            )
            .replace(
              'shell.setCleanView?.(true);',
              "shell.setCleanView?.(typeof windowRef.mikaProviderFetch !== 'function');",
            );
        }
      },
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'mika-visual-bridge.js', source: bridge });
      },
      transformIndexHtml: {
        order: 'post',
        handler() {
          return [
            {
              tag: 'script',
              attrs: { type: 'module', src: '/mika-visual-bridge.js' },
              injectTo: 'head-prepend',
            },
          ];
        },
      },
    },
  ],
};
const buildOnly = process.argv.includes('--build');
const checkBuild = process.argv.includes('--check-build');
if (checkBuild) {
  await build({ ...configuration, build: { write: false } });
} else if (buildOnly || (await readOptional(signaturePath)).toString() !== signature) {
  await build(configuration);
  await writeFile(signaturePath, signature);
}
if (!buildOnly && !checkBuild) {
  const server = await preview(configuration);
  server.printUrls();
}
