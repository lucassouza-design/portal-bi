import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const patch = readFileSync(new URL('../edge-functions/teams-attendance-sync/presenca-minima.patch', import.meta.url), 'utf8');
const added = patch.split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++')).map(l => l.slice(1)).join('\n');
const qualify = new Function('rows','emailMap', `
  const norm = v => String(v ?? '').trim().toLowerCase();
  const ids = new Set(); let excluded=0, missing=0, unmatched=0;
  ${added}
  return [...ids];
`);
const record = (seconds, emailAddress='pessoa@example.invalid', identity={}) => ({totalAttendanceInSeconds:seconds,emailAddress,identity});
const known = new Map([['pessoa@example.invalid',new Set([1])]]);

test('abaixo de dez minutos não entra na lista', () => {
  for (const seconds of [0,120,599]) assert.deepEqual(qualify([record(seconds)],known),[]);
});
test('dez minutos exatos e totais superiores qualificam', () => {
  for (const seconds of [600,601,900]) assert.deepEqual(qualify([record(seconds)],known),[1]);
});
test('minutagem ausente ou inválida não qualifica', () => {
  for (const seconds of [null,undefined,'600',NaN,Infinity]) assert.deepEqual(qualify([record(seconds)],known),[]);
});
test('mantém deduplicação e vínculo único', () => {
  assert.deepEqual(qualify([record(600),record(800)],known),[1]);
  assert.deepEqual(qualify([record(600)],new Map([['pessoa@example.invalid',new Set([1,2])]])),[]);
});
test('exclui bot, RH e e-mail não identificado', () => {
  assert.deepEqual(qualify([record(600,'pessoa@example.invalid',{displayName:'Read.ai'}),record(600,'rh@mcpack.com.br'),record(600,'')],known),[]);
});
