import { envInt } from '../common/rate-limit.service.js';
import { redisUrl } from './redis.js';

// Numeric settings read per request. Validating them at boot fails fast
// instead of turning every request into a 500. Missing values use defaults.
const OPTIONAL_INT_VARS = [
  'REQUEST_TIMEOUT_MS',
  'HEADERS_TIMEOUT_MS',
  'KEEP_ALIVE_TIMEOUT_MS',
  'RL_GLOBAL_LIMIT',
  'RL_GLOBAL_WINDOW_SECONDS',
  'RL_IP_LIMIT',
  'RL_IP_WINDOW_SECONDS',
  'RL_IP_BURST_LIMIT',
  'RL_IP_BURST_WINDOW_SECONDS',
  'RL_PUBLIC_READ_LIMIT',
  'RL_PUBLIC_READ_WINDOW_SECONDS',
  'RL_AUTH_IP_LIMIT',
  'RL_AUTH_IP_WINDOW_SECONDS',
  'RL_REGISTER_IP_LIMIT',
  'RL_REGISTER_IP_WINDOW_SECONDS',
  'REGISTER_DAILY_CAP',
  'RL_ACCOUNT_SENSITIVE_LIMIT',
  'RL_ACCOUNT_SENSITIVE_WINDOW_SECONDS',
  'RL_REFRESH_IP_LIMIT',
  'RL_REFRESH_ACCOUNT_LIMIT',
  'RL_LOGOUT_IP_LIMIT',
  'RL_LOGOUT_ACCOUNT_LIMIT',
  'RL_CART_USER_LIMIT',
  'RL_CART_USER_WINDOW_SECONDS',
  'RL_FAVORITES_USER_LIMIT',
  'RL_FAVORITES_USER_WINDOW_SECONDS',
  'RL_ADMIN_USER_LIMIT',
  'RL_ADMIN_USER_WINDOW_SECONDS',
  'RL_REVIEW_USER_LIMIT',
  'RL_REVIEW_USER_WINDOW_SECONDS',
  'RL_PROFILE_PHOTO_USER_LIMIT',
  'RL_PROFILE_PHOTO_USER_WINDOW_SECONDS',
  'RL_UPLOAD_USER_LIMIT',
  'RL_UPLOAD_USER_WINDOW_SECONDS',
  'RL_UPLOAD_IP_LIMIT',
  'RL_UPLOAD_IP_WINDOW_SECONDS',
  'RL_CHALLENGE_IP_LIMIT',
  'RL_CHALLENGE_IP_WINDOW_SECONDS',
  'RL_CHALLENGE_IP_MINUTE_LIMIT',
  'RL_ORDERS_USER_LIMIT',
  'RL_ORDERS_USER_WINDOW_SECONDS',
  'RL_CHECKOUT_USER_LIMIT',
  'RL_CHECKOUT_USER_WINDOW_SECONDS',
  'RL_PAY_USER_LIMIT',
  'RL_PAY_USER_WINDOW_SECONDS',
  'RL_ORDER_CANCEL_USER_LIMIT',
  'RL_ORDER_CANCEL_USER_WINDOW_SECONDS',
  'RL_ORDER_MESSAGE_USER_LIMIT',
  'RL_ORDER_MESSAGE_USER_WINDOW_SECONDS',
  'RL_ORDER_ADMIN_LIMIT',
  'RL_ORDER_ADMIN_WINDOW_SECONDS',
  'RL_WEBHOOK_IP_LIMIT',
  'RL_NEWSLETTER_IP_LIMIT',
  'RL_NEWSLETTER_IP_HOUR_LIMIT',
  'RL_NEWSLETTER_UNSUBSCRIBE_IP_LIMIT',
  'RL_STOCK_ALERT_IP_LIMIT',
  'RL_STOCK_ALERT_IP_HOUR_LIMIT',
  'RL_COUPON_SEND_ADMIN_LIMIT',
  'RL_COUPON_SEND_ADMIN_WINDOW_SECONDS',
  'ORDER_RESERVATION_MINUTES',
  'RETURN_WINDOW_DAYS',
  'RETURN_POSTAGE_DAYS',
  'RETURN_WORKER_CONCURRENCY',
  'RL_RETURN_USER_LIMIT',
  'RL_RETURN_USER_WINDOW_SECONDS',
  'RL_AGENT_USER_LIMIT',
  'RL_AGENT_USER_WINDOW_SECONDS',
  'RL_AGENT_SESSION_LIMIT',
  'RL_AGENT_SESSION_WINDOW_SECONDS',
  'RL_AGENT_DAILY_LIMIT',
  'AGENT_MAX_CONCURRENT',
] as const;

