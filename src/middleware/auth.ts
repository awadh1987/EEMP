import type { Request, Response, NextFunction } from 'express';

/**
 * The legacy Node server (server.ts) is not deployed; production auth is the Python service
 * (eemp_api.py, PostgreSQL sessions). These guards stay as inert, dependency-free stubs so the
 * Node sources still type-check without Firebase.
 */
export interface AuthRequest extends Request {
  user?: { uid: string; email?: string; name?: string };
}

export const requireAuth = async (_req: AuthRequest, res: Response, _next: NextFunction): Promise<void> => {
  res.status(501).json({ error: 'Authentication is served by the PostgreSQL session API (/api/auth/*).' });
};

export const optionalAuth = async (_req: AuthRequest, _res: Response, next: NextFunction): Promise<void> => {
  next();
};
