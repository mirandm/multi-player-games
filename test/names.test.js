import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NAMES, pickName } from '../src/names.js';

test('names are unique, short and enough for a full room', () => {
  assert.equal(new Set(NAMES).size, NAMES.length);
  assert.ok(NAMES.length > 20);
  assert.ok(NAMES.every((name) => name.length <= 12));
});

test('a full room never gets the same name twice, and a free name is kept', () => {
  const taken = [];
  for (let i = 0; i < 20; i++) taken.push(pickName(taken, 'Kiwi'));
  assert.equal(new Set(taken).size, 20);
  assert.equal(taken[0], 'Kiwi');
  assert.ok(NAMES.includes(pickName([], '<b>Marco</b>')));
});
