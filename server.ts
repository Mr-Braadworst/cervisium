import 'dotenv/config';
import express from 'express';
import compression from 'compression';
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  requireAuth,
  requireAdmin,
  rateLimitMiddleware,
  authRateLimitMiddleware,
  resolveRequestUser,
  createSignedSessionToken,
  hashPassword,
  verifyPassword,
  sanitizeServerString,
  sanitizeServerImageUrl,
  sanitizeServerUserSettings,
  isValidServerId,
  isVerifiedAdminEmail,
  getCanonicalUserIdForEmail,
  setAccountLockChecker,
} from './server/security';
import { centralDb } from './server/db';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Blokkeer directe HTTP-toegang tot serverbestanden, configuraties, .env, .git en broncode
// (laat Vite's interne /node_modules/.vite/ bundels en ES-module ?import requests wel door)
const BLOCKED_PATH_PATTERNS = [
  /(?:^|\/)\.(?:env|git|github|dockerignore|gitignore|npmrc|yarnrc|ssh|aws|htaccess|htpasswd|DS_Store)(?:\/|$|\.)/i,
  /^\/server(?:\.ts|\/|$)/i,
  /^\/firestore\.rules$/i,
  /^\/firebase-blueprint\.json$/i,
  /^\/package(?:-lock)?\.json$/i,
  /^\/tsconfig.*\.json$/i,
  /^\/dockerfile/i,
  /^\/docker-compose/i,
  /\.(?:env|pem|key|sql|bak|log|sh)$/i,
];

