'use strict';
// Expand the file list in Node so PowerShell and POSIX shells run identical suites.
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const cwd = path.resolve(__dirname, '..');
const suites = ['tests/match', 'tests/practice', 'tests'];
const files = suites.flatMap(dir => fs.readdirSync(path.join(cwd,dir))
  .filter(file => file.endsWith('.test.cjs')).sort().map(file => dir + '/' + file));
if (!files.length) throw new Error('Test files missing');
const child = spawnSync(process.execPath,
    ['--test', '--test-reporter=spec', '--test-concurrency=3', ...files],
    {cwd, stdio:'inherit', windowsHide:true});
if (child.error) throw child.error;
process.exitCode = child.status ?? 1;
