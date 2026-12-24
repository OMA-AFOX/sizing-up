import test from 'node:test';
import assert from 'node:assert/strict';
import { price, ratio, swap, times, worth } from './calc.js';
const doge = ['c', 'DOGE', 'Dogecoin', 0.1, 15e9, 1], nike = ['s', 'NKE', 'Nike', 60, 90e9, 1];
test('swap keeps the number of coins and changes the price', () => { const s = swap(doge, nike); assert.equal(s.by, 6); assert.ok(Math.abs(s.price - 0.6) < 1e-9); });
test('wording', () => { assert.equal(ratio(doge, nike), 'Nike is 6 times the size of Dogecoin.'); assert.match(ratio(nike, nike), /same size/); });
test('numbers', () => {
  assert.equal(worth(4.5e12), '$4.50tn'); assert.equal(worth(999.9e9), '$1.00tn'); assert.equal(worth(85.4e9), '$85.4bn');
  assert.equal(price(0.00000812), '$0.00000812'); assert.equal(price(0.1), '$0.100'); assert.equal(price(91234), '$91,234'); assert.equal(times(1.5), '1.5');
});
