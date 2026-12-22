import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STRINGS, t, resolveLocale, LANGUAGES, languageName } from '../src/strings.js';

test('{name} placeholders are substituted, and one with no value is left visible', () => {
  assert.equal(t('en', 'time.fallback', { s: 45 }), 'Time: 45s');
  assert.equal(t('pt-BR', 'time.fallback', { s: 0 }), 'Tempo: 0s');
  assert.equal(t('en', 'time.fallback'), 'Time: {s}s');
});

test('an unknown key comes back as the key itself', () => {
  assert.equal(t('en', 'menu.nope'), 'menu.nope');
  assert.equal(t('pt-BR', 'menu.nope'), 'menu.nope');
});

test('an unknown or missing locale reads English', () => {
  for (const lang of ['xx', '', null, undefined]) assert.equal(t(lang, 'menu.zen'), 'Zen Mode', `lang ${lang}`);
});

test('a key missing from a translation reads English', () => {
  const saved = STRINGS['pt-BR']['menu.zen'];
  delete STRINGS['pt-BR']['menu.zen'];
  try {
    assert.equal(t('pt-BR', 'menu.zen'), 'Zen Mode');
  } finally {
    STRINGS['pt-BR']['menu.zen'] = saved;
  }
});

test('any Portuguese tag lands on pt-BR, anything else on English', () => {
  for (const raw of ['pt', 'PT', 'pt-br', 'PT-br', 'pt-BR', 'pt_BR', 'pt-PT']) assert.equal(resolveLocale(raw), 'pt-BR', raw);
  for (const raw of ['en', 'en-US', 'xx', 'ptx', '', null, undefined, 7]) assert.equal(resolveLocale(raw), 'en', String(raw));
});

test('the first supported candidate wins; unsupported ones are skipped', () => {
  assert.equal(resolveLocale(undefined, 'pt', 'en-US'), 'pt-BR');
  assert.equal(resolveLocale('en', 'pt-BR'), 'en');
  assert.equal(resolveLocale('xx', null, 'pt-BR'), 'pt-BR');
});

test('every key exists in both languages, with the same placeholders', () => {
  assert.deepEqual(Object.keys(STRINGS['pt-BR']).sort(), Object.keys(STRINGS.en).sort());
  const holes = (text) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const [key, text] of Object.entries(STRINGS.en)) {
    assert.ok(text && STRINGS['pt-BR'][key], `empty ${key}`);
    assert.deepEqual(holes(STRINGS['pt-BR'][key]), holes(text), key);
  }
});

test('each language names itself and the list is ordered en first', () => {
  assert.equal(languageName('en'), 'English');
  assert.equal(languageName('pt-BR'), 'Português');
  assert.deepEqual(LANGUAGES, ['en', 'pt-BR']);
});
