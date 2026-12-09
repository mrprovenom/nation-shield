import { readFile, writeFile } from 'node:fs/promises';

if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error('Run this script in a local interactive terminal.');
  process.exit(1);
}

const envPath = new URL('./.env', import.meta.url);
process.stdout.write('Paste a NEW rotated Gemini API key. Input is hidden; press Enter to save: ');
process.stdin.setRawMode(true);
process.stdin.setEncoding('utf8');
process.stdin.resume();
process.stdout.write('\x1b[?25l');
let value = '';
let saving = false;

process.stdin.on('data', async chunk => {
  if (saving) return;
  for (const char of chunk) {
    const code = char.charCodeAt(0);
    if (code === 3) {
      process.stdin.setRawMode(false);
      process.stdout.write('\x1b[?25h\nCancelled. No key was saved.\n');
      process.exit(1);
    }
    if (code === 13 || code === 10) {
      if (saving) return;
      saving = true;
      process.stdin.pause();
      process.stdin.setRawMode(false);
      process.stdout.write('\x1b[?25h\n');
      if (!value || /[\r\n\s]/.test(value)) {
        value = '';
        console.error('Key was empty or contained whitespace; nothing was saved.');
        process.exitCode = 1;
        return;
      }
      try {
        let existing = '';
        try { existing = await readFile(envPath, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
        const kept = existing.split(/\r?\n/).filter(line => line && !line.startsWith('GEMINI_API_KEY=') && !line.startsWith('GEMINI_MODEL='));
        kept.unshift('GEMINI_MODEL=gemini-3.5-flash-lite', `GEMINI_API_KEY=${value}`);
        if (!kept.some(line => line.startsWith('PORT='))) kept.push('PORT=8080');
        await writeFile(envPath, `${kept.join('\n')}\n`, { encoding: 'utf8', mode: 0o600 });
        console.log('Updated the Git-ignored .env file. The key was not printed.');
        console.log('For local use, run: npm run build, then npm start');
      } catch (error) {
        console.error('Could not update .env.');
        process.exitCode = 1;
      } finally {
        value = '';
      }
      return;
    }
    if (code === 8 || code === 127) value = value.slice(0, -1);
    else if (code >= 32) value += char;
  }
});
