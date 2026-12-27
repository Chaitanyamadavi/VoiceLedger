import { read, evaluate } from './languages.mjs';
for (const suite of process.argv.slice(2).length
  ? process.argv.slice(2)
  : ['languages', 'languages-held-out']) {
  const rows = read(suite);
  for (const lang of ['en', 'hi', 'mix']) {
    const tally = {};
    function measure(label, pass) {
      const pair = (tally[label] ??= [0, 0]);
      pair[1]++;
      if (pass) pair[0]++;
    }
    for (const row of rows) {
      const e = row.expected;
      const errors = evaluate(row[lang], e);
      for (const key of ['intent', 'amount', 'method', 'description', 'person', 'date'])
        if (e[key] !== undefined) measure(key, !errors.includes(key));
      if (e.intent === 'ask') measure('clarification', !errors.length);
      measure('complete', errors.length === 0);
      if (errors.length) console.log(row[lang], errors.join(' '));
    }
    console.log(
      suite,
      lang,
      Object.entries(tally)
        .map(
          ([key, [pass, count]]) =>
            key + ' ' + pass + '/' + count + ' ' + ((pass * 100) / count).toFixed(1) + '%',
        )
        .join(' | '),
    );
  }
}
