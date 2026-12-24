import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const load = createRequire(import.meta.url);
const validator = load(process.env.GLTF_VALIDATOR_DIRECTORY || 'gltf-validator');
const directory = path.resolve(process.argv[2]);
const reports = [];
for (const file of fs.readdirSync(directory).filter((f) => f.endsWith('.glb'))) {
  const result = await validator.validateBytes(new Uint8Array(fs.readFileSync(path.join(directory, file))), {
    uri: file,
    maxIssues: 15,
  });
  const { numErrors, numWarnings, messages } = result.issues;
  reports.push({ file, numErrors, numWarnings, messages });
}
fs.writeFileSync(path.join(directory, 'khronos.json'), JSON.stringify(reports, null, 2));
const errors = reports.reduce((n, r) => n + r.numErrors, 0);
console.log(
  reports.length,
  'Khronos checks,',
  errors,
  'errors,',
  reports.reduce((n, r) => n + r.numWarnings, 0),
  'warnings',
);
if (errors || reports.length !== 60) process.exitCode = 1;
