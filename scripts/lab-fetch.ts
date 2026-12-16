// Download a lab run's results from its job logs (see "Results in the log" in .github/workflows/lab.yml).
// Usage: node scripts/lab-fetch.ts <run-id> <out-dir>   (needs the gh CLI, logged in)
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const [runId, outDir] = process.argv.slice(2);
if (!runId || !outDir) throw new Error('usage: lab-fetch.ts <run-id> <out-dir>');
const gh = (path: string) => execFileSync('gh', ['api', path], { maxBuffer: 1 << 30 }).toString();
const jobs = JSON.parse(gh(`repos/{owner}/{repo}/actions/runs/${runId}/jobs?per_page=100`)).jobs as { id: number; name: string; conclusion: string | null }[];
for (const job of jobs) {
  const m = job.name.match(/^run \((.+), (\d+)\/(\d+)\)$/);
  if (!m) continue;
  const name = `${m[1].replace(/^.*\//, '').replace(/\.json$/, '')}-${m[2]}of${m[3]}`;
  let log: string;
  try {
    log = gh(`repos/{owner}/{repo}/actions/jobs/${job.id}/logs`);
  } catch {
    console.log(`${name}: no log yet (${job.conclusion ?? 'running'})`);
    continue;
  }
  const lines = log.split('\n').map((l) => l.replace(/^\S+Z /, ''));
  const start = lines.findIndex((l) => l.startsWith('=====LAB-BEGIN'));
  const end = lines.findIndex((l) => l.startsWith('=====LAB-END'));
  if (start < 0 || end < 0) {
    console.log(`${name}: no results in the log (${job.conclusion ?? 'running'})`);
    continue;
  }
  const b64 = lines.slice(start + 1, end).join('').replace(/\s+/g, '');
  const dir = `${outDir}/${name}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}.tgz`, Buffer.from(b64, 'base64'));
  try {
    execFileSync('tar', ['xzf', `${dir}.tgz`, '-C', dir], { stdio: 'pipe' });
    console.log(`${name}: ${dir}`);
  } catch {
    // The log can lose the archive's tail; what came before it (results.jsonl first) is still there.
    console.log(`${name}: ${dir} (archive cut short, partial)`);
  }
}
