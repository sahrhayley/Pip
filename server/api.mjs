import express from 'express';
import pg from 'pg';
import {
  randomBytes,
  randomUUID,
  createHash,
  scrypt as derive,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';
import { childPictureVault } from './child-pictures.mjs';
import { generatePipVoice, publicSpeech } from './pip-voice.mjs';

const scrypt = promisify(derive);
const pictures = [
  '🐱',
  '🦊',
  '🐸',
  '🦄',
  '🐙',
  '🐼',
  '🦋',
  '🌈',
  '🐉',
  '⭐',
  '🍓',
  '🐝',
  '🚀',
  '🍉',
  '🐢',
  '🎈',
];
const themes = ['lavender', 'bubblegum', 'ocean', 'mint', 'sunshine', 'midnight', 'peach', 'rose'];
const hash = (v) => createHash('sha256').update(v).digest('hex');
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const str = (v, max = 100) => {
  if (typeof v !== 'string' || !v.trim() || v.length > max) fail(400, 'Invalid or missing text.');
  return v.trim();
};
const uid = (v) => {
  if (
    typeof v !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
  )
    fail(400, 'Invalid ID.');
  return v;
};
const amount = (v) => {
  if (!Number.isSafeInteger(v) || v < 1 || v > 100000000)
    fail(400, 'Enter a positive whole number.');
  return v;
};
// Only manual bonuses repeat; regular, daily and weekly chores stay once a day.
const repeatLimit = (bonusMode, v) => {
  if (bonusMode !== 'manual') return 1;
  if (!Number.isInteger(v) || v < 1 || v > 5) fail(400, 'Choose 1 to 5 times per day.');
  return v;
};
const email = (v) => {
  const x = str(v, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)) fail(400, 'Enter a valid email.');
  return x;
};
const password = (v) => {
  if (typeof v !== 'string' || v.length < 12 || v.length > 256)
    fail(400, 'Use a password of 12–256 characters.');
  return v;
};
const picturePassword = (v) => {
  if (!Array.isArray(v) || ![3, 6].includes(v.length) || v.some((x) => !pictures.includes(x)))
    fail(400, 'Choose three or six pictures in order.');
  return JSON.stringify(v);
};
async function encode(secret) {
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(secret, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return salt + ':' + key.toString('hex');
}
async function verify(secret, encoded) {
  const [salt, expected] = encoded.split(':');
  const key = await scrypt(secret, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const bytes = Buffer.from(expected, 'hex');
  return bytes.length === key.length && timingSafeEqual(bytes, key);
}
const dummy = '00000000000000000000000000000000:' + '00'.repeat(64);
const cookieName = 'pip_session';
// Temporary testing access is pinned to the existing Test child's stable ID.
const testPreviewChildId = '29b5ae10-6d25-48dc-b30c-676256953f66';
const testPreviewActions = new Set([
  '/complete',
  '/complete/undo',
  '/redeem',
  '/saving-for',
  '/profile',
  '/button-volume',
  '/voice-settings',
]);

export function createApi(options = {}) {
  const app = express();
  app.disable('x-powered-by');
  const pool = options.databaseUrl
    ? new pg.Pool({
        connectionString: options.databaseUrl,
        max: 8,
        connectionTimeoutMillis: 10000,
        idleTimeoutMillis: 30000,
      })
    : null;
  app.locals.close = () => pool?.end();
  const secure = options.secure === true;
  const vault = childPictureVault(options.childPictureKey);
  const needVault = () => {
    if (!vault)
      fail(503, 'Picture password storage is not configured. Ask your parent to configure Pip.');
  };
  const cookieOptions = {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: '/',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  };
  const one = async (db, sql, args = []) => (await db.query(sql, args)).rows[0];
  const many = async (db, sql, args = []) => (await db.query(sql, args)).rows;
  const tx = async (fn) => {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const result = await fn(db);
      await db.query('COMMIT');
      return result;
    } catch (e) {
      await db.query('ROLLBACK');
      throw e;
    } finally {
      db.release();
    }
  };
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
  // A switched child gets a separate HttpOnly session cookie selected per tab.
  const cookieFor = (req) => {
    const context = req.get('X-Pip-Account-Context');
    if (context === undefined) return cookieName;
    if (!/^[a-f0-9]{32}$/.test(context)) fail(400, 'Invalid account context.');
    return cookieName + '_' + context;
  };
  const token = (req) => {
    const name = cookieFor(req);
    const entry = (req.headers.cookie || '').split(';').map((part) => part.trim())
      .find((part) => part.startsWith(name + '='));
    const value = entry?.slice(name.length + 1);
    return /^[a-f0-9]{64}$/.test(value || '') ? value : undefined;
  };
  const session = async (req) => {
    const t = token(req);
    if (!t) return null;
    return one(
      pool,
      'SELECT c.id credential_id,c.family_id,c.parent_id,c.child_id,p.display_name parent_name FROM pip_sessions s JOIN pip_credentials c ON c.id=s.credential_id LEFT JOIN parents p ON p.id=c.parent_id LEFT JOIN children ch ON ch.id=c.child_id WHERE s.token_hash=$1 AND s.expires_at>now() AND (c.parent_id IS NOT NULL OR ch.active)',
      [hash(t)],
    );
  };
  const loginSession = async (db, res, credentialId, previous) => {
    const t = randomBytes(32).toString('hex');
    if (previous) await db.query('DELETE FROM pip_sessions WHERE token_hash=$1', [hash(previous)]);
    await db.query(
      "INSERT INTO pip_sessions(token_hash,credential_id,expires_at) VALUES($1,$2,now()+interval '30 days')",
      [hash(t), credentialId],
    );
    return t;
  };
  // Middleware needs next() explicitly; endpoint wrappers terminate responses.
  const auth = (req, res, next) =>
    session(req)
      .then(async (s) => {
        if (!s) fail(401, 'Please sign in.');
        const testId = req.get('X-Pip-Test-Child');
        if (testId !== undefined) {
          if (
            !s.parent_id ||
            testId !== testPreviewChildId ||
            req.method !== 'POST' ||
            !testPreviewActions.has(req.path)
          )
            fail(403, 'Interactive preview is only available for the Test account.');
          const target = await one(
            pool,
            'SELECT id FROM children WHERE family_id=$1 AND id=$2 AND active',
            [s.family_id, testPreviewChildId],
          );
          if (!target) fail(403, 'Test account is unavailable.');
          // Reuse ordinary child authorization and approval rules, never parent privileges.
          req.actor = { ...s, parent_id: null, child_id: target.id };
        } else req.actor = s;
        next();
      })
      .catch(next);
  const parent = (req) => {
    if (!req.actor.parent_id) fail(403, 'Parent access required.');
  };
  const child = async (db, req, requested) => {
    const s = req.actor;
    const id = s.child_id || uid(requested);
    if (s.child_id && requested && requested !== s.child_id) fail(403, 'This is not your profile.');
    const row = await one(db, 'SELECT * FROM children WHERE family_id=$1 AND id=$2 AND active', [
      s.family_id,
      id,
    ]);
    if (!row) fail(404, 'Child not found.');
    return row;
  };
  const familyLock = async (db, s) => {
    await db.query('SELECT id FROM families WHERE id=$1 FOR UPDATE', [s.family_id]);
  };
  const settings = async (db, s, id) => {
    const r = await one(db, 'SELECT * FROM child_settings WHERE family_id=$1 AND child_id=$2', [
      s.family_id,
      id,
    ]);
    if (!r) fail(409, 'Child settings are missing.');
    return r;
  };
  const dateFor = async (db, s) =>
    (
      await one(
        db,
        'SELECT (now() AT TIME ZONE timezone)::date::text AS day FROM families WHERE id=$1',
        [s.family_id],
      )
    ).day;
  const assignChore = async (db, s, choreId, childId, rec, starts, ends, days) => {
    const a = await one(
      db,
      'INSERT INTO chore_assignments(family_id,chore_id,child_id,recurrence,starts_on,ends_on) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',
      [s.family_id, choreId, childId, rec, starts, ends],
    );
    for (const d of days)
      await db.query(
        'INSERT INTO chore_schedule_days(family_id,assignment_id,weekday) VALUES($1,$2,$3)',
        [s.family_id, a.id, d],
      );
    return a;
  };
  const familyChores = async (s) =>
    s.parent_id
      ? many(
          pool,
          'SELECT c.id,c.title name,c.emoji icon,c.color,c.media_id,c.reward_amount::int points,c.currency_id,c.bonus_mode,c.daily_limit,coalesce(r.recurrence,a.recurrence) recurrence,coalesce(r.starts_on,a.starts_on)::text starts_on,coalesce(r.ends_on,a.ends_on)::text ends_on,CASE WHEN r.chore_id IS NOT NULL THEN ARRAY(SELECT weekday FROM family_chore_rule_days d WHERE d.chore_id=c.id AND d.family_id=c.family_id ORDER BY weekday) ELSE ARRAY(SELECT weekday FROM chore_schedule_days d WHERE d.assignment_id=a.id AND d.family_id=c.family_id ORDER BY weekday) END days,(r.chore_id IS NOT NULL AND NOT r.shared) all_children,coalesce(r.shared,false) shared,ARRAY(SELECT DISTINCT ch.display_name FROM chore_assignments ca JOIN children ch ON ch.id=ca.child_id WHERE ca.chore_id=c.id AND ca.active AND ch.active ORDER BY ch.display_name) assigned_names FROM chores c LEFT JOIN family_chore_rules r ON r.chore_id=c.id LEFT JOIN LATERAL (SELECT id,recurrence,starts_on,ends_on FROM chore_assignments WHERE chore_id=c.id AND family_id=c.family_id AND active ORDER BY created_at LIMIT 1) a ON true WHERE c.family_id=$1 AND c.active AND (r.chore_id IS NOT NULL OR a.recurrence IS NOT NULL) ORDER BY c.created_at',
          [s.family_id],
        )
      : [];
  const audit = (db, s, action, type, id, childId = null) =>
    db.query(
      'INSERT INTO audit_log(family_id,parent_id,child_id,action,entity_type,entity_id) VALUES($1,$2,$3,$4,$5,$6)',
      [s.family_id, s.parent_id, childId || s.child_id, action, type, id],
    );
  const rate = async (db, bucket, limit, minutes = 15) => {
    const r = await one(
      db,
      "INSERT INTO pip_login_attempts(bucket,attempts,reset_at) VALUES($1,1,now()+$2::int*interval '1 minute') ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN pip_login_attempts.reset_at<=now() THEN 1 ELSE pip_login_attempts.attempts+1 END,reset_at=CASE WHEN pip_login_attempts.reset_at<=now() THEN excluded.reset_at ELSE pip_login_attempts.reset_at END RETURNING attempts",
      [hash(bucket), minutes],
    );
    return r.attempts <= limit;
  };
  const actorInfo = async (s) => {
    if (!s) return null;
    const profile = await one(
      pool,
      s.parent_id
        ? 'SELECT id,display_name,emoji,theme,avatar_media_id,speech_voice,speech_rate,speech_pitch,button_volume,show_speaker_buttons FROM parents WHERE id=$1 AND family_id=$2'
        : 'SELECT id,coalesce(nickname,display_name) display_name,emoji,theme,avatar_media_id,speech_voice,speech_rate,speech_pitch,button_volume FROM children WHERE id=$1 AND family_id=$2',
      [s.parent_id || s.child_id, s.family_id],
    );
    return { ...profile, role: s.parent_id ? 'parent' : 'child', family_id: s.family_id };
  };

  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    if (!pool)
      return res.status(503).json({ error: 'DATABASE_URL is not configured on the server.' });
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.get('origin');
      const host = req.get('host');
      const allowed = options.origin
        ? [options.origin]
        : secure
          ? ['https://' + host]
          : ['http://' + host, 'https://' + host];
      if (!origin || !allowed.includes(origin) || !req.is('application/json'))
        return res.status(403).json({ error: 'Request origin or content type not allowed.' });
    }
    next();
  });
  app.use(express.json({ limit: '64kb' }));
  app.get(
    '/session',
    wrap(async (req, res) => res.json({ user: await actorInfo(await session(req)) })),
  );
  app.post(
    '/switch-child',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const childId = uid(req.body.childId);
      const context = randomBytes(16).toString('hex');
      const t = await tx(async (db) => {
        const actor = req.actor;
        await familyLock(db, actor);
        const target = await child(db, req, childId);
        const credential = await one(db,
          'SELECT id FROM pip_credentials WHERE family_id=$1 AND child_id=$2',
          [actor.family_id, target.id]);
        if (!credential) fail(404, 'Child account not found.');
        await audit(db, actor, 'switch_child_account', 'child', target.id, target.id);
        return loginSession(db, res, credential.id, null);
      });
      res.cookie(cookieName + '_' + context, t, cookieOptions).json({ context });
    }),
  );
  app.post(
    '/register',
    wrap(async (req, res) => {
      const login = email(req.body.email),
        secret = password(req.body.password),
        name = str(req.body.name, 80),
        family = str(req.body.family, 80);
      if (!(await rate(pool, 'signup:' + req.ip, 5)))
        fail(429, 'Too many attempts. Try again in 15 minutes.');
      const encoded = await encode(secret);
      const result = await tx(async (db) => {
        if (await one(db, 'SELECT id FROM pip_credentials WHERE login=$1', [login]))
          fail(409, 'Unable to create this account. Try signing in.');
        const f = await one(db, 'INSERT INTO families(name) VALUES($1) RETURNING id', [family]);
        const p = await one(
          db,
          'INSERT INTO parents(family_id,auth_subject,display_name,email) VALUES($1,$2,$3,$4) RETURNING id',
          [f.id, 'pip:' + randomUUID(), name, login],
        );
        await db.query(
          "INSERT INTO currencies(family_id,name,symbol,kind) VALUES($1,'Points','pts','token')",
          [f.id],
        );
        const c = await one(
          db,
          'INSERT INTO pip_credentials(family_id,parent_id,login,password_hash) VALUES($1,$2,$3,$4) RETURNING id',
          [f.id, p.id, login, encoded],
        );
        return loginSession(db, res, c.id, token(req));
      });
      res.cookie(cookieFor(req), result, cookieOptions).status(201).json({ ok: true });
    }),
  );
  app.post(
    '/login',
    wrap(async (req, res) => {
      const isChild = req.body.role === 'child';
      const login = isChild ? str(req.body.login, 64).toLowerCase() : email(req.body.login);
      const secret = isChild ? picturePassword(req.body.pictures) : str(req.body.password, 256);
      if (
        !(await rate(pool, 'ip:' + req.ip, 60)) ||
        !(await rate(pool, 'login:' + login, isChild ? 5 : 8))
      )
        fail(429, 'Too many attempts. Try again in 15 minutes.');
      if (isChild && !(await rate(pool, 'child-daily:' + login, 20, 1440)))
        fail(429, 'Too many attempts today. Ask your parent for help.');
      const c = await one(
        pool,
        'SELECT c.*,ch.active FROM pip_credentials c LEFT JOIN children ch ON ch.id=c.child_id WHERE c.login=$1',
        [login],
      );
      const ok = await verify(secret, c?.password_hash || dummy);
      if (!ok || !c || (isChild ? !c.child_id || !c.active || c.child_setup_pending : !c.parent_id))
        fail(401, 'Login details do not match.');
      const t = await tx(async (db) => {
        await db.query('SELECT id FROM families WHERE id=$1 FOR UPDATE', [c.family_id]);
        const fresh = await one(
          db,
          'SELECT c.password_hash,c.child_setup_pending,ch.active FROM pip_credentials c LEFT JOIN children ch ON ch.id=c.child_id WHERE c.id=$1',
          [c.id],
        );
        if (
          !fresh ||
          fresh.password_hash !== c.password_hash ||
          (isChild && (!fresh.active || fresh.child_setup_pending))
        )
          fail(401, 'Login details changed. Try signing in again.');
        return loginSession(db, res, c.id, token(req));
      });
      await pool.query('DELETE FROM pip_login_attempts WHERE bucket IN ($1,$2)', [
        hash('login:' + login),
        hash('child-daily:' + login),
      ]);
      res.cookie(cookieFor(req), t, cookieOptions).json({ ok: true });
    }),
  );
  app.post(
    '/forgot-password',
    wrap(async (req, res) => {
      if (!options.sendResetEmail || !options.resetOrigin)
        fail(503, 'Password recovery email is not configured yet.');
      const login = email(req.body.email);
      if (!(await rate(pool, 'reset-request-ip:' + req.ip, 20)))
        fail(429, 'Too many requests. Try again in 15 minutes.');
      const allowed = await rate(pool, 'reset-request-login:' + login, 3);
      const reply = () =>
        res.json({
          ok: true,
          message: 'If a parent account exists for that email, a password reset link will be sent.',
        });
      if (!allowed) return reply();
      const c = await one(
        pool,
        'SELECT id,family_id,parent_id FROM pip_credentials WHERE login=$1 AND parent_id IS NOT NULL',
        [login],
      );
      if (!c) return reply();
      const raw = randomBytes(32).toString('hex');
      await tx(async (db) => {
        await familyLock(db, c);
        await db.query(
          "INSERT INTO pip_password_resets(token_hash,credential_id,expires_at) VALUES($1,$2,now()+interval '30 minutes')",
          [hash(raw), c.id],
        );
      });
      // Never send tokens to the browser API response or log them. The URL is configured, not taken from the request.
      try {
        await options.sendResetEmail(login, options.resetOrigin + '/#reset=' + raw);
      } catch {
        console.error('Pip password reset email delivery failed');
      }
      return reply();
    }),
  );
  app.post(
    '/reset-password',
    wrap(async (req, res) => {
      if (!(await rate(pool, 'reset-submit-ip:' + req.ip, 30)))
        fail(429, 'Too many attempts. Try again in 15 minutes.');
      const raw = req.body.token,
        secret = password(req.body.password);
      if (typeof raw !== 'string' || !/^[a-f0-9]{64}$/.test(raw))
        fail(400, 'This reset link is invalid or expired. Request a new one.');
      const tokenHash = hash(raw);
      const record = await one(
        pool,
        'SELECT c.id credential_id,c.family_id,c.parent_id,c.login FROM pip_password_resets r JOIN pip_credentials c ON c.id=r.credential_id WHERE r.token_hash=$1 AND r.used_at IS NULL AND r.expires_at>now() AND c.parent_id IS NOT NULL',
        [tokenHash],
      );
      if (!record) fail(400, 'This reset link is invalid or expired. Request a new one.');
      const encoded = await encode(secret);
      await tx(async (db) => {
        await familyLock(db, record);
        const valid = await one(
          db,
          'SELECT token_hash FROM pip_password_resets WHERE token_hash=$1 AND credential_id=$2 AND used_at IS NULL AND expires_at>now() FOR UPDATE',
          [tokenHash, record.credential_id],
        );
        if (!valid) fail(400, 'This reset link is invalid or expired. Request a new one.');
        await db.query(
          'UPDATE pip_credentials SET password_hash=$1 WHERE id=$2 AND parent_id IS NOT NULL',
          [encoded, record.credential_id],
        );
        await db.query(
          'UPDATE pip_password_resets SET used_at=now() WHERE credential_id=$1 AND used_at IS NULL',
          [record.credential_id],
        );
        await db.query('DELETE FROM pip_sessions WHERE credential_id=$1', [record.credential_id]);
        await db.query('DELETE FROM pip_login_attempts WHERE bucket=$1', [
          hash('login:' + record.login),
        ]);
        await audit(db, record, 'recover_password', 'parent', record.parent_id);
      });
      res.json({ ok: true });
    }),
  );
  // Star counts for the shared tablet's face screen, where nobody is signed in yet.
  // Only answers for login codes the caller already has, and only with the balance.
  app.post(
    '/tablet-balances',
    wrap(async (req, res) => {
      const logins = Array.isArray(req.body.logins) ? req.body.logins : [];
      if (!logins.length || logins.length > 12) fail(400, 'Choose up to 12 children.');
      if (!(await rate(pool, 'tablet:' + req.ip, 200)))
        fail(429, 'Too many attempts. Try again in 15 minutes.');
      const balances = await many(
        pool,
        'SELECT c.login,coalesce(rb.balance,0)::text balance,cur.name,cur.symbol,cur.kind,cur.minor_units FROM pip_credentials c JOIN children ch ON ch.id=c.child_id AND ch.active JOIN child_settings cs ON cs.child_id=ch.id JOIN currencies cur ON cur.id=cs.currency_id LEFT JOIN reward_balances rb ON rb.family_id=ch.family_id AND rb.child_id=ch.id AND rb.currency_id=cs.currency_id WHERE c.login=ANY($1)',
        [logins.map((x) => str(x, 64).toLowerCase())],
      );
      res.json({ balances: balances.map((x) => ({ ...x, balance: Number(x.balance) })) });
    }),
  );
  app.post(
    '/logout',
    wrap(async (req, res) => {
      const t = token(req);
      if (t) await pool.query('DELETE FROM pip_sessions WHERE token_hash=$1', [hash(t)]);
      res
        .clearCookie(cookieFor(req), { httpOnly: true, secure, sameSite: 'strict', path: '/' })
        .json({ ok: true });
    }),
  );

  const readActor = async (req) => {
    if (req.query.previewChild === undefined) return req.actor;
    parent(req);
    const target = await child(pool, req, req.query.previewChild);
    return { ...req.actor, parent_id: null, child_id: target.id };
  };
  const manualAdjustmentHistory = async (s, childId = null, before = null, limit = 25) => {
    const rows = await many(
      pool,
      `SELECT t.id,t.child_id,ch.display_name child_name,ch.emoji child_emoji,t.amount::text amount,t.kind,t.note,t.created_at,
   c.id currency_id,c.name currency_name,c.kind currency_kind,c.symbol,c.minor_units
   FROM reward_transactions t JOIN children ch ON ch.id=t.child_id AND ch.family_id=t.family_id
   JOIN currencies c ON c.id=t.currency_id AND c.family_id=t.family_id
   WHERE t.family_id=$1 AND ($2::uuid IS NULL OR t.child_id=$2) AND ($2::uuid IS NOT NULL OR ch.active)
   AND t.kind IN ('adjustment','bonus') AND t.parent_id IS NOT NULL
   AND t.completion_id IS NULL AND t.redemption_id IS NULL AND t.chore_adjustment_completion_id IS NULL
   AND ($3::uuid IS NULL OR (t.created_at,t.id)<(SELECT p.created_at,p.id FROM reward_transactions p WHERE p.family_id=$1 AND p.id=$3 AND ($2::uuid IS NULL OR p.child_id=$2)))
   ORDER BY t.created_at DESC,t.id DESC LIMIT $4`,
      [s.family_id, s.child_id || childId, before, limit + 1],
    );
    const entries = rows.slice(0, limit).map((r) => ({ ...r, amount: Number(r.amount) }));
    return { entries, nextCursor: rows.length > limit ? entries[entries.length - 1].id : null };
  };
  // Only fixed login prompts are accessible without signing in. Bound inference concurrency.
  // Cache by exact text and family; never persist private speech on disk.
  let voiceQueue = Promise.resolve(),
    voiceJobs = 0,
    voiceCacheBytes = 0;
  const voiceCache = new Map(),
    voicePending = new Map();
  const cachedVoice = (key) => {
    const bytes = voiceCache.get(key);
    if (bytes) {
      voiceCache.delete(key);
      voiceCache.set(key, bytes);
    }
    return bytes;
  };
  function rememberVoice(key, bytes) {
    const size = bytes.byteLength;
    if (size > 48 * 1024 * 1024) return;
    while (
      voiceCache.size &&
      (voiceCacheBytes + size > 48 * 1024 * 1024 || voiceCache.size >= 256)
    ) {
      const oldest = voiceCache.keys().next().value;
      voiceCacheBytes -= voiceCache.get(oldest).byteLength;
      voiceCache.delete(oldest);
    }
    voiceCache.set(key, bytes);
    voiceCacheBytes += size;
  }
  app.post(
    '/speech',
    wrap(async (req, res) => {
      const text = str(req.body?.text, 240),
        isPublic = publicSpeech.has(text),
        actor = isPublic ? null : await session(req);
      if (!isPublic && !actor) fail(401, 'Please sign in.');
      const key = (isPublic ? 'public' : actor.family_id) + ':' + text;
      const cached = cachedVoice(key);
      if (cached) {
        res.type('audio/wav').send(cached);
        return;
      }
      let job = voicePending.get(key);
      if (!job) {
        if (voiceJobs >= 6) fail(503, 'Pip’s voice is busy. Try again.');
        voiceJobs++;
        job = voiceQueue
          .then(async () => {
            const bytes = await (options.generateVoice || generatePipVoice)(text);
            rememberVoice(key, bytes);
            return bytes;
          })
          .finally(() => {
            voicePending.delete(key);
            voiceJobs--;
          });
        voicePending.set(key, job);
        voiceQueue = job.then(
          () => {},
          () => {},
        );
      }
      try {
        const bytes = await job;
        if (!res.destroyed) res.type('audio/wav').send(bytes);
      } catch (error) {
        console.error(
          'Pip voice generation failed:',
          error instanceof Error ? error.stack || error.message : error,
        );
        if (!res.destroyed)
          fail(503, 'Pip’s voice could not load. Check the server terminal for details.');
      }
    }),
  );
  app.get(
    '/balance/history',
    auth,
    wrap(async (req, res) => {
      const s = await readActor(req);
      const requested = req.query.child;
      let childId = s.child_id || null;
      if (requested !== undefined && requested !== 'all') {
        const id = uid(requested);
        if (s.child_id && id !== s.child_id) fail(403, 'This is not your profile.');
        if (
          !(await one(pool, 'SELECT id FROM children WHERE family_id=$1 AND id=$2', [
            s.family_id,
            id,
          ]))
        )
          fail(404, 'Child not found.');
        childId = id;
      }
      const before = req.query.before === undefined ? null : uid(req.query.before);
      res.json(await manualAdjustmentHistory(s, childId, before));
    }),
  );
  app.get(
    '/dashboard',
    auth,
    wrap(async (req, res) => {
      const s = await readActor(req);
      const previewCanWrite =
        !!req.actor.parent_id &&
        req.query.previewChild !== undefined &&
        s.child_id === testPreviewChildId;
      const family = await one(pool, 'SELECT id,name,timezone,completion_sound FROM families WHERE id=$1', [
        s.family_id,
      ]);
      const children = s.parent_id
        ? await many(
            pool,
            'SELECT ch.id,ch.display_name,ch.emoji,ch.theme,ch.avatar_media_id,ch.speech_voice,ch.speech_rate,ch.speech_pitch,ch.button_volume,ch.saving_for_goal_id,cs.require_chore_approval,cs.require_redemption_approval,cs.currency_id,c.login,coalesce(c.child_setup_pending,false) AS setup_pending FROM children ch JOIN child_settings cs ON cs.child_id=ch.id LEFT JOIN pip_credentials c ON c.child_id=ch.id WHERE ch.family_id=$1 AND ch.active ORDER BY ch.created_at',
            [s.family_id],
          )
        : await many(
            pool,
            'SELECT ch.id,coalesce(ch.nickname,ch.display_name) display_name,ch.emoji,ch.theme,ch.avatar_media_id,ch.speech_voice,ch.speech_rate,ch.speech_pitch,ch.button_volume,ch.saving_for_goal_id,cs.require_chore_approval,cs.require_redemption_approval,cs.currency_id FROM children ch JOIN child_settings cs ON cs.child_id=ch.id WHERE ch.family_id=$1 AND ch.id=$2 AND ch.active',
            [s.family_id, s.child_id],
          );
      const id = s.child_id || req.query.child || children[0]?.id;
      const user = await actorInfo(s);
      const currencies = s.parent_id
        ? await many(
            pool,
            'SELECT id,name,symbol,kind,minor_units FROM currencies WHERE family_id=$1 ORDER BY created_at',
            [s.family_id],
          )
        : [];
      const choreLibrary = await familyChores(s);
      // Every regular chore this family has used, including removed ones, for quick re-adding.
      const pastChores = s.parent_id
        ? await many(
            pool,
            "SELECT DISTINCT ON (lower(c.title),c.emoji) c.id,c.title name,c.emoji icon,c.color,c.reward_amount::int points,(c.active AND EXISTS(SELECT 1 FROM chore_assignments a WHERE a.chore_id=c.id AND a.family_id=c.family_id AND a.active)) in_use FROM chores c WHERE c.family_id=$1 AND c.bonus_mode='none' AND NOT c.past_hidden ORDER BY lower(c.title),c.emoji,6 DESC,c.created_at DESC",
            [s.family_id],
          )
        : [];
      const familyApprovals = s.parent_id
        ? await Promise.all([
            many(
              pool,
              "SELECT x.id,c.title name,x.reward_amount::int points,x.occurrence_date::text AS day,x.child_id,ch.display_name child_name,ch.emoji child_emoji,x.currency_id FROM chore_completions x JOIN chore_assignments a ON a.id=x.assignment_id AND a.family_id=x.family_id JOIN chores c ON c.id=a.chore_id AND c.family_id=x.family_id JOIN children ch ON ch.id=x.child_id AND ch.family_id=x.family_id WHERE x.family_id=$1 AND x.status='pending' AND ch.active ORDER BY x.created_at,x.id",
              [s.family_id],
            ),
            many(
              pool,
              "SELECT r.id,p.title name,r.cost::int points,r.status,r.child_id,ch.display_name child_name,ch.emoji child_emoji,r.currency_id FROM redemptions r JOIN prizes p ON p.id=r.prize_id AND p.family_id=r.family_id JOIN children ch ON ch.id=r.child_id AND ch.family_id=r.family_id WHERE r.family_id=$1 AND r.status IN ('pending','approved') AND ch.active ORDER BY r.created_at,r.id",
              [s.family_id],
            ),
          ])
        : null;
      const approvalData = familyApprovals
        ? { familyApprovals: { chores: familyApprovals[0], rewards: familyApprovals[1] } }
        : {};
      const familyBalances = s.parent_id
        ? await many(
            pool,
            "SELECT ch.id child_id,cs.currency_id,coalesce(rb.balance,0)::text balance,coalesce(rb.lifetime_earned,0)::text lifetime,coalesce(earn.total,0)::text today FROM children ch JOIN child_settings cs ON cs.child_id=ch.id JOIN families f ON f.id=ch.family_id LEFT JOIN reward_balances rb ON rb.family_id=ch.family_id AND rb.child_id=ch.id AND rb.currency_id=cs.currency_id LEFT JOIN LATERAL (SELECT sum(t.amount) total FROM reward_transactions t WHERE t.family_id=ch.family_id AND t.child_id=ch.id AND t.currency_id=cs.currency_id AND (t.kind IN ('chore','bonus') OR t.chore_adjustment_completion_id IS NOT NULL) AND (t.created_at AT TIME ZONE f.timezone)::date=(now() AT TIME ZONE f.timezone)::date) earn ON true WHERE ch.family_id=$1 AND ch.active ORDER BY ch.created_at",
            [s.family_id],
          )
        : null;
      const balanceData = familyBalances
        ? {
            familyBalances: familyBalances.map((x) => ({
              ...x,
              balance: Number(x.balance),
              lifetime: Number(x.lifetime),
              today: Number(x.today),
            })),
          }
        : {};
      if (!id)
        return res.json({
          ...approvalData,
          ...balanceData,
          ...(s.parent_id ? { familyAssignments: [], familyGoals: [], familyRedemptions: [] } : {}),
          user,
          family,
          children,
          currencies,
          currency: currencies[0],
          child: null,
          chores: [],
          choreLibrary,
          pastChores,
          goals: [],
          pending: [],
          redemptions: [],
          balance: 0,
          today: 0,
          lifetime: 0,
        });
      const ch = await child(pool, req, id),
        cs = await settings(pool, s, ch.id),
        day = await dateFor(pool, s);
      const [choreRows, goalRows, pending, redemptionRows, balances, today, adjustmentHistory] =
        await Promise.all([
          many(
            pool,
            "SELECT a.id,a.child_id,c.currency_id,c.id chore_id,c.title name,c.emoji icon,c.color,c.media_id,c.reward_amount::int points,c.bonus_mode,c.daily_limit,coalesce(x.times_done,0) times_done,coalesce(x.times_waiting,0) times_waiting,x.latest_status,CASE WHEN c.bonus_mode IN ('daily','weekly') THEN pip_bonus_ready(a.family_id,a.child_id,c.currency_id,$3::date,c.bonus_mode) ELSE true END bonus_ready,a.recurrence,a.starts_on::text,a.ends_on::text,coalesce(shared_done.status,x.status) status,coalesce(shared_done.id,x.id) completion_id,coalesce(rule.shared,false) shared,shared_done.child_id completed_by_child_id,shared_done.display_name completed_by_name,(a.starts_on<=$3::date AND (a.ends_on IS NULL OR a.ends_on>=$3::date) AND (a.recurrence='daily' OR a.recurrence='once' AND a.starts_on=$3::date OR a.recurrence='weekly' AND extract(dow from a.starts_on)=extract(dow from $3::date) OR a.recurrence='custom' AND EXISTS(SELECT 1 FROM chore_schedule_days d WHERE d.assignment_id=a.id AND d.weekday=extract(dow from $3::date)))) AS scheduled_today FROM chore_assignments a JOIN chores c ON c.id=a.chore_id JOIN children assigned_child ON assigned_child.id=a.child_id AND assigned_child.family_id=a.family_id AND assigned_child.active JOIN child_settings assigned_settings ON assigned_settings.child_id=a.child_id LEFT JOIN LATERAL (SELECT count(*) FILTER (WHERE r.status IN ('pending','approved'))::int times_done,count(*) FILTER (WHERE r.status='pending')::int times_waiting,CASE WHEN count(*) FILTER (WHERE r.status IN ('pending','approved'))>=c.daily_limit THEN CASE WHEN bool_or(r.status='pending') THEN 'pending' ELSE 'approved' END ELSE nullif(nullif((array_agg(r.status ORDER BY coalesce(r.reviewed_at,r.created_at) DESC))[1],'pending'),'approved') END status,(array_agg(r.id ORDER BY (r.status IN ('pending','approved')) DESC,coalesce(r.reviewed_at,r.created_at) DESC))[1] id,(array_agg(r.status ORDER BY (r.status IN ('pending','approved')) DESC,coalesce(r.reviewed_at,r.created_at) DESC))[1] latest_status FROM chore_completions r WHERE r.assignment_id=a.id AND r.occurrence_date=$3::date) x ON true LEFT JOIN family_chore_rules rule ON rule.chore_id=c.id AND rule.family_id=c.family_id LEFT JOIN LATERAL (SELECT cc.id,cc.status,cc.child_id,ch.display_name FROM chore_completions cc JOIN children ch ON ch.id=cc.child_id AND ch.family_id=cc.family_id WHERE rule.shared AND cc.family_id=c.family_id AND cc.shared_chore_id=c.id AND cc.occurrence_date=$3::date AND cc.status IN ('pending','approved') LIMIT 1) shared_done ON true WHERE a.family_id=$1 AND ($5::boolean OR a.child_id=$2) AND a.active AND c.active AND c.currency_id=assigned_settings.currency_id AND ($5::boolean OR c.currency_id=$4) AND ($5::boolean OR (a.starts_on<=$3::date AND (a.ends_on IS NULL OR a.ends_on>=$3::date) AND (a.recurrence='daily' OR a.recurrence='once' AND a.starts_on=$3::date OR a.recurrence='weekly' AND extract(dow from a.starts_on)=extract(dow from $3::date) OR a.recurrence='custom' AND EXISTS(SELECT 1 FROM chore_schedule_days d WHERE d.assignment_id=a.id AND d.weekday=extract(dow from $3::date))))) ORDER BY a.created_at",
            [s.family_id, ch.id, day, cs.currency_id, !!s.parent_id],
          ),
          many(
            pool,
            "SELECT g.id,g.child_id,p.currency_id,p.id prize_id,p.title name,p.emoji icon,p.color,p.media_id,p.cost::int points,g.status,p.repeatable,EXISTS(SELECT 1 FROM redemptions r WHERE r.family_id=g.family_id AND r.child_id=g.child_id AND r.prize_id=p.id AND r.status IN ('pending','approved')) AS reward_pending FROM goals g JOIN prizes p ON p.id=g.prize_id AND p.family_id=g.family_id JOIN children gc ON gc.id=g.child_id AND gc.family_id=g.family_id AND gc.active JOIN child_settings gs ON gs.child_id=g.child_id WHERE g.family_id=$1 AND ($4::boolean OR g.child_id=$2) AND g.status='active' AND p.active AND p.currency_id=gs.currency_id AND ($4::boolean OR p.currency_id=$3) ORDER BY g.created_at",
            [s.family_id, ch.id, cs.currency_id, !!s.parent_id],
          ),
          many(
            pool,
            "SELECT x.id,c.title name,x.reward_amount::int points,x.occurrence_date::text AS day FROM chore_completions x JOIN chore_assignments a ON a.id=x.assignment_id JOIN chores c ON c.id=a.chore_id WHERE x.family_id=$1 AND x.child_id=$2 AND x.status='pending' ORDER BY x.created_at",
            [s.family_id, ch.id],
          ),
          many(
            pool,
            'SELECT id,child_id,name,icon,points,status,symbol,minor_units,created_at FROM (SELECT r.id,r.child_id,p.title name,p.emoji icon,r.cost::int points,r.status,c.symbol,c.minor_units,r.created_at,row_number() OVER(PARTITION BY r.child_id ORDER BY r.created_at DESC,r.id) rn FROM redemptions r JOIN prizes p ON p.id=r.prize_id AND p.family_id=r.family_id JOIN currencies c ON c.id=r.currency_id AND c.family_id=r.family_id JOIN children rc ON rc.id=r.child_id AND rc.family_id=r.family_id AND rc.active WHERE r.family_id=$1 AND ($3::boolean OR r.child_id=$2)) history WHERE rn<=50 ORDER BY created_at DESC,id',
            [s.family_id, ch.id, !!s.parent_id],
          ),
          one(
            pool,
            'SELECT balance,lifetime_earned FROM reward_balances WHERE family_id=$1 AND child_id=$2 AND currency_id=$3',
            [s.family_id, ch.id, cs.currency_id],
          ),
          one(
            pool,
            "SELECT coalesce(sum(t.amount),0) total FROM reward_transactions t JOIN families f ON f.id=t.family_id WHERE t.family_id=$1 AND t.child_id=$2 AND t.currency_id=$3 AND (t.kind IN ('chore','bonus') OR t.chore_adjustment_completion_id IS NOT NULL) AND (t.created_at AT TIME ZONE f.timezone)::date=$4::date",
            [s.family_id, ch.id, cs.currency_id, day],
          ),
          s.child_id
            ? manualAdjustmentHistory(s, s.child_id, null, 1)
            : Promise.resolve({ entries: [], nextCursor: null }),
        ]);
      const currency = await one(
        pool,
        'SELECT id,name,symbol,kind,minor_units FROM currencies WHERE id=$1 AND family_id=$2',
        [cs.currency_id, s.family_id],
      );
      res.json({
        previewCanWrite,
        adjustmentHistory,
        ...approvalData,
        ...balanceData,
        ...(s.parent_id
          ? {
              familyAssignments: choreRows,
              familyGoals: goalRows,
              familyRedemptions: redemptionRows,
            }
          : {}),
        user,
        family,
        children,
        currencies,
        currency,
        child: children.find((x) => x.id === ch.id),
        chores: choreRows.filter((x) => x.child_id === ch.id),
        choreLibrary,
        pastChores,
        goals: goalRows.filter((x) => x.child_id === ch.id),
        pending,
        redemptions: redemptionRows.filter((x) => x.child_id === ch.id),
        balance: Number(balances?.balance || 0),
        today: Number(today.total),
        lifetime: Number(balances?.lifetime_earned || 0),
      });
    }),
  );
  app.post(
    '/children',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor,
        name = str(req.body.name, 80),
        pending = req.body.pictures === undefined;
      const secret = pending ? randomBytes(32).toString('hex') : picturePassword(req.body.pictures),
        encoded = await encode(secret);
      const result = await tx(async (db) => {
        await familyLock(db, s);
        const c = await one(
          db,
          'INSERT INTO children(family_id,display_name,auth_subject,emoji) VALUES($1,$2,$3,$4) RETURNING id',
          [s.family_id, name, 'pip:' + randomUUID(), str(req.body.emoji || '🌱', 32)],
        );
        const cur = await one(
          db,
          'SELECT id FROM currencies WHERE family_id=$1 ORDER BY created_at LIMIT 1',
          [s.family_id],
        );
        if (!cur) fail(409, 'Create a currency first.');
        await db.query(
          'INSERT INTO child_settings(family_id,child_id,currency_id) VALUES($1,$2,$3)',
          [s.family_id, c.id, cur.id],
        );
        const rules = await many(
          db,
          "SELECT r.chore_id,r.recurrence,r.starts_on::text,r.ends_on::text,ARRAY(SELECT weekday FROM family_chore_rule_days d WHERE d.chore_id=r.chore_id ORDER BY weekday) days FROM family_chore_rules r JOIN chores co ON co.id=r.chore_id WHERE r.family_id=$1 AND co.active AND co.currency_id=$2 AND (r.ends_on IS NULL OR r.ends_on>=(now() AT TIME ZONE (SELECT timezone FROM families WHERE id=$1))::date) AND (r.recurrence<>'once' OR r.starts_on>=(now() AT TIME ZONE (SELECT timezone FROM families WHERE id=$1))::date)",
          [s.family_id, cur.id],
        );
        for (const rule of rules)
          await assignChore(
            db,
            s,
            rule.chore_id,
            c.id,
            rule.recurrence,
            rule.starts_on,
            rule.ends_on,
            rule.days,
          );
        const login = randomBytes(6).toString('hex');
        await db.query(
          'INSERT INTO pip_credentials(family_id,child_id,login,password_hash,child_setup_pending,child_picture_ciphertext) VALUES($1,$2,$3,$4,$5,$6)',
          [
            s.family_id,
            c.id,
            login,
            encoded,
            pending,
            !pending && vault ? vault.seal(secret, c.id) : null,
          ],
        );
        await audit(db, s, 'create', 'child', c.id, c.id);
        return { id: c.id, login };
      });
      res.status(201).json(result);
    }),
  );
  app.post(
    '/children/setup-code',
    auth,
    wrap(async (req, res) => {
      parent(req);
      needVault();
      const s = req.actor;
      if (!(await rate(pool, 'child-setup-parent:' + s.credential_id, 20)))
        fail(429, 'Too many setup requests. Try again later.');
      const code = randomBytes(8).toString('hex');
      const placeholder = await encode(randomBytes(32).toString('hex'));
      await tx(async (db) => {
        await familyLock(db, s);
        const ch = await child(db, req, req.body.childId);
        const c = await one(
          db,
          "UPDATE pip_credentials SET password_hash=$1,child_setup_pending=true,child_setup_hash=$2,child_setup_expires_at=now()+interval '24 hours',child_picture_ciphertext=NULL WHERE family_id=$3 AND child_id=$4 RETURNING id,login",
          [placeholder, hash(code), s.family_id, ch.id],
        );
        if (!c) fail(404, 'Child login not found.');
        await db.query('DELETE FROM pip_sessions WHERE credential_id=$1', [c.id]);
        await audit(db, s, 'issue_child_setup', 'child', ch.id, ch.id);
      });
      res.json({ code });
    }),
  );
  app.post(
    '/child-setup',
    wrap(async (req, res) => {
      needVault();
      if (!(await rate(pool, 'child-setup-ip:' + req.ip, 20)))
        fail(429, 'Too many setup attempts. Try again later.');
      const code = typeof req.body.code === 'string' ? req.body.code.trim().toLowerCase() : '';
      if (!/^[a-f0-9]{16}$/.test(code)) fail(400, 'Enter the setup code from your parent.');
      if (!Array.isArray(req.body.pictures) || req.body.pictures.length !== 3)
        fail(400, 'Choose three pictures.');
      const secret = picturePassword(req.body.pictures),
        key = hash(code);
      const found = await one(
        pool,
        'SELECT c.id,c.family_id,c.child_id,c.login FROM pip_credentials c JOIN children ch ON ch.id=c.child_id WHERE c.child_setup_hash=$1 AND c.child_setup_pending AND c.child_setup_expires_at>now() AND ch.active',
        [key],
      );
      if (!found)
        fail(400, 'This setup code is invalid or expired. Ask your parent for a new one.');
      const encoded = await encode(secret);
      const result = await tx(async (db) => {
        await familyLock(db, found);
        const c = await one(
          db,
          'UPDATE pip_credentials SET password_hash=$1,child_setup_pending=false,child_setup_hash=NULL,child_setup_expires_at=NULL,child_picture_ciphertext=$2 WHERE id=$3 AND child_setup_pending AND child_setup_hash=$4 AND child_setup_expires_at>now() AND EXISTS(SELECT 1 FROM children ch WHERE ch.id=pip_credentials.child_id AND ch.active) RETURNING id,login',
          [encoded, vault.seal(secret, found.child_id), found.id, key],
        );
        if (!c) fail(400, 'This setup code is invalid or expired.');
        await db.query('DELETE FROM pip_login_attempts WHERE bucket IN ($1,$2)', [
          hash('login:' + c.login),
          hash('child-daily:' + c.login),
        ]);
        await audit(
          db,
          { family_id: found.family_id, parent_id: null, child_id: found.child_id },
          'finish_child_setup',
          'child',
          found.child_id,
        );
        return { token: await loginSession(db, res, c.id, token(req)), login: c.login };
      });
      res.cookie(cookieFor(req), result.token, cookieOptions).json({ login: result.login });
    }),
  );
  app.post(
    '/children/reveal-picture',
    auth,
    wrap(async (req, res) => {
      parent(req);
      needVault();
      const s = req.actor;
      if (!(await rate(pool, 'picture-reveal:' + s.credential_id, 8)))
        fail(429, 'Too many attempts. Try again later.');
      const supplied = str(req.body.parentPassword, 256);
      const record = await one(
        pool,
        'SELECT password_hash FROM pip_credentials WHERE id=$1 AND parent_id=$2',
        [s.credential_id, s.parent_id],
      );
      if (!record || !(await verify(supplied, record.password_hash)))
        fail(400, 'Parent password does not match.');
      const result = await tx(async (db) => {
        await familyLock(db, s);
        const fresh = await one(
          db,
          'SELECT password_hash FROM pip_credentials WHERE id=$1 AND parent_id=$2',
          [s.credential_id, s.parent_id],
        );
        if (!fresh || fresh.password_hash !== record.password_hash)
          fail(400, 'Parent password changed. Try again.');
        const active = await one(
          db,
          'SELECT token_hash FROM pip_sessions WHERE token_hash=$1 AND credential_id=$2 AND expires_at>now()',
          [hash(token(req)), s.credential_id],
        );
        if (!active) fail(401, 'Please sign in again.');
        const ch = await child(db, req, req.body.childId);
        const c = await one(
          db,
          'SELECT password_hash,child_picture_ciphertext,child_setup_pending FROM pip_credentials WHERE family_id=$1 AND child_id=$2',
          [s.family_id, ch.id],
        );
        if (!c || c.child_setup_pending || !c.child_picture_ciphertext)
          fail(409, 'No saved picture password is available. Let your child choose a new one.');
        let secret;
        try {
          secret = vault.open(c.child_picture_ciphertext, ch.id);
        } catch {
          fail(409, 'This password cannot be revealed. Let your child choose a new one.');
        }
        if (!(await verify(secret, c.password_hash)))
          fail(409, 'This password was changed elsewhere. Let your child choose a new one.');
        await audit(db, s, 'reveal_picture_password', 'child', ch.id, ch.id);
        return JSON.parse(secret);
      });
      res.json({ pictures: result });
    }),
  );
  app.post(
    '/children/reset',
    auth,
    wrap(async (req, res) => {
      parent(req);
      needVault();
      const secret = picturePassword(req.body.pictures),
        encoded = await encode(secret),
        s = req.actor;
      await tx(async (db) => {
        await familyLock(db, s);
        const ch = await child(db, req, req.body.childId);
        const c = await one(
          db,
          'UPDATE pip_credentials SET password_hash=$1,child_setup_pending=false,child_setup_hash=NULL,child_setup_expires_at=NULL,child_picture_ciphertext=$4 WHERE family_id=$2 AND child_id=$3 RETURNING id',
          [encoded, s.family_id, ch.id, vault.seal(secret, ch.id)],
        );
        if (!c) fail(404, 'Child login not found.');
        await db.query('DELETE FROM pip_sessions WHERE credential_id=$1', [c.id]);
        const login = (await one(db, 'SELECT login FROM pip_credentials WHERE id=$1', [c.id]))
          .login;
        await db.query('DELETE FROM pip_login_attempts WHERE bucket IN ($1,$2)', [
          hash('login:' + login),
          hash('child-daily:' + login),
        ]);
        await audit(db, s, 'reset_picture_password', 'child', ch.id, ch.id);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/password',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor,
        old = str(req.body.currentPassword, 256),
        next = password(req.body.newPassword);
      const record = await one(pool, 'SELECT password_hash FROM pip_credentials WHERE id=$1', [
        s.credential_id,
      ]);
      if (
        !record ||
        !(await rate(pool, 'password:' + s.credential_id, 8)) ||
        !(await verify(old, record.password_hash))
      )
        fail(400, 'Current password does not match or too many attempts.');
      const encoded = await encode(next);
      const t = await tx(async (db) => {
        await familyLock(db, s);
        const updated = await one(
          db,
          'UPDATE pip_credentials SET password_hash=$1 WHERE id=$2 AND password_hash=$3 RETURNING id',
          [encoded, s.credential_id, record.password_hash],
        );
        if (!updated) fail(409, 'Password was changed elsewhere. Sign in again.');
        await db.query('DELETE FROM pip_sessions WHERE credential_id=$1', [s.credential_id]);
        await db.query(
          'UPDATE pip_password_resets SET used_at=now() WHERE credential_id=$1 AND used_at IS NULL',
          [s.credential_id],
        );
        await audit(db, s, 'change_password', 'parent', s.parent_id);
        return loginSession(db, res, s.credential_id, null);
      });
      res.cookie(cookieFor(req), t, cookieOptions).json({ ok: true });
    }),
  );
  // Adding or removing a parent asks for the signed-in parent's password again,
  // so a device left signed in cannot be used to hand out or take away access.
  const confirmPassword = async (s, value) => {
    const record = await one(pool, 'SELECT password_hash FROM pip_credentials WHERE id=$1', [
      s.credential_id,
    ]);
    if (
      !record ||
      !(await rate(pool, 'password:' + s.credential_id, 8)) ||
      !(await verify(str(value, 256), record.password_hash))
    )
      fail(400, 'Your password does not match or too many attempts.');
  };
  // The parent who created the family. This account cannot be removed.
  const firstParent = async (db, familyId) =>
    (await one(db, 'SELECT id FROM parents WHERE family_id=$1 ORDER BY created_at,id LIMIT 1', [
      familyId,
    ])).id;
  app.get(
    '/parents',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor;
      const first = await firstParent(pool, s.family_id);
      const rows = await many(
        pool,
        'SELECT p.id,p.display_name,p.emoji,c.login FROM parents p JOIN pip_credentials c ON c.parent_id=p.id AND c.family_id=p.family_id WHERE p.family_id=$1 ORDER BY p.created_at,p.id',
        [s.family_id],
      );
      res.json({
        parents: rows.map((r) => ({
          ...r,
          you: r.id === s.parent_id,
          removable: r.id !== s.parent_id && r.id !== first,
        })),
      });
    }),
  );
  app.post(
    '/parents',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor,
        name = str(req.body.name, 80),
        login = email(req.body.email),
        secret = password(req.body.password);
      await confirmPassword(s, req.body.currentPassword);
      const encoded = await encode(secret);
      const added = await tx(async (db) => {
        await familyLock(db, s);
        if (await one(db, 'SELECT id FROM pip_credentials WHERE login=$1', [login]))
          fail(409, 'That email cannot be added. Use a different one.');
        const p = await one(
          db,
          'INSERT INTO parents(family_id,auth_subject,display_name,email) VALUES($1,$2,$3,$4) RETURNING id',
          [s.family_id, 'pip:' + randomUUID(), name, login],
        );
        await db.query(
          'INSERT INTO pip_credentials(family_id,parent_id,login,password_hash) VALUES($1,$2,$3,$4)',
          [s.family_id, p.id, login, encoded],
        );
        await audit(db, s, 'create', 'parent', p.id);
        return p;
      });
      res.status(201).json({ id: added.id });
    }),
  );
  app.post(
    '/parents/delete',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor,
        id = uid(req.body.parentId);
      await confirmPassword(s, req.body.currentPassword);
      await tx(async (db) => {
        await familyLock(db, s);
        const target = await one(
          db,
          'SELECT id FROM pip_credentials WHERE family_id=$1 AND parent_id=$2',
          [s.family_id, id],
        );
        if (!target) fail(404, 'Parent not found.');
        if (id === s.parent_id) fail(400, 'You cannot remove yourself.');
        if (id === (await firstParent(db, s.family_id)))
          fail(403, 'The first parent account cannot be removed.');
        // Remove the sign-in (sessions and reset links go with it). The parent row
        // stays so past approvals still point to someone.
        await db.query('DELETE FROM pip_credentials WHERE id=$1', [target.id]);
        await db.query('UPDATE parents SET email=NULL WHERE family_id=$1 AND id=$2', [
          s.family_id,
          id,
        ]);
        await audit(db, s, 'archive', 'parent', id);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/children/delete',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor,
        id = uid(req.body.childId);
      await tx(async (db) => {
        await familyLock(db, s);
        const ch = await child(db, req, id);
        // Archive the account rather than destroying ledger and audit records.
        await db.query('UPDATE children SET active=false WHERE family_id=$1 AND id=$2', [
          s.family_id,
          ch.id,
        ]);
        await db.query(
          'DELETE FROM pip_sessions WHERE credential_id IN (SELECT id FROM pip_credentials WHERE family_id=$1 AND child_id=$2)',
          [s.family_id, ch.id],
        );
        await db.query(
          'UPDATE pip_credentials SET child_setup_hash=NULL,child_setup_expires_at=NULL,child_picture_ciphertext=NULL WHERE family_id=$1 AND child_id=$2',
          [s.family_id, ch.id],
        );
        await db.query(
          'UPDATE chore_assignments SET active=false WHERE family_id=$1 AND child_id=$2 AND active',
          [s.family_id, ch.id],
        );
        // Release unapproved shared chore claims; approved completions and earned rewards stay intact.
        await db.query(
          "UPDATE chore_completions SET status='rejected',reviewed_at=now(),approved_by=$3 WHERE family_id=$1 AND child_id=$2 AND status='pending'",
          [s.family_id, ch.id, s.parent_id],
        );
        // Reject pending reward requests and refund their reserved funds using the normal ledger rules.
        const pending = await many(
          db,
          "UPDATE redemptions SET status='rejected',reviewed_by=$3,reviewed_at=now() WHERE family_id=$1 AND child_id=$2 AND status='pending' RETURNING *",
          [s.family_id, ch.id, s.parent_id],
        );
        for (const r of pending)
          await db.query(
            "INSERT INTO reward_transactions(family_id,child_id,currency_id,amount,kind,redemption_id,parent_id,request_key) VALUES($1,$2,$3,$4,'refund',$5,$6,$7)",
            [s.family_id, ch.id, r.currency_id, r.cost, r.id, s.parent_id, randomUUID()],
          );
        await db.query(
          "UPDATE goals SET status='archived' WHERE family_id=$1 AND child_id=$2 AND status='active'",
          [s.family_id, ch.id],
        );
        await audit(db, s, 'archive', 'child', ch.id, ch.id);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/children/profile',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor,
        b = req.body;
      await tx(async (db) => {
        await familyLock(db, s);
        const ch = await child(db, req, b.childId);
        const name = b.name === undefined ? ch.display_name : str(b.name, 80);
        const emoji = b.emoji === undefined ? ch.emoji : str(b.emoji, 32);
        await db.query(
          'UPDATE children SET display_name=$1,emoji=$2 WHERE family_id=$3 AND id=$4',
          [name, emoji, s.family_id, ch.id],
        );
        await audit(db, s, 'update', 'child', ch.id, ch.id);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/settings',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor;
      await tx(async (db) => {
        await familyLock(db, s);
        if (req.body.allChildren === true && req.body.childId !== undefined)
          fail(400, 'Choose individual or all children, not both.');
        const targets =
          req.body.allChildren === true
            ? await many(db, 'SELECT id FROM children WHERE family_id=$1 AND active ORDER BY id', [
                s.family_id,
              ])
            : [await child(db, req, req.body.childId)];
        for (const ch of targets) {
          const current = await settings(db, s, ch.id);
          const ca = req.body.requireChoreApproval ?? current.require_chore_approval,
            ra = req.body.requireRedemptionApproval ?? current.require_redemption_approval,
            cur = req.body.currencyId ?? current.currency_id;
          if (typeof ca !== 'boolean' || typeof ra !== 'boolean') fail(400, 'Invalid settings.');
          if (
            !(await one(db, 'SELECT id FROM currencies WHERE id=$1 AND family_id=$2', [
              uid(cur),
              s.family_id,
            ]))
          )
            fail(404, 'Currency not found.');
          if (
            cur !== current.currency_id &&
            (await one(
              db,
              "SELECT id FROM chore_assignments WHERE child_id=$1 AND active UNION ALL SELECT id FROM goals WHERE child_id=$1 AND status='active' UNION ALL SELECT id FROM chore_completions WHERE child_id=$1 AND status='pending' UNION ALL SELECT id FROM redemptions WHERE child_id=$1 AND status IN ('pending','approved') LIMIT 1",
              [ch.id],
            ))
          )
            fail(
              409,
              'Archive active chores and goals and resolve pending approvals before switching currency.',
            );
          await db.query(
            'UPDATE child_settings SET require_chore_approval=$1,require_redemption_approval=$2,currency_id=$3 WHERE family_id=$4 AND child_id=$5',
            [ca, ra, cur, s.family_id, ch.id],
          );
          await audit(db, s, 'update', 'settings', ch.id, ch.id);
        }
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/currencies',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor;
      const kind = req.body.kind;
      if (!['token', 'money'].includes(kind)) fail(400, 'Invalid currency type.');
      const minor = kind === 'money' ? 2 : 0;
      const result = await one(
        pool,
        'INSERT INTO currencies(family_id,name,symbol,kind,minor_units) VALUES($1,$2,$3,$4,$5) RETURNING id',
        [s.family_id, str(req.body.name, 40), str(req.body.symbol, 8), kind, minor],
      );
      res.status(201).json(result);
    }),
  );
  app.post(
    '/button-volume',
    auth,
    wrap(async (req, res) => {
      const s = req.actor,
        b = req.body,
        volume = b.volume;
      if (!Number.isInteger(volume) || volume < 0 || volume > 100)
        fail(400, 'Volume must be between 0 and 100.');
      await tx(async (db) => {
        await familyLock(db, s);
        if (b.allChildren === true) {
          parent(req);
          if (b.childId !== undefined) fail(400, 'Choose individual or all children, not both.');
          await db.query('UPDATE children SET button_volume=$1 WHERE family_id=$2 AND active', [
            volume,
            s.family_id,
          ]);
          return;
        }
        let table = s.parent_id ? 'parents' : 'children',
          id = s.parent_id || s.child_id;
        if (b.childId !== undefined) {
          parent(req);
          const ch = await child(db, req, b.childId);
          table = 'children';
          id = ch.id;
        }
        const updated = await one(
          db,
          'UPDATE ' + table + ' SET button_volume=$1 WHERE family_id=$2 AND id=$3 RETURNING id',
          [volume, s.family_id, id],
        );
        if (!updated) fail(404, 'Profile not found.');
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/voice-settings',
    auth,
    wrap(async (req, res) => {
      const s = req.actor,
        b = req.body;
      const voice = b.voice,
        rateValue = b.rate,
        pitch = b.pitch;
      if (
        typeof voice !== 'string' ||
        voice.length > 500 ||
        typeof rateValue !== 'number' ||
        !Number.isFinite(rateValue) ||
        rateValue < 0.7 ||
        rateValue > 1.3 ||
        typeof pitch !== 'number' ||
        !Number.isFinite(pitch) ||
        pitch < 0.7 ||
        pitch > 1.3
      )
        fail(400, 'Invalid voice settings.');
      await tx(async (db) => {
        await familyLock(db, s);
        if (b.allChildren === true) {
          parent(req);
          if (b.childId !== undefined) fail(400, 'Choose individual or all children, not both.');
          await db.query(
            'UPDATE children SET speech_voice=$1,speech_rate=$2,speech_pitch=$3 WHERE family_id=$4 AND active',
            [voice, rateValue, pitch, s.family_id],
          );
          return;
        }
        let table = s.parent_id ? 'parents' : 'children',
          id = s.parent_id || s.child_id;
        if (b.childId !== undefined) {
          parent(req);
          const ch = await child(db, req, b.childId);
          table = 'children';
          id = ch.id;
        }
        const updated = await one(
          db,
          'UPDATE ' +
            table +
            ' SET speech_voice=$1,speech_rate=$2,speech_pitch=$3 WHERE family_id=$4 AND id=$5 RETURNING id',
          [voice, rateValue, pitch, s.family_id, id],
        );
        if (!updated) fail(404, 'Profile not found.');
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/completion-sound',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor,
        sound = req.body.sound;
      if (!['ta-da', 'level-up', 'bubble-party', 'woo-hoo'].includes(sound))
        fail(400, 'Invalid completion sound.');
      await tx(async (db) => {
        await familyLock(db, s);
        await db.query('UPDATE families SET completion_sound=$1 WHERE id=$2', [sound, s.family_id]);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/saving-for',
    auth,
    wrap(async (req, res) => {
      const s = req.actor;
      if (!s.child_id) fail(403, 'Sign in as the child to pick a reward.');
      const id = uid(req.body.id);
      await tx(async (db) => {
        await familyLock(db, s);
        const ch = await child(db, req);
        const g = await one(
          db,
          "SELECT g.id FROM goals g JOIN prizes p ON p.id=g.prize_id AND p.family_id=g.family_id WHERE g.id=$1 AND g.family_id=$2 AND g.child_id=$3 AND g.status='active' AND p.active",
          [id, s.family_id, ch.id],
        );
        if (!g) fail(404, 'Reward not found.');
        await db.query('UPDATE children SET saving_for_goal_id=$1 WHERE family_id=$2 AND id=$3', [
          g.id,
          s.family_id,
          ch.id,
        ]);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/speaker-buttons',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor,
        show = req.body.show;
      if (typeof show !== 'boolean') fail(400, 'Invalid speaker preference.');
      await tx(async (db) => {
        await familyLock(db, s);
        await db.query('UPDATE parents SET show_speaker_buttons=$1 WHERE family_id=$2 AND id=$3', [
          show,
          s.family_id,
          s.parent_id,
        ]);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/profile',
    auth,
    wrap(async (req, res) => {
      const s = req.actor,
        b = req.body;
      await tx(async (db) => {
        await familyLock(db, s);
        const id = s.parent_id || s.child_id,
          table = s.parent_id ? 'parents' : 'children';
        const p = await one(
          db,
          'SELECT display_name,emoji,theme,avatar_media_id,speech_voice,speech_rate,speech_pitch,button_volume FROM ' +
            table +
            ' WHERE family_id=$1 AND id=$2',
          [s.family_id, id],
        );
        // A child's name change is only their nickname; the name the parent set is never touched.
        const name = b.name === undefined || !s.parent_id ? p.display_name : str(b.name, 80),
          emoji = b.emoji === undefined ? p.emoji : str(b.emoji, 32),
          theme = b.theme ?? p.theme;
        if (!themes.includes(theme)) fail(400, 'Unknown theme.');
        if (b.image !== undefined && b.image !== null)
          fail(400, 'Picture uploads are disabled. Choose an emoji instead.');
        const media = b.emoji !== undefined || b.image === null ? null : p.avatar_media_id;
        await db.query(
          'UPDATE ' +
            table +
            ' SET display_name=$1,emoji=$2,theme=$3,avatar_media_id=$4 WHERE family_id=$5 AND id=$6',
          [name, emoji, theme, media, s.family_id, id],
        );
        if (!s.parent_id && b.name !== undefined) {
          const nickname = b.name === '' ? null : str(b.name, 80);
          await db.query(
            'UPDATE children SET nickname=nullif($1,display_name) WHERE family_id=$2 AND id=$3',
            [nickname, s.family_id, id],
          );
        }
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/items',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor,
        b = req.body;
      const kind = b.kind;
      if (!['chore', 'goal'].includes(kind)) fail(400, 'Invalid item type.');
      const name = str(b.name, 120),
        icon = str(b.icon || '⭐', 32),
        points = amount(b.points),
        color = /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : '#b6ffcc';
      const result = await tx(async (db) => {
        await familyLock(db, s);
        const day = await dateFor(db, s),
          media = null;
        if (b.image !== undefined && b.image !== null)
          fail(400, 'Picture uploads are disabled. Choose an emoji instead.');
        if (kind === 'chore' && b.saveOnly === true) {
          // Stored like a removed chore: listed under past chores, assigned to no one.
          const cur = await one(
            db,
            'SELECT id FROM currencies WHERE family_id=$1 ORDER BY created_at LIMIT 1',
            [s.family_id],
          );
          if (!cur) fail(409, 'Create a reward currency first.');
          const c = await one(
            db,
            'INSERT INTO chores(family_id,title,emoji,color,currency_id,reward_amount,active) VALUES($1,$2,$3,$4,$5,$6,false) RETURNING id',
            [s.family_id, name, icon, color, cur.id, points],
          );
          await audit(db, s, 'create', 'chore', c.id);
          return { id: c.id, choreId: c.id, assignmentIds: [] };
        }
        if (kind === 'chore') {
          const scope = b.scope ?? (b.childId ? 'selected' : 'all');
          if (!['all', 'selected', 'shared'].includes(scope))
            fail(400, 'Invalid assignment option.');
          const bonusMode = b.bonusMode ?? 'none';
          if (!['none', 'manual', 'daily', 'weekly'].includes(bonusMode))
            fail(400, 'Invalid bonus type.');
          const dailyLimit = repeatLimit(bonusMode, b.dailyLimit ?? 1);
          const rec = b.recurrence || 'daily';
          if (!['daily', 'once', 'weekly', 'custom'].includes(rec)) fail(400, 'Invalid schedule.');
          if (bonusMode !== 'none' && scope === 'shared')
            fail(400, 'Bonus opportunities must have individual assignments.');
          if (
            (bonusMode === 'daily' && rec !== 'daily') ||
            (bonusMode === 'weekly' && rec !== 'weekly')
          )
            fail(400, 'The bonus schedule must match its qualification rule.');
          const starts = b.startsOn || day,
            ends = b.endsOn || null;
          if (
            !/^\d{4}-\d{2}-\d{2}$/.test(starts) ||
            (ends && (!/^\d{4}-\d{2}-\d{2}$/.test(ends) || ends < starts))
          )
            fail(400, 'Invalid schedule dates.');
          let days = [];
          if (rec === 'custom') {
            if (
              !Array.isArray(b.days) ||
              !b.days.length ||
              b.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)
            )
              fail(400, 'Choose schedule days.');
            days = [...new Set(b.days)];
          }
          let ids = [];
          if (scope === 'selected') {
            const requested = b.childIds ?? (b.childId ? [b.childId] : []);
            if (!Array.isArray(requested) || !requested.length || requested.length > 200)
              fail(400, 'Select at least one child.');
            ids = [...new Set(requested.map(uid))];
          }
          const targets = await many(
            db,
            'SELECT ch.id,cs.currency_id FROM children ch JOIN child_settings cs ON cs.child_id=ch.id WHERE ch.family_id=$1 AND ch.active AND ($2::boolean OR ch.id=ANY($3::uuid[])) ORDER BY ch.created_at',
            [s.family_id, scope !== 'selected', ids],
          );
          if (scope === 'selected' && targets.length !== ids.length) fail(404, 'Child not found.');
          const defaultCurrency = await one(
            db,
            'SELECT id FROM currencies WHERE family_id=$1 ORDER BY created_at LIMIT 1',
            [s.family_id],
          );
          const currencyId = scope !== 'selected' ? defaultCurrency?.id : targets[0]?.currency_id;
          if (!currencyId) fail(409, 'Create a reward currency first.');
          if (targets.some((t) => t.currency_id !== currencyId))
            fail(
              409,
              'These children use different reward currencies. Create separate chores for each currency.',
            );
          const c = await one(
            db,
            'INSERT INTO chores(family_id,title,emoji,color,currency_id,reward_amount,media_id,bonus_mode,daily_limit) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',
            [s.family_id, name, icon, color, currencyId, points, media, bonusMode, dailyLimit],
          );
          if (scope !== 'selected') {
            await db.query(
              'INSERT INTO family_chore_rules(family_id,chore_id,recurrence,starts_on,ends_on,shared) VALUES($1,$2,$3,$4,$5,$6)',
              [s.family_id, c.id, rec, starts, ends, scope === 'shared'],
            );
            for (const d of days)
              await db.query(
                'INSERT INTO family_chore_rule_days(family_id,chore_id,weekday) VALUES($1,$2,$3)',
                [s.family_id, c.id, d],
              );
          }
          const assignments = [];
          for (const target of targets) {
            const a = await assignChore(db, s, c.id, target.id, rec, starts, ends, days);
            assignments.push(a.id);
          }
          await audit(db, s, 'create', 'chore', c.id);
          return { id: assignments[0] || c.id, choreId: c.id, assignmentIds: assignments };
        }
        const requested = b.childIds ?? (b.childId ? [b.childId] : []);
        if (!Array.isArray(requested) || !requested.length || requested.length > 200)
          fail(400, 'Select at least one child.');
        const ids = [...new Set(requested.map(uid))];
        const targets = await many(
          db,
          'SELECT ch.id,cs.currency_id FROM children ch JOIN child_settings cs ON cs.child_id=ch.id WHERE ch.family_id=$1 AND ch.active AND ch.id=ANY($2::uuid[]) ORDER BY ch.created_at',
          [s.family_id, ids],
        );
        if (targets.length !== ids.length) fail(404, 'Child not found.');
        if (targets.some((t) => t.currency_id !== targets[0].currency_id))
          fail(
            409,
            'These children use different reward currencies. Create separate rewards for each currency.',
          );
        if (b.repeatable !== undefined && typeof b.repeatable !== 'boolean')
          fail(400, 'Invalid reward type.');
        const goalIds = [];
        for (const target of targets) {
          const p = await one(
            db,
            'INSERT INTO prizes(family_id,title,emoji,color,currency_id,cost,media_id,repeatable) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
            [
              s.family_id,
              name,
              icon,
              color,
              target.currency_id,
              points,
              media,
              b.repeatable === true,
            ],
          );
          const g = await one(
            db,
            'INSERT INTO goals(family_id,child_id,prize_id) VALUES($1,$2,$3) RETURNING id',
            [s.family_id, target.id, p.id],
          );
          await audit(db, s, 'create', 'goal', g.id, target.id);
          goalIds.push(g.id);
        }
        return { id: goalIds[0], goalIds };
      });
      res.status(201).json(result);
    }),
  );
  app.post(
    '/chores/edit',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor,
        b = req.body,
        id = uid(b.id);
      const name = str(b.name, 120),
        icon = str(b.icon || '⭐', 32),
        points = amount(b.points);
      if (typeof b.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(b.color))
        fail(400, 'Invalid card color.');
      const rec = b.recurrence;
      if (!['daily', 'once', 'weekly', 'custom'].includes(rec)) fail(400, 'Invalid schedule.');
      let days = [];
      if (rec === 'custom') {
        if (
          !Array.isArray(b.days) ||
          !b.days.length ||
          b.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)
        )
          fail(400, 'Choose schedule days.');
        days = [...new Set(b.days)];
      }
      await tx(async (db) => {
        await familyLock(db, s);
        const old = await one(
          db,
          'SELECT id,emoji,bonus_mode,daily_limit FROM chores WHERE id=$1 AND family_id=$2 AND active FOR UPDATE',
          [id, s.family_id],
        );
        if (!old) fail(404, 'Chore not found.');
        const mode = b.bonusMode ?? old.bonus_mode;
        if (
          !['none', 'manual', 'daily', 'weekly'].includes(mode) ||
          (old.bonus_mode === 'none') !== (mode === 'none')
        )
          fail(400, 'Invalid bonus type.');
        if ((mode === 'daily' && rec !== 'daily') || (mode === 'weekly' && rec !== 'weekly'))
          fail(400, 'The bonus schedule must match its qualification rule.');
        if (
          mode !== old.bonus_mode &&
          (await one(
            db,
            "SELECT x.id FROM chore_completions x JOIN chore_assignments a ON a.id=x.assignment_id WHERE a.chore_id=$1 AND x.family_id=$2 AND x.status='pending' LIMIT 1",
            [id, s.family_id],
          ))
        )
          fail(409, 'Review pending bonus claims before changing the bonus type.');
        const day = await dateFor(db, s),
          starts = b.startsOn || day,
          ends = b.endsOn || null;
        if (
          typeof starts !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}$/.test(starts) ||
          (ends && (typeof ends !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ends) || ends < starts))
        )
          fail(400, 'Invalid schedule dates.');
        const dailyLimit = repeatLimit(mode, b.dailyLimit ?? old.daily_limit);
        // Update definitions in place, retaining assignment IDs and immutable completion/ledger records.
        await db.query(
          'UPDATE chores SET title=$1,emoji=$2,color=$3,reward_amount=$4,media_id=CASE WHEN emoji=$2 THEN media_id ELSE NULL END,bonus_mode=$7,daily_limit=$8 WHERE id=$5 AND family_id=$6',
          [name, icon, b.color, points, id, s.family_id, mode, dailyLimit],
        );
        const rule = await one(
          db,
          'UPDATE family_chore_rules SET recurrence=$1,starts_on=$2,ends_on=$3 WHERE chore_id=$4 AND family_id=$5 RETURNING chore_id',
          [rec, starts, ends, id, s.family_id],
        );
        if (rule) {
          await db.query('DELETE FROM family_chore_rule_days WHERE family_id=$1 AND chore_id=$2', [
            s.family_id,
            id,
          ]);
          for (const d of days)
            await db.query(
              'INSERT INTO family_chore_rule_days(family_id,chore_id,weekday) VALUES($1,$2,$3)',
              [s.family_id, id, d],
            );
        }
        const assignments = await many(
          db,
          'UPDATE chore_assignments SET recurrence=$1,starts_on=$2,ends_on=$3 WHERE family_id=$4 AND chore_id=$5 AND active RETURNING id',
          [rec, starts, ends, s.family_id, id],
        );
        for (const assignment of assignments) {
          await db.query(
            'DELETE FROM chore_schedule_days WHERE family_id=$1 AND assignment_id=$2',
            [s.family_id, assignment.id],
          );
          for (const d of days)
            await db.query(
              'INSERT INTO chore_schedule_days(family_id,assignment_id,weekday) VALUES($1,$2,$3)',
              [s.family_id, assignment.id, d],
            );
        }
        await audit(db, s, 'edit', 'chore', id);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/rewards/edit',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor,
        b = req.body,
        id = uid(b.id);
      const name = str(b.name, 120),
        icon = str(b.icon || '🎁', 32),
        points = amount(b.points);
      if (typeof b.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(b.color))
        fail(400, 'Invalid card color.');
      if (typeof b.repeatable !== 'boolean') fail(400, 'Invalid reward type.');
      await tx(async (db) => {
        await familyLock(db, s);
        const old = await one(
          db,
          "SELECT g.child_id,g.prize_id FROM goals g JOIN prizes p ON p.id=g.prize_id AND p.family_id=g.family_id WHERE g.id=$1 AND g.family_id=$2 AND g.status='active' AND p.active",
          [id, s.family_id],
        );
        if (!old) fail(404, 'Reward not found.');
        // Pending requests keep the cost they reserved; only the reward itself changes.
        await db.query(
          'UPDATE prizes SET title=$1,emoji=$2,color=$3,cost=$4,media_id=CASE WHEN emoji=$2 THEN media_id ELSE NULL END,repeatable=$5 WHERE id=$6 AND family_id=$7',
          [name, icon, b.color, points, b.repeatable, old.prize_id, s.family_id],
        );
        await audit(db, s, 'edit', 'goal', id, old.child_id);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/chores/forget',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor,
        id = uid(req.body.id);
      await tx(async (db) => {
        await familyLock(db, s);
        const c = await one(db, 'SELECT title,emoji FROM chores WHERE family_id=$1 AND id=$2', [
          s.family_id,
          id,
        ]);
        if (!c) fail(404, 'Chore not found.');
        // The list shows one entry per name and emoji, so hide every copy of it.
        const same = 'family_id=$1 AND lower(title)=lower($2) AND emoji IS NOT DISTINCT FROM $3';
        const values = [s.family_id, c.title, c.emoji];
        const used = await one(
          db,
          `SELECT id FROM chores c WHERE ${same} AND active AND EXISTS(SELECT 1 FROM chore_assignments a WHERE a.chore_id=c.id AND a.family_id=c.family_id AND a.active) LIMIT 1`,
          values,
        );
        if (used) fail(409, 'Remove this chore in Manage before deleting it.');
        await db.query(`UPDATE chores SET past_hidden=true WHERE ${same}`, values);
        await audit(db, s, 'archive', 'chore', id);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/chores/archive',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor,
        id = uid(req.body.id);
      await tx(async (db) => {
        await familyLock(db, s);
        const c = await one(
          db,
          'UPDATE chores SET active=false WHERE family_id=$1 AND id=$2 AND active RETURNING id',
          [s.family_id, id],
        );
        if (!c) fail(404, 'Chore not found.');
        await db.query(
          'UPDATE chore_assignments SET active=false WHERE family_id=$1 AND chore_id=$2 AND active',
          [s.family_id, id],
        );
        await audit(db, s, 'archive', 'chore', id);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/items/archive',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor,
        b = req.body,
        id = uid(b.id);
      await tx(async (db) => {
        await familyLock(db, s);
        const ch = await child(db, req, b.childId);
        let result;
        if (b.kind === 'chore')
          result = await one(
            db,
            'UPDATE chore_assignments SET active=false WHERE id=$1 AND family_id=$2 AND child_id=$3 AND active RETURNING id',
            [id, s.family_id, ch.id],
          );
        else if (b.kind === 'goal')
          result = await one(
            db,
            "UPDATE goals SET status='archived' WHERE id=$1 AND family_id=$2 AND child_id=$3 AND status='active' RETURNING id",
            [id, s.family_id, ch.id],
          );
        else fail(400, 'Invalid item.');
        if (!result) fail(404, 'Item not found.');
        await audit(db, s, 'archive', b.kind, id, ch.id);
      });
      res.json({ ok: true });
    }),
  );
  async function choreCreditNet(db, s, row) {
    const result = await one(
      db,
      'SELECT coalesce(sum(amount),0) total,count(*) FILTER(WHERE completion_id=$2) original_count FROM reward_transactions WHERE family_id=$1 AND (completion_id=$2 OR chore_adjustment_completion_id=$2)',
      [s.family_id, row.id],
    );
    return { total: BigInt(result.total), hasOriginal: Number(result.original_count) > 0 };
  }
  async function credit(db, s, row) {
    const reward = BigInt(row.reward_amount);
    if (reward <= 0n) return;
    const net = await choreCreditNet(db, s, row),
      delta = reward - net.total;
    if (delta <= 0n) return;
    if (!net.hasOriginal)
      await db.query(
        "INSERT INTO reward_transactions(family_id,child_id,currency_id,amount,kind,completion_id,parent_id,request_key) VALUES($1,$2,$3,$4,'chore',$5,$6,$5) ON CONFLICT(completion_id) DO NOTHING",
        [s.family_id, row.child_id, row.currency_id, reward.toString(), row.id, s.parent_id],
      );
    else
      await db.query(
        "INSERT INTO reward_transactions(family_id,child_id,currency_id,amount,kind,chore_adjustment_completion_id,parent_id,note,request_key) VALUES($1,$2,$3,$4,'adjustment',$5,$6,'Chore completed again after undo',$7)",
        [
          s.family_id,
          row.child_id,
          row.currency_id,
          delta.toString(),
          row.id,
          s.parent_id,
          randomUUID(),
        ],
      );
  }
  app.post(
    '/complete',
    auth,
    wrap(async (req, res) => {
      const s = req.actor;
      const id = uid(req.body.id);
      await tx(async (db) => {
        await familyLock(db, s);
        const ch = await child(db, req, req.body.childId),
          cs = await settings(db, s, ch.id),
          day = await dateFor(db, s);
        const a = await one(
          db,
          "SELECT a.id,c.id chore_id,c.currency_id,c.reward_amount,c.bonus_mode,c.daily_limit,coalesce(rule.shared,false) shared FROM chore_assignments a JOIN chores c ON c.id=a.chore_id LEFT JOIN family_chore_rules rule ON rule.chore_id=c.id AND rule.family_id=c.family_id WHERE a.family_id=$1 AND a.child_id=$2 AND a.id=$3 AND a.active AND c.active AND c.currency_id=$5 AND a.starts_on<=$4::date AND (a.ends_on IS NULL OR a.ends_on>=$4::date) AND (a.recurrence='daily' OR a.recurrence='once' AND a.starts_on=$4::date OR a.recurrence='weekly' AND extract(dow from a.starts_on)=extract(dow from $4::date) OR a.recurrence='custom' AND EXISTS(SELECT 1 FROM chore_schedule_days d WHERE d.assignment_id=a.id AND d.weekday=extract(dow from $4::date)))",
          [s.family_id, ch.id, id, day, cs.currency_id],
        );
        if (!a) fail(404, 'Chore is not scheduled today.');
        if (a.shared) {
          const claimed = await one(
            db,
            "SELECT child_id FROM chore_completions WHERE family_id=$1 AND shared_chore_id=$2 AND occurrence_date=$3::date AND status IN ('pending','approved')",
            [s.family_id, a.chore_id, day],
          );
          if (claimed && claimed.child_id !== ch.id)
            fail(409, 'Another child has already completed this shared chore.');
        }
        if (a.bonus_mode === 'daily' || a.bonus_mode === 'weekly') {
          const ready = await one(db, 'SELECT pip_bonus_ready($1,$2,$3,$4,$5) ready', [
            s.family_id,
            ch.id,
            a.currency_id,
            day,
            a.bonus_mode,
          ]);
          if (!ready.ready)
            fail(409, 'Finish the required regular chores before claiming this bonus.');
        }
        const status =
          s.parent_id || (a.bonus_mode === 'none' && !cs.require_chore_approval)
            ? 'approved'
            : 'pending';
        // Each repeat of a bonus is its own row; a once-a-day chore only ever needs row 1.
        const rows = await many(
          db,
          'SELECT repeat_number,status FROM chore_completions WHERE family_id=$1 AND assignment_id=$2 AND occurrence_date=$3::date ORDER BY repeat_number',
          [s.family_id, id, day],
        );
        const done = rows.filter((r) => r.status === 'pending' || r.status === 'approved').length;
        // A repeated tap or retried request carries an old count and must not count twice.
        if (req.body.timesDone !== undefined && req.body.timesDone !== done) return;
        // A parent approves a waiting claim first, then a freed row is reused, then a new one.
        const reuse =
          (s.parent_id && rows.find((r) => r.status === 'pending')) ||
          (done < a.daily_limit &&
            rows.find((r) => r.status === 'rejected' || r.status === 'undone'));
        if (!reuse && done >= a.daily_limit) return;
        const repeat = reuse ? reuse.repeat_number : (rows.at(-1)?.repeat_number || 0) + 1;
        const x = await one(
          db,
          "INSERT INTO chore_completions(family_id,assignment_id,child_id,occurrence_date,currency_id,reward_amount,status,reviewed_at,approved_by,repeat_number) VALUES($1,$2,$3,$4,$5,$6,$7,CASE WHEN $7='approved' THEN now() ELSE NULL END,$8,$9) ON CONFLICT(assignment_id,occurrence_date,repeat_number) DO UPDATE SET status=excluded.status,reviewed_at=excluded.reviewed_at,approved_by=excluded.approved_by WHERE chore_completions.status IN ('rejected','undone') OR (chore_completions.status='pending' AND excluded.approved_by IS NOT NULL) RETURNING *",
          [
            s.family_id,
            id,
            ch.id,
            day,
            a.currency_id,
            a.reward_amount,
            status,
            s.parent_id || null,
            repeat,
          ],
        );
        if (x && x.status === 'approved') await credit(db, s, x);
        if (x) await audit(db, s, 'complete', 'chore', x.id, ch.id);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/complete/undo',
    auth,
    wrap(async (req, res) => {
      const s = req.actor,
        id = uid(req.body.completionId);
      await tx(async (db) => {
        await familyLock(db, s);
        if (s.child_id) await child(db, req);
        const day = await dateFor(db, s);
        const row = await one(
          db,
          'SELECT *,occurrence_date::text AS occurrence_day FROM chore_completions WHERE family_id=$1 AND id=$2 AND ($3::uuid IS NULL OR child_id=$3)',
          [s.family_id, id, s.child_id || null],
        );
        if (!row) fail(404, 'Completion not found.');
        if (row.status === 'undone') return;
        if (row.status !== 'approved' && row.status !== 'pending')
          fail(409, 'This chore is not complete.');
        if (row.occurrence_day !== day) fail(409, "Only today's completion can be undone.");
        if (row.status === 'approved') {
          const net = await choreCreditNet(db, s, row);
          if (net.total > 0n) {
            const bal = await one(
              db,
              'SELECT balance FROM reward_balances WHERE family_id=$1 AND child_id=$2 AND currency_id=$3',
              [s.family_id, row.child_id, row.currency_id],
            );
            if (BigInt(bal?.balance || 0) < net.total)
              fail(409, 'These rewards have already been spent. Restore the balance first.');
            await db.query(
              "INSERT INTO reward_transactions(family_id,child_id,currency_id,amount,kind,chore_adjustment_completion_id,parent_id,note,request_key) VALUES($1,$2,$3,$4,'adjustment',$5,$6,'Chore completion undone',$7)",
              [
                s.family_id,
                row.child_id,
                row.currency_id,
                (-net.total).toString(),
                row.id,
                s.parent_id,
                randomUUID(),
              ],
            );
          }
        }
        await db.query(
          "UPDATE chore_completions SET status='undone',reviewed_at=now(),approved_by=NULL WHERE family_id=$1 AND id=$2",
          [s.family_id, row.id],
        );
        await audit(db, s, 'undo', 'completion', row.id, row.child_id);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/review',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor,
        b = req.body,
        id = uid(b.id);
      if (typeof b.approve !== 'boolean') fail(400, 'Invalid review.');
      await tx(async (db) => {
        await familyLock(db, s);
        const row = await one(
          db,
          "UPDATE chore_completions SET status=$1,approved_by=$2,reviewed_at=now() WHERE id=$3 AND family_id=$4 AND status='pending' RETURNING *",
          [b.approve ? 'approved' : 'rejected', s.parent_id, id, s.family_id],
        );
        if (!row) fail(409, 'Already reviewed or not found.');
        if (b.approve) {
          const rule = await one(
            db,
            'SELECT c.bonus_mode FROM chore_assignments a JOIN chores c ON c.id=a.chore_id WHERE a.id=$1 AND a.family_id=$2',
            [row.assignment_id, s.family_id],
          );
          if (rule?.bonus_mode === 'daily' || rule?.bonus_mode === 'weekly') {
            const ready = await one(db, 'SELECT pip_bonus_ready($1,$2,$3,$4::date,$5) ready', [
              s.family_id,
              row.child_id,
              row.currency_id,
              row.occurrence_date,
              rule.bonus_mode,
            ]);
            if (!ready.ready) fail(409, 'The required regular chores are not all approved.');
          }
          await credit(db, s, row);
        }
        await audit(db, s, b.approve ? 'approve' : 'reject', 'completion', id, row.child_id);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/redeem',
    auth,
    wrap(async (req, res) => {
      const s = req.actor;
      if (!s.child_id) fail(403, 'Sign in as the child to request a reward.');
      const id = uid(req.body.id),
        key = uid(req.body.requestKey);
      await tx(async (db) => {
        await familyLock(db, s);
        const ch = await child(db, req),
          cs = await settings(db, s, ch.id);
        const previous = await one(
          db,
          'SELECT id FROM redemptions WHERE request_key=$1 AND family_id=$2 AND child_id=$3',
          [key, s.family_id, ch.id],
        );
        if (previous) return;
        const g = await one(
          db,
          "SELECT g.id,p.id prize_id,p.currency_id,p.cost,p.repeatable FROM goals g JOIN prizes p ON p.id=g.prize_id WHERE g.id=$1 AND g.family_id=$2 AND g.child_id=$3 AND g.status='active' AND p.active AND p.currency_id=$4",
          [id, s.family_id, ch.id, cs.currency_id],
        );
        if (!g) fail(404, 'Reward not found.');
        const existing = await one(
          db,
          "SELECT id FROM redemptions WHERE family_id=$1 AND child_id=$2 AND prize_id=$3 AND (status IN ('pending','approved') OR (NOT $4::boolean AND status='fulfilled'))",
          [s.family_id, ch.id, g.prize_id, g.repeatable],
        );
        if (existing) fail(409, 'Reward already requested.');
        const bal = await one(
          db,
          'SELECT balance FROM reward_balances WHERE family_id=$1 AND child_id=$2 AND currency_id=$3',
          [s.family_id, ch.id, g.currency_id],
        );
        if (BigInt(bal?.balance || 0) < BigInt(g.cost)) fail(409, 'Not enough rewards.');
        const r = await one(
          db,
          'INSERT INTO redemptions(family_id,child_id,prize_id,currency_id,cost,status,request_key) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',
          [
            s.family_id,
            ch.id,
            g.prize_id,
            g.currency_id,
            g.cost,
            cs.require_redemption_approval ? 'pending' : 'approved',
            key,
          ],
        );
        // Reserve funds immediately, including pending requests; rejected requests refund atomically.
        await db.query(
          "INSERT INTO reward_transactions(family_id,child_id,currency_id,amount,kind,redemption_id,request_key) VALUES($1,$2,$3,-$4::bigint,'redemption',$5,$6)",
          [s.family_id, ch.id, g.currency_id, g.cost, r.id, randomUUID()],
        );
        if (!cs.require_redemption_approval && !g.repeatable)
          await db.query("UPDATE goals SET status='achieved' WHERE id=$1", [g.id]);
        await audit(db, s, 'request', 'redemption', r.id, ch.id);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/redemptions/review',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor,
        b = req.body,
        id = uid(b.id);
      if (!['approve', 'reject', 'fulfill'].includes(b.action)) fail(400, 'Invalid action.');
      await tx(async (db) => {
        await familyLock(db, s);
        const from = b.action === 'fulfill' ? 'approved' : 'pending',
          to =
            b.action === 'approve' ? 'approved' : b.action === 'reject' ? 'rejected' : 'fulfilled';
        const r = await one(
          db,
          "UPDATE redemptions SET status=$1,reviewed_by=$2,reviewed_at=now(),fulfilled_at=CASE WHEN $1='fulfilled' THEN now() ELSE fulfilled_at END WHERE id=$3 AND family_id=$4 AND status=$5 RETURNING *",
          [to, s.parent_id, id, s.family_id, from],
        );
        if (!r) fail(409, 'Already reviewed or not found.');
        if (to === 'rejected')
          await db.query(
            "INSERT INTO reward_transactions(family_id,child_id,currency_id,amount,kind,redemption_id,parent_id,request_key) VALUES($1,$2,$3,$4,'refund',$5,$6,$7)",
            [s.family_id, r.child_id, r.currency_id, r.cost, r.id, s.parent_id, randomUUID()],
          );
        if (to === 'approved')
          await db.query(
            "UPDATE goals SET status='achieved' WHERE family_id=$1 AND child_id=$2 AND prize_id=$3 AND status='active' AND EXISTS(SELECT 1 FROM prizes p WHERE p.id=$3 AND p.family_id=$1 AND NOT p.repeatable)",
            [s.family_id, r.child_id, r.prize_id],
          );
        await audit(db, s, b.action, 'redemption', id, r.child_id);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/balance',
    auth,
    wrap(async (req, res) => {
      parent(req);
      const s = req.actor,
        b = req.body,
        key = uid(b.requestKey);
      if (!Number.isSafeInteger(b.amount) || !b.amount || Math.abs(b.amount) > 100000000)
        fail(400, 'Invalid adjustment.');
      await tx(async (db) => {
        await familyLock(db, s);
        const ch = await child(db, req, b.childId),
          cs = await settings(db, s, ch.id);
        if (
          await one(
            db,
            'SELECT id FROM reward_transactions WHERE family_id=$1 AND request_key=$2',
            [s.family_id, key],
          )
        )
          return;
        const bal = await one(
          db,
          'SELECT balance FROM reward_balances WHERE family_id=$1 AND child_id=$2 AND currency_id=$3',
          [s.family_id, ch.id, cs.currency_id],
        );
        if (BigInt(bal?.balance || 0) + BigInt(b.amount) < 0n)
          fail(409, 'Balance cannot go below zero.');
        const r = await one(
          db,
          'INSERT INTO reward_transactions(family_id,child_id,currency_id,amount,kind,parent_id,note,request_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
          [
            s.family_id,
            ch.id,
            cs.currency_id,
            b.amount,
            b.amount > 0 && b.bonus === true ? 'bonus' : 'adjustment',
            s.parent_id,
            str(b.note || 'Parent adjustment', 200),
            key,
          ],
        );
        await audit(db, s, 'adjust', 'balance', r.id, ch.id);
      });
      res.json({ ok: true });
    }),
  );
  app.use((req, res) => res.status(404).json({ error: 'API route not found.' }));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status =
      err.status ||
      (err.code === '23505'
        ? 409
        : err.code === '22007' || err.code === '22008' || err.code === '23514'
          ? 400
          : 500);
    if (status === 500) console.error('Pip API error:', req.method, req.path, err.code || err.message);
    res.status(status).json({
      error:
        status === 500
          ? 'Server error. Check the server configuration.'
          : err.status
            ? err.message
            : status === 409
              ? 'This record already exists.'
              : 'Invalid data.',
    });
  });
  return app;
}
