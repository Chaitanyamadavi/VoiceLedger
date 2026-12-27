import { digits, hasHindiNumber, hindiNumbers } from './hindiNumbers.ts';
import { LedgerError } from '../utils/money.ts';
import type { Snapshot } from '../types/ledger.ts';
import { amountIn } from './numbers.ts';

export type Language = 'en' | 'hi';
export type Locale = 'en-IN' | 'en-US' | 'hi-IN';
export type Recognition = Locale | 'auto';
export type Preferences = { ui: Language; recognition: Recognition; response: Language | 'follow' };
export const defaults: Preferences = { ui: 'en', recognition: 'en-IN', response: 'follow' };
export const localeNames = {
  'en-IN': 'English (India)',
  'en-US': 'English (US)',
  'hi-IN': 'हिन्दी',
  auto: 'Automatic',
};
export function preferences(raw: string | null): Preferences {
  try {
    const v = JSON.parse(raw ?? 'null');
    return {
      ui: v.ui === 'hi' ? 'hi' : 'en',
      recognition: Object.keys(localeNames).includes(v.recognition) ? v.recognition : 'en-IN',
      response: ['en', 'hi'].includes(v.response) ? v.response : 'follow',
    };
  } catch {
    return defaults;
  }
}

const dictionary: Record<string, string> = {
  दो: 'do',
  चावल: 'rice',
  मेरे: 'mere',
  मेरा: 'mera',
  मेरी: 'meri',
  कल्: 'kal',
  मुझे: 'mujhe',
  मैने: 'maine',
  मैंने: 'maine',
  मैं: 'main',
  पास: 'paas',
  में: 'mein',
  भी: 'bhi',
  है: 'hai',
  हैं: 'hain',
  से: 'se',
  के: 'ke',
  की: 'ki',
  का: 'ka',
  पर: 'par',
  पे: 'pe',
  केलिए: 'ke liye',
  लिए: 'liye',
  को: 'ko',
  ने: 'ne',
  और: 'aur',
  उसमें: 'usmein',
  उसमे: 'usmein',
  इसमें: 'usmein',
  इसमे: 'usmein',
  उसके: 'uske',
  उसको: 'usko',
  बैंक: 'bank',
  खाते: 'bank',
  खाता: 'bank',
  नकद: 'cash',
  नगद: 'cash',
  कैश: 'cash',
  जेब: 'cash',
  ऑनलाइन: 'online',
  यूपीआई: 'upi',
  कार्ड: 'card',
  बैलेंस: 'balance',
  रुपए: 'rupees',
  रुपये: 'rupees',
  रुपया: 'rupees',
  रुपएं: 'rupees',
  रुपयों: 'rupees',
  पैसे: 'paise',
  पैसा: 'paisa',
  रु: 'rupees',
  खर्च: 'kharch',
  ख़र्च: 'kharch',
  खर्चा: 'kharcha',
  खर्चे: 'kharche',
  खर्चों: 'kharche',
  ख़र्चा: 'kharcha',
  काट: 'kaat',
  काटो: 'kaat',
  घटाओ: 'ghatao',
  निकालो: 'kaat',
  दिए: 'diye',
  दिये: 'diye',
  दिया: 'diya',
  भरे: 'diye',
  चुकाए: 'diye',
  भुगतान: 'payment',
  किए: 'kiye',
  किये: 'kiye',
  किया: 'kiya',
  हुआ: 'hua',
  हुए: 'hue',
  खरीदा: 'bought',
  खरीदी: 'bought',
  लगाए: 'diye',
  मिले: 'mile',
  मिला: 'mila',
  आए: 'aaye',
  आये: 'aaye',
  कमाए: 'kamaye',
  कमाया: 'kamaya',
  आमदनी: 'income',
  आय: 'income',
  जमा: 'jama',
  जोड़ो: 'jodo',
  जोड़: 'jodo',
  जोड़: 'jodo',
  वेतन: 'salary',
  सैलरी: 'salary',
  सेट: 'set',
  रखो: 'set',
  कर: 'kar',
  करो: 'karo',
  दीजिए: 'dijiye',
  कृपया: 'please',
  अभी: 'abhi',
  था: 'tha',
  थे: 'the',
  ही: 'hi',
  बताओ: 'batao',
  दिखाओ: 'dikhao',
  कितने: 'kitne',
  कितना: 'kitna',
  कितनी: 'kitni',
  कुल: 'total',
  आज: 'aaj',
  कल: 'kal',
  परसों: 'parso',
  दिन: 'din',
  पहले: 'pehle',
  इस: 'is',
  पिछले: 'pichle',
  हफ्ते: 'hafte',
  महीने: 'mahine',
  महीना: 'mahina',
  साल: 'saal',
  पेट्रोल: 'petrol',
  डीजल: 'diesel',
  खाने: 'food',
  खाना: 'food',
  चाय: 'tea',
  कॉफी: 'coffee',
  दूध: 'milk',
  किराया: 'rent',
  किराए: 'rent',
  दवा: 'medicine',
  दवाई: 'medicine',
  किताब: 'books',
  किताबें: 'books',
  बिजली: 'electricity',
  बिल: 'bill',
  किराना: 'groceries',
  सब्जी: 'vegetables',
  सब्ज़ी: 'vegetables',
  सब्जियां: 'vegetables',
  सब्जियाँ: 'vegetables',
  बस: 'bus',
  मेट्रो: 'metro',
  टैक्सी: 'taxi',
  कैब: 'cab',
  फिल्म: 'movie',
  जूते: 'shoes',
  जूता: 'shoes',
  पार्किंग: 'parking',
  नाश्ता: 'breakfast',
  नाश्ते: 'breakfast',
  रिचार्ज: 'recharge',
  दोपहर: 'lunch',
  रात: 'dinner',
  डिनर: 'dinner',
  लंच: 'lunch',
  कपड़े: 'clothes',
  उधार: 'udhar',
  कर्ज: 'udhar',
  वापस: 'wapas',
  लौटाए: 'wapas diye',
  लौटाया: 'wapas diya',
  लिएथे: 'liye',
  लेने: 'lene',
  देने: 'dene',
  भेजो: 'bhejo',
  ट्रांसफर: 'transfer',
  बदलो: 'badlo',
  करना: 'karna',
  लोग: 'log',
  लोगों: 'logon',
  बांट: 'baant',
  बाँट: 'baant',
  बाँटो: 'baant',
  बांटो: 'baant',
  बराबर: 'barabar',
  हिस्सा: 'share',
  हिस्से: 'share',
  बनाओ: 'banao',
  बना: 'bana',
  क्यूआर: 'qr',
  कोड: 'code',
  स्प्लिट: 'split',
  पिछला: 'pichla',
  आखिरी: 'aakhri',
  लेनदेन: 'transaction',
  'लेन-देन': 'transaction',
  ट्रांजैक्शन: 'transaction',
  ट्रांज़ैक्शन: 'transaction',
  एंट्री: 'entry',
  हटाओ: 'undo',
  मिटाओ: 'undo',
  अनडू: 'undo',
  हाँ: 'haan',
  हां: 'haan',
  नहीं: 'nahi',
  नही: 'nahi',
  ना: 'na',
  मत: 'mat',
  या: 'ya',
  लगभग: 'lagbhag',
  शायद: 'shayad',
  ठीक: 'theek',
  सही: 'sahi',
  रद्द: 'radd',
  बंद: 'band',
  पक्का: 'pakka',
  पुष्टि: 'confirm',
  बचत: 'savings',
  इतिहास: 'history',
  सेटिंग्स: 'settings',
  कैलेंडर: 'calendar',
  खोलो: 'kholo',
  राशि: 'amount',
  श्रेणी: 'category',
  विवरण: 'description',
  तारीख: 'date',
};
const names: Record<string, string> = {
  राहुल: 'Rahul',
  माया: 'Maya',
  नेहा: 'Neha',
  अमित: 'Amit',
  प्रिया: 'Priya',
  रवि: 'Ravi',
  सीमा: 'Seema',
  रीना: 'Reena',
  अजय: 'Ajay',
  राम: 'Ram',
  रोहन: 'Rohan',
  अंजली: 'Anjali',
  पूजा: 'Pooja',
};
const romanHindi =
  /\b(mera|meri|mere|mujhe|maine|mene|paas|mein|main|hai|hain|se|ke|liye|liya|liye|usmein|usme|kharch[aey]?|khane|rupay[e]?|rupaiye|kaat|kato|ghatao|diye|diya|hua|hue|kiya|kiye|kamaye|kamaya|mile|mila|jodo|aaye|jama|wapas|vapas|udhaa?r|udha?r|kitn[aei]|batao|dikhao|banao|bana|aaj|kal|parso|din pehle|ba+nt|baato|karo|kar do|nahi|nahin|haan|han|radd|pichla|nakad|nagad|theek|pakka|sahi|badlo|kholo|lagbhag|mat|ya|shayad|saadhe|sadhe)\b/;
