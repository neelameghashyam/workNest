import { pino, type Logger } from 'pino';
import type { Env } from '../config/env';

export type { Logger };

export function createLogger(env: Pick<Env, 'logLevel' | 'nodeEnv'>): Logger {
  return pino({
    level: env.nodeEnv === 'test' ? 'silent' : env.logLevel,
    redact: {
      paths: [
        'req.headers.cookie',
        'req.headers.authorization',
        'req.headers["x-csrf-token"]',
        'res.headers["set-cookie"]',
        '*.token',
        '*.refreshToken',
        '*.clientSecret',
      ],
      censor: '[redacted]',
    },
    ...(env.nodeEnv === 'development'
      ? {
          transport: {
            target: 'pino-pretty',
            options: { ignore: 'pid,hostname', translateTime: 'HH:MM:ss' },
          },
        }
      : {}),
  });
}
