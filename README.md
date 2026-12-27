# VoiceLedger

VoiceLedger is an Android-first personal ledger built with Expo SDK 58, React Native, TypeScript, Expo Router and expo-sqlite. It supports English, Hindi and Hinglish commands alongside editable voice previews, personal spending reports, saved shared bills, participant payment requests and local backups. Android speech input, typed commands and spoken replies share one command engine. A new ledger starts with zero cash, zero online funds and no transactions.

## Install the personal test APK

The standalone `dist/VoiceLedger.apk` runs without Metro, Expo Go, a login or API keys. It includes ARM64 for modern phones and x86-64 for the emulator. The minimum Android API is 24. This is a release-mode build using the Expo template's debug signing key for local testing. Use a private signing key before distributing an app or keeping real records.

1. Export a backup from Settings first. Keep the installed app and its data. Copy `dist/VoiceLedger.apk` (1.3.0, version code 4) to your phone over USB.
2. Open the file in the phone's file manager and select **Update** on the existing installation. If Android asks, allow this source for the install, then turn that permission off again.
3. Open **VoiceLedger**. Check Home and History against the previous installation. Export a backup in Settings. On a new installation, use **Set balance** for existing money.

Alternatively, enable USB debugging, connect the phone, accept the computer's fingerprint on the phone, then run the following in Bash. Replace the example serial with the one shown by ADB.

```sh
adb devices -l
SERIAL=your_phone_serial
adb -s "$SERIAL" shell getprop ro.product.cpu.abilist
adb -s "$SERIAL" install -r dist/VoiceLedger.apk
adb -s "$SERIAL" shell am start -n com.voiceledger.app/.MainActivity
```

An update requires the same application ID and signing key. If Android reports a signature mismatch, preserve the existing installation until its data is safe. Uninstalling deletes the local database. A ledger in Expo Go is separate from the standalone app.

## Build locally

Use Node.js 22.23 or compatible newer, npm, JDK 17, Android command-line tools and a licensed Android SDK. Set `JAVA_HOME` and `ANDROID_HOME`, then put the JDK and SDK tools on your PATH. On this workstation `source .expo/android-env.sh` selects the project-local tools. That file is ignored and optional.

```sh
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
sdkmanager --install platform-tools 'platforms;android-37.0' 'build-tools;37.0.0' 'ndk;27.1.12297006' 'cmake;3.22.1'
npx @expo/agent-cli install
npx @expo/agent-cli status
bash scripts/android-build.sh
```

The script prebuilds a missing Android project, bundles production JS, builds the APK, verifies its signature and prints a SHA-256 digest. Native directories, local SDKs and APKs stay out of Git. After a native dependency or config change, run `npx @expo/agent-cli prebuild -p android --no-install` before rebuilding. For a phone-only build use `ABIS=arm64-v8a bash scripts/android-build.sh` or choose an ABI supported by your device. The script limits Gradle to one worker and native compilation to two jobs and disables shrinking. Stop the emulator during assembly on memory-constrained machines.

### Development build

The speech module requires native code outside Expo Go. The project includes `expo-dev-client` and the `expo-speech-recognition` config plugin. With the Android SDK on PATH and a connected device, run the following from the project root.

```sh
npx @expo/agent-cli dev --android
npx @expo/agent-cli smoke --android
```

Use `npx @expo/agent-cli start --dev-client` to reconnect an installed development build to Metro. The entry point is `expo-router/entry`, the original project slug is `Voice-MT` and the Android application ID is `com.voiceledger.app`.

For an existing AVD on this machine, start the standalone test emulator from a separate terminal after assembly.

```sh
source .expo/android-env.sh
emulator -list-avds
emulator -avd VoiceLedger33 -port 5584 -memory 2048 -cores 2 -no-snapshot -gpu swiftshader -feature -Vulkan
```

Use `SERIAL=emulator-5584` with the same install and launch commands above. Check `free -h` before launching. Emulator images vary in their microphone, recognition services and installed voices.

## Using the app

