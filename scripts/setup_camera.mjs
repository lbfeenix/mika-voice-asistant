import { createHash } from 'node:crypto';
import { mkdir, copyFile, readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = path.join(root, 'web/vendor/camera');
const runtime = path.join(root, 'node_modules/@mediapipe/tasks-vision');
const model = path.join(target, 'person.tflite');
const modelHash = '40338edf5ec70d43e318b0a716a84d4564cd1802759a7a07170c7e43796dbf58';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
await mkdir(path.join(target, 'wasm'), { recursive: true });
for (const file of await readdir(path.join(runtime, 'wasm')))
  await copyFile(path.join(runtime, 'wasm', file), path.join(target, 'wasm', file));
await copyFile(path.join(runtime, 'README.md'), path.join(target, 'MEDIAPIPE-README.md'));
let existing;
try {
  existing = await readFile(model);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
if (!existing || hash(existing) !== modelHash) {
  const response = await fetch(
    'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float32/1/efficientdet_lite0.tflite',
    { signal: AbortSignal.timeout(120000) },
  );
  if (!response.ok) throw new Error(`Could not download the camera model: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (hash(bytes) !== modelHash) throw new Error('Camera model checksum does not match.');
  await writeFile(model, bytes);
}
await build({
  absWorkingDir: root,
  entryPoints: ['web/camera-worker.mjs'],
  outfile: path.join(target, 'camera.worker.js'),
  bundle: true,
  format: 'iife',
  minify: true,
  legalComments: 'linked',
});
console.log('Local camera detection is ready. Enable it in Camera presence settings.');
