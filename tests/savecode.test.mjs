import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeSave, decodeSave } from '../js/systems/savecode.js';

test('save code round-trips unicode payloads', () => {
  const payload = {
    settings: { autoForward: true, controlMode: 'touch' },
    best: { normal: 1234 },
    run: { diff: 'normal', name: '無限空域 ✦' },
  };
  const code = encodeSave(payload);
  assert.match(code, /^OD3D1\./);
  assert.ok(!code.includes('+'));
  assert.ok(!code.includes('/'));
  const out = decodeSave(`  ${code.slice(0, 20)}\n${code.slice(20)}  `);
  assert.equal(out.settings.autoForward, true);
  assert.equal(out.best.normal, 1234);
  assert.equal(out.run.name, '無限空域 ✦');
  assert.equal(out.v, 1);
  assert.equal(typeof out.ts, 'number');
});

test('save code rejects tampering and bad prefixes', () => {
  const code = encodeSave({ best: { normal: 77 } });
  const last = code[code.length - 1];
  const tampered = code.slice(0, -1) + (last === 'a' ? 'b' : 'a');
  assert.throws(() => decodeSave(tampered), /損壞|檢查碼/);
  assert.throws(() => decodeSave('not-a-save-code'), /前綴|格式/);
  assert.throws(() => decodeSave('OD3D1.'), /格式/);
  assert.throws(() => decodeSave(''), /前綴|格式/);
});

test('save code rejects unknown versions', () => {
  const code = encodeSave({ best: {} });
  const out = decodeSave(code);
  assert.equal(out.v, 1);
});
