import { useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { fitsPhoneDigitLimit, registrationLimits, type Account } from '../../shared/account.ts';
import { isCyrillicName } from '../../shared/names.ts';
import { roleLabels, type Role } from '../../shared/roles.ts';
import { requestLoginCode, verifyLoginCode } from '../api.ts';
import { Primary } from './Controls.tsx';

function Field({ label, required, ...input }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label className="field"><span>{label}{required && <span className="required"> *</span>}</span>
    <input required={required} {...input} /></label>;
}

function nameInput(value: string, change: (name: string) => void) {
  const name = value.normalize('NFC');
  if (!name || isCyrillicName(name.endsWith('-') ? name.slice(0, -1) : name)) change(name);
}

export function SignIn({ forVisit, onSignIn }: { forVisit: boolean; onSignIn: (account: Account) => Promise<void> }) {
  const [step, setStep] = useState<'email' | 'code' | 'registration'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [local, setLocal] = useState(false);
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [middle, setMiddle] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<Role | ''>(forVisit ? 'client' : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await work(); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Попробуйте ещё раз.'); }
    finally { setBusy(false); }
  }

  function send() {
    return run(async () => {
      const { delivery } = await requestLoginCode(email);
      setLocal(delivery === 'terminal');
      setCode('');
      if (step === 'email') setStep('code');
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (step === 'email') { void send(); return; }
    void run(async () => {
      const registration = step === 'registration' && role
        ? { firstName: first, lastName: last, middleName: middle, phone, role } : undefined;
      const account = await verifyLoginCode(email, code, registration);
      if (account) await onSignIn(account);
      else setStep('registration');
    });
  }

  const ready = step === 'email' ? Boolean(email.trim()) : /^\d{6}$/.test(code)
    && (step !== 'registration' || (isCyrillicName(first) && isCyrillicName(last)
      && (!middle || isCyrillicName(middle)) && Boolean(phone.trim() && role)));

  return <form className="signin" onSubmit={submit}>
    <h1>{step === 'email' ? 'Ваша электронная почта' : step === 'code' ? 'Введите код' : 'Ваши данные'}</h1>
    <p className="subtitle">{step === 'email' ? 'Получите код для входа или регистрации.'
      : local ? 'Код показан в терминале сервера.' : `Код отправлен на ${email.trim()}.`}</p>
    <div className="panel signin-fields">
      {step === 'email' ? <Field label="Электронная почта" required type="email" autoComplete="email" value={email}
        onChange={(event) => setEmail(event.target.value)} placeholder="name@example.ru" />
        : <Field label="Шестизначный код" required inputMode="numeric" autoComplete="one-time-code" maxLength={6}
          value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} />}
      {step === 'registration' && <>
        <p className="muted">Имя и фамилия — кириллицей, до {registrationLimits.name} символов.</p>
        <Field label="Фамилия" required autoComplete="family-name" maxLength={registrationLimits.name}
          value={last} onChange={(event) => nameInput(event.target.value, setLast)} />
        <Field label="Имя" required autoComplete="given-name" maxLength={registrationLimits.name}
          value={first} onChange={(event) => nameInput(event.target.value, setFirst)} />
        <Field label="Отчество (если есть)" autoComplete="additional-name" maxLength={registrationLimits.middleName}
          value={middle} onChange={(event) => nameInput(event.target.value, setMiddle)} />
        <Field label="Телефон" required type="tel" autoComplete="tel" placeholder="+7 900 000-00-00" value={phone}
          onChange={(event) => { if (fitsPhoneDigitLimit(event.target.value)) setPhone(event.target.value); }} />
        {!forVisit && <label className="field"><span>Роль<span className="required"> *</span></span>
          <select required value={role} onChange={(event) => setRole(event.target.value as Role | '')}>
            <option value="">Выберите роль</option>
            {Object.entries(roleLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></label>}
      </>}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {step !== 'email' && <div className="actions">
      <button type="button" className="link-button" disabled={busy} onClick={send}>Отправить код снова</button>
      <button type="button" className="link-button" disabled={busy}
        onClick={() => { setStep('email'); setError(''); }}>Изменить почту</button>
    </div>}
    <div className="page-action"><Primary type="submit" disabled={busy || !ready}>
      {step === 'email' ? 'Получить код' : step === 'code' ? 'Подтвердить код' : forVisit ? 'Создать аккаунт и записаться' : 'Создать аккаунт'}
    </Primary></div>
  </form>;
}
