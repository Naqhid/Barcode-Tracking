import { Router } from 'express';
import { florence, pool } from '../db.js';
import { need } from '../auth.js';
import { asyncH, HttpError, loadOrders, PAIRS } from '../lib.js';

const r = Router();
const str = (v) => String(v || '').trim();
const GENDERS = ['Men', 'Women', 'Kids'];

/* ---------- Size master: gender + size type -> list of sizes ---------- */
const validSize = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 99) throw new HttpError(400, 'Sizes must be whole numbers between 1 and 99.');
  return n;
};

r.get('/size-groups', asyncH(async (req, res) => {
  const [groups] = await pool.query(
    'SELECT g.id, g.gender, g.size_type, (SELECT COUNT(*) FROM orders o WHERE o.size_group_id = g.id) AS orders FROM size_groups g ORDER BY g.gender, g.size_type');
  const [sizes] = await pool.query(`
    SELECT s.group_id, s.size_no,
           EXISTS(SELECT 1 FROM order_sizes os JOIN orders o ON o.id = os.order_id
                  WHERE o.size_group_id = s.group_id AND os.size_no = s.size_no AND os.qty > 0) AS used
    FROM size_group_sizes s ORDER BY s.size_no`);
  res.json(groups.map((g) => ({
    id: g.id,
    gender: g.gender,
    sizeType: g.size_type,
    orders: Number(g.orders),
    sizes: sizes.filter((s) => s.group_id === g.id).map((s) => ({ size: s.size_no, used: !!s.used })),
  })));
}));

r.post('/size-groups', need('sizes'), asyncH(async (req, res) => {
  const gender = str(req.body.gender);
  const sizeType = str(req.body.sizeType);
  if (!GENDERS.includes(gender)) throw new HttpError(400, `Gender must be one of: ${GENDERS.join(', ')}.`);
  if (!sizeType) throw new HttpError(400, 'Enter the size type (e.g. UK, EU, US).');
  const sizes = [...new Set((Array.isArray(req.body.sizes) ? req.body.sizes : []).map(validSize))];
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [ins] = await conn.query('INSERT INTO size_groups (gender, size_type) VALUES (?,?)', [gender, sizeType]);
    if (sizes.length) await conn.query('INSERT INTO size_group_sizes (group_id, size_no) VALUES ?', [sizes.map((s) => [ins.insertId, s])]);
    await conn.commit();
    res.status(201).json({ id: ins.insertId });
  } catch (e) {
    await conn.rollback();
    if (e.code === 'ER_DUP_ENTRY') throw new HttpError(409, `${gender} · ${sizeType} already exists.`);
    throw e;
  } finally {
    conn.release();
  }
}));

