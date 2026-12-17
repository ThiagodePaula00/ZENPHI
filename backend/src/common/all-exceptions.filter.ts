import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();

      if (typeof body === 'string') {
        response.status(status).json({
          statusCode: status,
          message: body,
          error: HttpStatus[status] ?? 'Error',
        });

        return;
      }

      const { message, error, retryAfter } = body as {
        message?: string | string[];
        error?: string;
        retryAfter?: number;
      };

      if (status === HttpStatus.TOO_MANY_REQUESTS && typeof retryAfter === 'number') {
        response.setHeader('Retry-After', String(retryAfter));
      }

      response.status(status).json({
        statusCode: status,
        message: message ?? 'Erro na requisição',
        error: error ?? (HttpStatus[status] ?? 'Error'),
      });

      return;
    }

    this.logger.error(
      exception instanceof Error ? exception.stack : String(exception),
    );

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Erro interno do servidor',
      error: 'Internal Server Error',
    });
  }
}
