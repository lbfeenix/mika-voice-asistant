import { createHash } from 'node:crypto';
import { mkdir, copyFile, readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = path.join(root, 'web/vendor/camera');
const runtime = path.join(root, 'node_modules/@mediapipe/tasks-vision');
const models = [
  {
    file: 'person.tflite',
    source: 'object_detector/efficientdet_lite0/float32/1/efficientdet_lite0.tflite',
    sha256: '40338edf5ec70d43e318b0a716a84d4564cd1802759a7a07170c7e43796dbf58',
  },
  {
    file: 'face.tflite',
    source: 'face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
    sha256: 'b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f',
  },
];
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
await mkdir(path.join(target, 'wasm'), { recursive: true });
for (const file of await readdir(path.join(runtime, 'wasm')))
  await copyFile(path.join(runtime, 'wasm', file), path.join(target, 'wasm', file));
await copyFile(path.join(runtime, 'README.md'), path.join(target, 'MEDIAPIPE-README.md'));
for (const { file, source, sha256 } of models) {
  const model = path.join(target, file);
  let existing;
  try {
    existing = await readFile(model);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (existing && hash(existing) === sha256) continue;

  const response = await fetch(`https://storage.googleapis.com/mediapipe-models/${source}`, {
    signal: AbortSignal.timeout(120000),
  });
  if (!response.ok) throw new Error(`Could not download ${file}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (hash(bytes) !== sha256) throw new Error(`Checksum does not match for ${file}.`);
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
console.log('Local presence detection and head tracking are ready in Camera settings.');
