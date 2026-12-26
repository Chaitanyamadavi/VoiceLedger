import { toQR } from 'toqr';
import { LedgerError, parsePaise } from './money.ts';

export function splitBill(amount: string, input: string) {
  const total = parsePaise(amount);
  const count = Number(input);
  if (!/^\d+$/.test(input) || !Number.isSafeInteger(count) || count < 2) {
    throw new LedgerError('Enter a whole number of people, at least two.');
  }
  if (total < count) throw new LedgerError('Allow at least one paisa per person.');
  const extra = total % count;
  return { standard: (total - extra) / count, extra, count };
}

export function paymentRequest(address: string, name: string, input: string) {
  const id = address.trim();
  const payee = name.trim();
  if (!/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(id) || id.length > 100) {
    throw new LedgerError('Enter your UPI ID, such as name@bank.');
  }
  if (!payee || payee.length > 60) throw new LedgerError('Enter the name on the receiving account.');
  const amount = parsePaise(input);
  if (!amount) throw new LedgerError('Enter an amount greater than zero.');
  const digits = String(amount).padStart(3, '0');
  const value = digits.slice(0, -2) + '.' + digits.slice(-2);
  const uri = `upi://pay?pa=${encodeURIComponent(id)}&pn=${encodeURIComponent(payee)}&am=${value}&cu=INR`;
  return { id, payee, amount, uri };
}

// Merge adjacent modules in a row. Keep a quiet zone of four modules on each side.
export function qrRows(uri: string) {
  const cells = toQR(uri);
  const side = Math.sqrt(cells.length);
  const runs: { x: number; y: number; width: number }[] = [];
  for (let y = 0; y < side; y++) {
    let x = 0;
    while (x < side) {
      if (!cells[y * side + x]) { x++; continue; }
      const start = x;
      while (x < side && cells[y * side + x]) x++;
      runs.push({ x: start + 4, y: y + 4, width: x - start });
    }
  }
  return { runs, size: side + 8 };
}
