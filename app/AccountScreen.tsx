import { useEffect, useState } from 'react';
import {
  Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type TextInputProps,
} from 'react-native';
import { fitsPhoneDigitLimit, registrationLimits, type Account } from '../shared/account.ts';
import { isCyrillicName } from '../shared/names.ts';
import { roleLabels, type Role } from '../shared/roles.ts';
import { addAccountRole, loadAccount, logout, requestLoginCode, verifyLoginCode } from './api.ts';

const roles = Object.keys(roleLabels) as Role[];

type FieldProps = TextInputProps & { label: string; required?: boolean };

function FieldLabel({ label, required }: { label: string; required?: boolean }) {
  return (
    <Text style={styles.label}>
      {label}{required && <Text style={styles.required}> *</Text>}
    </Text>
  );
}

function Field({ label, required, ...props }: FieldProps) {
  return (
    <View style={styles.field}>
      <FieldLabel label={label} required={required} />
      <TextInput {...props} accessibilityLabel={required ? `${label}, обязательное поле` : label}
        placeholderTextColor="#586e65" style={styles.input} />
    </View>
  );
}

function NameField({ onChangeText, ...props }: FieldProps & { onChangeText: (name: string) => void }) {
  return <Field {...props} onChangeText={(text) => {
    const name = text.normalize('NFC');
    // Дефис в конце допустим, пока человек набирает вторую часть имени.
    const typedName = name.endsWith('-') ? name.slice(0, -1) : name;
    if (!name || isCyrillicName(typedName)) onChangeText(name);
  }} />;
}

function Button({ label, onPress, disabled, secondary }: {
  label: string;
  onPress: () => void;
  disabled: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled}
      style={[styles.button, secondary && styles.secondaryButton, disabled && styles.disabled]}>
      <Text style={[styles.buttonLabel, secondary && styles.secondaryLabel]}>{label}</Text>
    </Pressable>
  );
}