export function isHindi(s: string) {
  const text = s
    .toLowerCase()
    .trim()
    .replace(/[.!?,।]/g, ' ');
  return /[\u0900-\u097f]/.test(s) || romanHindi.test(text) || hasHindiNumber(text);
}
export function conversationLanguage(s: string, last?: Language, detected?: Locale): Language {
  if (isHindi(s)) return 'hi';
  if (detected) return detected.startsWith('hi') ? 'hi' : 'en';
  return /^[\d\s₹.,]+$|^(?:cash|online|upi|confirm|cancel|yes|no)$/i.test(s.trim())
    ? (last ?? 'en')
    : 'en';
}
const ambiguous = () => new LedgerError('Please give one exact amount in rupees and paise.');
export function tokens(input: string, data?: Snapshot) {
  const original = digits(input.normalize('NFC'))
    .toLowerCase()
    .trim()
    .replace(/[।?!]+$/, '')
    .replace(/[.,](?!\d)/g, ' ')
    .replace(/क्यू\s+आर/g, 'qr');
  if (
    /(?:साढ़े|साढे|पौने|सवा|आधा|लगभग|शायद|नकारात्मक|माइनस|प्रतिशत|दशमलव|आधे|करीब|लगभग़|डॉलर|होगा|करूँगा|अगर)|\b(?:ya|shayad|lagbhag|karunga|agar|aadha|saadhe|sadhe|sawa|paune|approximately|about|maybe|or|if|around|point)\b/.test(
      original,
    )
  )
    throw ambiguous();
  let s = original
    .split(/\s+/)
    .map((w) => {
      if (
        Object.prototype.hasOwnProperty.call(names, w) &&
        data?.people.some((p) => p.name.toLowerCase() === w)
      )
        return w;
      return Object.prototype.hasOwnProperty.call(names, w)
        ? names[w].toLowerCase()
        : Object.prototype.hasOwnProperty.call(dictionary, w)
          ? dictionary[w]
          : w;
    })
    .join(' ');
  // “do” following a verb is an imperative, not the numeral two.
  s = s
    .replace(
      /\b(kar|kaat|kat|ghata|jod|jodo|bana|baant|bant|bhej|hata|wapas|de|add|divide|split|transfer|deduct|minus|nikal|badal|likh|dikha|bata) (?:do|dijiye|de)\b/g,
      '$1 karo',
    )
    .replace(/\bdo (?:not|i|we)\b/g, 'not')
    .replace(/\b(?:rupees?|rupaye?|rupaiye|rupay|rs|rupe|inr)\b/g, 'rupees')
    .replace(/\b(?:nakad|nagad|jeb|wallet|purse)\b/g, 'cash')
    .replace(/\b(?:bank(?: account)?|online|upi|card|khata|khate|gpay|phonepe)\b/g, 'online')
    .replace(/\bonline online\b/g, 'online')
    .replace(/\b(?:khana|khane)\b/g, 'food')
    .replace(/\b(?:lunch|dinner) (?:ka|ke) food\b/g, (m) => m.split(' ')[0])
    .replace(
      /\b(?:pichle|pichhle|is) (hafte|mahine|saal)\b/g,
      (m, p) =>
        (m.startsWith('is') ? 'this ' : 'last ') +
        ({ hafte: 'week', mahine: 'month', saal: 'year' } as Record<string, string>)[p],
    )
    .replace(/\b(?:usme|usmein|usmain|ismein|isme) se\b/g, 'out of that')
    .replace(/\b(rupees) aur\b/g, '$1 and')
    .replace(/\s+/g, ' ')
    .trim();
  // Keep participant counts separate from adjacent spoken totals.
  if (/\b(baant|bant|baato|split|divide)\b/.test(s)) {
    s = s.replace(/(\S+) (logon|logo|log|people|persons|doston)\b/g, ' between $1 $2');
  }
  s = s.replace(/^\s*between /, '');
  return hindiNumbers(s);
}
export function dialogue(input: string) {
  const x = input
    .trim()
    .toLowerCase()
    .replace(/[.!?।]+$/, '')
    .trim();
  if (
    /^(?:haan|han|ha|हाँ|हां|जी हाँ|जी हां|ठीक है|theek hai|thik hai|sahi hai|pakka|पक्का|पुष्टि करो|कर दो|kar do|haan kar do|हाँ कर दो|haan ji|ji haan|save karo|सेव करो)$/.test(
      x,
    )
  )
    return 'confirm';
  if (
    /^(?:nahi|nahin|nhi|na|नहीं|नही|ना|मत करो|रद्द|रद्द करो|cancel karo|band karo|रहने दो|रुको|ruk jao|mat karo|rehne do)$/.test(
      x,
    )
  )
    return 'cancel';
  return x;
}
export function correctionInput(input: string) {
  if (!isHindi(input)) return input;
  const t = tokens(input)
    .replace(/^(?:nahi|nahin|nhi|na|actually)\s+/, '')
    .replace(/\s+(?:kar karo|karna|karo|badlo|rakho|kar|hai)$/, '');
  if (/(?:^| )(?:mat|nahi|not|cancel|radd|nhi)(?: |$)/.test(t)) throw ambiguous();
  if (/^(?:cash|online)(?: se| mein)?$/.test(t)) return t.split(' ')[0];
  if (/^(?:aaj|kal|parso)$/.test(t))
    return t === 'kal' ? 'yesterday' : t === 'parso' ? 'day before yesterday' : 'today';
  if (/^(?:description|category|date|owner|person|amount|names|account) /.test(t)) return t;
  if (/^(?:₹?\d[\d,.]*|rupees|paise|paisa|and)(?: (?:\d+|rupees|paise|paisa|and))*$/.test(t))
    return 'amount to ' + t;
  return t;
}

