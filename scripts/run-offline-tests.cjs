'use strict';
// Do not depend on shell glob expansion: Windows Node 20 treats the glob literally.
const { readdirSync } = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const tests = readdirSync(path.join(root, 'test'), { withFileTypes: true })
    .filter(f => f.isFile() && f.name.endsWith('.test.mjs')).map(f => path.join('test', f.name)).sort();
if (!tests.length) throw new Error('No offline tests found.');
const child = spawnSync(process.execPath, ['--test', ...tests], { cwd: root, stdio: 'inherit' });
if (child.error) throw child.error;
process.exitCode = child.status ?? 1;
