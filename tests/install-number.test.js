// Номер установки (ProAnima Brand, stat-number, stat-number-old): тексты берутся из общих строк бренда.
// Без строки t() молча показал бы английскую, поэтому каждый язык проверяется отдельно.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGES } from '../src/brand/pa-lang.js';

const KEYS = ['label', 'hint', 'old', 'old_hint', 'copied'].map((name) => `settings.install_id.${name}`);

test('номер установки: строки есть на каждом языке, в строке о прежнем — место для адреса', async () => {
  for (const code of LANGUAGES) {
    const { default: strings } = await import(`../src/brand/l10n/${code}.js`);
    for (const key of [...KEYS, 'action.copy', 'action.close']) assert.ok(strings[key], `${code}: ${key}`);
    assert.ok(strings['settings.install_id.old_hint'].includes('{email}'), code);
  }
});
