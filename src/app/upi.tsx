import { useLedger } from '../components/ledger-provider';
import { useEffect, useState } from 'react';
import { Keyboard, PixelRatio, Text, View } from 'react-native';
import { ActionButton, Heading } from '../components/controls';
import { ErrorText, Field, Form } from '../components/form';
import { ui } from '../components/theme';
import { decimalInput, LedgerError, rupees } from '../utils/money';
import { paymentRequest, qrRows } from '../utils/tools';

function generate(id: string, name: string, amount: string) {
  const request = paymentRequest(id, name, amount);
  return { ...request, ...qrRows(request.uri) };
}

export default function Upi() {
  const { assistant } = useLedger();
  const [request] = useState(assistant.get().request);
  const [remember, setRemember] = useState(!!assistant.get().receiver);
  useEffect(() => {
    assistant.update({ request: undefined });
  }, [assistant]);
  const [width, setWidth] = useState(0);
  const [id, setId] = useState(assistant.get().receiver?.id ?? '');
  const [name, setName] = useState(assistant.get().receiver?.name ?? '');
  const [input, setInput] = useState(request ? decimalInput(request) : '');
  const [qr, setQr] = useState<ReturnType<typeof generate> | undefined>(() =>
    request && assistant.get().receiver ? generate(id, name, input) : undefined,
  );
  const [error, setError] = useState('');

  const unit = qr ? Math.floor((width * PixelRatio.get()) / qr.size) / PixelRatio.get() : 0;
  const offset = qr ? (width - qr.size * unit) / 2 : 0;

  function create() {
    Keyboard.dismiss();
    try {
      setQr(generate(id, name, input));
      assistant.update({ receiver: remember ? { id, name } : undefined });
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
              onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
              style={{ width: '100%', maxWidth: 320, aspectRatio: 1, backgroundColor: 'white' }}
            >
              {qr.runs.map(({ x, y, width }) => (
                <View
                  key={y * qr.size + x}
                  style={{
                    position: 'absolute',
                    backgroundColor: 'black',
                    left: offset + x * unit,
                    top: offset + y * unit,
                    width: width * unit,
                    height: unit,
                  }}
                />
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
          <Text style={ui.body}>Enter your own receiving details. A QR never records a payment.</Text>
          <Field label="Your UPI ID" value={id} set={setId} hint="name@bank" maxLength={100} />
          <Field label="Account holder name" value={name} set={setName} />
          <Field label="Amount (₹)" value={input} set={setInput} numeric hint="0.00" />
          <ActionButton
            title={remember ? 'Forget receiving details' : 'Reuse details this session'}
            icon={remember ? 'check' : 'account-outline'}
            onPress={() => {
              if (remember) assistant.update({ receiver: undefined });
              setRemember(!remember);
            }}
          />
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
