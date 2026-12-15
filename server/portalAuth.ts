import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Express, Request, Response } from 'express';

export interface StoredPortalUser {
  id: string;
  email: string;
  fullName: string;
  jobTitle: string;
  companyName: string;
  whatsapp: string;
  city: string;
  tenantSlug: string;
  tier: 'starter' | 'growth' | 'enterprise';
  avatarDataUrl: string;
  bio: string;
  preferredLang: 'en' | 'ar';
  securityQuestion: string;
  securityAnswerHash: string;
  passwordHash: string;
  tokenVersion: number;
  recoveryCodeHash: string | null;
  recoveryCodeExpiresAtMs: number | null;
  notifications: {
    emailUpdates: boolean;
    whatsappAlerts: boolean;
    invoiceReminders: boolean;
    campaignReports: boolean;
  };
  status: 'active' | 'suspended';
  createdAtMs: number;
  lastLoginAtMs: number;
}

export type PublicPortalUser = Omit<
  StoredPortalUser,
  'passwordHash' | 'securityAnswerHash' | 'tokenVersion' | 'recoveryCodeHash' | 'recoveryCodeExpiresAtMs'
>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_AVATAR_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_AVATAR_LEN = 180_000;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

// Session signing secret: env var with secure ephemeral runtime fallback
const SESSION_SECRET =
  process.env.EEMP_PORTAL_AUTH_SECRET || crypto.randomBytes(32).toString('hex');

