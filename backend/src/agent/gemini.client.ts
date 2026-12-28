import {
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';

import { logEvent } from '../common/logging.js';
import { envInt } from '../common/rate-limit.service.js';

const GEMINI_API =
  'https://generativelanguage.googleapis.com/v1beta/models';
const REQUEST_TIMEOUT_MS = 20_000;

export type GeminiPart = {
  text?: string;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
  [key: string]: unknown;
};

export type GeminiContent = {
  role: 'user' | 'model';
  parts: GeminiPart[];
};

export type GeminiRequest = {
  systemInstruction?: { parts: { text: string }[] };
  contents: GeminiContent[];
  tools?: unknown[];
  toolConfig?: unknown;
  generationConfig: Record<string, unknown>;
};

export type GeminiResponse = {
  candidates?: {
    content?: { role?: string; parts?: GeminiPart[] };
    finishReason?: string;
  }[];
};

export function readGeminiApiKey(env: NodeJS.ProcessEnv = process.env): string | null {
  const key = env.GEMINI_API_KEY?.trim() ?? '';

  return key.length > 0 ? key : null;
}

/**
 * Minimal Gemini REST client using the current fetch implementation.
 * The key goes in the x-goog-api-key header, never in the URL or logs.
 */
@Injectable()
export class GeminiClient {
  private activeRequests = 0;

  isConfigured(): boolean {
    return readGeminiApiKey() !== null;
  }

  async generate(model: string, body: GeminiRequest): Promise<GeminiResponse> {
    const apiKey = readGeminiApiKey();

    if (!apiKey) {
      throw new ServiceUnavailableException(
        'O assistente de compras ainda não está configurado. Tente novamente mais tarde.',
      );
    }

    const concurrency = envInt(process.env, 'AGENT_MAX_CONCURRENT', 4);

    if (this.activeRequests >= concurrency) {
      throw new ServiceUnavailableException(
        'O assistente está ocupado no momento. Tente novamente em instantes.',
      );
    }

    this.activeRequests += 1;

    try {
      const response = await fetch(
        `${GEMINI_API}/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          cache: 'no-store',
        },
      );

      if (!response.ok) {
        logEvent('warn', 'agent_upstream_error', {
          model,
          status: response.status,
        });
        throw this.upstreamError();
      }

      const data: unknown = await response.json().catch(() => null);

      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw this.upstreamError();
      }

      return data as GeminiResponse;
    } catch (error) {
      if (error instanceof HttpException) throw error;

      logEvent('warn', 'agent_upstream_failed', {
        model,
        error: error instanceof Error ? error.name : 'error',
      });
      throw this.upstreamError();
    } finally {
      this.activeRequests -= 1;
    }
  }

  private upstreamError(): HttpException {
    return new HttpException(
      'O assistente está indisponível no momento. Tente novamente.',
      HttpStatus.BAD_GATEWAY,
    );
  }
}
