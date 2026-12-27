import { useLanguage } from '../i18n/preferences';
import { router, useLocalSearchParams } from 'expo-router';
import { captureRef } from 'react-native-view-shot';
import { shareAsync } from 'expo-sharing';
import { Share, Keyboard, PixelRatio, Text, View } from 'react-native';
import { useRef, useEffect, useState } from 'react';
import { useLedger } from '../components/ledger-provider';
import { ActionButton, Heading } from '../components/controls';
import { ErrorText, Field, Form } from '../components/form';
import { ui } from '../components/theme';
import { decimalInput, LedgerError, rupees } from '../utils/money';
import { paymentRequest, qrRows } from '../utils/tools';

function generate(id: string, name: string, amount: string, description = '') {
  const request = paymentRequest(id, name, amount, description);
  return { ...request, ...qrRows(request.uri) };
}

export default function Upi() {
  const { t } = useLanguage();

  const { assistant, receiver, configure, bills, hidden } = useLedger();
  const { participant, setup } = useLocalSearchParams<{ participant?: string; setup?: string }>();
  const bill = bills.find((b) => b.participants.some((m) => m.id === Number(participant)));
  const member = bill?.participants.find((m) => m.id === Number(participant));
  const caption =
    member && bill ? 'Split ' + bill.id + ' · ' + member.name + ' · ' + bill.description : '';
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const [request] = useState(member?.due ?? assistant.get().request);
  const [remember, setRemember] = useState(!!receiver || !!member);
  useEffect(() => {
    assistant.update({ request: undefined });
  }, [assistant]);
  const [width, setWidth] = useState(0);
  const [id, setId] = useState(receiver?.id ?? '');
  const [name, setName] = useState(receiver?.name ?? '');
  const [input, setInput] = useState(request ? decimalInput(request) : '');
  const [qr, setQr] = useState<ReturnType<typeof generate> | undefined>(() => {
    try {
      return request && receiver ? generate(id, name, input, caption) : undefined;
    } catch {
      return;
    }
  });
  const [error, setError] = useState('');

  const unit = qr ? Math.floor((width * PixelRatio.get()) / qr.size) / PixelRatio.get() : 0;
  const offset = qr ? (width - qr.size * unit) / 2 : 0;

  if (participant && (!member || !member.due || member.due !== request || hidden))
    return (
      <Form>
        <Text style={ui.body}>
          {t('Show amounts and select a current outstanding share in Splits.')}
        </Text>
      </Form>
    );
  async function share(image: boolean) {
    if (!qr) return;
    try {
      if (image) {
        const uri = await captureRef(ref, { format: 'png', result: 'tmpfile' });
        await shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share payment QR' });
      } else await Share.share({ message: qr.uri });
    } catch {
      setError('Sharing unavailable. Try another sharing option.');
    }
  }
  async function create() {
    Keyboard.dismiss();
    try {
      if (setup) {
        await configure({ id, name });
        router.back();
        return;
      }
      const code = generate(id, name, input, caption);
      if (remember) await configure({ id, name });
      setQr(code);
      setError('');
    } catch (e) {
      setError(e instanceof LedgerError ? e.message : 'Could not generate a QR. Check your details.');
    }
  }

  return (
    <Form>
      {!!member && (
        <Heading>
          {member.name} · {bill?.description}
        </Heading>
      )}
      <ErrorText message={error} />
      {qr ? (
        <>
          <View style={[ui.card, { alignItems: 'center' }]}>
            <Heading>
              {t('Scan to pay ')}
              {rupees(qr.amount)}
            </Heading>
            <View
              ref={ref}
              collapsable={false}
              accessible
              accessibilityLabel={t('UPI payment QR code')}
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
            {member
              ? t('Verify the deposit in your bank, then use Mark received in Splits once.')
              : t(
                  'Check the recipient and amount in the payment app. Verify the deposit before recording it.',
                )}
          </Text>
          <ActionButton title="Share QR image" primary disabled={!unit} onPress={() => share(true)} />
          <ActionButton title="Share UPI link" onPress={() => share(false)} />
          <ActionButton title="Edit details" onPress={() => setQr(undefined)} />
        </>
      ) : (
        <>
          <Text style={ui.body}>
            {t('Enter your own receiving details. A QR never records a payment.')}
          </Text>
          <Field label="Your UPI ID" value={id} set={setId} hint="name@bank" maxLength={100} />
          <Field label="Account holder name" value={name} set={setName} />
          {!setup &&
            (member ? (
              <Heading>
                {t('Remaining · ')}
                {rupees(member.due)}
              </Heading>
            ) : (
              <Field label="Amount (₹)" value={input} set={setInput} numeric hint="0.00" />
            ))}
          {!setup && (
            <ActionButton
              title={
                remember
                  ? '✓ Save receiving details on this device'
                  : 'Save receiving details on this device'
              }
              onPress={() => setRemember(!remember)}
            />
          )}
          <ActionButton
            title={setup ? 'Save receiving details' : 'Generate QR'}
            icon="qrcode"
            primary
            onPress={create}
          />
        </>
      )}
      <Text style={ui.caption}>
        {t(
          'VoiceLedger cannot verify the UPI ID or confirm payments. Generating a QR does not record income.',
        )}
      </Text>
    </Form>
  );
}
