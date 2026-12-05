// Guards the npm overrides added to clear `npm audit --omit=dev`.
// decode-uri-component 0.5 and stream-json 3 are ESM-only majors forced under minio 8.
// They are safe only while minio never calls query-string's decoder (parse/parseUrl/extract)
// and only uses stream-json in listenBucketNotification, which SmartTour does not use.
const fs = require('fs');
const path = require('path');
const assert = (condition, message) => { if (!condition) throw new Error(message); };

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
for (const name of ['effect', 'deepmerge-ts', 'decode-uri-component', 'stream-json']) {
  assert(pkg.overrides && pkg.overrides[name], 'missing override ' + name);
}

const minioDir = path.dirname(require.resolve('minio/package.json'));
const minioVersion = require(path.join(minioDir, 'package.json')).version;
assert(minioVersion.startsWith('8.'), 'minio major changed (' + minioVersion + '): re-check the decode-uri-component and stream-json overrides');

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  return entry.isDirectory() ? walk(full) : entry.name.endsWith('.js') ? [full] : [];
});
for (const file of walk(path.join(minioDir, 'dist', 'main'))) {
  const text = fs.readFileSync(file, 'utf8');
  assert(!/\b(qs|querystring)\.(parse|parseUrl|extract)\(/.test(text), 'minio now decodes with query-string in ' + file + ': decode-uri-component 0.5 breaks that');
}

const minio = require('minio');
assert(typeof minio.Client === 'function', 'minio loads');
require('minio/dist/main/notification.js');
assert(require('query-string').stringify({ a: 'b c', n: 1 }) === 'a=b%20c&n=1', 'query-string stringify still works');

for (const file of walk('apps/api/src').filter((name) => name.endsWith('.ts') || name.endsWith('.js'))) {
  const text = fs.readFileSync(file, 'utf8');
  assert(!/from ['"](query-string|decode-uri-component|stream-json)['"]/.test(text), file + ' imports an overridden ESM-only package directly');
}

console.log('dependency overrides contract: PASS');
