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

async function sendWithResend(to, subject, text) {
  if (!env.RESEND_API_KEY) return false;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cleanEnvValue(env.RESEND_API_KEY)}`,
      'Content-Type': 'application/json',
      'User-Agent': 'realtime-chat-app'
    },
    body: JSON.stringify({
      from: cleanEnvValue(env.RESEND_FROM),
      to: [to],
      subject,
      text
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Resend email failed: ${response.status} ${errorText}`);
  }

  return true;
}

export async function sendPasswordResetEmail(to, code) {
  const subject = 'Your password reset code';
  const text = [
    `Your Realtime Chat password reset code is ${code}.`,
    'This code expires in 10 minutes.',
    'If you did not request this, you can ignore this email.'
  ].join('\n');

  if (await sendWithResend(to, subject, text)) return;

  const mailer = await getTransporter();
  if (!mailer) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Email sender is not configured. Set RESEND_API_KEY or SMTP settings.');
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