- **Home** shows total holdings, personal funds, funds held for others and each owner’s share. Each total has a cash and online breakdown. Use the eye button to mask saved amounts.
- **Set balance** replaces one owner’s amount in one account. Start here for money already on hand. Enter zero to clear a balance. Repeating the same balance creates no transaction.
- **Add money** records new funds. **Expense** spends funds from the selected owner and account. **Transfer** changes the account while preserving the owner. **Assign ownership** changes the owner while preserving the account.
- **People** shows amounts held for each person and debts in both directions. Owed to you includes outstanding split shares, which are settled on Splits. Create people inline. Names match after case and whitespace normalization. Use distinct labels for people with the same name. Blank names share the **somebody else** balance.
- **History** lists the latest entries first, including dates, notes and account changes. Load older entries in groups of 40. Undo the latest active entry with confirmation. Reversed entries remain visible with a timestamp.
- **Settings** saves amount visibility, dashboard order and card visibility. Personal cash and online balances stay on Home. Masking leaves names, notes and input fields visible.
- **Calendar** marks spending days. Switch month or year, tap Today or select a day. Expense rows show the occurrence date and local time of entry. Tap a row to edit. A financial edit replaces the original posting atomically. Split amounts and accounts are fixed. A later balance adjustment also prevents changing covered amounts or accounts. Edits keep the original creation timestamp and an internal log. Undo reverses a transaction as a whole.
- **Spending analytics** on Home or Calendar groups all active personal expenses across history pages. Weeks start on Monday and custom dates include both endpoints. The daily chart shows days with spending. Only the payer’s share of a split contributes. Entrusted money, debt payments, transfers, balance adjustments and reversed entries are excluded.
- **Split bill** calculates equal shares with residual paise allocated to the payer first and then to participants in order. **Record and track payments** deducts the full bill once. Only record bills you paid that are not already in your ledger. Enter distinct names to look people up by voice. Empty names become numbered guests.
- **Splits** keeps each share separate from loans. Configure your receiving UPI ID and name in Settings or on first use. Tap **Generate QR** beside a participant, then share an image or the encoded UPI link via Android. Check the displayed recipient and amount. QR generation and sharing leave balances unchanged. After independently verifying receipt, use **Mark received** for a full or partial payment and select cash or online. This credits the selected account once. Avoid entering the same payment again as income.
- **Local backup** in Settings exports an unencrypted JSON file with entries, people, split records, preferences and saved receiving details. Choose a private local subfolder using the Android system picker. Keep backups away from shared devices, synced folders and Git. To recover, export the current ledger first, select a trusted VoiceLedger JSON file, then confirm replacement. Restore checks the backup and replaces all ledger tables atomically. A checksum catches accidental damage, but cannot authenticate files. New exports use VoiceLedger/4 and include the deletion audit. Version 3 backups are still accepted.
- **Speak** opens the assistant from any tab. Forms have a microphone in the header. Use the speaker button to mute replies or **Clear conversation** to forget session details.

### Correct or delete an expense

In **Calendar**, select the expense date. In **History**, scroll or load older entries. Use **Edit** or **Delete** on the expense. If amounts are hidden, show them on Home first. Expenses from other people’s funds appear separately in Calendar and remain outside personal analytics.

- Check the owner, account, amount, date and entry number. Canceling leaves the ledger untouched. Confirming returns the recorded amount to that owner’s current cash or online balance. It does not create income or reapply later balance targets. A later manual balance adjustment might already reflect a correction, so check the current amount before confirming.
- A split reverses the full bill and removes its dues. The confirmation shows which received amounts will also be subtracted from cash and online. This changes local records only. No actual UPI payment is canceled or sent. Only delete a paid bill when its linked receipts should also be reversed.
- Tap **Undo deletion** immediately or use **History → Deleted expenses** to restore an individual bill or expense after restarting. Payments already undone before a deletion stay undone. Deletion and restoration both roll back if any affected balance would be negative. **Undo last transaction** still refers to the latest active entry.
- Daily, weekly and monthly reports recalculate from active personal spending, using just your share of each split. Original entries, links and timestamps stay in SQLite. Schema version 4 adds a journal that records each deletion and when it was restored.

