import type { Request } from 'express';
import type { z } from 'zod';
import { badRequest, unauthorized } from './errors';

export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value ?? {});
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) fields[issue.path.join('.') || '_'] ??= issue.message;
  const [first] = Object.entries(fields);
  const message = first ? (first[0] === '_' ? first[1] : `${first[0]}: ${first[1]}`) : 'Invalid request';
  throw badRequest(message, 'VALIDATION_FAILED', { fields });
}

export const param = (req: Request, name = 'id'): string => String(req.params[name]);

/** The signed-in member, always taken from the session and never from the request body. */
export function currentMember(req: Request) {
  if (!req.auth) throw unauthorized();
  return req.auth.member;
}
