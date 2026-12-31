import { Router } from 'express';
import { pool } from '../db.js';
import { need } from '../auth.js';
import { asyncH, HttpError, loadOrders, PAIRS } from '../lib.js';

const r = Router();
r.use(need('planning'));

/** List plan batches. A batch is "started" once any of its job cards has been scanned. */
r.get('/batches', asyncH(async (req, res) => {
  const [rows] = await pool.query(`
    SELECT b.batch_no, COUNT(j.id) AS cards,
           COALESCE(SUM(j.done_depts > 0 OR j.open_dept > 0), 0) AS started,
           GROUP_CONCAT(DISTINCT o.order_no ORDER BY o.order_no SEPARATOR ', ') AS orders
    FROM batches b
    LEFT JOIN job_cards j ON j.batch_id = b.id
    LEFT JOIN orders o ON o.id = j.order_id
    GROUP BY b.id ORDER BY b.id DESC`);
  res.json(rows.map((x) => ({
    batch: x.batch_no,
    orders: x.orders || '',
    cards: x.cards,
    pairs: x.cards * PAIRS,
    started: Number(x.started) > 0,
  })));
}));

/** Delete a batch (and its job cards) only if nothing in it has been scanned. */
r.delete('/:batchNo', asyncH(async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[b]] = await conn.query('SELECT id FROM batches WHERE batch_no = ? FOR UPDATE', [req.params.batchNo.toUpperCase()]);
    if (!b) throw new HttpError(404, 'Batch not found.');
    const [[s]] = await conn.query(
      'SELECT COUNT(*) n FROM job_cards WHERE batch_id = ? AND (done_depts > 0 OR open_dept > 0)', [b.id]);
    if (s.n) throw new HttpError(409, `Batch ${req.params.batchNo} has scanned job cards and can't be deleted.`);
    await conn.query('DELETE FROM scan_logs WHERE job_card_id IN (SELECT id FROM job_cards WHERE batch_id = ?)', [b.id]);
    await conn.query('DELETE FROM job_cards WHERE batch_id = ?', [b.id]);
    await conn.query('DELETE FROM batches WHERE id = ?', [b.id]);
    await conn.commit();
    res.json({ ok: true });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}));

/**
 * Validate (and optionally create) a production plan.
 * body: { rows: [{ row?, orderNo, pairs }], commit: boolean }
 * Nothing is created if any row has an error.
 */
r.post('/', asyncH(async (req, res) => {
  const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
  const commit = !!req.body.commit;
  const orders = await loadOrders(pool);
  const byNo = new Map(orders.map((o) => [o.orderNo, o]));
  const used = {};

  const checked = rows.map((x, i) => {
    const orderNo = String(x.orderNo || '').trim().toUpperCase();
    const raw = String(x.pairs ?? '').trim();
    const qty = Number(raw);
    const o = byNo.get(orderNo);
    let error = '';
    const left = o ? o.total - o.planned - (used[orderNo] || 0) : null; // unplanned before this row
    if (!o) error = 'Order not found in saved orders';
    else if (!Number.isInteger(qty) || qty <= 0) error = 'Pairs must be a positive whole number';
    else if (qty % PAIRS) error = `Pairs must be a multiple of ${PAIRS}`;
    else if (qty > left) error = `Exceeds unplanned quantity (${left} left)`;
    if (!error) used[orderNo] = (used[orderNo] || 0) + qty;
    // balance = unplanned pairs left for the order after this row is planned
    return {
      row: x.row ?? i + 1, orderNo, pairs: raw, qty, error, orderId: o?.id,
      unplanned: left, balance: o ? (error ? left : left - qty) : null,
    };
  });

  const ok = checked.length > 0 && checked.every((c) => !c.error);
  const view = checked.map(({ qty, orderId, ...c }) => c);
  if (!commit || !ok) return res.json({ ok, rows: view });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // Numbers come from the auto-increment ids, so a deleted batch's barcodes are never reused.
    const [ins] = await conn.query('INSERT INTO batches (batch_no) VALUES (?)', ['TMP' + Date.now()]);
    const batchNo = 'B' + (24000 + ins.insertId);
    await conn.query('UPDATE batches SET batch_no = ? WHERE id = ?', [batchNo, ins.insertId]);

    const values = [];
    checked.forEach((x) => {
      for (let k = 0; k < x.qty / PAIRS; k++) values.push(['T' + ins.insertId + '-' + values.length, ins.insertId, x.orderId]);
    });
    await conn.query('INSERT INTO job_cards (card_no, batch_id, order_id) VALUES ?', [values]);
    await conn.query("UPDATE job_cards SET card_no = CONCAT('JC', LPAD(id, 4, '0')) WHERE batch_id = ?", [ins.insertId]);
    await conn.commit();
    res.status(201).json({ ok: true, rows: view, batch: batchNo, cards: values.length });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}));

export default r;
