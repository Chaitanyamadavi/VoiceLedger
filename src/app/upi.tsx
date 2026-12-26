import { useState } from 'react';
import { Keyboard, Text, View } from 'react-native';
import { ActionButton, Heading } from '../components/controls';
import { ErrorText, Field, Form } from '../components/form';
import { ui } from '../components/theme';
import { LedgerError, rupees } from '../utils/money';
import { paymentRequest, qrRows } from '../utils/tools';

function generate(id: string, name: string, amount: string) {
  const request = paymentRequest(id, name, amount);
  return { ...request, ...qrRows(request.uri) };
}

export default function Upi() {
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [input, setInput] = useState('');
  const [qr, setQr] = useState<ReturnType<typeof generate>>();
  const [error, setError] = useState('');

  function create() {
    Keyboard.dismiss();
    try {
      setQr(generate(id, name, input));
      setError('');
    } catch (e) {
      setError(e instanceof LedgerError ? e.message : 'Could not generate a QR. Check your details.');
    }
  }

  return (
    <Form>
      {qr ? (
        <>
          <View style={[ui.card, { alignItems: 'center' }]}>
            <Heading>Scan to pay {rupees(qr.amount)}</Heading>
            <View
              accessible
              accessibilityLabel="UPI payment QR code"
              style={{ width: '100%', maxWidth: 320, aspectRatio: 1, backgroundColor: 'white' }}
            >
              {qr.runs.map(({ x, y, width }) => (
                <View key={y * qr.size + x} style={{
                  position: 'absolute', backgroundColor: 'black',
                  left: `${100 * x / qr.size}%`, top: `${100 * y / qr.size}%`,
                  width: `${100 * width / qr.size}%`, height: `${100 / qr.size}%`,
                }}/>
              ))}
            </View>
            <Text selectable style={ui.heading}>
              {qr.payee}
            </Text>
            <Text selectable style={ui.body}>
              {qr.id}
            </Text>
          </View>
          <Text style={ui.body}>
            Check the recipient and amount in the payment app. Confirm receipt in your bank before adding
            money manually.
          </Text>
          <ActionButton title="Edit details" onPress={() => setQr(undefined)} />
        </>
      ) : (
        <>
          <Text style={ui.body}>
            Create a request to receive money. Details stay on this screen and are not saved.
          </Text>
          <Field label="Your UPI ID" value={id} set={setId} hint="name@bank" maxLength={100} />
          <Field label="Account holder name" value={name} set={setName} />
          <Field label="Amount (₹)" value={input} set={setInput} numeric hint="0.00" />
          <ErrorText message={error} />
          <ActionButton title="Generate QR" icon="qrcode" primary onPress={create} />
        </>
      )}
      <Text style={ui.caption}>
        VoiceLedger cannot verify the UPI ID or confirm payments. Generating a QR does not record income.
      </Text>
    </Form>
  );
}
