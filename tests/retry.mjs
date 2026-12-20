// Runs one test suite; in WebKit a failed suite is run once more, and the retry is reported as a warning (I95).
// A suite that fails twice fails the step. Chromium suites are never retried.
import { spawnSync } from 'node:child_process';
const file = process.argv[2];
const run = () => spawnSync(process.execPath, [file], { stdio: 'inherit', env: process.env }).status;
let code = run();
if (code !== 0 && process.env.BROWSER === 'webkit') {
  console.log(`::warning::${file} failed once in WebKit and was run again (unreliable test, see I95)`);
  code = run();
}
process.exit(code === 0 ? 0 : 1);
