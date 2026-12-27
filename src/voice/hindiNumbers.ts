import { LedgerError } from '../utils/money.ts';

// Hindi two-digit numbers have distinct names rather than a regular tens rule.
const devanagari = [
  'शून्य एक दो तीन चार पाँच छह सात आठ नौ',
  'दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस',
  'बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस',
  'तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस',
  'चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास',
  'पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ',
  'साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर',
  'सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्नासी',
  'अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी',
  'नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे',
]
  .join(' ')
  .normalize('NFC')
  .split(' ');
const roman = [
  'shunya ek do teen chaar paanch chhe saat aath nau',
  'das gyarah barah terah chaudah pandrah solah satrah atharah unnis',
  'bees ikkis bais teis chaubis pachis chhabbis sattais atthais untis',
  'tees iktis battis taintis chauntis paintis chhattis saintis adtis untalis',
  'chalis iktalis bayalis taintalis chawalis paintalis chhiyalis saintalis adtalis unchas',
  'pachaas ikyavan bavan tirpan chauvan pachpan chappan sattavan atthavan unsath',
  'saath iksath basath tirsath chaunsath painsath chhiyasath sadsath adsath unhattar',
  'sattar ikhattar bahattar tihattar chauhattar pachhattar chhihattar satahattar athahattar unasi',
  'assi ikyasi bayasi tirasi chaurasi pachasi chhiyasi sattasi atthasi navasi',
  'nabbe ikyanve banve tiranve chauranve pachanve chhiyanve sattanve atthanve ninyanve',
]
  .join(' ')
  .split(' ');
const units = new Map([...devanagari, ...roman].map((word, i) => [word, i % 100]));
for (const [s, n] of Object.entries({
  char: 4,
  panch: 5,
  पांच: 5,
  छः: 6,
  छे: 6,
  पन्द्रह: 15,
  chhah: 6,
  che: 6,
  chh: 6,
  gyara: 11,
  bara: 12,
  bees: 20,
  bis: 20,
  pachchis: 25,
  chaalis: 40,
  pachas: 50,
  sath: 60,
}))
  units.set(s, n);
const scales = new Map(
  Object.entries({
    sau: 100,
    सौ: 100,
    hazaar: 1000,
    hazar: 1000,
    hajaar: 1000,
    hajar: 1000,
    हजार: 1000,
    हज़ार: 1000,
    lakh: 100000,
    laakh: 100000,
    लाख: 100000,
    crore: 10000000,
    करोड़: 10000000,
    करोड: 10000000,
  }),
);
const fractional = new Map(
  Object.entries({ dedh: 15, derh: 15, डेढ़: 15, डेढ: 15, dhai: 25, dhaai: 25, ढाई: 25 }),
);
export const digits = (s: string) => s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));
const invalid = () => new LedgerError('Please give one exact amount in rupees and paise.');

// Fold adjacent, strictly descending Hindi scales into digit strings. The shared
// amount parser still validates currency, decimals, grouping and multiple amounts.
export function hindiNumbers(s: string) {
  const tokens = digits(s.normalize('NFC')).trim().split(/\s+/);
  const out: string[] = [];
  for (let i = 0; i < tokens.length;) {
    const start = i;
    let total = 0,
      limit = Infinity;
    while (i < tokens.length) {
      const word = tokens[i];
      let factor = units.get(word);
      const frac = fractional.get(word);
      const digit = /^\d+$/.test(word);
      const next = scales.get(tokens[i + 1]);
      const bare = scales.get(word);
      if ((word === 'lakh' || word === 'crore') && i === start && i > 0) break;
      if (digit && next) factor = Number(word);
      if (frac && !next) throw invalid();
      if (!bare && !next && factor === undefined) break;
      if (next && /[\d]/.test(tokens[i]) && !digit && next < 1000) throw invalid();
      const scale = bare ?? next;
      if (scale && (bare || factor !== undefined || frac)) {
        if (scale >= limit || factor === 0 || (factor !== undefined && factor >= 100)) throw invalid();
        total += frac ? frac * (scale / 10) : (factor ?? 1) * scale;
        limit = scale;
        i += bare ? 1 : 2;
        continue;
      }
      if (factor !== undefined) {
        total += factor;
        i++;
      }
      break;
    }
    if (start === i) out.push(tokens[i++]);
    else if (Number.isSafeInteger(total)) out.push(String(total));
    else throw invalid();
  }
  return out.join(' ');
}
export function hasHindiNumber(s: string) {
  return s
    .split(/\s+/)
    .some(
      (w) =>
        w !== 'do' &&
        w !== 'sat' &&
        w !== 'lakh' &&
        w !== 'crore' &&
        (units.has(w) || fractional.has(w) || scales.has(w)),
    );
}
