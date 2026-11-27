// Enforce the compiler floor without dropping its prerelease suffix.
import { execFileSync } from 'node:child_process';

const minimum = '1.0.0-rc1';
const output = execFileSync('moonc', ['-v'], { encoding: 'utf8' }).trim();
const version = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?(?=\s|$)/.exec(output);

if (!version) {
  console.error(`Could not read the moonc version from: ${output}`);
  process.exit(1);
}

const [, major, minor, patch, prerelease] = version;
const newerCore = Number(major) > 1 ||
  (Number(major) === 1 && (Number(minor) > 0 || Number(patch) > 0));
const sameCore = major === '1' && minor === '0' && patch === '0';
const supported = newerCore ||
  (sameCore && (!prerelease || /^rc[1-9]\d*(?:\.[0-9A-Za-z-]+)*$/.test(prerelease)));

if (!supported) {
  console.error(`moonc ${version[0]} is below the required ${minimum}`);
  process.exit(1);
}
console.log(`moonc ${version[0]} meets the required ${minimum}`);
