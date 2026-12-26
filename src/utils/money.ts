export class LedgerError extends Error {}

export function checkedPaise(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new LedgerError('Enter a non-negative amount within the supported range.');
  }
  return value;
}

export function parsePaise(input: string): number {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!match) throw new LedgerError('Enter rupees with up to two decimal places, like 120.50.');
  return checkedPaise(Number(match[1] + (match[2] ?? '').padEnd(2, '0')));
}

const integerFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

export function rupees(paise: number): string {
  const digits = String(checkedPaise(paise)).padStart(3, '0');
  const fraction = digits.slice(-2);
  return (
    '₹' + integerFormat.format(Number(digits.slice(0, -2))) + (fraction === '00' ? '' : '.' + fraction)
  );
}

export function decimalInput(amount: number): string {
  const digits = String(checkedPaise(amount)).padStart(3, '0');
  return digits.slice(0, -2) + '.' + digits.slice(-2);
}
