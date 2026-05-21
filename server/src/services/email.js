import nodemailer from 'nodemailer';
import dns from 'node:dns/promises';
import { env } from '../config/env.js';

let transporter;

const cleanEnvValue = value => String(value || '').trim().replace(/^["']|["']$/g, '');
const cleanAppPassword = value => cleanEnvValue(value).replace(/\s+/g, '');

async function getTransporter() {
  if (!env.SMTP_HOST) return null;
  if (!transporter) {
    const smtpHost = cleanEnvValue(env.SMTP_HOST);
    const { address } = await dns.lookup(smtpHost, { family: 4 });

    transporter = nodemailer.createTransport({
      host: address,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      tls: {
        servername: smtpHost
      },
      auth: env.SMTP_USER && env.SMTP_PASS ? {
        user: cleanEnvValue(env.SMTP_USER),
        pass: cleanAppPassword(env.SMTP_PASS)
      } : undefined
    });
  }
  return transporter;
}

export async function sendPasswordResetEmail(to, code) {
  const mailer = await getTransporter();
  const subject = 'Your password reset code';
  const text = [
    `Your Realtime Chat password reset code is ${code}.`,
    'This code expires in 10 minutes.',
    'If you did not request this, you can ignore this email.'
  ].join('\n');

  if (!mailer) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('SMTP is not configured for password reset emails');
    }
    console.log(`[password-reset] SMTP is not configured. Code for ${to}: ${code}`);
    return;
  }

  await mailer.sendMail({
    from: cleanEnvValue(env.SMTP_FROM),
    to,
    subject,
    text
  });
}