// Convert spoken slots to the shared parser vocabulary. All ownership, balance,
// preview and execution decisions remain in the existing intent and ledger layers.
export function commonInput(input: string, data: Snapshot, follow?: string) {
  if (!isHindi(input)) return input;
  let t = tokens(input, data);
  if (/\b(?:minus|negative|nhi|paune|mat|dont|nahi|nahin|zero se kam)\b/.test(t)) return 'not';
  if (/\b(?:mat|na|nahi|nahin|nhi|not|dont|no|never|cancel|radd|kal karna)\b|या|मत|नहीं/.test(t))
    return 'not';
  if (!t) return '';
  if (/\b(?:ya|agar|lagbhag|shayad|aur phir)\b/.test(t)) throw ambiguous();
  if (/^(?:cash|online)(?: (?:se|mein|me|hai))?$/.test(t)) return t.split(' ')[0];
  if (follow === 'scope' && /^(?:sabke|sabhi|total|sab mila kar|doosron ke saath)$/.test(t))
    return 'including others';
  if (follow === 'scope' && /^(?:mera|meri|mere|sirf mera|apna|apne)$/.test(t)) return 'personal';
  if (follow === 'ownership' && /^(?:mera|meri|apna|mera hai)$/.test(t)) return 'mine';
  if (follow === 'count') return t.replace(/\b(?:log|logon|logo|people|persons)\b/g, '').trim();
  if (follow === 'direction' && /cash/.test(t) && /online/.test(t))
    return /cash se/.test(t) ? 'cash to online' : /online se/.test(t) ? 'online to cash' : t;
  if (
    (/\b(?:pichla|aakhri|last) (?:transaction|entry|payment) wapas\b/.test(t) || /\bundo\b/.test(t)) &&
    !/\d/.test(t) &&
    !/\b(kharch|income|transfer|add)\b/.test(t)
  )
    return 'undo';
  if (/\bkholo\b/.test(t)) return 'open ' + t.replace(/\bkholo\b/, '').trim();
  const query = /\b(?:kitn[aei]|dikhao|batao|dikha|show|how much|bata|list)\b/.test(t);
  if (
    /\b(?:kal|parso)\b/.test(t) &&
    (query ||
      /\b(?:kiye|diye|diya|tha|mila|mile|hua|spent|paid|kiya|hue|kamaye)\b/.test(t) ||
      follow === 'date')
  ) {
    t = t.replace(/\bkal\b/g, 'yesterday').replace(/\bparso\b/g, 'day before yesterday');
  }
  t = t.replace(/\baaj\b/g, 'today').replace(/\b(\d+) din pehle\b/g, '$1 days ago');
  const clean = (s: string) =>
    s
      .replace(
        /\b(?:maine|mene|mere|mera|meri|mujhe|main|mein|me|ka|ke|ki|ko|par|pe|se|liye|ne|abhi|hai|hain|tha|hi|kar|karo|dijiye|please|hua|hue|kiya|kiye|diye|diya|barabar|likho|likh|bhi|de|do)\b/g,
        ' ',
      )
      .replace(/\s+/g, ' ')
      .trim();
  if (query) {
    if (/\b(?:kharch[aey]?|expenses?|spent|spend|spending)\b/.test(t)) {
      const rest = clean(
        t.replace(
          /\b(?:kitn[aei]|kharch[aey]?|expenses?|spent|spend|spending|dikhao|batao|dikha|show|how much|bata|list|rupees|total)\b/g,
          ' ',
        ),
      );
      return (/\b(?:dikhao|dikha|show|list)\b/.test(t) ? 'show expenses ' : 'how much spent ') + rest;
    }
    const owner = t.match(/([\p{L}\p{M}]+) (?:ke|ka|ki) (?:kitn[aei] |paise|balance)/u)?.[1];
    if (owner && !['mere', 'mera', 'today', 'yesterday', 'bank', 'cash', 'online'].includes(owner))
      return 'show balance for ' + owner;
    if (/\b(?:balance|paas|cash|online|paisa|paise)\b/.test(t)) return 'how much is my balance';
    return 'show';
  }
  if (/\bqr\b/.test(t)) {
    const body = clean(t.replace(/\b(qr|code|bana|banao|generate|make|create|online)\b/g, ' '));
    const who = body.replace(/\b(rupees|share|remaining|paise|paisa)\b|[\d₹.,]/g, '').trim();
    if (!who) return 'qr for ' + body;
    if (/\bshare\b/.test(body)) return 'qr for ' + who + "'s share";
    const amount = amountIn(body);
    if (!amount) return 'qr for ' + who;
    return 'qr ' + body;
  }
  if (
    /\b(?:baant|bant|baato|split|divide)\b/.test(t) &&
    !/\b(?:share|settled|wapas|paid|spent)\b/.test(t)
  ) {
    const m = t.match(/(\d+) (?:logon|logo|log|people|persons|doston)\b/);
    const rest = clean(
      t
        .replace(m?.[0] ?? '', ' ')
        .replace(/\b(?:baant|bant|baato|split|divide|bill|among|between|equally|it|barabar)\b/g, ' '),
    );
    return 'split ' + rest + (m ? ' between ' + m[1] + ' people' : '');
  }
  if (/\b(?:transfer|bhejo|bhej|move)\b/.test(t) && t.includes('online') && t.includes('cash')) {
    const destination = t.match(/\b(cash|online) (?:mein|me)\b/)?.[1];
    const source =
      t.match(/\b(cash|online) se\b/)?.[1] ??
      (destination === 'cash' ? 'online' : destination === 'online' ? 'cash' : undefined);
    if (!source || source === destination)
      return 'transfer ' + clean(t.replace(/\b(?:cash|online|move|transfer|bhejo|bhej)\b/g, ' '));
    return (
      'transfer ' +
      clean(t.replace(/\b(?:cash|online|move|transfer|bhejo|bhej)\b/g, ' ')) +
      ' from ' +
      source +
      ' to ' +
      (source === 'cash' ? 'online' : 'cash')
    );
  }
  const namePattern = /([\p{L}\p{M}]+) (?:ne|ko|se|ke|ka|ki)\b/gu;
  const person = Array.from(t.matchAll(namePattern))
    .map((m) => m[1])
    .find(
      (w) =>
        ![
          'cash',
          'online',
          'rupees',
          'mein',
          'me',
          'mere',
          'mera',
          'meri',
          'us',
          'usmein',
          'my',
          'balance',
          'today',
          'yesterday',
          'main',
          'mujhe',
          'income',
          'that',
          'share',
          'din',
        ].includes(w),
    );
  if (/\b(?:wapas|vapas|udha+a?r|udhar|lene|dene)\b/.test(t)) {
    const returned = /\b(?:wapas|vapas)\b/.test(t);
    const received = /\b(?:ne|mila|mile|liya|liye|lene)\b/.test(t);
    const body = clean(t.replace(/\b(?:wapas|vapas|udha+a?r|udhar|lene|dene|liya|mila|mile)\b/g, ' '));
    if (returned && /\bshare\b/.test(t) && person && received)
      return person + ' returned his share ' + body.replace(person, '').replace('share', '');
    if (person && /\b(?:lene|dene)\b/.test(t))
      return received
        ? person + ' owes me ' + body.replace(person, '')
        : 'i owe ' + person + ' ' + body.replace(person, '');
    return (returned ? (received ? 'collect ' : 'repay ') : received ? 'borrow ' : 'lend ') + body;
  }
  const expense =
    /\b(?:kaat|kat|kato|ghatao|ghata|kharch[aey]?|diye|diya|spent|spend|paid|expense|deduct|bought|payment|pay|nikal)\b/.test(
      t,
    );
  const income =
    /\b(?:kamaye|kamaya|mile|mila|aaye|jama|jodo|jod|income|salary|add|received|earned)\b/.test(t);
  if (expense && income) return 'not';
  if (expense) {
    if (/\b(?:ko|ne)\b/.test(t) && person) return 'not';
    if (
      person &&
      /\b(?:ke|ka|ki) (?:paise|paisa|cash|online)\b/.test(t) &&
      data.people.some((p) => p.name.toLowerCase() === person)
    )
      return 'not';
    return (
      'expense ' +
      clean(
        t.replace(
          /\b(?:kaat|kat|kato|ghatao|ghata|kharch[aey]?|diye|diya|spent|spend|paid|expense|deduct|bought|payment|pay|nikal)\b/g,
          ' ',
        ),
      )
    );
  }
  if (income) {
    const body = clean(
      t.replace(
        /\b(?:kamaye|kamaya|mile|mila|aaye|jama|jodo|jod|income|salary|add|received|earned)\b/g,
        ' ',
      ),
    );
    return person && /\b(?:se|ne)\b/.test(t)
      ? 'received ' + body.replace(person, '') + ' from ' + person
      : 'add ' + body;
  }
  if (person && /\b(?:ke|ka|ki) (?:hai|hain|paise)|\bout of that\b/.test(t)) {
    const body = clean(
      t
        .replace(person, '')
        .replace('out of that', '')
        .replace(/\bpaise\b/, ''),
    );
    return (t.includes('out of that') ? 'out of that ' : '') + body + ' belongs to ' + person;
  }
  if (
    /\b(?:paas|balance|set)\b/.test(t) ||
    (/\b(?:cash|online) (?:mein|me)\b/.test(t) && /\b(?:hai|hain)\b/.test(t))
  ) {
    return 'set ' + clean(t.replace(/\b(?:paas|balance|set)\b/g, ' '));
  }
  return clean(t);
}
