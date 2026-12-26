import { useState } from 'react';
import { Keyboard, Text, View } from 'react-native';
import { ActionButton, Heading } from '../components/controls';
import { ErrorText, Field, Form } from '../components/form';
import { ui } from '../components/theme';
import { LedgerError, rupees } from '../utils/money';
import { splitBill } from '../utils/tools';
import { useLedger } from '../components/ledger-provider';

export default function Split() {
  const { assistant } = useLedger();
  const [amount, setAmount] = useState('');
  const [count, setCount] = useState('2');
  const [result, setResult] = useState<ReturnType<typeof splitBill>>();
  const [error, setError] = useState('');

  function calculate() {
    Keyboard.dismiss();
    try {
      const split = splitBill(amount, count);
      setResult(split);
      assistant.update({ session: { person: assistant.get().session.person, split } });
      setError('');
    } catch (e) {
      setError(e instanceof LedgerError ? e.message : 'Check the amount and number of people.');
    }
  }

  return (
    <Form>
      <Text style={ui.body}>
        Divide a bill equally, including yourself. This calculator does not change your ledger.
      </Text>
      <Field
        label="Bill total (₹)"
        numeric
        value={amount}
        hint="0.00"
        set={(v) => {
          setResult(undefined);
          setAmount(v);
        }}
      />
      <Field
        label="Number of people"
        numeric
        value={count}
        set={(v) => {
          setResult(undefined);
          setCount(v);
        }}
      />
      <ErrorText message={error} />
      <ActionButton title="Calculate shares" primary onPress={calculate} />
      {result && (
        <View style={ui.card} accessibilityLiveRegion="polite">
          <Heading>Individual shares</Heading>
          <Text selectable style={ui.heading}>
            {result.count - result.extra} × {rupees(result.standard)}
          </Text>
          {result.extra > 0 && (
            <>
              <Text selectable style={ui.heading}>
                {result.extra} × {rupees(result.standard + 1)}
              </Text>
              <Text style={ui.body}>
                The second group pays one extra paisa each to match the bill exactly.
              </Text>
            </>
          )}
        </View>
      )}
      <Text style={ui.caption}>Custom shares and group settlements are coming later.</Text>
    </Form>
  );
}
