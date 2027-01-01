import { Router } from 'express';
import { pool } from '../db.js';
import { asyncH, HttpError } from '../lib.js';
import { ALL_DEPTS, authenticate, hashPassword, PAGES, SELECT_USER, signToken, userDto, verifyPassword } from '../auth.js';

const str = (v) => String(v ?? '').trim();

/* ---------- Public: sign in; me ---------- */
export const authRouter = Router();

authRouter.post('/login', asyncH(async (req, res) => {
  const [rows] = await pool.query(`${SELECT_USER} WHERE u.username = ?`, [str(req.body.username)]);
  const row = rows[0];
  if (!row || !row.active) throw new HttpError(401, 'Wrong username or password.');
  const [[pw]] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [row.id]);
  if (!verifyPassword(String(req.body.password ?? ''), pw.password_hash)) throw new HttpError(401, 'Wrong username or password.');
  res.json({ token: signToken(row.id), user: userDto(row) });
}));

authRouter.get('/me', authenticate, (req, res) => res.json(req.user));

/* ---------- User management (mounted behind need('users')) ---------- */
export const adminRouter = Router();

adminRouter.get('/roles', asyncH(async (req, res) => {
  const [rows] = await pool.query(
    'SELECT r.*, (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id) AS users FROM roles r ORDER BY r.is_admin DESC, r.name');
  res.json(rows.map((r) => {
    const d = userDto({ ...r, username: '', full_name: '', role: r.name });
    return { id: r.id, name: r.name, isAdmin: d.isAdmin, pages: d.pages, depts: d.depts, lines: d.lines, users: Number(r.users) };
  }));
}));

function readRole(b) {
  const name = str(b.name);
  if (!name) throw new HttpError(400, 'Enter the role name.');
  const pages = [...new Set((Array.isArray(b.pages) ? b.pages : []).filter((p) => PAGES.includes(p)))];
  const depts = [...new Set((Array.isArray(b.depts) ? b.depts : []).map(Number).filter((d) => ALL_DEPTS.includes(d)))];
  const lines = depts.includes(3)
    ? [...new Set((Array.isArray(b.lines) ? b.lines : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))]
    : [];
  return { name, pages, depts, lines };
}

adminRouter.post('/roles', asyncH(async (req, res) => {
  const r = readRole(req.body);
  const [ins] = await pool.query('INSERT INTO roles (name, is_admin, pages, depts, line_ids) VALUES (?,0,?,?,?)',
    [r.name, JSON.stringify(r.pages), JSON.stringify(r.depts), JSON.stringify(r.lines)]);
  res.status(201).json({ id: ins.insertId });
}));

adminRouter.put('/roles/:id', asyncH(async (req, res) => {
  const [[cur]] = await pool.query('SELECT is_admin FROM roles WHERE id = ?', [req.params.id]);
  if (!cur) throw new HttpError(404, 'Role not found.');
  if (cur.is_admin) throw new HttpError(400, 'The Admin role always has full access and cannot be edited.');
  const r = readRole(req.body);
  await pool.query('UPDATE roles SET name = ?, pages = ?, depts = ?, line_ids = ? WHERE id = ?',
    [r.name, JSON.stringify(r.pages), JSON.stringify(r.depts), JSON.stringify(r.lines), req.params.id]);
  res.json({ ok: true });
}));

adminRouter.delete('/roles/:id', asyncH(async (req, res) => {
  const [[cur]] = await pool.query('SELECT is_admin, (SELECT COUNT(*) FROM users WHERE role_id = roles.id) AS users FROM roles WHERE id = ?', [req.params.id]);
  if (!cur) throw new HttpError(404, 'Role not found.');
  if (cur.is_admin) throw new HttpError(400, 'The Admin role cannot be deleted.');
  if (Number(cur.users)) throw new HttpError(409, 'Users are still assigned to this role.');
  await pool.query('DELETE FROM roles WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
}));

adminRouter.get('/users', asyncH(async (req, res) => {
  const [rows] = await pool.query(`${SELECT_USER} ORDER BY u.username`);
  res.json(rows.map((r) => ({
    id: r.id, username: r.username, name: r.full_name, roleId: r.role_id, role: r.role, active: !!r.active,
  })));
}));

async function checkPassword(pw) {
  if (pw.length < 6) throw new HttpError(400, 'The password must be at least 6 characters.');
}

adminRouter.post('/users', asyncH(async (req, res) => {
  const username = str(req.body.username).toLowerCase();
  const password = String(req.body.password ?? '');
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new HttpError(400, 'Username: 3-40 letters, numbers, dot, dash or underscore.');
  await checkPassword(password);
  const [[role]] = await pool.query('SELECT id FROM roles WHERE id = ?', [req.body.roleId]);
  if (!role) throw new HttpError(400, 'Choose a role.');
  await pool.query('INSERT INTO users (username, full_name, password_hash, role_id) VALUES (?,?,?,?)',
    [username, str(req.body.name), hashPassword(password), role.id]);
  res.status(201).json({ ok: true });
}));

/** True if at least one other active Admin user would remain. */
async function otherAdmins(exceptId) {
  const [[n]] = await pool.query(
    'SELECT COUNT(*) n FROM users u JOIN roles r ON r.id = u.role_id WHERE r.is_admin = 1 AND u.active = 1 AND u.id <> ?', [exceptId]);
  return n.n > 0;
}

adminRouter.put('/users/:id', asyncH(async (req, res) => {
  const [rows] = await pool.query(`${SELECT_USER} WHERE u.id = ?`, [req.params.id]);
  const cur = rows[0];
  if (!cur) throw new HttpError(404, 'User not found.');
  const [[role]] = await pool.query('SELECT id, is_admin FROM roles WHERE id = ?', [req.body.roleId]);
  if (!role) throw new HttpError(400, 'Choose a role.');
  const active = req.body.active === false ? 0 : 1;
  if (cur.is_admin && cur.active && (!role.is_admin || !active) && !(await otherAdmins(cur.id))) {
    throw new HttpError(409, 'At least one active Admin user is required.');
  }
  await pool.query('UPDATE users SET full_name = ?, role_id = ?, active = ? WHERE id = ?', [str(req.body.name), role.id, active, cur.id]);
  const password = String(req.body.password ?? '');
  if (password) {
    await checkPassword(password);
    await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(password), cur.id]);
  }
  res.json({ ok: true });
}));

adminRouter.delete('/users/:id', asyncH(async (req, res) => {
  const [rows] = await pool.query(`${SELECT_USER} WHERE u.id = ?`, [req.params.id]);
  const cur = rows[0];
  if (!cur) throw new HttpError(404, 'User not found.');
  if (cur.id === req.user.id) throw new HttpError(400, "You can't delete your own account.");
  if (cur.is_admin && cur.active && !(await otherAdmins(cur.id))) throw new HttpError(409, 'At least one active Admin user is required.');
  await pool.query('DELETE FROM users WHERE id = ?', [cur.id]);
  res.json({ ok: true });
}));
