/*
FILE:      src/core/log-path.ts
AUTHOR:    M Alhassoun
WHAT:      logPath(req): request path without the query string, for the request logger.
WHY:       req.originalUrl on /oauth/callback carries ?code=..., which was written to the logs.
USAGE:     const p = logPath(req)
DEPENDS:   nothing
*/
export function logPath(req: { originalUrl?: string; url?: string }): string {
  const u = req.originalUrl ?? req.url ?? '';
  const q = u.indexOf('?');
  return q === -1 ? u : u.slice(0, q);
}
