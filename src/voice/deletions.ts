import { tokens } from './language.ts';
import { digits } from './hindiNumbers.ts';
import { amountIn, maskNumbers } from './numbers.ts';
import { normalize, extractDay, method } from './entities.ts';
import type { Expense, Snapshot } from '../types/ledger.ts';
import { keyOf } from '../ledger/spending.ts';

export type DeletionIntent = { type: 'deleteExpense' | 'restoreExpense'; matches: Expense[] };
const ask = () => ({
  type: 'ask' as const,
  message: 'Specify one expense by date, amount or description.',
});

// Detect removal before the ordinary expense parser strips verbs or treats
// "cancel" as a negation. Preserve "remove 50 from cash for tea" as spending.
export function deletionIntent(
  input: string,
  data: Snapshot,
  today: string,
): DeletionIntent | ReturnType<typeof ask> | undefined {
  const raw = digits(input.toLowerCase().normalize('NFC').replace(/’/g, "'"))
    .trim()
    .replace(/[.!?।]+$/, '');
  if (
    /^(?:undo (?:my |the )?(?:last )?(?:expense )?deletion|restore (?:my |the )?(?:last )?deleted expense|(?:pichla |last )?delete undo (?:karo|kar do)|(?:hataya|delete kiya) (?:hua )?kharcha? wapas (?:lao|karo)|हटाया (?:हुआ )?खर्च वापस लाओ|हटाया खर्च वापस लाएँ)$/.test(
      raw,
    )
  ) {
    return {
      type: 'restoreExpense',
      matches: data.deletedExpenses.filter((e) => e.ownerId === 1).slice(0, 1),
    };
  }
  const marked = /\b(?:expenses?|kharch[aey]?|spending|bill)\b|खर्च|ख़र्च|एक्सपेंस/.test(raw);
  if (
    !/\b(?:delete|erase|hata|hatao|hataa|mita|mitao|remove|cancel|radd)\b|हटा|मिटा|डिलीट|डिलिट|रद्द/.test(
      raw,
    )
  )
    return;
  if (
    !marked &&
    /\b(?:remove|cancel|radd)\b|रद्द/.test(raw) &&
    !/\b(?:last|latest|yesterday|today|pichla|aaj|kal)\b/.test(raw)
  )
    return;
  if (
    /\b(?:not|never|don't|dont|no|nahi|nahin|nhi|mat|na|all|every|both|except|or|ya|if|maybe|instead|and then|also|without|restore|undo)\b|नहीं|मत |सभी|सारे|या फिर|अगर|वापस/.test(
      raw,
    )
  )
    return ask();

  const clean = raw
    .replace(/हटा(?:ओ|ना)?|मिटा(?:ओ|ना)?|डिलीट|डिलिट|रद्द/g, ' delete ')
    .replace(/वाला|वाली|वाले/g, ' ')
    .replace(/एक्सपेंस|ख़र्च/g, ' expense ')
    .replace(/\b(?:hataa?|hatao|mita|mitao|remove|erase|cancel|radd)\b/g, 'delete')
    .replace(/\s+/g, ' ')
    .replace(/delete (?:दो|do|दीजिए|dijiye)(?=\s*$)/, 'delete');
  const text = normalize(tokens(clean))
    .replace(/\bkal\b/g, 'yesterday')
    .replace(/\bparso\b/g, 'day before yesterday');
  const date = extractDay(text, today);
  const account = method(date.text);
  if (date.ambiguous || account === 'both' || (date.text.match(/\bdelete\b/g) ?? []).length !== 1)
    return ask();
  const last = /\b(?:last|latest|previous|pichla|pichhla|aakhri|akhri|recent)\b/.test(date.text);
  const amount = amountIn(date.text);
  if (amount === 0) return ask();
  const term = keyOf(
    maskNumbers(date.text)
      .replace(/[#₹]/g, ' ')
      .replace(
        /\b(?:delete|expenses?|spending|kharch[aey]?|last|latest|previous|most|recent|pichla|pichhla|aakhri|akhri|my|the|me|an|a|of|from|for|in|on|using|by|via|cash|online|rupees?|paisa|paise|ka|ke|ki|ko|se|mein|par|liye|mera|mere|meri|wala|wali|wale|kar|karo|dijiye|please)\b/g,
        ' ',
      )
      .replace(/\band\b/g, ' '),
  );
  if (!last && !date.explicit && amount === undefined && !term && !account) return ask();
  const matches = data.expenses
    .filter((e) => {
      if (date.explicit && date.day !== e.day) return false;
      if (account && account !== e.bucket) return false;
      if (amount !== undefined && amount !== e.amount) return false;
      let description = e.description;
      if (/[\u0900-\u097f]/.test(description)) {
        try {
          description += ' ' + tokens(description);
        } catch {
          /* Keep the literal manual label. */
        }
      }
      const words = keyOf(description + ' ' + e.category).split(/[^\p{L}\p{M}\d]+/u);
      return !term || term.split(' ').every((w) => words.includes(w));
    })
    .sort((a, b) => b.id - a.id);
  return { type: 'deleteExpense', matches: last ? matches.slice(0, 1) : matches };
}

export function choiceNumber(input: string) {
  const s = digits(input.trim().toLowerCase())
    .replace(/[.!?।]+$/, '')
    .replace(/^(?:the |option |number |नंबर |विकल्प )/, '')
    .replace(/ (?:one|wala|wali|वाला|वाली)$/, '');
  if (/^\d+$/.test(s)) return Number(s);
  const options = [
    'one first ek pehla pahla पहला पहली एक',
    'two second do dusra doosra दूसरा दूसरी दो',
    'three third teen teesra तीसरा तीसरी तीन',
    'four fourth chaar चौथा चार',
    'five fifth paanch पाँचवाँ पाँच',
  ];
  return options.findIndex((row) => row.split(' ').includes(s)) + 1;
}
