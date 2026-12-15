import type { ApiErrorBody } from '@worknest/shared';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { MulterError } from 'multer';
import { AppError, badRequest } from '../lib/errors';
import type { Logger } from '../lib/logger';

export const unknownEndpoint: RequestHandler = () => {
  throw new AppError(404, 'NOT_FOUND', 'No such endpoint');
};

function toAppError(error: unknown, url: string): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof MulterError)
    return error.code === 'LIMIT_FILE_SIZE'
      ? new AppError(
          413,
          'FILE_TOO_LARGE',
          url.includes('/backups') ? 'This file is too large' : 'Files can be at most 10 MB',
        )
      : badRequest('The upload could not be read');
  const { status, type } = (error ?? {}) as { status?: number; type?: string };
  if (type === 'entity.too.large') return new AppError(413, 'PAYLOAD_TOO_LARGE', 'That is too much content');
  if (typeof status === 'number' && status >= 400 && status < 500)
    return new AppError(status, 'BAD_REQUEST', 'The request could not be read');
  return new AppError(500, 'INTERNAL', 'Something went wrong on our side');
}

export const errorHandler =
  (logger: Logger): ErrorRequestHandler =>
  (error, req, res, next) => {
    const appError = toAppError(error, req.originalUrl);
    if (appError.status >= 500)
      logger.error({ err: error as unknown, method: req.method, path: req.path }, 'request failed');
    if (res.headersSent) return next(error);
    const body: ApiErrorBody = {
      error: {
        code: appError.code,
        message: appError.message,
        ...(appError.details === undefined ? {} : { details: appError.details }),
      },
    };
    res.status(appError.status).json(body);
  };