async function startServer() {
  await centralDb.init();
  await centralDb.processExpiredScheduledDeletions();

  const formatDutchDeletionDate = (iso: string): string => {
    try {
      return new Date(iso).toLocaleString('nl-NL', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const evaluateUserDeletionLock = async (
    uid?: string,
    email?: string
  ): Promise<{ locked: boolean; scheduledDeletionAt?: string; message?: string }> => {
    const existingById = uid ? await centralDb.getUserById(uid) : null;
    const existingByEmail = !existingById && email ? await centralDb.getUserByEmail(email) : null;
    const dbUser = existingById || existingByEmail;
    if (!dbUser || !dbUser.scheduledDeletionAt) {
      return { locked: false };
    }
    if (dbUser.role === 'admin' || isVerifiedAdminEmail(dbUser.email, true)) {
      return { locked: false };
    }
    const targetMs = new Date(dbUser.scheduledDeletionAt).getTime();
    if (Number.isFinite(targetMs) && targetMs <= Date.now()) {
      await centralDb.deleteUserAccount(dbUser.id);
      return { locked: false };
    }
    const formattedDate = formatDutchDeletionDate(dbUser.scheduledDeletionAt);
    return {
      locked: true,
      scheduledDeletionAt: dbUser.scheduledDeletionAt,
      message: `Je profiel is geblokkeerd en staat ingepland voor definitieve verwijdering op ${formattedDate}. Je hebt geen toegang meer tot je profiel. Neem contact op met de beheerder als dit onterecht is.`,
    };
  };

  setAccountLockChecker(async (user) => {
    return evaluateUserDeletionLock(user.uid, user.email);
  });

  // Automatische opruimtaak: verwijdert accounts zodra hun ingestelde timer afloopt
  const deletionSweepInterval = setInterval(() => {
    void centralDb.processExpiredScheduledDeletions();
  }, 60_000);
  if (typeof deletionSweepInterval.unref === 'function') {
    deletionSweepInterval.unref();
  }

  const app = express();
  app.use(compression());
  const PORT = Number(process.env.PORT) || 3000;

  // Beveiligingsheaders & pad-blokkade op elke request
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Canonical Domain Redirect: leid www.cervisium.nl ALTIJD direct (301) om naar cervisium.nl
  // zodat er nooit twee gescheiden browsersessies, gesplitste localStorages of dubbele accounts ontstaan
  app.use((req, res, next) => {
    const rawHost = ((req.headers['x-forwarded-host'] as string) || req.headers.host || '').toLowerCase().split(':')[0];
    if (rawHost === 'www.cervisium.nl') {
      const proto = (req.headers['x-forwarded-proto'] as string) || (req.secure ? 'https' : 'http');
      const targetProto = proto === 'http' && !req.headers['x-forwarded-proto'] ? 'http' : 'https';
      return res.redirect(301, `${targetProto}://cervisium.nl${req.originalUrl || req.url || '/'}`);
    }
    next();
  });

  function setSessionCookie(response: express.Response, request: express.Request, signedCookieToken: string, maxAge = 60 * 60 * 24 * 7) {
    const isSecure = Boolean(request.secure || request.headers['x-forwarded-proto'] === 'https');
    const rawHost = ((request.headers['x-forwarded-host'] as string) || request.headers.host || request.hostname || '').toLowerCase().split(':')[0];
    const isCervisiumDomain = rawHost === 'cervisium.nl' || rawHost.endsWith('.cervisium.nl');
    const domainAttr = isCervisiumDomain ? '; Domain=.cervisium.nl' : '';

    response.setHeader(
      'Set-Cookie',
      `bierlog_session=${encodeURIComponent(signedCookieToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isSecure ? '; Secure' : ''}${domainAttr}`
    );
  }

  function clearSessionCookie(response: express.Response, request: express.Request) {
    const rawHost = ((request.headers['x-forwarded-host'] as string) || request.headers.host || request.hostname || '').toLowerCase().split(':')[0];
    const isCervisiumDomain = rawHost === 'cervisium.nl' || rawHost.endsWith('.cervisium.nl');
    const cookies = ['bierlog_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'];
    if (isCervisiumDomain) {
      cookies.push('bierlog_session=; Path=/; Domain=.cervisium.nl; HttpOnly; SameSite=Lax; Max-Age=0');
    }
    response.setHeader('Set-Cookie', cookies);
  }

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=(), payment=(), usb=()');

    const fullUrl = req.originalUrl || req.url || '';
    const rawPath = (req.path || fullUrl).split('?')[0];
    let decodedPath = rawPath;
    try {
      decodedPath = decodeURIComponent(rawPath);
    } catch {
      res.status(400).json({ error: 'Ongeldig URL-pad.' });
      return;
    }

    const isDirectFirebaseConfigRequest =
      decodedPath.toLowerCase() === '/firebase-applet-config.json' &&
      !fullUrl.includes('?import');

    if (
      decodedPath.includes('..') ||
      decodedPath.includes('\0') ||
      isDirectFirebaseConfigRequest ||
      BLOCKED_PATH_PATTERNS.some((rx) => rx.test(decodedPath))
    ) {
      res.status(403).json({ error: 'Toegang geweigerd.' });
      return;
    }

    if (decodedPath === '/api' || decodedPath.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');

      // Blokkeer directe toegang via de browser-adresbalk (Sec-Fetch-Mode: navigate / Accept: text/html),
      // maar laat JavaScript fetch()-verzoeken vanuit de app gewoon door.
      if (decodedPath !== '/api/health') {
        const secFetchMode = String(req.headers['sec-fetch-mode'] || '').toLowerCase();
        const secFetchDest = String(req.headers['sec-fetch-dest'] || '').toLowerCase();
        const acceptHeader = String(req.headers.accept || '').toLowerCase();

        const isDirectBrowserNavigation =
          secFetchMode === 'navigate' ||
          secFetchDest === 'document' ||
          secFetchDest === 'iframe' ||
          acceptHeader.includes('text/html');

        if (isDirectBrowserNavigation) {
          res.status(403).json({
            error: 'Directe toegang tot de API via de browser-adresbalk is uitgeschakeld.',
          });
          return;
        }
      }
    }

    next();
  });

  // JSON body-limiet van 150MB voor grote collecties en admin back-ups inclusief gecomprimeerde foto's
  app.use(express.json({ limit: '150mb' }));
  app.use('/api', rateLimitMiddleware(240));
  app.use('/api/auth', authRateLimitMiddleware(12, 15 * 60 * 1000));

  async function getServerSystemMetrics() {
    // 1. RAM meting op Linux via /proc/meminfo (MemAvailable houdt rekening met Linux disk cache/buffers, zoals free -h / htop)
    let ramTotalBytes = os.totalmem();
    let ramFreeBytes = os.freemem();
    let ramBuffersCachedBytes = 0;

    try {
      if (fs.existsSync('/proc/meminfo')) {
        const meminfo = fs.readFileSync('/proc/meminfo', 'utf8');
        const parseKb = (key: string): number | null => {
          const match = meminfo.match(new RegExp(`^${key}:\\s+(\\d+)\\s+kB`, 'm'));
          return match ? Number(match[1]) * 1024 : null;
        };
        const memTotal = parseKb('MemTotal');
        const memAvailable = parseKb('MemAvailable');
        const memFree = parseKb('MemFree');
        const buffers = parseKb('Buffers') || 0;
        const cached = parseKb('Cached') || 0;
        const sReclaimable = parseKb('SReclaimable') || 0;

        if (memTotal && memTotal > 0) {
          ramTotalBytes = memTotal;
        }
        ramBuffersCachedBytes = buffers + cached + sReclaimable;
        if (memAvailable !== null && memAvailable >= 0) {
          ramFreeBytes = memAvailable;
        } else if (memFree !== null) {
          ramFreeBytes = Math.min(ramTotalBytes, memFree + ramBuffersCachedBytes);
        }
      }
    } catch {
      // Gebruik os.totalmem() / os.freemem() als fallback
    }

    const ramUsedBytes = Math.max(0, ramTotalBytes - ramFreeBytes);

    // Bereken RAM van alle processen in de container (Node.js + lokale database-processen)
    let appRamRssBytes = process.memoryUsage().rss;
    try {
      if (fs.existsSync('/proc')) {
        const entries = fs.readdirSync('/proc');
        let totalProcRss = 0;
        for (const entry of entries) {
          if (/^\d+$/.test(entry)) {
            try {
              const statusContent = fs.readFileSync(`/proc/${entry}/status`, 'utf8');
              const rssMatch = statusContent.match(/^VmRSS:\s+(\d+)\s+kB/m);
              if (rssMatch) {
                totalProcRss += Number(rssMatch[1]) * 1024;
              }
            } catch {
              // Proces kan inmiddels beëindigd zijn
            }
          }
        }
        if (totalProcRss >= appRamRssBytes) {
          appRamRssBytes = totalProcRss;
        }
      }
    } catch {
      // Fallback naar process.memoryUsage().rss
    }

    // 2. Schijfopslag (Disk) meting via fs.statfsSync over alle relevante mount-punten + df fallback
    let diskTotalBytes = 0;
    let diskFreeBytes = 0;
    let diskUsedBytes = 0;

    const candidatePaths = ['/var/lib/postgresql/data', '/data', '/app', '/'];
    for (const candidatePath of candidatePaths) {
      try {
        if (!fs.existsSync(candidatePath)) continue;
        const stat = fs.statfsSync(candidatePath);
        const blockSize = Number((stat as any).frsize || stat.bsize || 4096);
        const totalBlocks = Number(stat.blocks);
        const freeBlocks = Number(stat.bfree);
        const availBlocks = Number(stat.bavail);

        const total = totalBlocks * blockSize;
        const free = availBlocks * blockSize;
        const used = Math.max(0, (totalBlocks - freeBlocks) * blockSize);

        if (total > diskTotalBytes) {
          diskTotalBytes = total;
          diskFreeBytes = free;
          diskUsedBytes = used;
        }
      } catch {
        // Probeer volgend pad
      }
    }

    if (diskTotalBytes <= 0) {
      try {
        const dfOut = execSync('df -kP / 2>/dev/null', { encoding: 'utf8', timeout: 1500 });
        const lines = dfOut.trim().split('\n');
        if (lines.length >= 2) {
          const cols = lines[lines.length - 1].trim().split(/\s+/);
          if (cols.length >= 4) {
            const totalKb = Number(cols[1]);
            const usedKb = Number(cols[2]);
            const availKb = Number(cols[3]);
            if (Number.isFinite(totalKb) && totalKb > 0) {
              diskTotalBytes = totalKb * 1024;
              diskUsedBytes = Math.max(0, usedKb * 1024);
              diskFreeBytes = Math.max(0, availKb * 1024);
            }
          }
        }
      } catch {
        // Ignore df fallback errors
      }
    }

    // 3. Werkelijke database-opslag op schijf
    const dbSizeBytes = await centralDb.getDatabaseSizeBytes();

    return {
      diskTotalBytes,
      diskUsedBytes,
      diskFreeBytes,
      ramTotalBytes,
      ramUsedBytes,
      ramFreeBytes,
      ramBuffersCachedBytes,
      appRamRssBytes,
      dbSizeBytes,
      cpuCores: os.cpus()?.length || 1,
      uptimeSeconds: Math.floor(os.uptime()),
    };
  }

  // ==========================================================================
  // 1. HEALTH & SERVER SYSTEEM-METINGEN ENDPOINTS (Systeemdata alleen voor Admin)
  // ==========================================================================
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/system/metrics', requireAdmin, async (_req, res) => {
    res.json({
      systemMetrics: await getServerSystemMetrics(),
    });
  });

  // ==========================================================================
  // 2. AUTHENTICATIE & SESSIE ENDPOINTS (Google OAuth Zonder Google DB + Cookies)
  // ==========================================================================

  /**
   * Directe Google Login endpoint (ondersteunt zowel standalone Google Identity Services
   * ZONDER Firebase/Firestore database als Firebase Google ID tokens) en slaat
   * het account direct op in de eigen Docker PostgreSQL database.
   */
  app.post('/api/auth/google', async (req, res) => {
    try {
      const { credential, password } = (req.body || {}) as {
        credential?: string;
        password?: string;
      };
      const authHeader = req.headers.authorization;
      const token =
        credential ||
        (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
          ? authHeader.slice(7).trim()
          : '');

      if (!token) {
        res.status(400).json({ error: 'Geen Google ID-token ontvangen.' });
        return;
      }

      const { verifyFirebaseIdToken } = await import('./server/security');
      const verifiedGoogleUser = await verifyFirebaseIdToken(token);
      if (!verifiedGoogleUser) {
        res.status(401).json({ error: 'Google ID-token verificatie mislukt.' });
        return;
      }

      if (verifiedGoogleUser.role !== 'admin') {
        const lockCheck = await evaluateUserDeletionLock(
          verifiedGoogleUser.uid,
          verifiedGoogleUser.email
        );
        if (lockCheck.locked) {
          clearSessionCookie(res, req);
          res.status(403).json({
            error: lockCheck.message,
            code: 'ACCOUNT_SCHEDULED_FOR_DELETION',
            accountScheduledForDeletion: true,
            scheduledDeletionAt: lockCheck.scheduledDeletionAt,
          });
          return;
        }
      }

      let optionalPasswordHash: string | undefined;
      if (typeof password === 'string' && password.length >= 8 && password.length <= 256) {
        try {
          optionalPasswordHash = await hashPassword(password);
        } catch {
          // ignore
        }
      }

      const dbUser = await centralDb.upsertUser({
        id: verifiedGoogleUser.uid,
        email: verifiedGoogleUser.email,
        name: verifiedGoogleUser.name || 'Bierliefhebber',
        googleName: verifiedGoogleUser.name,
        role: verifiedGoogleUser.role,
        passwordHash: optionalPasswordHash,
        avatarUrl: verifiedGoogleUser.avatarUrl,
        lastActiveAt: new Date().toISOString(),
      });

      const signedCookieToken = createSignedSessionToken({
        uid: dbUser.id,
        email: dbUser.email,
        name: dbUser.name,
        emailVerified: verifiedGoogleUser.emailVerified,
      });

      setSessionCookie(res, req, signedCookieToken);

      const records = await centralDb.getUserRecords(dbUser.id);
      res.json({
        authenticated: true,
        user: {
          id: dbUser.id,
          email: dbUser.email,
          name: dbUser.name,
          googleName: dbUser.googleName,
          avatarUrl: dbUser.avatarUrl,
          role: verifiedGoogleUser.role,
          createdAt: dbUser.createdAt,
        },
        records,
      });
    } catch {
      res.status(500).json({ error: 'Kon Google-inlog niet verwerken op de server.' });
    }
  });

  /**
   * Directe Inlog / Registratie op de eigen Docker PostgreSQL-database (POST /api/auth/account).
   * Werkt op elk lokaal IP-adres (zoals http://<ubuntu-ip>:3000) én elk domein zonder dat een
   * externe Firebase/Google pop-up het domein hoeft te whitelisten.
   */
  app.post('/api/auth/account', async (req, res) => {
    try {
      const { email, password, name } = (req.body || {}) as {
        email?: string;
        password?: string;
        name?: string;
      };

      const cleanEmail = sanitizeServerString(email, 180).toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ error: 'Vul een geldig e-mailadres in.' });
        return;
      }

      if (typeof password !== 'string' || password.length < 8 || password.length > 256) {
        res.status(400).json({
          error: 'Wachtwoord moet minimaal 8 tekens lang zijn.',
        });
        return;
      }

      let existingUser = await centralDb.getUserByEmail(cleanEmail);
      let passwordHashToSave: string;

      // Controleer of dit account ingepland staat voor verwijdering
      if (existingUser && existingUser.scheduledDeletionAt) {
        const lockCheck = await evaluateUserDeletionLock(existingUser.id, existingUser.email);
        if (lockCheck.locked) {
          clearSessionCookie(res, req);
          res.status(403).json({
            error: lockCheck.message,
            code: 'ACCOUNT_SCHEDULED_FOR_DELETION',
            accountScheduledForDeletion: true,
            scheduledDeletionAt: lockCheck.scheduledDeletionAt,
          });
          return;
        }
        // Als de timer net was verlopen en het account zojuist definitief is verwijderd, herlaad
        existingUser = await centralDb.getUserByEmail(cleanEmail);
      }

      // Blokkeer account-overname: als een beheerdersaccount of Google-account nog geen wachtwoord-hash heeft,
      // mag NIEMAND via dit onbevestigde formulier een wachtwoord op dat e-mailadres instellen.
      if (isVerifiedAdminEmail(cleanEmail, true) && (!existingUser || !existingUser.passwordHash)) {
        res.status(403).json({
          error:
            'Beheerdersaccounts zijn beveiligd en kunnen alleen inloggen via geverifieerde Google-authenticatie.',
        });
        return;
      }

      if (existingUser) {
        if (!existingUser.passwordHash) {
          res.status(403).json({
            error:
              'Dit e-mailadres is gekoppeld aan Google-inlog. Log in met de Google-knop of stel eerst ingelogd een wachtwoord in.',
          });
          return;
        }
        const isMatch = await verifyPassword(password, existingUser.passwordHash);
        if (!isMatch) {
          res.status(401).json({
            error: 'Onjuist e-mailadres of wachtwoord.',
          });
          return;
        }
        passwordHashToSave = existingUser.passwordHash;
      } else {
        passwordHashToSave = await hashPassword(password);
      }

      const derivedId =
        getCanonicalUserIdForEmail(cleanEmail) ||
        existingUser?.id ||
        `usr_${crypto.createHash('sha256').update(cleanEmail).digest('hex').slice(0, 24)}`;

      const defaultName =
        sanitizeServerString(name, 100) ||
        existingUser?.name ||
        cleanEmail
          .split('@')[0]
          .replace(/[._-]+/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase()) ||
        'Bierliefhebber';

      // Ken NOOIT automatisch admin-rechten toe bij onbevestigde e-mail/wachtwoord registratie
      const isVerifiedExistingAdmin = Boolean(
        existingUser &&
          existingUser.passwordHash &&
          existingUser.role === 'admin' &&
          isVerifiedAdminEmail(cleanEmail, true)
      );
      const role: 'admin' | 'user' = isVerifiedExistingAdmin ? 'admin' : 'user';

      const dbUser = await centralDb.upsertUser({
        id: derivedId,
        email: cleanEmail,
        name: defaultName,
        googleName: existingUser?.googleName || defaultName,
        role,
        passwordHash: passwordHashToSave,
        avatarUrl: existingUser?.avatarUrl,
        lastActiveAt: new Date().toISOString(),
      });

      const signedCookieToken = createSignedSessionToken({
        uid: dbUser.id,
        email: dbUser.email,
        name: dbUser.name,
        emailVerified: isVerifiedExistingAdmin,
      });

      setSessionCookie(res, req, signedCookieToken);

      const records = await centralDb.getUserRecords(dbUser.id);
      res.json({
        authenticated: true,
        user: {
          id: dbUser.id,
          email: dbUser.email,
          name: dbUser.name,
          googleName: dbUser.googleName,
          avatarUrl: dbUser.avatarUrl,
          role: dbUser.role,
          createdAt: dbUser.createdAt,
        },
        records,
      });
    } catch {
      res.status(500).json({
        error: 'Inloggen op de server is mislukt.',
      });
    }
  });

  app.post('/api/auth/session', async (req, res) => {
    try {
      const user = await resolveRequestUser(req);
      if (!user) {
        res.status(401).json({ error: 'Ongeldig authenticatietoken.' });
        return;
      }

      if (user.role !== 'admin') {
        const lockCheck = await evaluateUserDeletionLock(user.uid, user.email);
        if (lockCheck.locked) {
          clearSessionCookie(res, req);
          res.status(403).json({
            error: lockCheck.message,
            code: 'ACCOUNT_SCHEDULED_FOR_DELETION',
            accountScheduledForDeletion: true,
            scheduledDeletionAt: lockCheck.scheduledDeletionAt,
          });
          return;
        }
      }

      const dbUser = await centralDb.upsertUser({
        id: user.uid,
        email: user.email,
        name: user.name || 'Bierliefhebber',
        role: user.role,
        lastActiveAt: new Date().toISOString(),
      });

      const signedCookieToken = createSignedSessionToken({
        uid: dbUser.id,
        email: dbUser.email,
        name: dbUser.name,
        emailVerified: user.emailVerified,
      });

      setSessionCookie(res, req, signedCookieToken);

      res.json({
        authenticated: true,
        user: {
          id: dbUser.id,
          email: dbUser.email,
          name: dbUser.name,
          role: user.role,
          emailVerified: user.emailVerified,
        },
      });
    } catch {
      res.status(500).json({ error: 'Kon sessie niet initialiseren.' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(res, req);
    res.json({ authenticated: false });
  });

  // Optioneel wachtwoord-hash endpoint / wachtwoord-instelling voor eigen domein accounts
  app.post('/api/auth/password/update', requireAuth, async (req, res) => {
    try {
      const authUser = req.authUser!;
      const { currentPassword, newPassword } = req.body as {
        currentPassword?: string;
        newPassword?: string;
      };

      if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
        res.status(400).json({
          error: 'Nieuw wachtwoord moet minimaal 8 tekens bevatten.',
        });
        return;
      }

      const existing = await centralDb.getUserById(authUser.uid);
      if (existing?.passwordHash) {
        const valid = await verifyPassword(currentPassword || '', existing.passwordHash);
        if (!valid) {
          res.status(403).json({ error: 'Huidig wachtwoord komt niet overeen.' });
          return;
        }
      }

      const passwordHash = await hashPassword(newPassword);
      await centralDb.upsertUser({
        id: authUser.uid,
        email: authUser.email,
        name: authUser.name,
        role: authUser.role,
        passwordHash,
      });

      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Wachtwoord bijwerken mislukt.',
      });
    }
  });

  // ==========================================================================
  // 3. GEBRUIKERS-ENDPOINTS (Anti-IDOR: identiteit ALTIJD uit req.authUser.uid)
  // ==========================================================================
  app.get('/api/me', requireAuth, async (req, res) => {
    const authUser = req.authUser!;
    // Zorg dat eventuele eerdere accounts met hetzelfde e-mailadres direct worden samengevoegd
    const profile = await centralDb.upsertUser({
      id: authUser.uid,
      email: authUser.email,
      name: authUser.name || 'Bierliefhebber',
      role: authUser.role,
      lastActiveAt: new Date().toISOString(),
    });
    const records = await centralDb.getUserRecords(profile.id);
    const foreignRecordIds = await centralDb.getForeignRecordIds(profile.id);
    res.json({
      user: {
        id: profile.id,
        email: profile.email || authUser.email,
        name: profile.name || authUser.name,
        googleName: profile.googleName,
        role: profile.role || authUser.role,
        avatarUrl: profile.avatarUrl,
        settings: profile.settings || {},
        createdAt: profile.createdAt,
      },
      records,
      foreignRecordIds,
    });
  });

  app.put('/api/me/profile', requireAuth, async (req, res) => {
    const authUser = req.authUser!;
    const body = (req.body || {}) as Record<string, unknown>;
    // Negeer elke eventuele body.userId of body.role om IDOR & privilege escalation te voorkomen
    const updated = await centralDb.upsertUser({
      id: authUser.uid,
      email: authUser.email,
      name: sanitizeServerString(body.name, 100, authUser.name || 'Bierliefhebber'),
      role: authUser.role,
      avatarUrl: sanitizeServerImageUrl(body.avatarUrl),
      settings: body.settings ? sanitizeServerUserSettings(body.settings) : undefined,
    });
    res.json({
      user: {
        id: updated.id,
        email: updated.email,
        name: updated.name,
        googleName: updated.googleName,
        role: updated.role,
        avatarUrl: updated.avatarUrl,
        settings: updated.settings,
        createdAt: updated.createdAt,
      },
    });
  });

  app.post('/api/me/records/sync', requireAuth, async (req, res) => {
    try {
      const authUser = req.authUser!;
      const body = (req.body || {}) as Record<string, unknown>;
      const authProfile = authUser.email
        ? await centralDb.getUserByEmail(authUser.email)
        : await centralDb.getUserById(authUser.uid);
      const effectiveAuthUid = authProfile?.id || authUser.uid;
      const isAdmin =
        authUser.role === 'admin' ||
        authProfile?.role === 'admin' ||
        isVerifiedAdminEmail(authUser.email, true);

      const requestedTargetId =
        typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';

      let targetUid = effectiveAuthUid;
      let syncMeta: { email?: string; name?: string; role?: 'admin' | 'user' } = {
        email: authUser.email,
        name: authUser.name,
        role: authUser.role,
      };

      // Als er voor een andere gebruiker gesynchroniseerd wordt (bijv. Admin "Bekijk als gebruiker"):
      // sta dit uitsluitend toe voor de Admin en geef NOOIT het admin e-mailadres mee aan dat andere account!
      if (
        requestedTargetId &&
        requestedTargetId !== authUser.uid &&
        requestedTargetId !== effectiveAuthUid
      ) {
        if (!isAdmin) {
          res.status(403).json({
            error: 'Geen rechten om gegevens van een andere gebruiker te synchroniseren.',
          });
          return;
        }
        targetUid = requestedTargetId;
        const targetProfile = await centralDb.getUserById(requestedTargetId);
        const targetEmailFromBody =
          typeof body.targetUserEmail === 'string' ? body.targetUserEmail.trim() : '';
        const targetNameFromBody =
          typeof body.targetUserName === 'string' ? body.targetUserName.trim() : '';
        syncMeta = {
          email: targetProfile?.email || targetEmailFromBody || undefined,
          name: targetProfile?.name || targetNameFromBody || 'Bierliefhebber',
          role: targetProfile?.role || 'user',
        };
      }

      await centralDb.syncUserCollections(
        targetUid,
        {
          categories: Array.isArray(body.categories) ? body.categories : undefined,
          beers: Array.isArray(body.beers) ? body.beers : undefined,
          tastings: Array.isArray(body.tastings) ? body.tastings : undefined,
          glasses: Array.isArray(body.glasses) ? body.glasses : undefined,
          pubDeals: Array.isArray(body.pubDeals) ? body.pubDeals : undefined,
          sessions: Array.isArray(body.sessions) ? body.sessions : undefined,
          pubCrawls: Array.isArray(body.pubCrawls) ? body.pubCrawls : undefined,
          guinnessSplits: Array.isArray(body.guinnessSplits) ? body.guinnessSplits : undefined,
        },
        syncMeta
      );
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Synchroniseren met database mislukt.',
      });
    }
  });

  app.delete('/api/me/records/:type/:id', requireAuth, async (req, res) => {
    try {
      const authUser = req.authUser!;
      const profile = authUser.email
        ? await centralDb.getUserByEmail(authUser.email)
        : await centralDb.getUserById(authUser.uid);
      const effectiveUid = profile?.id || authUser.uid;
      const isAdmin =
        authUser.role === 'admin' ||
        profile?.role === 'admin' ||
        isVerifiedAdminEmail(authUser.email, true);

      const requestedTargetId =
        typeof req.query.targetUserId === 'string' ? req.query.targetUserId.trim() : '';
      let targetUid = effectiveUid;
      if (
        requestedTargetId &&
        requestedTargetId !== authUser.uid &&
        requestedTargetId !== effectiveUid
      ) {
        if (!isAdmin) {
          res.status(403).json({ error: 'Geen rechten om dit item te verwijderen.' });
          return;
        }
        targetUid = requestedTargetId;
      }

      await centralDb.deleteUserRecord(targetUid, req.params.type, req.params.id);
      res.json({ ok: true });
    } catch {
      res.status(400).json({ error: 'Kon item niet verwijderen uit database.' });
    }
  });

  app.delete('/api/me/records', requireAuth, async (req, res) => {
    try {
      const authUser = req.authUser!;
      const profile = authUser.email
        ? await centralDb.getUserByEmail(authUser.email)
        : await centralDb.getUserById(authUser.uid);
      const effectiveUid = profile?.id || authUser.uid;
      const isAdmin =
        authUser.role === 'admin' ||
        profile?.role === 'admin' ||
        isVerifiedAdminEmail(authUser.email, true);

      const requestedTargetId =
        typeof req.query.targetUserId === 'string' ? req.query.targetUserId.trim() : '';
      let targetUid = effectiveUid;
      if (
        requestedTargetId &&
        requestedTargetId !== authUser.uid &&
        requestedTargetId !== effectiveUid
      ) {
        if (!isAdmin) {
          res.status(403).json({ error: 'Geen rechten om gegevens van een ander te wissen.' });
          return;
        }
        targetUid = requestedTargetId;
      }

      await centralDb.clearUserCollections(targetUid);
      res.json({ ok: true });
    } catch {
      res.status(400).json({ error: 'Kon gegevens niet wissen uit database.' });
    }
  });

  // AVG / GDPR Recht op vergetelheid: volledig verwijderen van het eigen account en alle gegevens
  app.delete('/api/me/account', requireAuth, async (req, res) => {
    try {
      const authUser = req.authUser!;
      const profile = authUser.email
        ? await centralDb.getUserByEmail(authUser.email)
        : await centralDb.getUserById(authUser.uid);
      const effectiveUid = profile?.id || authUser.uid;

      await centralDb.deleteUserAccount(effectiveUid);
      if (authUser.uid && authUser.uid !== effectiveUid) {
        await centralDb.deleteUserAccount(authUser.uid);
      }
      clearSessionCookie(res, req);
      res.json({ ok: true, deleted: true });
    } catch {
      res.status(500).json({ error: 'Kon account niet volledig verwijderen uit de database.' });
    }
  });

  // ==========================================================================
  // 3A. VRIENDEN & DELEN API
  // ==========================================================================
  app.get('/api/friends', requireAuth, async (req, res) => {
    try {
      const authUser = req.authUser!;
      let profile = authUser.email
        ? await centralDb.getUserByEmail(authUser.email)
        : await centralDb.getUserById(authUser.uid);
      if (!profile) {
        profile = await centralDb.upsertUser({
          id: authUser.uid,
          email: authUser.email,
          name: authUser.name || 'Bierliefhebber',
          role: authUser.role,
          lastActiveAt: new Date().toISOString(),
        });
      }
      const effectiveUid = profile?.id || authUser.uid;
      const friends = await centralDb.getFriendsForUser(effectiveUid);
      res.json({ friends });
    } catch {
      res.status(500).json({ error: 'Kon vriendenlijst niet ophalen.' });
    }
  });

  app.post('/api/friends/accept', requireAuth, async (req, res) => {
    try {
      const authUser = req.authUser!;
      let profile = authUser.email
        ? await centralDb.getUserByEmail(authUser.email)
        : await centralDb.getUserById(authUser.uid);
      if (!profile) {
        profile = await centralDb.upsertUser({
          id: authUser.uid,
          email: authUser.email,
          name: authUser.name || 'Bierliefhebber',
          role: authUser.role,
          lastActiveAt: new Date().toISOString(),
        });
      }
      const effectiveUid = profile?.id || authUser.uid;
      const { inviteCode, friendId } = (req.body || {}) as {
        inviteCode?: string;
        friendId?: string;
      };
      const target = (inviteCode || friendId || '').trim();
      if (!target) {
        res.status(400).json({ error: 'Geen uitnodiging of vriend gekozen.' });
        return;
      }
      const result = await centralDb.addFriendship(effectiveUid, target);
      if (!result.success) {
        res.status(400).json({ error: result.message });
        return;
      }
      res.json({
        ok: true,
        message: result.message,
        friend: result.friend
          ? {
              id: result.friend.id,
              name: result.friend.name,
              email: result.friend.email,
              avatarUrl: result.friend.avatarUrl,
              beerCount: 0,
              tastingCount: 0,
              connectedAt: new Date().toISOString(),
            }
          : undefined,
      });
    } catch {
      res.status(500).json({ error: 'Kon vriend niet toevoegen.' });
    }
  });

  app.delete('/api/friends/:friendId', requireAuth, async (req, res) => {
    try {
      const authUser = req.authUser!;
      const profile = authUser.email
        ? await centralDb.getUserByEmail(authUser.email)
        : await centralDb.getUserById(authUser.uid);
      const effectiveUid = profile?.id || authUser.uid;
      await centralDb.removeFriendship(effectiveUid, req.params.friendId);
      res.json({ ok: true });
    } catch {
      res.status(400).json({ error: 'Kon vriend niet verwijderen.' });
    }
  });

  app.get('/api/friends/:friendId/records', requireAuth, async (req, res) => {
    try {
      const authUser = req.authUser!;
      const profile = authUser.email
        ? await centralDb.getUserByEmail(authUser.email)
        : await centralDb.getUserById(authUser.uid);
      const effectiveUid = profile?.id || authUser.uid;
      const data = await centralDb.getFriendRecords(effectiveUid, req.params.friendId);
      if (!data) {
        res.status(403).json({ error: 'Je bent nog geen vrienden met deze gebruiker.' });
        return;
      }
      res.json({
        friend: {
          id: data.friend.id,
          name: data.friend.name,
          email: data.friend.email,
          avatarUrl: data.friend.avatarUrl,
        },
        records: data.records,
      });
    } catch {
      res.status(500).json({ error: 'Kon vrienden-collectie niet ophalen.' });
    }
  });

  // ==========================================================================
  // 3A.0 GUINNESS SPLIT THE G SCOREBORD API (Alleen eigen pogingen + vrienden)
  // ==========================================================================
  app.get('/api/guinness-splits/leaderboard', requireAuth, async (req, res) => {
    try {
      const authUser = req.authUser!;
      const profile = authUser.email
        ? await centralDb.getUserByEmail(authUser.email)
        : await centralDb.getUserById(authUser.uid);
      const effectiveUid = profile?.id || authUser.uid;
      const leaderboard = await centralDb.getGuinnessSplitLeaderboard(effectiveUid);
      res.json({ leaderboard });
    } catch {
      res.status(500).json({ error: 'Kon het Split the G scorebord niet ophalen.' });
    }
  });

  // ==========================================================================
  // 3A.1 KROEGENTOCHT DELEN & GENEREREN API
  // ==========================================================================
  app.post('/api/pub-crawls/share', requireAuth, async (req, res) => {
    try {
      const authUser = req.authUser!;
      const profile = authUser.email
        ? await centralDb.getUserByEmail(authUser.email)
        : await centralDb.getUserById(authUser.uid);
      const effectiveUid = profile?.id || authUser.uid;

      const { friendId, friendIds, pubCrawl } = (req.body || {}) as {
        friendId?: string;
        friendIds?: string[];
        pubCrawl?: Record<string, unknown>;
      };

      const targetIds = Array.from(
        new Set(
          [
            ...(typeof friendId === 'string' && friendId.trim() ? [friendId.trim()] : []),
            ...(Array.isArray(friendIds)
              ? friendIds
                  .filter((id): id is string => typeof id === 'string' && Boolean(id.trim()))
                  .map((id) => id.trim())
              : []),
          ].slice(0, 25)
        )
      );

      if (targetIds.length === 0 || !pubCrawl || typeof pubCrawl !== 'object') {
        res.status(400).json({ error: 'Kies minimaal één vriend en een geldige kroegentocht om te delen.' });
        return;
      }

      if (targetIds.length === 1) {
        const result = await centralDb.sharePubCrawlWithFriend(effectiveUid, targetIds[0], pubCrawl);
        if (!result.success) {
          res.status(400).json({ error: result.message });
          return;
        }
        res.json({
          ok: true,
          message: result.message,
          invite: result.invite,
          sharedCrawl: result.sharedCrawl,
        });
        return;
      }

      let sentCount = 0;
      const errors: string[] = [];
      for (const fid of targetIds) {
        const result = await centralDb.sharePubCrawlWithFriend(effectiveUid, fid, pubCrawl);
        if (result.success) {
          sentCount += 1;
        } else {
          errors.push(result.message);
        }
      }

      if (sentCount === 0) {
        res.status(400).json({ error: errors[0] || 'Kon geen uitnodigingen versturen.' });
        return;
      }

      res.json({
        ok: true,
        sentCount,
        message: `Kroegentocht-uitnodiging verstuurd naar ${sentCount} ${sentCount === 1 ? 'vriend' : 'vrienden'}! Zij krijgen een melding om deze te accepteren of af te wijzen.`,
      });
    } catch {
      res.status(500).json({ error: 'Kon kroegentocht niet delen met je vrienden.' });
    }
  });

  app.get('/api/pub-crawls/invites', requireAuth, async (req, res) => {
    try {
      const authUser = req.authUser!;
      const profile = authUser.email
        ? await centralDb.getUserByEmail(authUser.email)
        : await centralDb.getUserById(authUser.uid);
      const effectiveUid = profile?.id || authUser.uid;
      const invites = await centralDb.getPendingPubCrawlInvites(effectiveUid);
      res.json({ invites });
    } catch {
      res.status(500).json({ error: 'Kon kroegentocht-uitnodigingen niet ophalen.' });
    }
  });

  app.post('/api/pub-crawls/invites/:inviteId/respond', requireAuth, async (req, res) => {
    try {
      const authUser = req.authUser!;
      const profile = authUser.email
        ? await centralDb.getUserByEmail(authUser.email)
        : await centralDb.getUserById(authUser.uid);
      const effectiveUid = profile?.id || authUser.uid;

      const { decision } = (req.body || {}) as { decision?: string };
      if (decision !== 'accepted' && decision !== 'declined') {
        res.status(400).json({ error: 'Ongeldige keuze. Kies accepteren of afwijzen.' });
        return;
      }

      const result = await centralDb.respondToPubCrawlInvite(
        effectiveUid,
        req.params.inviteId,
        decision
      );
      if (!result.success) {
        res.status(400).json({ error: result.message });
        return;
      }

      res.json({
        ok: true,
        decision: result.decision,
        pubCrawl: result.pubCrawl,
        message: result.message,
      });
    } catch {
      res.status(500).json({ error: 'Kon uitnodiging niet verwerken.' });
    }
  });

  // In-app wandelroute & Nederlandse routebeschrijving (OpenStreetMap Nominatim + OSRM Foot)
  app.post('/api/pub-crawls/route', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        city?: string;
        stops?: Array<{
          id?: string;
          pubName?: string;
          address?: string;
          city?: string;
          specialty?: string;
          recommendedBeer?: string;
          notes?: string;
          lat?: number;
          lng?: number;
        }>;
        userLocation?: { lat?: number; lng?: number } | null;
      };

      const city = sanitizeServerString(body.city, 100, 'Nederland');
      const rawStops = Array.isArray(body.stops) ? body.stops.slice(0, 15) : [];
      if (rawStops.length === 0) {
        res.status(400).json({ error: 'Geen kroegen opgegeven voor de routebeschrijving.' });
        return;
      }

      const hasValidUserLoc =
        Boolean(body.userLocation) &&
        typeof body.userLocation?.lat === 'number' &&
        typeof body.userLocation?.lng === 'number' &&
        Number.isFinite(body.userLocation.lat) &&
        Number.isFinite(body.userLocation.lng) &&
        Math.abs(body.userLocation.lat) <= 90 &&
        Math.abs(body.userLocation.lng) <= 180;

      // Helper om een query via Nominatim om te zetten in coördinaten
      const geocodeQuery = async (query: string): Promise<{ lat: number; lng: number } | null> => {
        try {
          const nomRes = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1`,
            {
              headers: {
                'User-Agent': 'Cervisium-KroegentochtRoute/1.0 (https://cervisium.nl)',
                Accept: 'application/json',
              },
              signal: AbortSignal.timeout(3500),
            }
          );
          if (!nomRes.ok) return null;
          const nomData = (await nomRes.json()) as Array<{ lat?: string; lon?: string }>;
          if (Array.isArray(nomData) && nomData.length > 0) {
            const lat = Number(nomData[0].lat);
            const lng = Number(nomData[0].lon);
            if (Number.isFinite(lat) && Number.isFinite(lng)) {
              return { lat, lng };
            }
          }
        } catch {
          // Negeer timeout
        }
        return null;
      };

      // Haversine afstand in meters
      const haversineMeters = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
        const R = 6371000;
        const toRad = (deg: number) => (deg * Math.PI) / 180;
        const dLat = toRad(lat2 - lat1);
        const dLng = toRad(lng2 - lng1);
        const a =
          Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
      };

      // Zoek zo nodig het centrum van de stad op als fallback
      let cityCenter: { lat: number; lng: number } | null = null;
      const missingCoordsCount = rawStops.filter(
        (s) => !(typeof s.lat === 'number' && typeof s.lng === 'number' && Number.isFinite(s.lat) && Number.isFinite(s.lng))
      ).length;

      if (missingCoordsCount > 0) {
        cityCenter = await geocodeQuery(`${city}, Nederland`);
      }

      const resolvedStops = [];
      for (let i = 0; i < rawStops.length; i++) {
        const s = rawStops[i];
        const pubName = sanitizeServerString(s.pubName, 140, `Stop ${i + 1}`);
        const address = sanitizeServerString(s.address, 200, `Centrum, ${city}`);
        const stopCity = sanitizeServerString(s.city, 100, city);

        let lat = typeof s.lat === 'number' && Number.isFinite(s.lat) ? s.lat : undefined;
        let lng = typeof s.lng === 'number' && Number.isFinite(s.lng) ? s.lng : undefined;

        if (lat === undefined || lng === undefined) {
          // Probeer eerst op kroegnaam + plaats, daarna op adres + plaats
          const foundByName = await geocodeQuery(`${pubName}, ${stopCity}`);
          if (foundByName) {
            lat = foundByName.lat;
            lng = foundByName.lng;
          } else if (address && !/^centrum/i.test(address)) {
            const foundByAddress = await geocodeQuery(`${address}, ${stopCity}`);
            if (foundByAddress) {
              lat = foundByAddress.lat;
              lng = foundByAddress.lng;
            }
          }
          if ((lat === undefined || lng === undefined) && cityCenter) {
            // Subtiele spreiding rond het centrum zodat pins niet op exact dezelfde pixel liggen
            const angle = (i / Math.max(1, rawStops.length)) * Math.PI * 2;
            lat = Number((cityCenter.lat + Math.cos(angle) * 0.0014).toFixed(6));
            lng = Number((cityCenter.lng + Math.sin(angle) * 0.002).toFixed(6));
          }
        }

        resolvedStops.push({
          id: sanitizeServerString(s.id, 128, `stop_${i + 1}`),
          pubName,
          address,
          city: stopCity,
          specialty: sanitizeServerString(s.specialty, 250),
          recommendedBeer: sanitizeServerString(s.recommendedBeer, 140),
          notes: sanitizeServerString(s.notes, 400),
          lat,
          lng,
        });
      }

      const waypoints: Array<{ name: string; lat: number; lng: number }> = [];
      if (hasValidUserLoc) {
        waypoints.push({
          name: 'Jouw huidige locatie',
          lat: body.userLocation!.lat!,
          lng: body.userLocation!.lng!,
        });
      }
      for (const st of resolvedStops) {
        if (typeof st.lat === 'number' && typeof st.lng === 'number') {
          waypoints.push({ name: st.pubName, lat: st.lat, lng: st.lng });
        }
      }

      // Helper om OSRM maneuvers te vertalen naar heldere Nederlandse loopinstructies
      const formatDutchStep = (
        maneuver: { type?: string; modifier?: string; exit?: number; bearing_after?: number },
        streetName: string,
        destinationName: string
      ): string => {
        const type = (maneuver.type || 'continue').toLowerCase();
        const mod = (maneuver.modifier || '').toLowerCase();
        const road = streetName ? ` ${streetName}` : '';
        const viaRoad = streetName ? ` via ${streetName}` : '';
        const ontoRoad = streetName ? ` naar ${streetName}` : '';

        const compassDir = (bearing?: number): string => {
          if (typeof bearing !== 'number' || !Number.isFinite(bearing)) return '';
          const dirs = ['noorden', 'noordoosten', 'oosten', 'zuidoosten', 'zuiden', 'zuidwesten', 'westen', 'noordwesten'];
          return ` richting het ${dirs[Math.round(bearing / 45) % 8]}`;
        };

        const turnText = (m: string): string => {
          switch (m) {
            case 'left':
              return `Sla linksaf${ontoRoad}`;
            case 'right':
              return `Sla rechtsaf${ontoRoad}`;
            case 'slight left':
              return `Houd links aan${ontoRoad}`;
            case 'slight right':
              return `Houd rechts aan${ontoRoad}`;
            case 'sharp left':
              return `Sla scherp linksaf${ontoRoad}`;
            case 'sharp right':
              return `Sla scherp rechtsaf${ontoRoad}`;
            case 'uturn':
              return `Keer om${viaRoad}`;
            case 'straight':
            default:
              return streetName ? `Loop rechtdoor op ${streetName}` : 'Loop rechtdoor';
          }
        };

        switch (type) {
          case 'depart':
            return `Vertrek${compassDir(maneuver.bearing_after)}${viaRoad}`;
          case 'arrive':
            return `Je bent aangekomen bij ${destinationName}`;
          case 'turn':
          case 'end of road':
          case 'fork':
          case 'off ramp':
          case 'on ramp':
            return turnText(mod);
          case 'roundabout':
          case 'rotary':
            return maneuver.exit
              ? `Neem op de rotonde de ${maneuver.exit}e afslag${ontoRoad}`
              : `Volg de rotonde${ontoRoad}`;
          case 'new name':
            return streetName ? `Vervolg je weg op ${streetName}` : 'Loop rechtdoor';
          case 'continue':
          default:
            if (mod && mod !== 'straight') return turnText(mod);
            return road ? `Volg${road}` : 'Loop rechtdoor';
        }
      };

      type RouteStepOut = {
        instruction: string;
        streetName: string;
        distanceMeters: number;
        durationSeconds: number;
        maneuverType: string;
        modifier?: string;
        location?: [number, number];
      };
      type RouteLegOut = {
        index: number;
        fromName: string;
        toName: string;
        distanceMeters: number;
        durationSeconds: number;
        geometry: Array<[number, number]>;
        steps: RouteStepOut[];
      };

      let routeGeometry: Array<[number, number]> = [];
      let routeLegs: RouteLegOut[] = [];
      let totalDistanceMeters = 0;
      let totalDurationSeconds = 0;
      let source: 'osrm' | 'fallback' = 'fallback';

      if (waypoints.length >= 2) {
        const coordString = waypoints.map((w) => `${w.lng},${w.lat}`).join(';');
        const osrmEndpoints = [
          `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${coordString}?overview=full&geometries=geojson&steps=true`,
          `https://router.project-osrm.org/route/v1/foot/${coordString}?overview=full&geometries=geojson&steps=true`,
        ];

        for (const endpoint of osrmEndpoints) {
          try {
            const osrmRes = await fetch(endpoint, {
              headers: {
                'User-Agent': 'Cervisium-KroegentochtRoute/1.0 (https://cervisium.nl)',
                Accept: 'application/json',
              },
              signal: AbortSignal.timeout(5500),
            });
            if (!osrmRes.ok) continue;
            const osrmData = (await osrmRes.json()) as {
              code?: string;
              routes?: Array<{
                distance?: number;
                duration?: number;
                geometry?: { coordinates?: Array<[number, number]> };
                legs?: Array<{
                  distance?: number;
                  duration?: number;
                  steps?: Array<{
                    distance?: number;
                    duration?: number;
                    name?: string;
                    geometry?: { coordinates?: Array<[number, number]> };
                    maneuver?: {
                      type?: string;
                      modifier?: string;
                      exit?: number;
                      bearing_after?: number;
                      location?: [number, number];
                    };
                  }>;
                }>;
              }>;
            };

            const bestRoute = osrmData.routes?.[0];
            if (!bestRoute || !Array.isArray(bestRoute.legs)) continue;

            routeGeometry = (bestRoute.geometry?.coordinates || []).map(
              ([lon, lat]) => [lat, lon] as [number, number]
            );
            totalDistanceMeters = Math.round(bestRoute.distance || 0);
            // Zorg voor realistische wandeltijd (ca. 4.8 km/u = 1.33 m/s) als OSRM auto-snelheid teruggeeft
            const rawDuration = Math.round(bestRoute.duration || 0);
            const walkingEstimate = Math.round(totalDistanceMeters / 1.33);
            totalDurationSeconds =
              rawDuration > 0 && rawDuration >= walkingEstimate * 0.65
                ? rawDuration
                : walkingEstimate;

            routeLegs = bestRoute.legs.map((leg, legIdx) => {
              const fromWp = waypoints[legIdx];
              const toWp = waypoints[legIdx + 1];
              const legDist = Math.round(leg.distance || 0);
              const legRawDur = Math.round(leg.duration || 0);
              const legWalkEst = Math.round(legDist / 1.33);
              const legDur =
                legRawDur > 0 && legRawDur >= legWalkEst * 0.65 ? legRawDur : legWalkEst;

              const legCoords: Array<[number, number]> = [];
              const steps: RouteStepOut[] = (leg.steps || []).map((st) => {
                const stepCoords = (st.geometry?.coordinates || []).map(
                  ([lon, lat]) => [lat, lon] as [number, number]
                );
                for (const pt of stepCoords) {
                  legCoords.push(pt);
                }
                const stDist = Math.round(st.distance || 0);
                const stRawDur = Math.round(st.duration || 0);
                const stWalkEst = Math.round(stDist / 1.33);
                const streetName = (st.name || '').trim();
                const man = st.maneuver || {};
                const loc =
                  Array.isArray(man.location) && man.location.length === 2
                    ? ([man.location[1], man.location[0]] as [number, number])
                    : undefined;

                return {
                  instruction: formatDutchStep(man, streetName, toWp?.name || 'bestemming'),
                  streetName,
                  distanceMeters: stDist,
                  durationSeconds:
                    stRawDur > 0 && stRawDur >= stWalkEst * 0.65 ? stRawDur : stWalkEst,
                  maneuverType: man.type || 'continue',
                  modifier: man.modifier,
                  location: loc,
                };
              });

              return {
                index: legIdx,
                fromName: fromWp?.name || `Stop ${legIdx + 1}`,
                toName: toWp?.name || `Stop ${legIdx + 2}`,
                distanceMeters: legDist,
                durationSeconds: legDur,
                geometry:
                  legCoords.length >= 2
                    ? legCoords
                    : fromWp && toWp
                    ? [
                        [fromWp.lat, fromWp.lng],
                        [toWp.lat, toWp.lng],
                      ]
                    : [],
                steps,
              };
            });

            source = 'osrm';
            break;
          } catch {
            // Probeer volgende OSRM server
          }
        }
      }

      // Fallback als OSRM tijdelijk niet bereikbaar is: rechte lijn met realistische loopafstand (x1.25 voor straten)
      if (source !== 'osrm' && waypoints.length >= 2) {
        routeGeometry = waypoints.map((w) => [w.lat, w.lng] as [number, number]);
        routeLegs = [];
        totalDistanceMeters = 0;
        totalDurationSeconds = 0;
        for (let i = 0; i < waypoints.length - 1; i++) {
          const fromWp = waypoints[i];
          const toWp = waypoints[i + 1];
          const straightMeters = haversineMeters(fromWp.lat, fromWp.lng, toWp.lat, toWp.lng);
          const estMeters = Math.round(straightMeters * 1.25);
          const estSeconds = Math.max(60, Math.round(estMeters / 1.33));
          totalDistanceMeters += estMeters;
          totalDurationSeconds += estSeconds;
          routeLegs.push({
            index: i,
            fromName: fromWp.name,
            toName: toWp.name,
            distanceMeters: estMeters,
            durationSeconds: estSeconds,
            geometry: [
              [fromWp.lat, fromWp.lng],
              [toWp.lat, toWp.lng],
            ],
            steps: [
              {
                instruction: `Loop vanaf ${fromWp.name} richting ${toWp.name}`,
                streetName: '',
                distanceMeters: estMeters,
                durationSeconds: estSeconds,
                maneuverType: 'depart',
                location: [fromWp.lat, fromWp.lng],
              },
              {
                instruction: `Je bent aangekomen bij ${toWp.name}`,
                streetName: '',
                distanceMeters: 0,
                durationSeconds: 0,
                maneuverType: 'arrive',
                location: [toWp.lat, toWp.lng],
              },
            ],
          });
        }
      }

      res.json({
        stops: resolvedStops,
        geometry: routeGeometry,
        totalDistanceMeters,
        totalDurationSeconds,
        legs: routeLegs,
        startsFromUserLocation: hasValidUserLoc,
        source,
      });
    } catch {
      res.status(500).json({ error: 'Kon de wandelroute niet berekenen.' });
    }
  });

  // 100% Open-Source & Gratis Straatbeeld (Panoramax + KartaView + Wikimedia Commons)
  app.get('/api/pub-crawls/street-view', async (req, res) => {
    try {
      let lat = Number(req.query.lat);
      let lng = Number(req.query.lng);
      const pubName = sanitizeServerString(req.query.pubName, 140, 'Kroeg');
      const city = sanitizeServerString(req.query.city, 100, 'Nederland');

      const hasCoords =
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        Math.abs(lat) <= 90 &&
        Math.abs(lng) <= 180 &&
        !(lat === 0 && lng === 0);

      if (!hasCoords) {
        try {
          const nomRes = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
              `${pubName}, ${city}`
            )}&limit=1`,
            {
              headers: {
                'User-Agent': 'Cervisium-OpenStreetView/1.0 (https://cervisium.nl)',
                Accept: 'application/json',
              },
              signal: AbortSignal.timeout(3500),
            }
          );
          if (nomRes.ok) {
            const nomData = (await nomRes.json()) as Array<{ lat?: string; lon?: string }>;
            if (Array.isArray(nomData) && nomData.length > 0) {
              lat = Number(nomData[0].lat);
              lng = Number(nomData[0].lon);
            }
          }
        } catch {
          // Negeer geocode timeout
        }
      }

      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        res.status(400).json({ error: 'Geen geldige locatie gevonden voor straatbeeld.' });
        return;
      }

      const haversineMeters = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
        const R = 6371000;
        const toRad = (deg: number) => (deg * Math.PI) / 180;
        const dLat = toRad(lat2 - lat1);
        const dLng = toRad(lng2 - lng1);
        const a =
          Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
      };

      type OpenStreetPhoto = {
        id: string;
        source: 'Panoramax' | 'KartaView' | 'Wikimedia Commons';
        imageUrl: string;
        thumbUrl: string;
        lat: number;
        lng: number;
        distanceMeters: number;
        heading?: number;
        is360: boolean;
        capturedAt?: string;
        author?: string;
        title?: string;
        viewerUrl: string;
      };

      // 1. Panoramax (Open-source STAC street-level imagery & 360° panoramas, 100% gratis)
      const fetchPanoramax = async (): Promise<OpenStreetPhoto[]> => {
        const tryBox = async (dLat: number, dLng: number): Promise<OpenStreetPhoto[]> => {
          const bbox = `${(lng - dLng).toFixed(6)},${(lat - dLat).toFixed(6)},${(
            lng + dLng
          ).toFixed(6)},${(lat + dLat).toFixed(6)}`;
          const pRes = await fetch(
            `https://api.panoramax.xyz/api/search?bbox=${encodeURIComponent(bbox)}&limit=12`,
            {
              headers: {
                'User-Agent': 'Cervisium-OpenStreetView/1.0 (https://cervisium.nl)',
                Accept: 'application/geo+json, application/json',
              },
              signal: AbortSignal.timeout(4000),
            }
          );
          if (!pRes.ok) return [];
          const pJson = (await pRes.json()) as {
            features?: Array<{
              id?: string;
              geometry?: { coordinates?: [number, number] };
              properties?: Record<string, unknown>;
              assets?: {
                hd?: { href?: string };
                sd?: { href?: string };
                thumb?: { href?: string };
              };
            }>;
          };

          const items: OpenStreetPhoto[] = [];
          for (const feat of pJson.features || []) {
            const coords = feat.geometry?.coordinates;
            if (!Array.isArray(coords) || coords.length < 2) continue;
            const pLng = Number(coords[0]);
            const pLat = Number(coords[1]);
            if (!Number.isFinite(pLat) || !Number.isFinite(pLng)) continue;

            const imageUrl = feat.assets?.sd?.href || feat.assets?.hd?.href || feat.assets?.thumb?.href;
            const thumbUrl = feat.assets?.thumb?.href || feat.assets?.sd?.href || imageUrl;
            if (!imageUrl || !imageUrl.startsWith('http')) continue;

            const props = feat.properties || {};
            const interior = props['pers:interior_orientation'] as
              | { field_of_view?: number }
              | undefined;
            const fov = Number(interior?.field_of_view ?? 0);
            const pType = String(props['panoramax:type'] || props['geovisio:image_type'] || '').toLowerCase();
            const is360 = fov >= 340 || pType === 'equirectangular';

            const rawAzimuth =
              props['view:azimuth'] ?? props['pers:azimuth'] ?? props['exif:GPSImgDirection'];
            const heading =
              typeof rawAzimuth === 'number' && Number.isFinite(rawAzimuth)
                ? Math.round(((rawAzimuth % 360) + 360) % 360)
                : undefined;

            const providers = props.providers as Array<{ name?: string }> | undefined;
            const author = providers?.[0]?.name ? sanitizeServerString(providers[0].name, 80) : undefined;
            const capturedAt =
              typeof props.datetime === 'string' ? props.datetime : undefined;
            const picId = String(feat.id || `${pLat}_${pLng}`);

            items.push({
              id: `panoramax_${picId}`,
              source: 'Panoramax',
              imageUrl,
              thumbUrl: thumbUrl || imageUrl,
              lat: pLat,
              lng: pLng,
              distanceMeters: haversineMeters(lat, lng, pLat, pLng),
              heading,
              is360,
              capturedAt,
              author,
              viewerUrl: `https://api.panoramax.xyz/#focus=pic&pic=${encodeURIComponent(picId)}`,
            });
          }
          return items;
        };

        try {
          const close = await tryBox(0.0014, 0.0022);
          if (close.length > 0) return close;
          return await tryBox(0.0032, 0.0048);
        } catch {
          return [];
        }
      };

      // 2. KartaView / OpenStreetCam (Open-source street-level imagery, 100% gratis)
      const fetchKartaView = async (): Promise<OpenStreetPhoto[]> => {
        try {
          const kvUrl = `https://api.openstreetcam.org/2.0/photo/?lat=${lat.toFixed(
            6
          )}&lng=${lng.toFixed(6)}&radius=280&zoomLevel=16&itemsPerPage=10`;
          const kvRes = await fetch(kvUrl, {
            headers: {
              'User-Agent': 'Cervisium-OpenStreetView/1.0 (https://cervisium.nl)',
              Accept: 'application/json',
            },
            signal: AbortSignal.timeout(4000),
          });
          if (!kvRes.ok) return [];
          const kvJson = (await kvRes.json()) as {
            result?: {
              data?: Array<{
                id?: string | number;
                lat?: string | number;
                lng?: string | number;
                heading?: string | number;
                shotDate?: string;
                dateAdded?: string;
                username?: string;
                sequenceId?: string | number;
                sequenceIndex?: string | number;
                projection?: string;
                fileurlProc?: string;
                fileurlLTh?: string;
                fileurlTh?: string;
              }>;
            };
          };

          const items: OpenStreetPhoto[] = [];
          for (const row of kvJson.result?.data || []) {
            const pLat = Number(row.lat);
            const pLng = Number(row.lng);
            if (!Number.isFinite(pLat) || !Number.isFinite(pLng)) continue;
            const imageUrl = row.fileurlLTh || row.fileurlProc || row.fileurlTh;
            const thumbUrl = row.fileurlTh || row.fileurlLTh || imageUrl;
            if (!imageUrl || !imageUrl.startsWith('http')) continue;

            const rawHeading = Number(row.heading);
            const heading = Number.isFinite(rawHeading)
              ? Math.round(((rawHeading % 360) + 360) % 360)
              : undefined;
            const proj = String(row.projection || '').toUpperCase();
            const is360 = proj.includes('EQUI') || proj.includes('SPHERE');

            const viewerUrl =
              row.sequenceId && row.sequenceIndex !== undefined
                ? `https://kartaview.org/details/${row.sequenceId}/${row.sequenceIndex}`
                : `https://kartaview.org/map/@${pLat},${pLng},18z`;

            items.push({
              id: `kartaview_${row.id || `${pLat}_${pLng}`}`,
              source: 'KartaView',
              imageUrl,
              thumbUrl: thumbUrl || imageUrl,
              lat: pLat,
              lng: pLng,
              distanceMeters: haversineMeters(lat, lng, pLat, pLng),
              heading,
              is360,
              capturedAt: row.shotDate || row.dateAdded,
              author: row.username ? sanitizeServerString(row.username, 80) : undefined,
              viewerUrl,
            });
          }
          return items;
        } catch {
          return [];
        }
      };

      // 3. Wikimedia Commons Geosearch (Gratis open-license foto's van straten & gebouwen in de buurt)
      const fetchWikimedia = async (): Promise<OpenStreetPhoto[]> => {
        try {
          const wmUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=geosearch&ggscoord=${lat.toFixed(
            6
          )}|${lng.toFixed(
            6
          )}&ggsradius=320&ggsnamespace=6&ggslimit=10&prop=imageinfo|coordinates&iiprop=url|timestamp|extmetadata&iiurlwidth=1280&format=json`;
          const wmRes = await fetch(wmUrl, {
            headers: {
              'User-Agent': 'Cervisium-OpenStreetView/1.0 (https://cervisium.nl)',
              Accept: 'application/json',
            },
            signal: AbortSignal.timeout(4000),
          });
          if (!wmRes.ok) return [];
          const wmJson = (await wmRes.json()) as {
            query?: {
              pages?: Record<
                string,
                {
                  pageid?: number;
                  title?: string;
                  coordinates?: Array<{ lat?: number; lon?: number }>;
                  imageinfo?: Array<{
                    url?: string;
                    thumburl?: string;
                    descriptionurl?: string;
                    timestamp?: string;
                    extmetadata?: {
                      Artist?: { value?: string };
                    };
                  }>;
                }
              >;
            };
          };

          const items: OpenStreetPhoto[] = [];
          const pages = Object.values(wmJson.query?.pages || {});
          for (const page of pages) {
            const titleRaw = String(page.title || '');
            if (!/\.(jpe?g|png|webp)$/i.test(titleRaw)) continue;
            const info = page.imageinfo?.[0];
            const imageUrl = info?.thumburl || info?.url;
            if (!imageUrl || !imageUrl.startsWith('http')) continue;

            const pLat = Number(page.coordinates?.[0]?.lat ?? lat);
            const pLng = Number(page.coordinates?.[0]?.lon ?? lng);
            const cleanTitle = titleRaw
              .replace(/^File:/i, '')
              .replace(/\.(jpe?g|png|webp)$/i, '')
              .replace(/_/g, ' ')
              .trim();
            const rawArtist = String(info?.extmetadata?.Artist?.value || '')
              .replace(/<[^>]+>/g, '')
              .replace(/\s+/g, ' ')
              .trim();

            items.push({
              id: `wikimedia_${page.pageid || cleanTitle}`,
              source: 'Wikimedia Commons',
              imageUrl,
              thumbUrl: info?.thumburl || imageUrl,
              lat: Number.isFinite(pLat) ? pLat : lat,
              lng: Number.isFinite(pLng) ? pLng : lng,
              distanceMeters: haversineMeters(
                lat,
                lng,
                Number.isFinite(pLat) ? pLat : lat,
                Number.isFinite(pLng) ? pLng : lng
              ),
              is360: false,
              capturedAt: info?.timestamp,
              author: rawArtist ? sanitizeServerString(rawArtist, 80) : undefined,
              title: sanitizeServerString(cleanTitle, 120),
              viewerUrl:
                info?.descriptionurl ||
                `https://commons.wikimedia.org/wiki/${encodeURIComponent(titleRaw)}`,
            });
          }
          return items;
        } catch {
          return [];
        }
      };

      const [panoramaxPhotos, kartaviewPhotos, wikimediaPhotos] = await Promise.all([
        fetchPanoramax(),
        fetchKartaView(),
        fetchWikimedia(),
      ]);

      // Prioriteer echte 360° & straatbeeld-opnames (Panoramax & KartaView) dicht bij de kroeg, daarna Wikimedia foto's
      const streetLevel = [...panoramaxPhotos, ...kartaviewPhotos].sort((a, b) => {
        if (a.is360 !== b.is360 && Math.abs(a.distanceMeters - b.distanceMeters) < 60) {
          return a.is360 ? -1 : 1;
        }
        return a.distanceMeters - b.distanceMeters;
      });
      const landmarkPhotos = [...wikimediaPhotos].sort(
        (a, b) => a.distanceMeters - b.distanceMeters
      );

      // Combineer tot max 12 unieke opnames
      const combined: OpenStreetPhoto[] = [];
      const seenUrls = new Set<string>();
      for (const photo of [...streetLevel.slice(0, 8), ...landmarkPhotos.slice(0, 6)]) {
        if (seenUrls.has(photo.imageUrl)) continue;
        seenUrls.add(photo.imageUrl);
        combined.push(photo);
        if (combined.length >= 12) break;
      }

      res.json({
        lat,
        lng,
        pubName,
        city,
        photos: combined,
        openStreetMapUrl: `https://www.openstreetmap.org/?mlat=${lat.toFixed(
          6
        )}&mlon=${lng.toFixed(6)}#map=18/${lat.toFixed(6)}/${lng.toFixed(6)}`,
        panoramaxUrl: `https://api.panoramax.xyz/#focus=map&map=18/${lat.toFixed(
          6
        )}/${lng.toFixed(6)}`,
        kartaviewUrl: `https://kartaview.org/map/@${lat.toFixed(6)},${lng.toFixed(6)},18z`,
      });
    } catch {
      res.status(500).json({ error: 'Kon open-source straatbeeld niet ophalen.' });
    }
  });

  app.post('/api/pub-crawls/generate', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        city?: string;
        stopCount?: number;
        theme?: string;
        excludePubNames?: string[];
      };
      const rawCity = sanitizeServerString(body.city, 80).trim();
      if (!rawCity) {
        res.status(400).json({ error: 'Vul een stad of dorp in.' });
        return;
      }
      const stopCount = Math.min(8, Math.max(2, Number(body.stopCount) || 4));
      const theme = sanitizeServerString(body.theme, 60, 'mix');
      const excludedSet = new Set(
        (Array.isArray(body.excludePubNames) ? body.excludePubNames : [])
          .slice(0, 40)
          .map((n) => sanitizeServerString(n, 120).trim().toLowerCase())
          .filter(Boolean)
      );

      // Zoek echte kroegen/cafés in de opgegeven stad of het dorp via OpenStreetMap Nominatim + Overpass API
      let centerLat: number | undefined;
      let centerLng: number | undefined;
      let resolvedPlaceName = rawCity;

      try {
        const nomRes = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
            `${rawCity}, Nederland`
          )}&limit=1`,
          {
            headers: {
              'User-Agent': 'Cervisium-KroegentochtPlanner/1.0 (https://cervisium.nl)',
              Accept: 'application/json',
            },
            signal: AbortSignal.timeout(4500),
          }
        );
        if (nomRes.ok) {
          const nomData = (await nomRes.json()) as Array<{
            lat?: string;
            lon?: string;
            display_name?: string;
          }>;
          if (Array.isArray(nomData) && nomData.length > 0) {
            const first = nomData[0];
            const parsedLat = Number(first.lat);
            const parsedLng = Number(first.lon);
            if (Number.isFinite(parsedLat) && Number.isFinite(parsedLng)) {
              centerLat = parsedLat;
              centerLng = parsedLng;
            }
            if (first.display_name) {
              const firstPart = first.display_name.split(',')[0]?.trim();
              if (firstPart) resolvedPlaceName = firstPart;
            }
          }
        }
      } catch {
        // Negeer netwerkfout bij Nominatim en val terug op lokale database
      }

      interface OsmPubCandidate {
        pubName: string;
        address: string;
        specialty: string;
        recommendedBeer: string;
        lat?: number;
        lng?: number;
        score: number;
      }

      const osmPubs: OsmPubCandidate[] = [];

      if (centerLat !== undefined && centerLng !== undefined) {
        try {
          const overpassQuery = `[out:json][timeout:6];(node["amenity"~"pub|bar|cafe|biergarten"](around:3000,${centerLat},${centerLng});way["amenity"~"pub|bar|cafe|biergarten"](around:3000,${centerLat},${centerLng});node["craft"="brewery"](around:4000,${centerLat},${centerLng});way["craft"="brewery"](around:4000,${centerLat},${centerLng}););out center 120;`;
          const ovRes = await fetch('https://overpass-api.de/api/interpreter', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `data=${encodeURIComponent(overpassQuery)}`,
            signal: AbortSignal.timeout(6500),
          });
          if (ovRes.ok) {
            const ovData = (await ovRes.json()) as {
              elements?: Array<{
                lat?: number;
                lon?: number;
                center?: { lat?: number; lon?: number };
                tags?: Record<string, string>;
              }>;
            };
            const seenNames = new Set<string>();
            for (const el of ovData.elements || []) {
              const tags = el.tags || {};
              const name = (tags.name || '').trim();
              if (!name || name.length < 2) continue;
              const lowerName = name.toLowerCase();
              // Filter koffietentjes/bakkerijen/lunchrooms/fastfood eruit
              if (
                /starbucks|bagels|bakker|bakery|lunchroom|ijssalon|koffie|coffee|espresso|barista|patisserie|douwe egberts|hema|la place|mcdonald|burger king|kfc|subway|domino|dunkin|subway|broodjes|pannenkoek|theehuis/i.test(
                  lowerName
                )
              ) {
                continue;
              }
              if (tags.cuisine && /coffee_shop|ice_cream|donut|cake|tea/i.test(tags.cuisine)) {
                continue;
              }
              if (seenNames.has(lowerName)) continue;
              seenNames.add(lowerName);

              const street = tags['addr:street'] || '';
              const houseNumber = tags['addr:housenumber'] || '';
              const address =
                street && houseNumber
                  ? `${street} ${houseNumber}, ${resolvedPlaceName}`
                  : street
                  ? `${street}, ${resolvedPlaceName}`
                  : `Centrum, ${resolvedPlaceName}`;

              const lat = el.lat ?? el.center?.lat;
              const lng = el.lon ?? el.center?.lon;

              const isBrewery =
                tags.craft === 'brewery' ||
                tags.microbrewery === 'yes' ||
                /brouwerij|proeflokaal|biercaf|stadsbrouwerij|brewpub|taproom|taphuys/i.test(lowerName);
              const isPub =
                tags.amenity === 'pub' ||
                tags.amenity === 'bar' ||
                tags.amenity === 'biergarten' ||
                /kroeg|café|cafe|taverne|tapperij|herberg|borrel|pub|bar|bier/i.test(lowerName);

              let score = isPub ? 22 : 12;
              if (isBrewery) score += 16;
              if (theme === 'speciaalbier' && isBrewery) score += 14;
              if (theme === 'bruin' && /bruin|oud|herberg|taverne|stam|café|cafe/i.test(lowerName)) {
                score += 12;
              }
              if (street) score += 4;

              // Verlaag score voor recent gekozen kroegen en voeg variatie toe zodat elke generatie fris blijft
              if (excludedSet.has(lowerName)) {
                score -= 45;
              }
              score += Math.random() * 26;

              const specialty = isBrewery
                ? 'Lokaal proeflokaal & vers gebrouwen speciaalbieren van de tap'
                : tags.amenity === 'biergarten'
                ? 'Gezellige biertuin en terras met ruime keuze aan bieren'
                : tags.amenity === 'pub' || /bier/i.test(lowerName)
                ? 'Gezellig biercafé met uitgebreide wisseltaps en flesbieren'
                : 'Sfeervolle kroeg op loopafstand in het hart van de plaats';

              const recommendedBeer = isBrewery
                ? 'Huisgebrouwen Speciaalbier van de tap'
                : theme === 'bruin'
                ? 'Klassieke Belgische Tripel of Dubbel'
                : 'Wisselende Speciaalbier Tap van het moment';

              osmPubs.push({
                pubName: name,
                address,
                specialty,
                recommendedBeer,
                lat,
                lng,
                score,
              });
            }
          }
        } catch {
          // Val terug op lokale selectie als Overpass traag is
        }
      }

      osmPubs.sort((a, b) => b.score - a.score);
      res.json({
        city: resolvedPlaceName,
        centerLat,
        centerLng,
        osmPubs: osmPubs.slice(0, Math.max(stopCount * 5, 36)),
      });
    } catch {
      res.status(500).json({ error: 'Kon kroegentocht niet genereren.' });
    }
  });

  // ==========================================================================
  // 3A.2 SYSTEEM & DOMEIN INSTELLINGEN API
  // ==========================================================================
  app.get('/api/system/settings', async (_req, res) => {
    try {
      const customDomain = await centralDb.getSystemSetting(
        'custom_domain',
        'https://cervisium.nl'
      );
      res.json({ customDomain });
    } catch {
      res.json({ customDomain: 'https://cervisium.nl' });
    }
  });

  app.post('/api/system/settings', requireAuth, async (req, res) => {
    try {
      const authUser = req.authUser!;
      if (authUser.role !== 'admin' && !isVerifiedAdminEmail(authUser.email, true)) {
        res.status(403).json({ error: 'Alleen de beheerder kan het uitnodigingsdomein wijzigen.' });
        return;
      }

      let { customDomain } = (req.body || {}) as { customDomain?: string };
      customDomain = (customDomain || '').trim();

      if (customDomain) {
        if (!/^https?:\/\//i.test(customDomain)) {
          customDomain = `https://${customDomain}`;
        }
        customDomain = customDomain.replace(/\/+$/, '');
      } else {
        customDomain = 'https://cervisium.nl';
      }

      await centralDb.setSystemSetting('custom_domain', customDomain);
      res.json({ ok: true, customDomain });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Kon systeeminstellingen niet opslaan.',
      });
    }
  });

  // ==========================================================================
  // 4. SERVER-SIDE VERGRENDELDE ADMIN ENDPOINTS (requireAdmin middleware)
  // ==========================================================================
  app.get('/api/admin/verify', requireAdmin, async (req, res) => {
    res.json({
      authorized: true,
      admin: {
        uid: req.authUser!.uid,
        email: req.authUser!.email,
        role: req.authUser!.role,
      },
      systemMetrics: await getServerSystemMetrics(),
    });
  });

  app.get('/api/admin/metrics', requireAdmin, async (_req, res) => {
    res.json({
      systemMetrics: await getServerSystemMetrics(),
    });
  });

  app.put('/api/admin/users/:userId', requireAdmin, async (req, res) => {
    try {
      const targetUserId = req.params.userId;
      if (!isValidServerId(targetUserId)) {
        res.status(400).json({ error: 'Ongeldig gebruikers-ID.' });
        return;
      }
      const { name, email } = (req.body || {}) as { name?: string; email?: string };
      const existing = await centralDb.getUserById(targetUserId);
      const updated = await centralDb.upsertUser({
        id: targetUserId,
        email: sanitizeServerString(email, 180, existing?.email || ''),
        name: sanitizeServerString(name, 100, existing?.name || 'Bierliefhebber'),
        role: existing?.role === 'admin' ? 'admin' : 'user',
        avatarUrl: existing?.avatarUrl,
      });
      res.json({
        ok: true,
        user: {
          id: updated.id,
          email: updated.email,
          name: updated.name,
          role: updated.role,
          avatarUrl: updated.avatarUrl,
        },
      });
    } catch {
      res.status(400).json({
        error: 'Kon gebruiker niet bijwerken.',
      });
    }
  });

  app.post('/api/admin/users/:userId/schedule-deletion', requireAdmin, async (req, res) => {
    try {
      const targetUserId = req.params.userId;
      if (!isValidServerId(targetUserId)) {
        res.status(400).json({ error: 'Ongeldig gebruikers-ID.' });
        return;
      }
      if (targetUserId === req.authUser!.uid) {
        res.status(400).json({ error: 'Je kunt je eigen beheerdersaccount niet verwijderen.' });
        return;
      }

      const existing = await centralDb.getUserById(targetUserId);
      if (!existing) {
        res.status(404).json({ error: 'Gebruiker niet gevonden in de database.' });
        return;
      }
      if (existing.role === 'admin' || isVerifiedAdminEmail(existing.email, true)) {
        res.status(403).json({ error: 'Een beheerdersaccount kan niet worden verwijderd.' });
        return;
      }

      const body = (req.body || {}) as {
        days?: number;
        hours?: number;
        minutes?: number;
        scheduledDeletionAt?: string;
        reason?: string;
      };

      const MIN_DELAY_MS = 60 * 1000; // minimaal 1 minuut
      const MAX_DELAY_MS = 365 * 24 * 60 * 60 * 1000; // maximaal 1 jaar
      const DEFAULT_DELAY_MS = 30 * 24 * 60 * 60 * 1000; // standaard 1 maand (30 dagen)

      let targetMs: number;
      if (typeof body.scheduledDeletionAt === 'string' && body.scheduledDeletionAt.trim()) {
        const parsed = new Date(body.scheduledDeletionAt.trim()).getTime();
        if (!Number.isFinite(parsed)) {
          res.status(400).json({ error: 'Ongeldige datum voor geplande verwijdering.' });
          return;
        }
        targetMs = parsed;
      } else {
        const hasAnyUnit =
          body.days !== undefined || body.hours !== undefined || body.minutes !== undefined;
        if (!hasAnyUnit) {
          targetMs = Date.now() + DEFAULT_DELAY_MS;
        } else {
          const days = Math.max(0, Math.min(365, Math.floor(Number(body.days) || 0)));
          const hours = Math.max(0, Math.min(23, Math.floor(Number(body.hours) || 0)));
          const minutes = Math.max(0, Math.min(59, Math.floor(Number(body.minutes) || 0)));
          const totalMs = ((days * 24 + hours) * 60 + minutes) * 60 * 1000;
          if (totalMs < MIN_DELAY_MS) {
            res.status(400).json({ error: 'Stel een timer in van minimaal 1 minuut.' });
            return;
          }
          targetMs = Date.now() + Math.min(totalMs, MAX_DELAY_MS);
        }
      }

      const deltaMs = targetMs - Date.now();
      if (deltaMs < MIN_DELAY_MS) {
        res.status(400).json({ error: 'De verwijder-timer moet minimaal 1 minuut in de toekomst liggen.' });
        return;
      }
      if (deltaMs > MAX_DELAY_MS) {
        res.status(400).json({ error: 'De verwijder-timer kan maximaal 365 dagen vooruit worden ingesteld.' });
        return;
      }

      const reason = sanitizeServerString(body.reason, 300);
      const updated = await centralDb.scheduleUserDeletion(
        targetUserId,
        new Date(targetMs).toISOString(),
        reason
      );

      if (!updated) {
        res.status(404).json({ error: 'Gebruiker niet gevonden.' });
        return;
      }

      res.json({
        ok: true,
        user: {
          id: updated.id,
          email: updated.email,
          name: updated.name,
          scheduledDeletionAt: updated.scheduledDeletionAt,
          deletionReason: updated.deletionReason,
        },
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Kon accountverwijdering niet inplannen.',
      });
    }
  });

  app.post('/api/admin/users/:userId/restore', requireAdmin, async (req, res) => {
    try {
      const targetUserId = req.params.userId;
      if (!isValidServerId(targetUserId)) {
        res.status(400).json({ error: 'Ongeldig gebruikers-ID.' });
        return;
      }

      const restored = await centralDb.cancelUserDeletion(targetUserId);
      if (!restored) {
        res.status(404).json({ error: 'Gebruiker niet gevonden (mogelijk al definitief verwijderd).' });
        return;
      }

      res.json({
        ok: true,
        user: {
          id: restored.id,
          email: restored.email,
          name: restored.name,
          scheduledDeletionAt: undefined,
          deletionReason: undefined,
        },
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Kon profiel niet terugzetten.',
      });
    }
  });

  app.delete('/api/admin/users/:userId', requireAdmin, async (req, res) => {
    try {
      const targetUserId = req.params.userId;
      if (!isValidServerId(targetUserId)) {
        res.status(400).json({ error: 'Ongeldig gebruikers-ID.' });
        return;
      }
      if (targetUserId === req.authUser!.uid) {
        res.status(400).json({ error: 'Je kunt je eigen beheerdersaccount niet verwijderen.' });
        return;
      }

      const existing = await centralDb.getUserById(targetUserId);
      if (!existing) {
        res.status(404).json({ error: 'Gebruiker niet gevonden.' });
        return;
      }
      if (existing.role === 'admin' || isVerifiedAdminEmail(existing.email, true)) {
        res.status(403).json({ error: 'Een beheerdersaccount kan niet worden verwijderd.' });
        return;
      }

      await centralDb.deleteUserAccount(targetUserId);
      res.json({ ok: true, deletedUserId: targetUserId });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Kon gebruiker niet definitief verwijderen.',
      });
    }
  });

  app.get('/api/admin/export', requireAdmin, async (req, res) => {
    try {
      const payload = await centralDb.exportAllData(req.authUser!.email);
      res.json({
        ...payload,
        systemMetrics: await getServerSystemMetrics(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Kon gegevens niet exporteren.',
      });
    }
  });

  app.post('/api/admin/import', requireAdmin, async (req, res) => {
    try {
      const { payload, skipDuplicates = true } = (req.body || {}) as {
        payload?: unknown;
        skipDuplicates?: boolean;
      };
      const result = await centralDb.importAllData(payload || req.body, {
        skipDuplicates: Boolean(skipDuplicates),
      });
      res.json({
        ok: true,
        summary: result,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Importeren van admin-data mislukt.',
      });
    }
  });

  function loadPersistentFirebaseEnv() {
    const envFiles = [
      '/data/.firebase_env',
      '/data/.env',
      '/var/lib/postgresql/data/.firebase_env',
      path.join(__dirname, '.env'),
    ];
    for (const filePath of envFiles) {
      try {
        if (!fs.existsSync(filePath)) continue;
        const content = fs.readFileSync(filePath, 'utf8');
        for (const rawLine of content.split(/\r?\n/)) {
          const line = rawLine.trim();
          if (!line || line.startsWith('#')) continue;
          const cleaned = line.replace(/^export\s+/, '');
          const eqIdx = cleaned.indexOf('=');
          if (eqIdx <= 0) continue;
          const key = cleaned.slice(0, eqIdx).trim();
          let val = cleaned.slice(eqIdx + 1).trim();
          if (
            (val.startsWith("'") && val.endsWith("'")) ||
            (val.startsWith('"') && val.endsWith('"'))
          ) {
            val = val.slice(1, -1).trim();
          }
          if (
            key.startsWith('FIREBASE_') ||
            key.startsWith('VITE_FIREBASE_') ||
            key === 'GOOGLE_CLIENT_ID' ||
            key === 'VITE_GOOGLE_CLIENT_ID'
          ) {
            if (val && val !== 'YOUR_FIREBASE_WEB_API_KEY' && val !== 'your-project-id') {
              process.env[key] = val;
            }
          }
        }
      } catch {
        // Negeer onleesbare bestanden
      }
    }

    const jsonCandidates = [
      '/data/.firebase-applet-config.json',
      '/var/lib/postgresql/data/.firebase-applet-config.json',
    ];
    for (const jsonPath of jsonCandidates) {
      try {
        if (!fs.existsSync(jsonPath)) continue;
        const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as Record<string, string>;
        if (
          parsed &&
          typeof parsed.apiKey === 'string' &&
          parsed.apiKey.startsWith('AIza') &&
          typeof parsed.projectId === 'string' &&
          parsed.projectId !== 'rosy-logic-ckpr3' &&
          parsed.projectId !== 'your-project-id'
        ) {
          if (!process.env.FIREBASE_API_KEY) process.env.FIREBASE_API_KEY = parsed.apiKey.trim();
          if (!process.env.FIREBASE_PROJECT_ID) process.env.FIREBASE_PROJECT_ID = parsed.projectId.trim();
          if (!process.env.FIREBASE_AUTH_DOMAIN && parsed.authDomain) {
            process.env.FIREBASE_AUTH_DOMAIN = parsed.authDomain.trim();
          }
          if (!process.env.FIREBASE_STORAGE_BUCKET && parsed.storageBucket) {
            process.env.FIREBASE_STORAGE_BUCKET = parsed.storageBucket.trim();
          }
          if (!process.env.FIREBASE_MESSAGING_SENDER_ID && parsed.messagingSenderId) {
            process.env.FIREBASE_MESSAGING_SENDER_ID = parsed.messagingSenderId.trim();
          }
          if (!process.env.FIREBASE_APP_ID && parsed.appId) {
            process.env.FIREBASE_APP_ID = parsed.appId.trim();
          }
        }
      } catch {
        // Negeer
      }
    }
  }

  function getRuntimeFirebaseConfig() {
    loadPersistentFirebaseEnv();
    const runtimeApiKey = (
      process.env.FIREBASE_API_KEY ||
      process.env.VITE_FIREBASE_API_KEY ||
      ''
    ).trim();
    const runtimeProjectId = (
      process.env.FIREBASE_PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      ''
    ).trim();

    if (
      runtimeApiKey &&
      runtimeApiKey !== 'YOUR_FIREBASE_WEB_API_KEY' &&
      runtimeProjectId &&
      runtimeProjectId !== 'your-project-id'
    ) {
      return {
        apiKey: runtimeApiKey,
        authDomain:
          (process.env.FIREBASE_AUTH_DOMAIN || process.env.VITE_FIREBASE_AUTH_DOMAIN || '').trim() ||
          `${runtimeProjectId}.firebaseapp.com`,
        projectId: runtimeProjectId,
        storageBucket:
          (
            process.env.FIREBASE_STORAGE_BUCKET ||
            process.env.VITE_FIREBASE_STORAGE_BUCKET ||
            ''
          ).trim() || `${runtimeProjectId}.firebasestorage.app`,
        messagingSenderId: (
          process.env.FIREBASE_MESSAGING_SENDER_ID ||
          process.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
          ''
        ).trim(),
        appId: (process.env.FIREBASE_APP_ID || process.env.VITE_FIREBASE_APP_ID || '').trim(),
        firestoreDatabaseId:
          (process.env.FIREBASE_DATABASE_ID || process.env.VITE_FIREBASE_DATABASE_ID || '').trim() ||
          '(default)',
      };
    }
    return null;
  }

  loadPersistentFirebaseEnv();

  app.get('/api/firebase-config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const cfg = getRuntimeFirebaseConfig();
    res.json({
      configured: Boolean(cfg),
      config: cfg,
    });
  });

  app.post('/api/firebase-config', rateLimitMiddleware(15), async (req, res) => {
    try {
      const existingCfg = getRuntimeFirebaseConfig();
      const user = await resolveRequestUser(req);
      const isAdminUser = Boolean(
        user && user.role === 'admin' && isVerifiedAdminEmail(user.email, user.emailVerified)
      );

      // Als er al een eigen Firebase-project gekoppeld is (anders dan rosy-logic-ckpr3),
      // mag uitsluitend een geverifieerde beheerder deze wijzigen.
      if (existingCfg && existingCfg.projectId !== 'rosy-logic-ckpr3' && !isAdminUser) {
        res.status(403).json({
          error:
            'Er is al een eigen Firebase-project gekoppeld. Log eerst in als beheerder om dit te wijzigen.',
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const apiKey = sanitizeServerString(body.apiKey, 120);
      const projectId = sanitizeServerString(body.projectId, 100);
      const authDomain =
        sanitizeServerString(body.authDomain, 160) || `${projectId}.firebaseapp.com`;
      const storageBucket =
        sanitizeServerString(body.storageBucket, 160) || `${projectId}.firebasestorage.app`;
      const messagingSenderId = sanitizeServerString(body.messagingSenderId, 80);
      const appId = sanitizeServerString(body.appId, 140);

      if (!apiKey.startsWith('AIza') || apiKey.length < 20) {
        res.status(400).json({
          error: 'Ongeldige Firebase apiKey (moet beginnen met AIza...).',
        });
        return;
      }
      if (!/^[a-z0-9-]{4,64}$/i.test(projectId)) {
        res.status(400).json({
          error: 'Ongeldig Firebase projectId.',
        });
        return;
      }

      process.env.FIREBASE_API_KEY = apiKey;
      process.env.FIREBASE_PROJECT_ID = projectId;
      process.env.FIREBASE_AUTH_DOMAIN = authDomain;
      process.env.FIREBASE_STORAGE_BUCKET = storageBucket;
      process.env.FIREBASE_MESSAGING_SENDER_ID = messagingSenderId;
      process.env.FIREBASE_APP_ID = appId;
      process.env.VITE_FIREBASE_API_KEY = apiKey;
      process.env.VITE_FIREBASE_PROJECT_ID = projectId;
      process.env.VITE_FIREBASE_AUTH_DOMAIN = authDomain;
      process.env.VITE_FIREBASE_STORAGE_BUCKET = storageBucket;
      process.env.VITE_FIREBASE_MESSAGING_SENDER_ID = messagingSenderId;
      process.env.VITE_FIREBASE_APP_ID = appId;

      const envFileContent = [
        `export FIREBASE_API_KEY='${apiKey.replace(/'/g, '')}'`,
        `export FIREBASE_PROJECT_ID='${projectId.replace(/'/g, '')}'`,
        `export FIREBASE_AUTH_DOMAIN='${authDomain.replace(/'/g, '')}'`,
        `export FIREBASE_STORAGE_BUCKET='${storageBucket.replace(/'/g, '')}'`,
        `export FIREBASE_MESSAGING_SENDER_ID='${messagingSenderId.replace(/'/g, '')}'`,
        `export FIREBASE_APP_ID='${appId.replace(/'/g, '')}'`,
        '',
      ].join('\n');

      for (const targetDir of ['/data', '/var/lib/postgresql/data']) {
        try {
          if (fs.existsSync(targetDir)) {
            fs.writeFileSync(path.join(targetDir, '.firebase_env'), envFileContent, {
              encoding: 'utf8',
              mode: 0o644,
            });
            fs.writeFileSync(
              path.join(targetDir, '.firebase-applet-config.json'),
              JSON.stringify(
                {
                  projectId,
                  appId,
                  apiKey,
                  authDomain,
                  storageBucket,
                  messagingSenderId,
                  firestoreDatabaseId: '(default)',
                },
                null,
                2
              ),
              'utf8'
            );
          }
        } catch {
          // Negeer als directory niet schrijfbaar is
        }
      }

      const updatedConfig = getRuntimeFirebaseConfig();
      res.json({
        ok: true,
        config: updatedConfig,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Kon Firebase-configuratie niet opslaan.',
      });
    }
  });

  app.get('/api/version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const scoreVersion = (verStr: string): number => {
      const parts = String(verStr || '')
        .trim()
        .replace(/^v/i, '')
        .split('.')
        .map((n) => parseInt(n, 10));
      const major = Number.isFinite(parts[0]) ? parts[0] : 0;
      const minor = Number.isFinite(parts[1]) ? parts[1] : 0;
      const patch = Number.isFinite(parts[2]) ? parts[2] : 0;
      return major * 1_000_000 + minor * 1_000 + patch;
    };

    try {
      const persistentPath = '/data/.app_version.json';
      const repoVersionPath = path.join(__dirname, 'src', 'version.json');
      const pkgVersionPath = path.join(__dirname, 'package.json');
      const candidates = [repoVersionPath, persistentPath, pkgVersionPath];

      let best: { version: string; updatedAt: string; raw?: Record<string, unknown> } | null = null;

      for (const versionPath of candidates) {
        if (fs.existsSync(versionPath)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
            if (parsed && typeof parsed.version === 'string' && parsed.version.trim()) {
              const candidateVer = parsed.version.trim().replace(/^v/i, '');
              if (!best || scoreVersion(candidateVer) > scoreVersion(best.version)) {
                best = {
                  version: candidateVer,
                  updatedAt:
                    typeof parsed.updatedAt === 'string' && parsed.updatedAt
                      ? parsed.updatedAt
                      : new Date().toISOString(),
                  raw: parsed,
                };
              }
            }
          } catch {
            // ignore malformed candidate
          }
        }
      }

      if (best) {
        // Synchroniseer /data/.app_version.json als die achterloopt op de nieuwste build
        if (fs.existsSync('/data') && best.raw) {
          try {
            const currentPersist = fs.existsSync(persistentPath)
              ? JSON.parse(fs.readFileSync(persistentPath, 'utf8'))
              : null;
            if (!currentPersist || scoreVersion(currentPersist.version) < scoreVersion(best.version)) {
              fs.writeFileSync(persistentPath, JSON.stringify(best.raw, null, 2) + '\n', 'utf8');
            }
          } catch {
            // ignore write error
          }
        }
        res.json({
          version: best.version,
          updatedAt: best.updatedAt,
        });
        return;
      }
    } catch {
      // ignore
    }
    res.json({ version: '2.6.11', updatedAt: new Date().toISOString() });
  });

  // Vang onbekende /api/* URL's (zoals /api/me.) altijd af met 404 zodat ze nooit in index.html vallen
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API-eindpunt niet gevonden.' });
  });

  // ==========================================================================
  // 5. FRONTEND SERVERING (Vite middleware in dev, statische dist/ in prod)
  // ==========================================================================
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    const indexPath = path.join(distPath, 'index.html');

    const sendIndexHtml = (_req: express.Request, res: express.Response) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(indexPath);
    };

    app.get(['/', '/index.html'], sendIndexHtml);

    app.use(
      express.static(distPath, {
        index: false,
        dotfiles: 'deny',
        setHeaders: (res, filePath) => {
          const lower = filePath.toLowerCase();
          if (lower.includes('/assets/') || /\.(?:js|css|woff2?|png|jpg|jpeg|webp|svg|ico)$/i.test(lower)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (lower.endsWith('.webmanifest') || lower.endsWith('manifest.json')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (
            lower.endsWith('/sw.js') ||
            lower.endsWith('/registersw.js') ||
            /workbox-.*\.js$/i.test(lower)
          ) {
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', sendIndexHtml);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[BierLog Server] Actief op http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[BierLog Server] Fatale fout bij opstarten:', err);
  process.exit(1);
});
