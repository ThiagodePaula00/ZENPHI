import { isEmail } from 'class-validator';

export type EmailConfig = {
  production: boolean;
  apiKey: string | null;
  from: string;
  replyTo: string | null;
  /** Only set outside production. Production never redirects messages. */
  testRecipient: string | null;
};

const DEFAULT_DEV_FROM = 'ZENφ <onboarding@resend.dev>';

function validateEmail(value: string, name: string): string {
  const email = value.trim();

  if (
    email.length > 254 ||
    /[\r\n]/.test(email) ||
    !isEmail(email)
  ) {
    throw new Error(`${name} inválido. Informe um endereço de e-mail válido.`);
  }

  return email;
}

/**
 * Reads FRONTEND_URL used to build links in e-mails and pages. The value is
 * fixed on the server; request headers are never used for links.
 */
export function frontendUrl(env: NodeJS.ProcessEnv = process.env): string {
  const value = env.FRONTEND_URL?.trim();

  if (!value) {
    throw new Error(
      'Variável de ambiente FRONTEND_URL não definida. Copie backend/.env.example para backend/.env e preencha.',
    );
  }

  let parsed: URL;

  try {
    parsed = new URL(value);
  } catch {
    throw new Error('FRONTEND_URL inválida. Use o formato https://seudominio.com.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('FRONTEND_URL inválida. Use http:// ou https://.');
  }

  if (env.NODE_ENV === 'production' && parsed.protocol !== 'https:') {
    throw new Error('FRONTEND_URL deve usar https:// em produção.');
  }

  return value.replace(/\/+$/, '');
}

/**
 * Reads and validates the e-mail settings. Called at boot by the e-mail module.
 * Production fails when the key is missing or the sender still uses resend.dev.
 */
export function emailConfig(env: NodeJS.ProcessEnv = process.env): EmailConfig {
  const production = env.NODE_ENV === 'production';

  frontendUrl(env);

  const apiKey = env.RESEND_API_KEY?.trim() || null;
  const from = env.EMAIL_FROM?.trim() || (production ? '' : DEFAULT_DEV_FROM);

  if (!from) {
    throw new Error(
      'Variável de ambiente EMAIL_FROM não definida. Em produção use um remetente de domínio verificado.',
    );
  }

  if (/[\r\n]/.test(from)) {
    throw new Error('EMAIL_FROM inválido.');
  }

  const address = /<([^<>]+)>\s*$/.exec(from)?.[1]?.trim() ?? from;

  if (address.length > 254 || !isEmail(address)) {
    throw new Error('EMAIL_FROM inválido. Use o formato "ZENφ <voce@seudominio.com>".');
  }

  if (production) {
    if (!apiKey) {
      throw new Error('Variável de ambiente RESEND_API_KEY não definida. Ela é obrigatória em produção.');
    }

    if (address.toLowerCase().endsWith('@resend.dev')) {
      throw new Error(
        'EMAIL_FROM não pode usar resend.dev em produção. Verifique um domínio no Resend e use um remetente desse domínio.',
      );
    }
  }

  const replyToRaw = env.EMAIL_REPLY_TO?.trim() || null;
  const replyTo = replyToRaw ? validateEmail(replyToRaw, 'EMAIL_REPLY_TO') : null;

  const testRaw = env.EMAIL_TEST_RECIPIENT?.trim() || null;
  const testRecipient =
    !production && testRaw ? validateEmail(testRaw, 'EMAIL_TEST_RECIPIENT') : null;

  return {
    production,
    apiKey,
    from,
    replyTo,
    testRecipient,
  };
}