function invalid(name: string, reason: string): never {
  throw new Error(`Configuração inválida: ${name} ${reason}`);
}

/**
 * Validates runtime configuration before the Nest app starts.
 * Errors only name the variable; values and secrets are never printed.
 */
export function validateRuntimeConfig(
  env: NodeJS.ProcessEnv = process.env,
): void {
  for (const name of [
    'POSTGRES_HOST',
    'POSTGRES_USER',
    'POSTGRES_PASSWORD',
    'POSTGRES_DB',
  ]) {
    if (!env[name]?.trim()) invalid(name, 'não está definida.');
  }

  const secret = env.JWT_ACCESS_SECRET ?? '';

  if (Buffer.byteLength(secret, 'utf8') < 32) {
    invalid('JWT_ACCESS_SECRET', 'deve ter pelo menos 32 bytes.');
  }

  const frontendUrl = env.FRONTEND_URL?.trim();

  if (!frontendUrl) invalid('FRONTEND_URL', 'não está definida.');

  let parsedFrontend: URL;

  try {
    parsedFrontend = new URL(frontendUrl);
  } catch {
    invalid('FRONTEND_URL', 'deve ser uma URL absoluta.');
  }

  if (
    parsedFrontend.protocol !== 'http:' &&
    parsedFrontend.protocol !== 'https:'
  ) {
    invalid('FRONTEND_URL', 'deve usar http:// ou https://.');
  }

  if (env.NODE_ENV === 'production' && parsedFrontend.protocol !== 'https:') {
    invalid('FRONTEND_URL', 'deve usar https:// em produção.');
  }

  const whitelist = (env.CORS_WHITELIST ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (env.NODE_ENV === 'production' && whitelist.length === 0) {
    invalid('CORS_WHITELIST', 'deve listar ao menos uma origem em produção.');
  }

  for (const origin of whitelist) {
    let parsed: URL;

    try {
      parsed = new URL(origin);
    } catch {
      invalid('CORS_WHITELIST', 'contém uma origem inválida.');
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      invalid('CORS_WHITELIST', 'contém uma origem inválida.');
    }

    if (env.NODE_ENV === 'production' && parsed.protocol !== 'https:') {
      invalid('CORS_WHITELIST', 'deve usar https:// em produção.');
    }
  }

  const hopsRaw = env.TRUST_PROXY_HOPS?.trim();

  if (hopsRaw === undefined || hopsRaw === '') {
    invalid('TRUST_PROXY_HOPS', 'não está definida. Use 0 sem proxy.');
  }

  const hops = Number(hopsRaw);

  if (!Number.isInteger(hops) || hops < 0 || hops > 5) {
    invalid('TRUST_PROXY_HOPS', 'deve ser um inteiro entre 0 e 5.');
  }

  if (env.NODE_ENV === 'production' && env.FIRST_USER_IS_ADMIN === 'true') {
    invalid(
      'FIRST_USER_IS_ADMIN',
      'não pode ser true em produção.',
    );
  }

  const paymentProvider = env.PAYMENT_PROVIDER?.trim() || 'simulated';

  if (env.NODE_ENV === 'production' && !env.PAYMENT_PROVIDER?.trim()) {
    invalid(
      'PAYMENT_PROVIDER',
      'não está definida. Use mercadopago em produção.',
    );
  }

  if (paymentProvider !== 'simulated' && paymentProvider !== 'mercadopago') {
    invalid('PAYMENT_PROVIDER', 'deve ser simulated ou mercadopago.');
  }

  if (env.NODE_ENV === 'production' && paymentProvider !== 'mercadopago') {
    invalid('PAYMENT_PROVIDER', 'deve ser mercadopago em produção.');
  }

  if (paymentProvider === 'mercadopago') {
    if (!env.MP_ACCESS_TOKEN?.trim()) {
      invalid('MP_ACCESS_TOKEN', 'não está definida.');
    }

    const webhookSecret = env.MP_WEBHOOK_SECRET?.trim() ?? '';

    if (Buffer.byteLength(webhookSecret, 'utf8') < 32) {
      invalid('MP_WEBHOOK_SECRET', 'deve ter pelo menos 32 bytes.');
    }
  }

  for (const name of OPTIONAL_INT_VARS) envInt(env, name, 1);

  redisUrl(env);
}
