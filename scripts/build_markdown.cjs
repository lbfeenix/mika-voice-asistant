// Build the offline browser bundle and retain the bundled dependency licenses.
const fs = require('node:fs'),
  path = require('node:path'),
  esbuild = require('esbuild');
const root = path.resolve(__dirname, '..');
esbuild.buildSync({
  absWorkingDir: root,
  entryPoints: ['web/markdown.js'],
  bundle: true,
  format: 'iife',
  minify: true,
  legalComments: 'linked',
  outfile: 'web/vendor/markdown.bundle.js',
});
const visited = new Set(),
  notices = [];
function visit(folder) {
  folder = fs.realpathSync(folder);
  if (visited.has(folder)) return;
  visited.add(folder);
  const pkg = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8'));
  for (const name of fs
    .readdirSync(folder)
    .filter((name) => /^licen[cs]e(?:[-.].*)?$/i.test(name))) {
    if (fs.statSync(path.join(folder, name)).isFile())
      notices.push(
        `${pkg.name} ${pkg.version}\n\n${fs.readFileSync(path.join(folder, name), 'utf8')}`,
      );
  }
  for (const name of Object.keys(pkg.dependencies || {})) {
    let directory = path.dirname(require.resolve(name, { paths: [folder] }));
    while (directory !== path.dirname(directory)) {
      const manifest = path.join(directory, 'package.json');
      if (fs.existsSync(manifest) && JSON.parse(fs.readFileSync(manifest, 'utf8')).name === name) {
        visit(directory);
        break;
      }
      directory = path.dirname(directory);
    }
  }
}
visit(path.join(root, 'node_modules/markdown-it'));
fs.writeFileSync(
  path.join(root, 'web/vendor/markdown.LICENSE.txt'),
  notices.join('\n\n' + '='.repeat(72) + '\n\n'),
);
