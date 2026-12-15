import nodemailer from 'nodemailer';

const host = process.env.SMTP_HOST;
const from = process.env.MAIL_FROM;
const user = process.env.SMTP_USER;
const pass = process.env.SMTP_PASSWORD;

if (!host && process.env.NODE_ENV === 'production') {
  throw new Error('Для отправки кодов укажи SMTP_HOST в .env.');
}
if (host && (!from || Boolean(user) !== Boolean(pass))) {
  throw new Error('Проверь MAIL_FROM, SMTP_USER и SMTP_PASSWORD в .env.');
}

const port = Number(process.env.SMTP_PORT ?? 587);
const localSmtp = host === '127.0.0.1' || host === 'localhost';
const mailer = host ? nodemailer.createTransport({
  host,
  port,
  secure: port === 465,
  requireTLS: port !== 465 && (!localSmtp || process.env.NODE_ENV === 'production'),
  auth: user && pass ? { user, pass } : undefined,
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 15_000,
}) : null;

export const codeDelivery = mailer ? 'email' : 'terminal';

export async function deliverCode(email: string, code: string) {
  if (!mailer) {
    console.log(`Код для ${email}: ${code}`);
    return;
  }
  await mailer.sendMail({
    from,
    to: { address: email, name: '' },
    subject: 'Код для входа',
    text: `Твой код для входа: ${code}. Он действует 5 минут.`,
  });
}