r.delete('/size-groups/:id', need('sizes'), asyncH(async (req, res) => {
  const [[u]] = await pool.query('SELECT COUNT(*) n FROM orders WHERE size_group_id = ?', [req.params.id]);
  if (u.n) throw new HttpError(409, 'This size group is used by saved orders.');
  await pool.query('DELETE FROM size_groups WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
}));

r.post('/size-groups/:id/sizes', need('sizes'), asyncH(async (req, res) => {
  const size = validSize(req.body.size);
  const [[g]] = await pool.query('SELECT COUNT(*) n FROM size_groups WHERE id = ?', [req.params.id]);
  if (!g.n) throw new HttpError(404, 'Size group not found.');
  const [[ex]] = await pool.query('SELECT COUNT(*) n FROM size_group_sizes WHERE group_id = ? AND size_no = ?', [req.params.id, size]);
  if (ex.n) throw new HttpError(409, `Size ${size} is already in this group.`);
  await pool.query('INSERT INTO size_group_sizes (group_id, size_no) VALUES (?,?)', [req.params.id, size]);
  res.status(201).json({ size });
}));

r.delete('/size-groups/:id/sizes/:size', need('sizes'), asyncH(async (req, res) => {
  const size = validSize(req.params.size);
  const [[u]] = await pool.query(
    `SELECT COUNT(*) n FROM order_sizes os JOIN orders o ON o.id = os.order_id
     WHERE o.size_group_id = ? AND os.size_no = ? AND os.qty > 0`, [req.params.id, size]);
  if (u.n) throw new HttpError(409, `Size ${size} is used by a saved order.`);
  await pool.query('DELETE FROM size_group_sizes WHERE group_id = ? AND size_no = ?', [req.params.id, size]);
  res.json({ ok: true });
}));

/* ---------- Lookups from the florence database (read-only) ---------- */
const lookup = (table) => asyncH(async (req, res) => {
  const [rows] = await florence.query(
    `SELECT name, code FROM ${table} WHERE is_active = 1 AND deleted_at IS NULL AND name <> '' ORDER BY name`);
  res.json(rows.map((x) => ({ name: x.name, code: x.code || x.name })));
});
r.get('/florence/customers', lookup('customers'));
r.get('/florence/styles', lookup('styles')); // used as "Article"
r.get('/florence/colors', lookup('colors'));
r.get('/florence/leathers', lookup('leather'));
/** Production lines = active work centres, in sequence order. */
r.get('/florence/lines', asyncH(async (req, res) => {
  const [rows] = await florence.query(
    `SELECT id, name FROM work_centres WHERE is_active = 1 AND deleted_at IS NULL AND name <> ''
     ORDER BY COALESCE(sequence_no, 9999), name`);
  res.json(rows.map((x) => ({ id: x.id, name: x.name })));
}));

/* ---------- Orders ---------- */
function readFields(b) {
  const o = {
    customer: str(b.customer),
    party: str(b.party),
    article: str(b.article),
    part: str(b.part).toUpperCase(),
    color: str(b.color),
    due: str(b.due) || null,
    leatherGroup: str(b.leatherGroup).slice(0, 80),
    leather: str(b.leather).slice(0, 160),
    norms: str(b.norms).slice(0, 40),
    classement: str(b.classement).slice(0, 60),
    fit: str(b.fit).slice(0, 60),
  };
  if (!o.customer) throw new HttpError(400, 'Enter the customer name.');
  if (!o.party) throw new HttpError(400, 'Enter the party number.');
  if (!o.article) throw new HttpError(400, 'Enter the article.');
  if (!o.part) throw new HttpError(400, 'Enter the customer / style number.');
  if (!o.color) throw new HttpError(400, 'Enter the colour.');
  return o;
}

async function readSizes(b) {
  const groupId = Number(b.sizeGroupId);
  const [master] = await pool.query('SELECT size_no FROM size_group_sizes WHERE group_id = ?', [groupId]);
  if (!master.length) throw new HttpError(400, 'Choose a gender / size type that has sizes in the size master.');
  const valid = new Set(master.map((m) => m.size_no));
  const sizes = Object.entries(b.sizes || {})
    .map(([k, q]) => [Number(k), Number(q)])
    .filter(([, q]) => q > 0);
  for (const [s, q] of sizes) {
    if (!valid.has(s)) throw new HttpError(400, `Size ${s} is not in the selected size group.`);
    if (!Number.isInteger(q)) throw new HttpError(400, `Size ${s}: quantity must be a whole number.`);
  }
  const total = sizes.reduce((a, [, q]) => a + q, 0);
  if (total <= 0) throw new HttpError(400, 'Enter the size quantities.');
  if (total % PAIRS !== 0) throw new HttpError(400, `Total ${total} pairs must be a multiple of ${PAIRS} (one job card = ${PAIRS} pairs).`);
  return { groupId, sizes, total };
}

r.get('/orders', asyncH(async (req, res) => {
  const orders = await loadOrders(pool);
  res.json(orders.map(({ id, ...o }) => o));
}));

r.post('/orders', need('orders'), asyncH(async (req, res) => {
  const orderNo = str(req.body.orderNo).toUpperCase();
  if (!str(req.body.customer)) throw new HttpError(400, 'Enter the customer name.');
  if (!orderNo) throw new HttpError(400, 'Enter the order number.');
  const [[dup]] = await pool.query('SELECT COUNT(*) n FROM orders WHERE order_no = ?', [orderNo]);
  if (dup.n) throw new HttpError(409, `Order ${orderNo} already exists.`);
  const o = readFields(req.body);
  const { groupId, sizes, total } = await readSizes(req.body);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [ins] = await conn.query(
      `INSERT INTO orders (order_no, customer, party_no, article, part_no, color, due_date, size_group_id,
                           leather_group, leather, norms, classement_no, fit) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [orderNo, o.customer, o.party, o.article, o.part, o.color, o.due, groupId,
        o.leatherGroup, o.leather, o.norms, o.classement, o.fit]);
    await conn.query('INSERT INTO order_sizes (order_id, size_no, qty) VALUES ?',
      [sizes.map(([s, q]) => [ins.insertId, s, q])]);
    await conn.commit();
    res.status(201).json({ orderNo, customer: o.customer, total });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}));

/** Unplanned order: everything editable. Planned order: only customer, party, article, colour, date. */
r.put('/orders/:orderNo', need('orders'), asyncH(async (req, res) => {
  const orderNo = req.params.orderNo.toUpperCase();
  const all = await loadOrders(pool);
  const cur = all.find((x) => x.orderNo === orderNo);
  if (!cur) throw new HttpError(404, `Order ${orderNo} not found.`);
  const locked = cur.planned > 0;
  const o = readFields({ ...req.body, part: locked ? cur.part : req.body.part });
  const sz = locked ? null : await readSizes(req.body);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      `UPDATE orders SET customer=?, party_no=?, article=?, part_no=?, color=?, due_date=?,
              leather_group=?, leather=?, norms=?, classement_no=?, fit=? WHERE id=?`,
      [o.customer, o.party, o.article, o.part, o.color, o.due, o.leatherGroup, o.leather, o.norms, o.classement, o.fit, cur.id]);
    if (sz) {
      await conn.query('UPDATE orders SET size_group_id = ? WHERE id = ?', [sz.groupId, cur.id]);
      await conn.query('DELETE FROM order_sizes WHERE order_id = ?', [cur.id]);
      await conn.query('INSERT INTO order_sizes (order_id, size_no, qty) VALUES ?',
        [sz.sizes.map(([s, q]) => [cur.id, s, q])]);
    }
    await conn.commit();
    res.json({ orderNo, customer: o.customer });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}));

r.delete('/orders/:orderNo', need('orders'), asyncH(async (req, res) => {
  const orderNo = req.params.orderNo.toUpperCase();
  const all = await loadOrders(pool);
  const cur = all.find((x) => x.orderNo === orderNo);
  if (!cur) throw new HttpError(404, `Order ${orderNo} not found.`);
  if (cur.planned > 0) throw new HttpError(409, `Order ${orderNo} is already planned. Delete its plan batch first.`);
  await pool.query('DELETE FROM orders WHERE id = ?', [cur.id]);
  res.json({ ok: true });
}));

export default r;
