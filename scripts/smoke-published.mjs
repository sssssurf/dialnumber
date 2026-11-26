// Install the exact published version into an isolated consumer and exercise
// only public APIs. This command reads the registry; it never publishes a module.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = fs.readFileSync(path.join(root,'moon.mod'),'utf8').match(/version\s*=\s*"([^"]+)"/)[1];
const directory = path.join(root,'.cache/published-consumer');
fs.mkdirSync(path.join(directory,'main'),{recursive:true});
fs.rmSync(path.join(directory,'moon.mod.json'),{force:true});
fs.rmSync(path.join(directory,'main/moon.pkg.json'),{force:true});
fs.writeFileSync(path.join(directory,'moon.mod'),
  'name = "acceptance/dialnumber-consumer"\n\nversion = "0.0.0"\n\nimport {\n'+
  `  "sssssurf/dialnumber@${version}",\n}\n`);
fs.writeFileSync(path.join(directory,'main/moon.pkg'),
  'import {\n  "sssssurf/dialnumber",\n}\n\noptions(\n  "is-main": true,\n)\n');
fs.copyFileSync(path.join(root,'examples/basic/main.mbt'),path.join(directory,'main/main.mbt'));
const updateLog = path.join(directory,'registry-update.log');
const updateFd = fs.openSync(updateLog,'w');
let updateResult;
try {
  updateResult = spawnSync('moon',['update'],{
    cwd:directory,stdio:['ignore',updateFd,updateFd],
  });
} finally { fs.closeSync(updateFd); }
if (updateResult.error || updateResult.status !== 0) {
  console.error(updateResult.error?.message ?? fs.readFileSync(updateLog,'utf8'));
  process.exit(1);
}
const outputPath = path.join(directory,'output.log');
const fd = fs.openSync(outputPath,'w');
let result;
try {
  result = spawnSync('moon',['run','--target','js','main'],{
    cwd:directory,stdio:['ignore',fd,'inherit'],
  });
} finally { fs.closeSync(fd); }
const output = fs.readFileSync(outputPath,'utf8').replace(/\r\n/g,'\n');
const expected = fs.readFileSync(path.join(root,'examples/basic/expected.txt'),'utf8').trim();
const start = output.indexOf('e164: ');
if (result.error || result.status !== 0 || output.slice(start).trim() !== expected) {
  console.error(result.error?.message ?? output);
  process.exit(1);
}
const treeLog = path.join(directory,'dependency-tree.json');
const treeFd = fs.openSync(treeLog,'w');
let treeResult;
try {
  treeResult = spawnSync('moon',['tree','--json'],{
    cwd:directory,stdio:['ignore',treeFd,'inherit'],
  });
} finally { fs.closeSync(treeFd); }
if (treeResult.error || treeResult.status !== 0) {
  throw new Error('Could not verify the consumer dependency graph');
}
const tree = JSON.parse(fs.readFileSync(treeLog,'utf8'));
const installed = tree.modules?.find(m=>m.name==='sssssurf/dialnumber');
if (tree.status !== 'success' || installed?.version !== version || installed?.source?.kind !== 'registry') {
  throw new Error('Expected the exact registry version with no local path override');
}
// The formal-review regressions must also run through the registry package,
// not merely through the source checkout or the old generic example.
fs.copyFileSync(path.join(root,'examples/review/main.mbt'),path.join(directory,'main/main.mbt'));
const reviewLog = path.join(directory,'review-output.log');
const reviewFd = fs.openSync(reviewLog,'w');
let reviewResult;
try {
  reviewResult = spawnSync('moon',['run','--target','js','main'],{
    cwd:directory,stdio:['ignore',reviewFd,'inherit'],
  });
} finally { fs.closeSync(reviewFd); }
const reviewOutput = fs.readFileSync(reviewLog,'utf8').replace(/\r\n/g,'\n');
const reviewStart = reviewOutput.indexOf('argentina_e164: ');
const reviewExpected = fs.readFileSync(path.join(root,'examples/review/expected.txt'),'utf8').trim();
if (reviewResult.error || reviewResult.status !== 0 || reviewStart < 0 || reviewOutput.slice(reviewStart).trim() !== reviewExpected) {
  throw new Error('Published formal-review regressions failed: '+(reviewResult.error?.message ?? reviewOutput));
}
const report = { date:new Date().toISOString(),module:'sssssurf/dialnumber',version,
  source:'Mooncakes registry dependency in a separate module; no local path override',
  status:'passed', resolvedVersion:installed.version,
  output:output.slice(start).trim().split('\n'),
  reviewOutput:reviewOutput.slice(reviewStart).trim().split('\n') };
fs.writeFileSync(path.join(directory,'report.json'),JSON.stringify(report,null,2)+'\n');
console.log(`Published consumer passed: sssssurf/dialnumber@${version}`);
console.log(report.output.join('\n'));
console.log(report.reviewOutput.join('\n'));
