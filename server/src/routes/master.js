import { Router } from 'express';
import { pool } from '../db.js';
import { asyncH, HttpError, loadOrders, PAIRS } from '../lib.js';

const r = Router();

/* ---------- Size master ---------- */
r.get('/sizes', asyncH(async (req, res) => {
  const [rows] = await pool.query(`
    SELECT m.size_no AS size,
           EXISTS(SELECT 1 FROM order_sizes s WHERE s.size_no = m.size_no AND s.qty > 0) AS used
    FROM size_master m ORDER BY m.size_no`);
  res.json(rows.map((x) => ({ size: x.size, used: !!x.used })));
}));

r.post('/sizes', asyncH(async (req, res) => {
  const size = Number(req.body.size);
  if (!Number.isInteger(size) || size < 1 || size > 99) throw new HttpError(400, 'Enter a size between 1 and 99.');
  const [[ex]] = await pool.query('SELECT COUNT(*) n FROM size_master WHERE size_no = ?', [size]);
  if (ex.n) throw new HttpError(409, `Size ${size} is already in the master.`);
  await pool.query('INSERT INTO size_master (size_no) VALUES (?)', [size]);
  res.status(201).json({ size });
}));

r.delete('/sizes/:size', asyncH(async (req, res) => {
  const size = Number(req.params.size);
  const [[u]] = await pool.query('SELECT COUNT(*) n FROM order_sizes WHERE size_no = ? AND qty > 0', [size]);
  if (u.n) throw new HttpError(409, `Size ${size} is used by a saved order.`);
  await pool.query('DELETE FROM size_master WHERE size_no = ?', [size]);
  res.json({ ok: true });
}));

/* ---------- Orders ---------- */
const str = (v) => String(v || '').trim();

function readFields(b) {
  const o = {
    customer: str(b.customer),
    party: str(b.party),
    article: str(b.article),
    part: str(b.part).toUpperCase(),
    color: str(b.color),
    due: str(b.due) || null,
  };
  if (!o.customer) throw new HttpError(400, 'Enter the customer name.');
  if (!o.party) throw new HttpError(400, 'Enter the party number.');
  if (!o.article) throw new HttpError(400, 'Enter the article.');
  if (!o.part) throw new HttpError(400, 'Enter the style / part number.');
  if (!o.color) throw new HttpError(400, 'Enter the colour.');
  return o;
}

async function readSizes(b) {
  const [master] = await pool.query('SELECT size_no FROM size_master');
  const valid = new Set(master.map((m) => m.size_no));
  const sizes = Object.entries(b.sizes || {})
    .map(([k, q]) => [Number(k), Number(q)])
    .filter(([, q]) => q > 0);
  for (const [s, q] of sizes) {
    if (!valid.has(s)) throw new HttpError(400, `Size ${s} is not in the size master.`);
    if (!Number.isInteger(q)) throw new HttpError(400, `Size ${s}: quantity must be a whole number.`);
  }
  const total = sizes.reduce((a, [, q]) => a + q, 0);
  if (total <= 0) throw new HttpError(400, 'Enter the size quantities in the Size master first.');
  if (total % PAIRS !== 0) throw new HttpError(400, `Total ${total} pairs must be a multiple of ${PAIRS} (one job card = ${PAIRS} pairs).`);
  return { sizes, total };
}

r.get('/orders', asyncH(async (req, res) => {
  const orders = await loadOrders(pool);
  res.json(orders.map(({ id, ...o }) => o));
}));

r.post('/orders', asyncH(async (req, res) => {
  const orderNo = str(req.body.orderNo).toUpperCase();
  if (!str(req.body.customer)) throw new HttpError(400, 'Enter the customer name.');
  if (!orderNo) throw new HttpError(400, 'Enter the order number.');
  const [[dup]] = await pool.query('SELECT COUNT(*) n FROM orders WHERE order_no = ?', [orderNo]);
  if (dup.n) throw new HttpError(409, `Order ${orderNo} already exists.`);
  const o = readFields(req.body);
  const { sizes, total } = await readSizes(req.body);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [ins] = await conn.query(
      'INSERT INTO orders (order_no, customer, party_no, article, part_no, color, due_date) VALUES (?,?,?,?,?,?,?)',
      [orderNo, o.customer, o.party, o.article, o.part, o.color, o.due]);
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
r.put('/orders/:orderNo', asyncH(async (req, res) => {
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
      'UPDATE orders SET customer=?, party_no=?, article=?, part_no=?, color=?, due_date=? WHERE id=?',
      [o.customer, o.party, o.article, o.part, o.color, o.due, cur.id]);
    if (sz) {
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

r.delete('/orders/:orderNo', asyncH(async (req, res) => {
  const orderNo = req.params.orderNo.toUpperCase();
  const all = await loadOrders(pool);
  const cur = all.find((x) => x.orderNo === orderNo);
  if (!cur) throw new HttpError(404, `Order ${orderNo} not found.`);
  if (cur.planned > 0) throw new HttpError(409, `Order ${orderNo} is already planned. Delete its plan batch first.`);
  await pool.query('DELETE FROM orders WHERE id = ?', [cur.id]);
  res.json({ ok: true });
}));

export default r;
