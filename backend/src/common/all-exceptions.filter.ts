import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { sendHttpException } from './http-errors.js';
import { logEvent } from './logging.js';
import { requestIdOf } from './request-context.js';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    if (exception instanceof HttpException) {
      sendHttpException(response, exception);
      return;
    }

    // Detailed errors stay on the server, with credentials and e-mails masked.
    logEvent('error', 'server_error', {
      request_id: requestIdOf(request),
      method: request.method,
      path: request.path,
      error: exception instanceof Error ? exception.name : 'UnknownError',
      detail: exception instanceof Error ? exception.stack ?? exception.message : String(exception),
    });

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Erro interno do servidor',
      error: 'Internal Server Error',
    });
  }
}
