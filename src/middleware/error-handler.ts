import type { NextFunction, Request, Response } from 'express';
import { logPath } from '../core/log-path';

/** Answers with the status only. Never logs err.message or err.body: both can hold request data. */
export function errorHandler(err: any, req: Request, res: Response, next: NextFunction): void {
  const raw = Number(err?.status ?? err?.statusCode);
  const status = raw >= 400 && raw < 600 ? raw : 500;
  console.error('request error', logPath(req), status, String(err?.type ?? err?.name ?? 'error'));
  if (res.headersSent) {
    next(err);
    return;
  }
  res.status(status).json({ error: status < 500 ? 'bad request' : 'server error' });
}
