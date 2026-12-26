/**
 * The bot's name is a setting of phoenix-echo-bot (PHOENIX_TELEGRAM_BOT_USERNAME), so it is written nowhere here.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const ROOT = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, ROOT), 'utf8');
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n')
  .filter((file) => /\.(js|json|md|html|css|yml|example)$/.test(file) && file !== 'package-lock.json' && existsSync(new URL(file, ROOT)));

test('no bot is named in the app, its settings or its documents', () => {
  assert.ok(files.includes('miniapp/config.js') && files.includes('miniapp/DEPLOYMENT.md'));
  const NAMED = /\bt(?:elegram)?\.me\/\w+|(?<![\w.])@(?!BotFather\b)\w*bot\b|botUsername/gi;
  const named = files.filter((file) => file !== 'tests/bot-name.test.js')
    .flatMap((file) => [...read(file).matchAll(NAMED)].map(([found]) => `${file}: ${found}`));
  assert.deepEqual(named, []);
});

test('the deployment guide names the setting, and connects the staff chat before it tests for a staff note', () => {
  const guide = read('miniapp/DEPLOYMENT.md');
  const at = (words) => {
    const found = guide.indexOf(words);
    assert.ok(found >= 0, words);
    return found;
  };
  at('PHOENIX_TELEGRAM_BOT_USERNAME');
  at('runbooks/SETUP.md');
  assert.ok(at('PHOENIX_MINIAPP_NOTIFY_CHAT_ID') < at('staff get a note'));
});