Voice search is limited to your own expenses. Try “Delete today's ₹200 petrol expense”, “Cancel yesterday's ₹500 food expense”, “Aaj ka petrol expense delete kar do”, “Kal ka 500 rupaye wala kharcha hata do” or “पिछला खर्च हटा दो।” Say “Remove my last expense” for the most recently recorded active expense, even if backdated. For a split, use the full bill amount. If several rows match, tap a numbered choice or say “second”, “doosra” or “दूसरा”. Confirm separately with “yes”, “haan” or “हाँ”. Say “undo deletion” or “हटाया खर्च वापस लाओ” to review and restore the most recently deleted personal expense. Use History for other owners or older deletions.

### Talking to VoiceLedger

Tap the microphone for each utterance or type in the same screen. Live partial results appear when supported. Only final transcripts enter the parser. Check the proposed owner, amount and account before tapping or saying **Confirm**. **Cancel** discards the preview. Leaving the assistant cancels unconfirmed changes. If amounts are hidden, show them first.

| Example | Result |
| --- | --- |
| “I have 5,400 rupees in my purse” | Proposes a cash adjustment |
| “I currently have 8,991 rupees in my bank account” | Proposes an online adjustment. Clarifies the scope when other owners already have money there |
| “Out of that, 7,000 belongs to Rahul” | Moves ownership of existing online money. “somebody else” works for an unnamed owner |
| “Rahul sent me another 500 rupees online” | Asks if this is income, money held for Rahul or a debt payment |
| “I spent 200 in cash” or “Transfer 100 from cash to online” | Proposes a personal expense or transfer |
| “I returned 1,000 to him online” | Uses the last person, checking for both held money and outstanding debt |
| “How much is actually mine?” or “How much of Rahul’s money do I have?” | Reads cash, online and total for that owner |
| “Split 1,200 between four people, including me” then “Generate a UPI QR for Rahul’s share” | Calculates ₹300 each and requests receiving details unless already supplied. Uneven shares require an explicit QR amount |
| “Undo my last transaction” | Previews the latest active entry for reversal |
| “Open history”, “Move my money to the top”, “Hide the people card” | Navigates or adjusts the Home layout |

The local parser handles English, Roman Hindi, Devanagari Hindi, Hinglish, Indian grouping, lakh, crore and paise. Give one action at a time. Check the entire preview. Say “Actually, make it 250”, “use cash”, “date to yesterday”, “description to lunch”, “category to Commute” or tap a field to correct it. Confirm only after the updated preview is right. Category corrections remember a mapping for the normalized description. Manual forms also offer a remember option.

- “Deduct 200 for petrol from online” and “Paid 200 for fuel using my bank account” both propose Petrol under Transport. If no purpose is provided the editable label defaults to Expense. Unrecognized descriptions default to Other.
- “I paid 1200 for dinner. Split it between four people including me” prompts for the account. Edit **Names** with three comma-separated names before confirming, or say “names to Rahul and Maya and Tina”. Each owes ₹300. “Generate Rahul’s payment QR” selects his outstanding share. If multiple bills match, choose one on Splits. “Rahul returned his share online” still requires confirmation.
- “How much did I spend on petrol this month?”, “Show yesterday’s expenses” and “What did I spend the most money on this week?” give text and optional spoken answers. Lists preview up to eight items. See Calendar for the full day.
- “Categorize last expense as Travel” or “Change description of last expense to Bus fare” edits the latest active personal expense after confirmation. Without a date, new entries use the device’s local day. A month and day without a year refer to the most recent occurrence. Use a named month or YYYY-MM-DD for ambiguous dates.

The parser can ask for clarification or miss unusual expressions. Use the manual forms for unsupported requests.

### Languages and speech on a phone

Open **Settings → Languages / भाषाएँ**. These preferences persist on this device, separately from ledger exports.

- **Interface** selects English or हिन्दी for labels, warnings and summaries. Names and saved free text stay as recorded.
- **Recognition** selects English (India), English (US) or Hindi (India). On Android 14+ **Automatic** asks the provider for language detection and balanced switching. This depends on the engine and installed models. Choose manually on the assistant screen if switching fails. The parser accepts either script regardless of the microphone setting.
- **Spoken replies** can follow the conversation or stay in English or Hindi. Check the available voices and the assistant’s speech toggle. For missing voices, search Android settings for **Text-to-speech output**, open the engine’s settings and install voice data. Some engines may use the internet for synthesis. Mute replies for privacy.