export default function AccountScreen() {
  const [account, setAccount] = useState<Account | null>(null);
  const [checking, setChecking] = useState(true);
  const [step, setStep] = useState<'email' | 'code' | 'registration'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [delivery, setDelivery] = useState<'email' | 'terminal'>('email');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<Role | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (Platform.OS === 'web') document.documentElement.lang = 'ru';
    loadAccount().then(setAccount).catch((problem: Error) => setError(problem.message))
      .finally(() => setChecking(false));
  }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Попробуй ещё раз.');
    } finally {
      setBusy(false);
    }
  }

  function sendCode() {
    return run(async () => {
      const result = await requestLoginCode(email);
      setDelivery(result.delivery);
      setCode('');
      if (step === 'email') setStep('code');
    });
  }

  function submitCode() {
    return run(async () => {
      if (step === 'registration' && !role) throw new Error('Выбери роль.');
      const registration = step === 'registration' && role
        ? { firstName, lastName, middleName, phone, role }
        : undefined;
      const signedIn = await verifyLoginCode(email, code, registration);
      if (signedIn) {
        setAccount(signedIn);
        setCode('');
      } else {
        setStep('registration');
      }
    });
  }

  function signOut() {
    return run(async () => {
      await logout();
      setAccount(null);
      setStep('email');
      setEmail('');
      setFirstName('');
      setLastName('');
      setMiddleName('');
      setPhone('');
      setRole(null);
    });
  }

  let content;
  if (checking) {
    content = <Text style={styles.hint}>Проверяем вход…</Text>;
  } else if (account) {
    const unusedRoles = roles.filter((item) => !account.roles.includes(item));
    content = <>
      <Text accessibilityRole="header" style={styles.title}>Твой аккаунт</Text>
      <View style={styles.summary}>
        <Text style={styles.name}>{[account.firstName, account.middleName, account.lastName].filter(Boolean).join(' ')}</Text>
        <Text style={styles.hint}>{account.email}</Text>
        <Text style={styles.hint}>{account.phone}</Text>
      </View>
      <Text style={styles.label}>Роли аккаунта</Text>
      <Text style={styles.hint}>{account.roles.map((item) => roleLabels[item]).join(', ') || 'Выбери роль ниже.'}</Text>
      {unusedRoles.length > 0 && <View style={styles.field}>
        <Text style={styles.label}>Добавить роль</Text>
        <View style={styles.roles}>{unusedRoles.map((item) =>
          <Button key={item} label={roleLabels[item]} disabled={busy} secondary
            onPress={() => run(async () => setAccount(await addAccountRole(item)))} />,
        )}</View>
      </View>}
      <Button label="Выйти" onPress={signOut} disabled={busy} secondary />
    </>;
  } else if (step === 'email') {
    content = <>
      <Text accessibilityRole="header" style={styles.title}>Вход и регистрация</Text>
      <Text style={styles.hint}>Войди по одноразовому коду из письма.</Text>
      <Field label="Электронная почта" required value={email} onChangeText={setEmail}
        placeholder="name@example.ru" autoComplete="email" keyboardType="email-address" autoCapitalize="none" />
      <Button label="Получить код" onPress={sendCode} disabled={busy || !email.trim()} />
    </>;
  } else {
    const registrationReady = isCyrillicName(firstName) && isCyrillicName(lastName)
      && (!middleName || isCyrillicName(middleName)) && Boolean(phone.trim() && role);
    content = <>
      <Text accessibilityRole="header" style={styles.title}>
        {step === 'registration' ? 'Новый аккаунт' : 'Код подтверждения'}
      </Text>
      <Text style={styles.hint}>
        {delivery === 'terminal' ? 'Код показан в терминале сервера.' : `Письмо отправлено на ${email.trim()}.`}
      </Text>
      <Field label="Шестизначный код" required value={code} onChangeText={setCode}
        autoComplete="one-time-code" keyboardType="number-pad" maxLength={6} />
      {step === 'registration' && <>
        <Text style={styles.hint}>
          В ФИО используй кириллицу и дефис между буквами. Имя и фамилия — до {registrationLimits.name} символов.
        </Text>
        <NameField label="Фамилия" required autoComplete="family-name" value={lastName}
          onChangeText={setLastName} maxLength={registrationLimits.name} />
        <NameField label="Имя" required autoComplete="given-name" value={firstName}
          onChangeText={setFirstName} maxLength={registrationLimits.name} />
        <NameField label="Отчество (если есть)" value={middleName} onChangeText={setMiddleName}
          maxLength={registrationLimits.middleName} />
        <Field label="Телефон" required value={phone} placeholder="+7 900 000-00-00"
          onChangeText={(text) => { if (fitsPhoneDigitLimit(text)) setPhone(text); }}
          autoComplete="tel" keyboardType="phone-pad" />
        <FieldLabel label="Выбери роль" required />
        <View style={styles.roles}>{roles.map((item) =>
          <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: role === item }}
            onPress={() => setRole(item)} disabled={busy} style={[styles.role, role === item && styles.chosenRole]}>
            <Text style={styles.secondaryLabel}>{roleLabels[item]}</Text>
          </Pressable>,
        )}</View>
      </>}
      <Button label={step === 'registration' ? 'Создать аккаунт' : 'Подтвердить код'}
        onPress={submitCode} disabled={busy || code.length !== 6 || (step === 'registration' && !registrationReady)} />
      <View style={styles.roles}>
        <Button label="Отправить код снова" onPress={sendCode} disabled={busy} secondary />
        <Button label="Изменить почту" onPress={() => { setStep('email'); setError(''); }} disabled={busy} secondary />
      </View>
    </>;
  }

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <View style={styles.card}>
        {content}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#edf3ee' },
  container: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 20, paddingVertical: 44 },
  card: { width: '100%', maxWidth: 480, padding: 24, gap: 14, borderRadius: 20, backgroundColor: '#ffffff' },
  title: { fontSize: 29, fontWeight: '700', color: '#132821' },
  hint: { lineHeight: 22, fontSize: 15, color: '#425950' },
  field: { gap: 7 },
  label: { fontSize: 14, fontWeight: '600', color: '#132821' },
  required: { color: '#a32113' },
  input: { minHeight: 46, borderColor: '#9cada4', borderWidth: 1, borderRadius: 8, paddingHorizontal: 12,
    fontSize: 16, color: '#132821', backgroundColor: '#fbfdfb' },
  button: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12,
    borderRadius: 8, backgroundColor: '#09664e' },
  buttonLabel: { fontSize: 15, fontWeight: '600', color: '#ffffff' },
  secondaryButton: { backgroundColor: '#e6f0e9' },
  secondaryLabel: { fontSize: 14, fontWeight: '600', color: '#154e3e' },
  disabled: { opacity: 0.5 },
  roles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  role: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 8,
    borderWidth: 1, borderColor: '#9cada4' },
  chosenRole: { backgroundColor: '#d7eee1', borderColor: '#09664e' },
  summary: { gap: 4 },
  name: { fontSize: 17, fontWeight: '600', color: '#132821' },
  error: { fontSize: 14, color: '#a32113', lineHeight: 20 },
});
