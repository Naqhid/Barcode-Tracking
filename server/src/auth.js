import crypto from 'node:crypto';
import { pool } from './db.js';
import { asyncH, HttpError } from './lib.js';

export const PAGES = ['dashboard', 'orders', 'sizes', 'planning', 'scan', 'jobs', 'reports', 'users'];
export const ALL_DEPTS = [1, 2, 3, 4];

// Set AUTH_SECRET in .env so sign-ins survive a server restart.
const SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex');
const TTL_MS = 12 * 60 * 60 * 1000;

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}

export function verifyPassword(pw, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const a = crypto.scryptSync(pw, salt, 64);
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const sign = (p) => crypto.createHmac('sha256', SECRET).update(p).digest('base64url');

export function signToken(uid) {
  const p = Buffer.from(JSON.stringify({ uid, exp: Date.now() + TTL_MS })).toString('base64url');
  return `${p}.${sign(p)}`;
}

function readToken(t) {
  const [p, s] = String(t).split('.');
  if (!p || !s) return null;
  const good = Buffer.from(sign(p));
  const got = Buffer.from(s);
  if (good.length !== got.length || !crypto.timingSafeEqual(good, got)) return null;
  try {
    const d = JSON.parse(Buffer.from(p, 'base64url').toString());
    return d.exp > Date.now() ? d.uid : null;
  } catch {
    return null;
  }
}

const list = (v) => {
  try {
    const x = JSON.parse(v || '[]');
    return Array.isArray(x) ? x : [];
  } catch {
    return [];
  }
};

export const SELECT_USER = `
  SELECT u.id, u.username, u.full_name, u.active, u.role_id,
         r.name AS role, r.is_admin, r.pages, r.depts, r.line_ids
  FROM users u JOIN roles r ON r.id = u.role_id`;

export function userDto(r) {
  const isAdmin = !!r.is_admin;
  return {
    id: r.id,
    username: r.username,
    name: r.full_name || r.username,
    role: r.role,
    isAdmin,
    pages: isAdmin ? PAGES : list(r.pages).filter((p) => PAGES.includes(p)),
    depts: isAdmin ? ALL_DEPTS : list(r.depts).map(Number).filter((d) => ALL_DEPTS.includes(d)),
    // Closing Line ids (florence work_centres). Empty = every line.
    lines: isAdmin ? [] : list(r.line_ids).map(Number).filter((n) => Number.isInteger(n) && n > 0),
  };
}

export const authenticate = asyncH(async (req, res, next) => {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  const uid = m && readToken(m[1]);
  if (!uid) throw new HttpError(401, 'Please sign in.');
  const [rows] = await pool.query(`${SELECT_USER} WHERE u.id = ?`, [uid]);
  if (!rows.length || !rows[0].active) throw new HttpError(401, 'Please sign in.');
  req.user = userDto(rows[0]);
  next();
});

/** Allow the request if the user's role has at least one of these pages. */
export const need = (...pages) => (req, res, next) =>
  req.user.isAdmin || pages.some((p) => req.user.pages.includes(p))
    ? next()
    : next(new HttpError(403, 'Your role does not have access to this.'));

export const canDept = (user, d) => user.isAdmin || user.depts.includes(d);
export const canLine = (user, id) => user.isAdmin || !user.lines.length || user.lines.includes(id);