On Android 13+ the app prefers Android's dedicated on-device recognizer when supported. Search Android settings for **Offline speech recognition** or use the language download button after a model error. Install Hindi and the desired English packs while connected. The system provider may send audio over the internet. VoiceLedger asks before using that provider for one utterance. Declining, a missing service or a failed download leaves typed commands available. VoiceLedger does not save recordings or transcripts.

Try these checks on a test ledger, tapping the microphone for each turn. Read the transcript and preview before confirming. Cancel to avoid changes on a real ledger.

1. Leave the interface in English, choose Hindi recognition and follow-conversation replies. Say “आज कितना खर्च हुआ?” Listen for the Hindi reply. Repeat in English with “What did I spend today?” after selecting each English locale.
2. With at least ₹250 of personal online funds, say “Online se 200 petrol ke liye kaat do”, then “Nahi, 250 kar do”. Expect one pending ₹250 Petrol expense. Say “Haan” only if you intend to save. Check History for one expense. “Pichla transaction undo karo” needs a second confirmation to reverse it.
3. Try “मेरे पास पाँच हजार रुपये नकद हैं।” Check for an adjustment to ₹5,000 and cancel. “Dedh sau” means ₹150 and “dhai hazaar” means ₹2,500. Give one amount per operation. For ambiguous dates such as *kal*, specify yesterday or a date when prompted.
4. Say “1200 rupaye chaar logon mein baant do” and check ₹300 each. “Rahul ke liye 300 ka QR bana do” opens a payment request. Check the receiving UPI details and amount without making a payment.
5. Switch the interface to हिन्दी, choose a different spoken language and restart to check persistence. On supported phones try the same sequence in Automatic, then in airplane mode with offline packs. Compare the displayed transcript with what you said before evaluating the parser.

### Choosing the right debt operation

| Action | Personal cash or online | Debt record |
| --- | --- | --- |
| Already owed to me / I already owe | Unchanged | Adds a pre-existing IOU in the selected direction |
| Lend | Decreases | Amount owed to you increases |
| Collect | Increases | Amount owed to you decreases |
| Borrow | Increases | Amount you owe increases |
| Repay | Decreases | Amount you owe decreases |

Use a loan or repayment operation once for each movement. Recording a separate income or expense for the same payment would count it twice. Money held for someone is tracked as ownership. IOUs are excluded from holdings.

## Architecture

| Location | Responsibility |
| --- | --- |
| `src/app/` | Root stack, tabs, assistant, entry forms, Calendar, analytics, shared bills and UPI QR |
| `src/components/` | Ledger provider, shared forms, balance rows, controls and theme |
| `src/types/ledger.ts` | Command union, account and owner types, postings and read models |
| `src/database/migrations.ts` | Versioned SQLite schema, foreign keys, WAL and balances view |
| `src/ledger/` | Ownership rules, posting plans, validation, categorization and spending totals |
| `src/repositories/` | Parameterized owner, entry, posting, preference, history, participant and backup queries |
| `src/services/ledger.ts` | Serialized database access, transaction boundaries and validated snapshots |
| `src/utils/` | INR parsing and display, history descriptions, equal splits and QR encoding |
| `src/voice/` | Android recognition, bilingual normalization, integer money extraction, shared intent and correction handling, conversation state and spoken summaries |
| `src/i18n/` | Hindi translations and preferences persisted via the separate Expo SQLite key-value store |
| `tests/` | Node tests using real SQLite through a small adapter |

### Financial invariants

Amounts enter the service as safe integer paise. Input is parsed from decimal text without floating-point rupee arithmetic. The SQLite schema enforces integer amounts and deltas. Each action records one entry and one or two signed postings. The balances view derives holdings and debts from those postings. A balance adjustment stores the target on the entry and posts only the difference.