async function hashSecret(raw: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(raw, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `${salt}:${derived.toString('hex')}`;
}

async function verifySecret(raw: string, stored: string): Promise<boolean> {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(raw, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (expectedBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(expectedBuf, derived);
}

function sha256Hex(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

function signToken(payload: { uid: string; ver: number; exp: number }): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): { uid: string; ver: number; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (
      !parsed ||
      typeof parsed.uid !== 'string' ||
      typeof parsed.ver !== 'number' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function sanitizeUser(u: StoredPortalUser): PublicPortalUser {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    jobTitle: u.jobTitle,
    companyName: u.companyName,
    whatsapp: u.whatsapp,
    city: u.city,
    tenantSlug: u.tenantSlug,
    tier: u.tier,
    avatarDataUrl: u.avatarDataUrl,
    bio: u.bio,
    preferredLang: u.preferredLang,
    securityQuestion: u.securityQuestion,
    notifications: u.notifications,
    status: u.status,
    createdAtMs: u.createdAtMs,
    lastLoginAtMs: u.lastLoginAtMs,
  };
}

function validatePasswordStrength(password: string): string | null {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 128) {
    return 'Password must be 128 characters or fewer.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

function validateAvatarDataUrl(val: unknown): string {
  if (typeof val !== 'string' || val.trim() === '') return '';
  const trimmed = val.trim();
  if (trimmed.length > MAX_AVATAR_LEN || !SAFE_AVATAR_RE.test(trimmed)) {
    throw new Error('Profile picture must be a valid PNG, JPG, or WebP image under 160KB.');
  }
  return trimmed;
}

export function registerPortalAuthRoutes(
  app: Express,
  workspaceRootDir: string
): {
  createPortalUserProgrammatic: (input: {
    email: string;
    password: string;
    fullName: string;
    companyName: string;
    jobTitle?: string;
    whatsapp?: string;
    city?: string;
    tenantSlug: string;
    tier: 'starter' | 'growth' | 'enterprise';
    preferredLang: 'en' | 'ar';
    securityQuestion: string;
    securityAnswer: string;
  }) => Promise<{ token: string; user: PublicPortalUser; alreadyExisted?: boolean }>;
} {
  const dataDir = path.resolve(workspaceRootDir, '.eemp-data');
  const storePath = path.resolve(dataDir, 'portal-users.json');
  if (!storePath.startsWith(dataDir + path.sep)) {
    throw new Error('Invalid portal auth store path.');
  }

  let usersCache: StoredPortalUser[] | null = null;
  const rateBuckets = new Map<string, { count: number; resetAtMs: number }>();

  function checkRateLimit(req: Request, bucket: string, maxPerWindow = 30): boolean {
    const ip = req.ip || req.socket.remoteAddress || 'local';
    const key = `${bucket}:${ip}`;
    const now = Date.now();
    const entry = rateBuckets.get(key);
    if (!entry || now > entry.resetAtMs) {
      rateBuckets.set(key, { count: 1, resetAtMs: now + 15 * 60 * 1000 });
      return true;
    }
    if (entry.count >= maxPerWindow) return false;
    entry.count += 1;
    return true;
  }

  async function loadUsers(): Promise<StoredPortalUser[]> {
    if (usersCache) return usersCache;
    try {
      const raw = await fs.readFile(storePath, 'utf8');
      const parsed = JSON.parse(raw);
      usersCache = Array.isArray(parsed) ? (parsed as StoredPortalUser[]) : [];
    } catch {
      usersCache = [];
    }
    return usersCache;
  }

  async function persistUsers(users: StoredPortalUser[]): Promise<void> {
    usersCache = users;
    await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
    await fs.writeFile(storePath, JSON.stringify(users, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
  }

  async function authenticateRequest(req: Request): Promise<StoredPortalUser | null> {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    const payload = verifyToken(token);
    if (!payload) return null;
    const users = await loadUsers();
    const found = users.find((u) => u.id === payload.uid);
    if (!found) return null;
    if (found.status !== 'active' || found.tokenVersion !== payload.ver) return null;
    return found;
  }

  // 1. Public Client Portal Registration
  app.post('/api/portal-auth/register', async (req: Request, res: Response) => {
    if (!checkRateLimit(req, 'register', 25)) {
      res.status(429).json({ error: 'Too many registration attempts. Please try again later.' });
      return;
    }

    try {
      const body = req.body || {};
      const email =
        typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const fullName =
        typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 120) : '';
      const companyName =
        typeof body.companyName === 'string' ? body.companyName.trim().slice(0, 140) : '';
      const jobTitle =
        typeof body.jobTitle === 'string' ? body.jobTitle.trim().slice(0, 100) : '';
      const whatsapp =
        typeof body.whatsapp === 'string' ? body.whatsapp.trim().slice(0, 40) : '';
      const city = typeof body.city === 'string' ? body.city.trim().slice(0, 80) : '';
      const tenantSlug =
        typeof body.tenantSlug === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(body.tenantSlug.trim())
          ? body.tenantSlug.trim()
          : 'oxengl';
      const tier =
        body.tier === 'starter' || body.tier === 'enterprise' ? body.tier : 'growth';
      const preferredLang = body.preferredLang === 'ar' ? 'ar' : 'en';
      const securityQuestion =
        typeof body.securityQuestion === 'string'
          ? body.securityQuestion.trim().slice(0, 180)
          : '';
      const securityAnswer =
        typeof body.securityAnswer === 'string' ? body.securityAnswer.trim().toLowerCase() : '';

      if (!EMAIL_RE.test(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (!fullName || !companyName) {
        res.status(400).json({ error: 'Full name and company name are required.' });
        return;
      }
      const pwErr = validatePasswordStrength(password);
      if (pwErr) {
        res.status(400).json({ error: pwErr });
        return;
      }
      if (!securityQuestion || securityAnswer.length < 2) {
        res.status(400).json({
          error: 'Please choose a security recovery question and provide an answer for self password reset.',
        });
        return;
      }

      let avatarDataUrl = '';
      try {
        avatarDataUrl = validateAvatarDataUrl(body.avatarDataUrl);
      } catch (e) {
        res.status(400).json({ error: e instanceof Error ? e.message : 'Invalid avatar image.' });
        return;
      }

      const users = await loadUsers();
      if (users.some((u) => u.email === email)) {
        res.status(409).json({
          error: 'An account with this email already exists. Please sign in or reset your password.',
        });
        return;
      }

      const [passwordHash, securityAnswerHash] = await Promise.all([
        hashSecret(password),
        hashSecret(securityAnswer),
      ]);

      const now = Date.now();
      const created: StoredPortalUser = {
        id: `pusr_${now}_${crypto.randomBytes(4).toString('hex')}`,
        email,
        fullName,
        jobTitle: jobTitle || 'Client Stakeholder',
        companyName,
        whatsapp,
        city,
        tenantSlug,
        tier,
        avatarDataUrl,
        bio: '',
        preferredLang,
        securityQuestion,
        securityAnswerHash,
        passwordHash,
        tokenVersion: 1,
        recoveryCodeHash: null,
        recoveryCodeExpiresAtMs: null,
        notifications: {
          emailUpdates: true,
          whatsappAlerts: true,
          invoiceReminders: true,
          campaignReports: true,
        },
        status: 'active',
        createdAtMs: now,
        lastLoginAtMs: now,
      };

      await persistUsers([created, ...users]);

      const token = signToken({
        uid: created.id,
        ver: created.tokenVersion,
        exp: now + SESSION_TTL_MS,
      });

      res.status(201).json({ token, user: sanitizeUser(created) });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Registration failed.',
      });
    }
  });

  // 2. Client Portal Login
  app.post('/api/portal-auth/login', async (req: Request, res: Response) => {
    if (!checkRateLimit(req, 'login', 30)) {
      res.status(429).json({ error: 'Too many sign-in attempts. Please wait a few minutes.' });
      return;
    }

    try {
      const body = req.body || {};
      const email =
        typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!EMAIL_RE.test(email) || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const users = await loadUsers();
      const user = users.find((u) => u.email === email);
      if (!user) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const valid = await verifySecret(password, user.passwordHash);
      if (!valid) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      if (user.status === 'suspended') {
        res.status(403).json({
          error: 'This client portal account has been suspended by the administrator.',
        });
        return;
      }

      const now = Date.now();
      user.lastLoginAtMs = now;
      await persistUsers(users);

      const token = signToken({
        uid: user.id,
        ver: user.tokenVersion,
        exp: now + SESSION_TTL_MS,
      });

      res.json({ token, user: sanitizeUser(user) });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Sign-in failed.',
      });
    }
  });

  // 3. Self Password Reset Step 1: Lookup Security Question
  app.post('/api/portal-auth/reset-lookup', async (req: Request, res: Response) => {
    if (!checkRateLimit(req, 'reset', 25)) {
      res.status(429).json({ error: 'Too many password reset requests. Please try again later.' });
      return;
    }

    const email =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 160) : '';
    if (!EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'Please enter a valid registered email address.' });
      return;
    }

    const users = await loadUsers();
    const user = users.find((u) => u.email === email);
    if (!user) {
      res.status(404).json({
        error: 'No client portal account was found for that email address.',
      });
      return;
    }

    res.json({
      email: user.email,
      securityQuestion: user.securityQuestion,
      hasAdminRecoveryCode: Boolean(
        user.recoveryCodeHash &&
          user.recoveryCodeExpiresAtMs &&
          Date.now() < user.recoveryCodeExpiresAtMs
      ),
    });
  });

  // 4. Self Password Reset Step 2: Verify Security Answer OR Admin Recovery Code & Set New Password
  app.post('/api/portal-auth/reset-confirm', async (req: Request, res: Response) => {
    if (!checkRateLimit(req, 'reset-confirm', 20)) {
      res.status(429).json({ error: 'Too many reset attempts. Please try again later.' });
      return;
    }

    try {
      const body = req.body || {};
      const email =
        typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : '';
      const securityAnswer =
        typeof body.securityAnswer === 'string' ? body.securityAnswer.trim().toLowerCase() : '';
      const recoveryCode =
        typeof body.recoveryCode === 'string' ? body.recoveryCode.trim().toUpperCase() : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

      const pwErr = validatePasswordStrength(newPassword);
      if (pwErr) {
        res.status(400).json({ error: pwErr });
        return;
      }

      const users = await loadUsers();
      const user = users.find((u) => u.email === email);
      if (!user) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      let verified = false;
      if (recoveryCode && user.recoveryCodeHash && user.recoveryCodeExpiresAtMs) {
        if (Date.now() <= user.recoveryCodeExpiresAtMs) {
          const expected = Buffer.from(user.recoveryCodeHash, 'hex');
          const actual = Buffer.from(sha256Hex(recoveryCode), 'hex');
          if (expected.length === actual.length && crypto.timingSafeEqual(expected, actual)) {
            verified = true;
          }
        }
      }

      if (!verified && securityAnswer) {
        verified = await verifySecret(securityAnswer, user.securityAnswerHash);
      }

      if (!verified) {
        res.status(401).json({
          error: 'Security answer or admin recovery code did not match. Please try again.',
        });
        return;
      }

      const now = Date.now();
      user.passwordHash = await hashSecret(newPassword);
      user.tokenVersion += 1;
      user.recoveryCodeHash = null;
      user.recoveryCodeExpiresAtMs = null;
      user.lastLoginAtMs = now;
      await persistUsers(users);

      const token = signToken({
        uid: user.id,
        ver: user.tokenVersion,
        exp: now + SESSION_TTL_MS,
      });

      res.json({ token, user: sanitizeUser(user) });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to reset password.',
      });
    }
  });

  // 5. Current Authenticated User Profile
  app.get('/api/portal-auth/me', async (req: Request, res: Response) => {
    const user = await authenticateRequest(req);
    if (!user) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }
    res.json({ user: sanitizeUser(user) });
  });

  // 6. Update Profile & Profile Picture
  app.put('/api/portal-auth/profile', async (req: Request, res: Response) => {
    const user = await authenticateRequest(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in to update your profile.' });
      return;
    }

    try {
      const body = req.body || {};
      if (typeof body.fullName === 'string' && body.fullName.trim()) {
        user.fullName = body.fullName.trim().slice(0, 120);
      }
      if (typeof body.jobTitle === 'string') {
        user.jobTitle = body.jobTitle.trim().slice(0, 100);
      }
      if (typeof body.companyName === 'string' && body.companyName.trim()) {
        user.companyName = body.companyName.trim().slice(0, 140);
      }
      if (typeof body.whatsapp === 'string') {
        user.whatsapp = body.whatsapp.trim().slice(0, 40);
      }
      if (typeof body.city === 'string') {
        user.city = body.city.trim().slice(0, 80);
      }
      if (typeof body.bio === 'string') {
        user.bio = body.bio.trim().slice(0, 500);
      }
      if (body.preferredLang === 'en' || body.preferredLang === 'ar') {
        user.preferredLang = body.preferredLang;
      }
      if (typeof body.avatarDataUrl === 'string') {
        user.avatarDataUrl = validateAvatarDataUrl(body.avatarDataUrl);
      }
      if (body.notifications && typeof body.notifications === 'object') {
        user.notifications = {
          emailUpdates: Boolean(body.notifications.emailUpdates),
          whatsappAlerts: Boolean(body.notifications.whatsappAlerts),
          invoiceReminders: Boolean(body.notifications.invoiceReminders),
          campaignReports: Boolean(body.notifications.campaignReports),
        };
      }
      if (
        typeof body.securityQuestion === 'string' &&
        body.securityQuestion.trim().length >= 6 &&
        typeof body.securityAnswer === 'string' &&
        body.securityAnswer.trim().length >= 2
      ) {
        user.securityQuestion = body.securityQuestion.trim().slice(0, 180);
        user.securityAnswerHash = await hashSecret(body.securityAnswer.trim().toLowerCase());
      }

      const users = await loadUsers();
      await persistUsers(users);
      res.json({ user: sanitizeUser(user) });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to update profile.',
      });
    }
  });

  // 7. Authenticated Self Password Change
  app.post('/api/portal-auth/change-password', async (req: Request, res: Response) => {
    const user = await authenticateRequest(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in to change your password.' });
      return;
    }

    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    const ok = await verifySecret(currentPassword, user.passwordHash);
    if (!ok) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const pwErr = validatePasswordStrength(newPassword);
    if (pwErr) {
      res.status(400).json({ error: pwErr });
      return;
    }

    user.passwordHash = await hashSecret(newPassword);
    user.tokenVersion += 1;
    const users = await loadUsers();
    await persistUsers(users);

    const token = signToken({
      uid: user.id,
      ver: user.tokenVersion,
      exp: Date.now() + SESSION_TTL_MS,
    });
    res.json({ token, user: sanitizeUser(user) });
  });

  // 8. Logout (Revokes active Bearer token version server-side)
  app.post('/api/portal-auth/logout', async (req: Request, res: Response) => {
    const user = await authenticateRequest(req);
    if (user) {
      user.tokenVersion += 1;
      const users = await loadUsers();
      await persistUsers(users);
    }
    res.json({ ok: true });
  });

  // 9. Hardened Admin Security & Client Account Controls
  const adminAuthPath = path.resolve(dataDir, 'admin-auth.json');
  if (!adminAuthPath.startsWith(dataDir + path.sep)) {
    throw new Error('Invalid admin auth store path.');
  }

  interface StoredAdminAuth {
    passcodeHash: string;
    tokenVersion: number;
    claimedAtMs: number;
  }

  let adminAuthCache: StoredAdminAuth | null | undefined = undefined;

  async function loadAdminAuth(): Promise<StoredAdminAuth | null> {
    if (adminAuthCache !== undefined) return adminAuthCache;
    try {
      const raw = await fs.readFile(adminAuthPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.passcodeHash === 'string') {
        adminAuthCache = parsed as StoredAdminAuth;
        return adminAuthCache;
      }
    } catch {
      // Not claimed yet
    }
    adminAuthCache = null;
    return null;
  }

  async function persistAdminAuth(record: StoredAdminAuth): Promise<void> {
    adminAuthCache = record;
    await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
    await fs.writeFile(adminAuthPath, JSON.stringify(record, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
  }

  function getEnvAdminPasscode(): string {
    return (process.env.EEMP_ADMIN_PASSCODE || '').trim();
  }

  async function authenticateAdmin(req: Request): Promise<boolean> {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
    const token = authHeader.slice(7).trim();
    const payload = verifyToken(token);
    if (!payload || payload.uid !== '__eemp_admin__') return false;
    const stored = await loadAdminAuth();
    const expectedVer = stored ? stored.tokenVersion : 1;
    return payload.ver === expectedVer;
  }

  app.get('/api/admin-auth/status', async (req: Request, res: Response) => {
    const envSet = Boolean(getEnvAdminPasscode());
    const stored = await loadAdminAuth();
    const authenticated = await authenticateAdmin(req);
    res.json({
      configured: envSet || Boolean(stored),
      source: envSet ? 'env' : stored ? 'claimed' : 'unclaimed',
      authenticated,
    });
  });

  app.post('/api/admin-auth/claim', async (req: Request, res: Response) => {
    if (!checkRateLimit(req, 'admin-claim', 15)) {
      res.status(429).json({ error: 'Too many attempts. Please wait and try again.' });
      return;
    }
    if (getEnvAdminPasscode()) {
      res.status(409).json({
        error: 'Admin passcode is managed via server environment configuration. Please sign in instead.',
      });
      return;
    }
    const existing = await loadAdminAuth();
    if (existing) {
      res.status(409).json({ error: 'Admin passcode has already been claimed. Please sign in.' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    const errMsg = validatePasswordStrength(passcode);
    if (errMsg) {
      res.status(400).json({ error: errMsg });
      return;
    }

    const passcodeHash = await hashSecret(passcode);
    const now = Date.now();
    const record: StoredAdminAuth = { passcodeHash, tokenVersion: 1, claimedAtMs: now };
    await persistAdminAuth(record);

    const token = signToken({
      uid: '__eemp_admin__',
      ver: record.tokenVersion,
      exp: now + SESSION_TTL_MS,
    });
    res.status(201).json({ token, configured: true, source: 'claimed' });
  });

  app.post('/api/admin-auth/login', async (req: Request, res: Response) => {
    if (!checkRateLimit(req, 'admin-login', 20)) {
      res.status(429).json({ error: 'Too many admin sign-in attempts. Please wait.' });
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode) {
      res.status(400).json({ error: 'Admin passcode is required.' });
      return;
    }

    const envPass = getEnvAdminPasscode();
    const stored = await loadAdminAuth();

    let ok = false;
    if (envPass) {
      const a = Buffer.from(sha256Hex(passcode), 'hex');
      const b = Buffer.from(sha256Hex(envPass), 'hex');
      ok = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else if (stored) {
      ok = await verifySecret(passcode, stored.passcodeHash);
    } else {
      res.status(409).json({ error: 'Admin passcode not yet initialized. Please claim it first.' });
      return;
    }

    if (!ok) {
      res.status(401).json({ error: 'Incorrect admin passcode.' });
      return;
    }

    const ver = stored ? stored.tokenVersion : 1;
    const token = signToken({
      uid: '__eemp_admin__',
      ver,
      exp: Date.now() + SESSION_TTL_MS,
    });
    res.json({ token, authenticated: true });
  });

  app.post('/api/admin-auth/change-passcode', async (req: Request, res: Response) => {
    if (!(await authenticateAdmin(req))) {
      res.status(401).json({ error: 'Admin authentication required.' });
      return;
    }
    if (getEnvAdminPasscode()) {
      res.status(400).json({
        error: 'Admin passcode is controlled by the EEMP_ADMIN_PASSCODE server secret.',
      });
      return;
    }
    const stored = await loadAdminAuth();
    if (!stored) {
      res.status(400).json({ error: 'No claimed passcode found.' });
      return;
    }

    const currentPasscode =
      typeof req.body?.currentPasscode === 'string' ? req.body.currentPasscode.trim() : '';
    const newPasscode =
      typeof req.body?.newPasscode === 'string' ? req.body.newPasscode.trim() : '';

    const ok = await verifySecret(currentPasscode, stored.passcodeHash);
    if (!ok) {
      res.status(401).json({ error: 'Current admin passcode is incorrect.' });
      return;
    }
    const errMsg = validatePasswordStrength(newPasscode);
    if (errMsg) {
      res.status(400).json({ error: errMsg });
      return;
    }

    stored.passcodeHash = await hashSecret(newPasscode);
    stored.tokenVersion += 1;
    await persistAdminAuth(stored);

    const token = signToken({
      uid: '__eemp_admin__',
      ver: stored.tokenVersion,
      exp: Date.now() + SESSION_TTL_MS,
    });
    res.json({ token, ok: true });
  });

  app.post('/api/admin-auth/logout', async (req: Request, res: Response) => {
    if (await authenticateAdmin(req)) {
      const stored = await loadAdminAuth();
      if (stored) {
        stored.tokenVersion += 1;
        await persistAdminAuth(stored);
      }
    }
    res.json({ ok: true });
  });

  app.get('/api/portal-auth/admin/users', async (req: Request, res: Response) => {
    if (!(await authenticateAdmin(req))) {
      res.status(401).json({ error: 'Admin session required to view registered client accounts.' });
      return;
    }
    const users = await loadUsers();
    res.json({ users: users.map(sanitizeUser) });
  });

  app.post('/api/portal-auth/admin/users/:id/status', async (req: Request, res: Response) => {
    if (!(await authenticateAdmin(req))) {
      res.status(401).json({ error: 'Admin session required.' });
      return;
    }
    const status = req.body?.status === 'suspended' ? 'suspended' : 'active';
    const users = await loadUsers();
    const target = users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Client user not found.' });
      return;
    }
    target.status = status;
    if (status === 'suspended') {
      target.tokenVersion += 1;
    }
    await persistUsers(users);
    res.json({ user: sanitizeUser(target) });
  });

  app.post(
    '/api/portal-auth/admin/users/:id/recovery-code',
    async (req: Request, res: Response) => {
      if (!(await authenticateAdmin(req))) {
        res.status(401).json({ error: 'Admin session required.' });
        return;
      }
      const users = await loadUsers();
      const target = users.find((u) => u.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Client user not found.' });
        return;
      }
      const code = `EEMP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const expiresAtMs = Date.now() + 30 * 60 * 1000;
      target.recoveryCodeHash = sha256Hex(code);
      target.recoveryCodeExpiresAtMs = expiresAtMs;
      await persistUsers(users);
      res.json({
        recoveryCode: code,
        expiresAtMs,
        email: target.email,
      });
    }
  );

  async function createPortalUserProgrammatic(input: {
    email: string;
    password: string;
    fullName: string;
    companyName: string;
    jobTitle?: string;
    whatsapp?: string;
    city?: string;
    tenantSlug: string;
    tier: 'starter' | 'growth' | 'enterprise';
    preferredLang: 'en' | 'ar';
    securityQuestion: string;
    securityAnswer: string;
  }): Promise<{ token: string; user: PublicPortalUser; alreadyExisted?: boolean }> {
    const email = input.email.trim().toLowerCase().slice(0, 160);
    const users = await loadUsers();
    const existing = users.find((u) => u.email === email);
    const now = Date.now();
    if (existing) {
      const valid = await verifySecret(input.password, existing.passwordHash);
      if (!valid) {
        throw new Error(
          'An account with this email already exists. Please use your existing account password or choose a different email.'
        );
      }
      existing.tenantSlug = input.tenantSlug;
      existing.tier = input.tier;
      existing.lastLoginAtMs = now;
      await persistUsers(users);
      const token = signToken({
        uid: existing.id,
        ver: existing.tokenVersion,
        exp: now + SESSION_TTL_MS,
      });
      return { token, user: sanitizeUser(existing), alreadyExisted: true };
    }

    const [passwordHash, securityAnswerHash] = await Promise.all([
      hashSecret(input.password),
      hashSecret(input.securityAnswer.trim().toLowerCase()),
    ]);

    const created: StoredPortalUser = {
      id: `pusr_${now}_${crypto.randomBytes(4).toString('hex')}`,
      email,
      fullName: input.fullName.trim().slice(0, 120),
      jobTitle: (input.jobTitle || 'Client Owner').trim().slice(0, 100),
      companyName: input.companyName.trim().slice(0, 140),
      whatsapp: (input.whatsapp || '').trim().slice(0, 40),
      city: (input.city || '').trim().slice(0, 80),
      tenantSlug: input.tenantSlug,
      tier: input.tier,
      avatarDataUrl: '',
      bio: '',
      preferredLang: input.preferredLang,
      securityQuestion: input.securityQuestion.trim().slice(0, 180),
      securityAnswerHash,
      passwordHash,
      tokenVersion: 1,
      recoveryCodeHash: null,
      recoveryCodeExpiresAtMs: null,
      notifications: {
        emailUpdates: true,
        whatsappAlerts: true,
        invoiceReminders: true,
        campaignReports: true,
      },
      status: 'active',
      createdAtMs: now,
      lastLoginAtMs: now,
    };

    await persistUsers([created, ...users]);
    const token = signToken({
      uid: created.id,
      ver: created.tokenVersion,
      exp: now + SESSION_TTL_MS,
    });
    return { token, user: sanitizeUser(created), alreadyExisted: false };
  }

  return { createPortalUserProgrammatic };
}
