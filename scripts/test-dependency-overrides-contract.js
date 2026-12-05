// Guards the npm overrides added to clear `npm audit --omit=dev --audit-level=high`.
// decode-uri-component 0.5 is an ESM-only major forced under minio 8 (via query-string 7).
// It is safe only while minio never calls query-string's decoder (parse/parseUrl/extract).
// stream-json is NOT overridden: v3 renamed jsonl/Parser.js to parser.js, and minio 8 requires
// the old name at startup, which crashes on case-sensitive file systems (Linux CI and servers).
// Its remaining advisory is moderate and only reachable through listenBucketNotification.
const fs = require('fs');
const path = require('path');
const assert = (condition, message) => { if (!condition) throw new Error(message); };

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
for (const name of ['effect', 'deepmerge-ts', 'decode-uri-component']) {
  assert(pkg.overrides && pkg.overrides[name], 'missing override ' + name);
}
assert(!pkg.overrides['stream-json'], 'do not override stream-json: v3 breaks minio 8 on Linux');

const ci = fs.readFileSync('.github/workflows/smarttour-ci.yml', 'utf8');
assert(ci.includes('run: npm audit --omit=dev --audit-level=high\n'), 'CI audit must stay at --audit-level=high (not lower)');

const minioDir = path.dirname(require.resolve('minio/package.json'));
const minioVersion = require(path.join(minioDir, 'package.json')).version;
assert(minioVersion.startsWith('8.'), 'minio major changed (' + minioVersion + '): re-check the decode-uri-component override');

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  return entry.isDirectory() ? walk(full) : entry.name.endsWith('.js') ? [full] : [];
});
for (const file of walk(path.join(minioDir, 'dist', 'main'))) {
  const text = fs.readFileSync(file, 'utf8');
  assert(!/\b(qs|querystring)\.(parse|parseUrl|extract)\(/.test(text), 'minio now decodes with query-string in ' + file + ': decode-uri-component 0.5 breaks that');
}

// Check the exact file names minio requires, so a case-only mismatch fails on Windows too.
const notification = fs.readFileSync(path.join(minioDir, 'dist', 'main', 'notification.js'), 'utf8');
for (const [, request] of notification.matchAll(/require\("(stream-json\/[^"]+)"\)/g)) {
  const resolved = require.resolve(request, { paths: [minioDir] });
  const dir = path.dirname(resolved);
  assert(fs.readdirSync(dir).includes(path.basename(resolved)), 'minio requires ' + request + ' but the file name differs in case');
}

const minio = require('minio');
assert(typeof minio.Client === 'function', 'minio loads');
assert(require('query-string').stringify({ a: 'b c', n: 1 }) === 'a=b%20c&n=1', 'query-string stringify still works');

for (const file of walk('apps/api/src').filter((name) => name.endsWith('.ts') || name.endsWith('.js'))) {
  const text = fs.readFileSync(file, 'utf8');
  assert(!/from ['"](query-string|decode-uri-component|stream-json)['"]/.test(text), file + ' imports an overridden ESM-only package directly');
}

console.log('dependency overrides contract: PASS');