The root SQLite provider migrates the database before rendering. A single ledger service queues reads and writes on that connection to prevent unrelated statements joining an active transaction. Owner creation, all postings, balance validation and the resulting snapshot share one transaction. An overdraft, overpayment, unsafe aggregate or failed SQL statement rolls back the operation. The UI receives changes only after commit.

The assistant maps a parsed intent to the same typed `Command` used by manual forms. Each preview includes a ledger revision. The service checks that revision inside the SQLite transaction before applying a confirmation. Competing or repeated confirmations fail after the first save. Schema version 2 added dashboard preferences and a reversal journal. Version 3 derives existing occurrence dates from local creation timestamps and preserves old notes as descriptions. It adds categories, saved mappings, split participants, receipts and edit records. The balances view skips every posting of reversed entries. Ordinary transaction undo affects only the latest active entry. Expense deletion uses the same reversal view with a separate restore journal and a unique active deletion for each entry. The service checks the revision inside the write transaction for both deletion and restoration. The parser works from a snapshot and emits typed intents. The conversation layer handles follow-ups, corrections and confirmation before sending commands to the service. A future recognizer can supply the same intent interface.

### Storage and privacy

The app uses `voiceledger.db` in Expo SQLite's app storage. There is no account, cloud database, AI service or analytics integration in the app. The database uses standard SQLite without additional encryption. Android backup is disabled in the app config for standalone builds. Clearing app data or uninstalling can erase the ledger. Keep real databases, journals and personal screenshots out of Git. Tests use synthetic values and temporary databases.

## Verification

```sh
npm test
npm run evaluate
npm run evaluate:languages
npx @expo/agent-cli typecheck
npx @expo/agent-cli lint
npx @expo/agent-cli doctor
npx @expo/agent-cli install --check
npx @expo/agent-cli export --platform android --max-workers 1 --output-dir .expo/multibundle
npx @expo/agent-cli smoke --android
npm audit
```

The tests exercise the production rules, SQL, service and migrations using Node's built-in SQLite implementation. They cover precision, ownership, transfers, adjustments, loans, overpayment, concurrent withdrawals, forced rollback, schema failure, reopening a file, splitting, UPI request encoding, multi-turn commands, stale confirmations, undo and dashboard changes. Recognition tests use simulated native events for permission denial, offline behavior, cancellation, errors and repeated results. Check a real microphone and audible playback on a phone with Android speech services installed. Android smoke testing requires working ADB and a device or emulator. A bundle export alone does not verify native startup.

For device review, start with a fresh test ledger. Set a cash balance, transfer part online, assign part of that online balance to a new owner and confirm the total stays constant. Try an overdraft, verify history stays unchanged, then close and reopen the app. Check amount masking, keyboard access, large text and TalkBack. Scan a test QR to verify its details without sending money.

### Command evaluation

Run `npm run evaluate` for both JSON datasets, or `npm run evaluate -- golden` for development only. Fixtures use synthetic data, 26 December 2026 as today, Rahul as the last person, ₹1,000 remaining online, a ₹300 outstanding share and an optional ₹200 Petrol preview. Each row lists text, intent, integer paise, method, description, date (range start for queries), person, count, search term, clarification field, category, context and highest-spend flag. Null and absent fields are unscored. Complete accuracy requires every labeled field, plus the expected ownership for mutations. Clarification cases require a question and the specified field where labeled. The held-out suite is separate from the development examples. Both evaluate transcript interpretation, independent of microphone accuracy.

Run `npm run evaluate:languages` for the multilingual suites. The development set contains 108 distinct commands per language and the held-out file contains 24 more per language. Each row aligns English, Hindi and Hinglish with one expected structure. The synthetic context uses 26 December 2026, ₹5,400 cash, ₹8,991 online remaining and Rahul as the prior person. The evaluator checks labeled fields, ownership, unexpected people and unexpected search terms. Clarification/rejection requires an ask result with a message and the expected field when specified. Both datasets test parser behavior on text. They cannot measure audio transcription, accent handling, switching or playback quality. See `dist/Verification.md` alongside the local APK for results.

## Roadmap

- Broader regional vocabulary, date disambiguation and device testing across recognition providers.
- Custom shares and more extensive participant management.
- Encrypted backups, stronger storage protections and private release signing before wider distribution.
