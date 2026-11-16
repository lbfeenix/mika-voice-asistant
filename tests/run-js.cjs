// Keep test fixtures' paths relative to the repository root, regardless of cwd.
const fs = require('node:fs'),
  path = require('node:path'),
  { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const files = fs
  .readdirSync(__dirname)
  .filter((name) => /^test_.*\.(cjs|mjs)$/.test(name))
  .sort();
for (const file of files) {
  const result = spawnSync(process.execPath, [path.join(__dirname, file)], {
    cwd: root,
    stdio: 'inherit',
  });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status || 1);
}
console.log(`OK: ${files.length} JavaScript test files.`);
