import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index < 0 ? undefined : args[index + 1];
};
const projectPattern = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
const servicePattern = /^[a-z][a-z0-9-]{0,48}[a-z0-9]$/;
const project = option('--project');
const region = option('--region') || 'asia-south1';
const service = option('--service') || 'clearsignal';

if (args.some((arg) => !['--project', '--region', '--service'].includes(arg) && !args[args.indexOf(arg) - 1]?.startsWith('--'))) {
  console.error('Usage: npm run deploy:cloud-run -- --project PROJECT_ID [--region REGION] [--service SERVICE]');
  process.exit(1);
}
if (project && !projectPattern.test(project)) {
  console.error('The project ID format is invalid.');
  process.exit(1);
}
if (!/^[a-z]+-[a-z]+[0-9]$/.test(region) || !servicePattern.test(service)) {
  console.error('The Cloud Run region or service name is invalid.');
  process.exit(1);
}

const gcloud = process.platform === 'win32'
  ? path.join(process.env.LOCALAPPDATA || '', 'Google', 'Cloud SDK', 'google-cloud-sdk', 'bin', 'gcloud.cmd')
  : 'gcloud';
function runGcloud(commandArgs, { input, silent = false } = {}) {
  const result = spawnSync(gcloud, commandArgs, {
    input,
    encoding: 'utf8',
    windowsHide: true,
    shell: process.platform === 'win32',
    maxBuffer: 8 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    if (!silent) console.error(`Google Cloud command failed (${commandArgs.slice(0, 3).join(' ')}). Check your account, project permissions, billing, and enabled APIs.`);
    return { ok: false, stdout: '', stderr: '' };
  }
  return { ok: true, stdout: result.stdout || '', stderr: result.stderr || '' };
}

const active = runGcloud(['auth', 'list', '--filter=status:ACTIVE', '--format=value(account)'], { silent: true });
if (!active.ok || !active.stdout.trim()) {
  console.error('Sign in to Google Cloud first with: gcloud auth login');
  process.exit(1);
}

let selectedProject = project;
if (!selectedProject) {
  const configured = runGcloud(['config', 'get-value', 'project'], { silent: true });
  const value = configured.stdout.trim();
  if (value && value !== '(unset)' && projectPattern.test(value)) selectedProject = value;
}
if (!selectedProject) {
  const listed = runGcloud(['projects', 'list', '--format=value(projectId)'], { silent: true });
  const available = listed.stdout.trim().split(/\r?\n/).filter((value) => projectPattern.test(value));
  if (available.length === 1) selectedProject = available[0];
  else {
    console.error(available.length
      ? 'Several Google Cloud projects are available. Set the intended project in gcloud config or pass --project PROJECT_ID.'
      : 'No accessible Google Cloud project was found. Create or select one with billing enabled, then retry.');
    process.exit(1);
  }
}

let envText;
try {
  envText = await readFile(new URL('./.env', import.meta.url), 'utf8');
} catch {
  console.error('Local .env is missing. Add your Gemini key with the hidden local setup prompt first.');
  process.exit(1);
}
const keyLine = envText.split(/\r?\n/).find((line) => line.startsWith('GEMINI_API_KEY='));
const key = keyLine?.slice('GEMINI_API_KEY='.length).trim().replace(/^(['"])(.*)\1$/, '$2');
envText = '';
if (!key || /[\r\n\s]/.test(key)) {
  console.error('A valid Gemini key was not found in the local .env file.');
  process.exit(1);
}

const base = ['--project', selectedProject, '--quiet'];
console.log(`Preparing ClearSignal deployment in ${selectedProject} (${region}).`);
if (!runGcloud(['services', 'enable', 'run.googleapis.com', 'cloudbuild.googleapis.com', 'artifactregistry.googleapis.com', 'secretmanager.googleapis.com', 'iam.googleapis.com', 'serviceusage.googleapis.com', 'cloudresourcemanager.googleapis.com', ...base]).ok) process.exit(1);

const secret = runGcloud(['secrets', 'describe', 'gemini-api-key', ...base], { silent: true });
if (!secret.ok && !runGcloud(['secrets', 'create', 'gemini-api-key', '--replication-policy=automatic', ...base]).ok) process.exit(1);
if (!runGcloud(['secrets', 'versions', 'add', 'gemini-api-key', '--data-file=-', ...base], { input: key, silent: true }).ok) {
  console.error('Could not transfer the Gemini key into Secret Manager. The key was not printed.');
  process.exit(1);
}

const account = `clearsignal-runtime@${selectedProject}.iam.gserviceaccount.com`;
if (!runGcloud(['iam', 'service-accounts', 'describe', account, ...base], { silent: true }).ok) {
  if (!runGcloud(['iam', 'service-accounts', 'create', 'clearsignal-runtime', '--display-name=ClearSignal Cloud Run runtime', ...base]).ok) process.exit(1);
}
if (!runGcloud(['secrets', 'add-iam-policy-binding', 'gemini-api-key', `--member=serviceAccount:${account}`, '--role=roles/secretmanager.secretAccessor', ...base]).ok) process.exit(1);

const deploy = runGcloud([
  'run', 'deploy', service, '--source=.', `--region=${region}`, '--allow-unauthenticated',
  '--update-secrets=GEMINI_API_KEY=gemini-api-key:latest',
  '--set-env-vars=GEMINI_MODEL=gemini-3.5-flash-lite,GEMINI_DAILY_LIMIT=40',
  `--service-account=${account}`, '--max=1', '--concurrency=8', '--memory=512Mi', '--timeout=120', ...base,
]);
if (!deploy.ok) process.exit(1);

const url = deploy.stdout.match(/https:\/\/[^\s]+run\.app/)?.[0];
console.log(url ? `Deployment ready: ${url}` : 'Deployment completed. Find the service URL in Google Cloud Run.');
console.log('The API key was transferred through stdin into Secret Manager; it was not placed in command arguments or logs.');
console.log('Use fictional demo data only. The public competition prototype has no reviewer sign-in or persistent report store.');
