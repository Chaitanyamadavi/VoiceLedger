import { toQR } from 'toqr';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paymentRequest, qrRows, splitBill } from '../src/utils/tools.ts';

test('equal split conserves every paisa, even for repeating fractions', () => {
  const split = splitBill('100.00', '3');
  assert.deepEqual(split, { standard: 3333, extra: 1, count: 3 });
  assert.equal(split.standard * split.count + split.extra, 10000);
  for (const input of ['1', '2.4', '1e2', '0']) assert.throws(() => splitBill('100', input));
});

test('UPI request encodes the exact amount and escapes fields without adding parameters', () => {
  const { uri } = paymentRequest('test@bank', 'A & B', '0.09');
  assert.equal(uri, 'upi://pay?pa=test%40bank&pn=A%20%26%20B&am=0.09&cu=INR');
  const qr = qrRows(uri);
  assert.ok(qr.size >= 29 && Number.isInteger(qr.size));
  const side = qr.size - 8;
  const matrix = new Uint8Array(side * side);
  for (const {x,y,width} of qr.runs) {
    assert.ok(x >= 4 && y >= 4 && x+width <= side+4 && y < side+4);
    const start = (y-4) * side + x-4;
    matrix.fill(1,start,start+width);
  }
  assert.deepEqual(matrix,toQR(uri));
  assert.throws(() => paymentRequest('test@bank&am=300', 'Test', '1'));
  assert.throws(() => paymentRequest('test@bank', 'Test', '0'));
});
