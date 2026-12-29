import { Router } from 'express';
import { pool } from '../db.js';
import { asyncH, CARD_SELECT, cardDto, DEPTS, loadOrders, PAIRS } from '../lib.js';

const r = Router();
const WIP = 'j.done_depts < 4 AND (j.done_depts > 0 OR j.open_dept > 0)';

r.get('/dashboard', asyncH(async (req, res) => {
  const [[k]] = await pool.query(`
    SELECT COUNT(*) AS total,
           COALESCE(SUM(done_depts = 4), 0) AS packed,
           COALESCE(SUM(done_depts < 4 AND (done_depts > 0 OR open_dept > 0)), 0) AS wip,
           COALESCE(SUM(done_depts = 0 AND open_dept = 0), 0) AS balance,
           COALESCE(SUM(done_depts >= 1), 0) AS d1, COALESCE(SUM(done_depts >= 2), 0) AS d2,
           COALESCE(SUM(done_depts >= 3), 0) AS d3, COALESCE(SUM(done_depts >= 4), 0) AS d4
    FROM job_cards`);
  const [recent] = await pool.query(`
    SELECT l.scanned_at, c.card_no, l.dept, l.action
    FROM scan_logs l JOIN job_cards c ON c.id = l.job_card_id
    ORDER BY l.id DESC LIMIT 6`);
  res.json({
    planned: k.total * PAIRS,
    packed: Number(k.packed) * PAIRS,
    wip: Number(k.wip) * PAIRS,
    balance: Number(k.balance) * PAIRS,
    output: [k.d1, k.d2, k.d3, k.d4].map((n) => Number(n) * PAIRS),
    recent: recent.map((x) => ({ time: x.scanned_at, jc: x.card_no, dept: DEPTS[x.dept - 1], act: x.action })),
  });
}));

r.get('/reports/dept', asyncH(async (req, res) => {
  const [[k]] = await pool.query(`
    SELECT COUNT(*) AS total, COALESCE(SUM(done_depts = 4), 0) AS packed,
           COALESCE(SUM(done_depts >= 1),0) d1, COALESCE(SUM(done_depts >= 2),0) d2,
           COALESCE(SUM(done_depts >= 3),0) d3, COALESCE(SUM(done_depts >= 4),0) d4,
           COALESCE(SUM(open_dept = 1),0) o1, COALESCE(SUM(open_dept = 2),0) o2,
           COALESCE(SUM(open_dept = 3),0) o3, COALESCE(SUM(open_dept = 4),0) o4
    FROM job_cards`);
  const planned = k.total * PAIRS;
  const packed = Number(k.packed) * PAIRS;
  res.json({
    planned,
    packed,
    achievement: Number(((packed / Math.max(planned, 1)) * 100).toFixed(1)),
    rows: DEPTS.map((name, i) => ({
      dept: name,
      pairsDone: Number(k[`d${i + 1}`]) * PAIRS,
      pairsIn: Number(k[`o${i + 1}`]) * PAIRS,
      cardsIn: Number(k[`o${i + 1}`]),
    })),
  });
}));

r.get('/reports/wip', asyncH(async (req, res) => {
  const [rows] = await pool.query(`${CARD_SELECT} WHERE ${WIP} ORDER BY j.id`);
  const [[n]] = await pool.query('SELECT COUNT(*) n FROM job_cards j WHERE j.done_depts = 0 AND j.open_dept = 0');
  res.json({ notStarted: n.n * PAIRS, cards: rows.map(cardDto) });
}));

r.get('/reports/batch', asyncH(async (req, res) => {
  const [rows] = await pool.query(`
    SELECT b.batch_no, COUNT(j.id) AS cards, COALESCE(SUM(j.done_depts = 4), 0) AS packed
    FROM batches b LEFT JOIN job_cards j ON j.batch_id = b.id
    GROUP BY b.id ORDER BY b.id`);
  res.json(rows.map((x) => ({ batch: x.batch_no, target: x.cards * PAIRS, packed: Number(x.packed) * PAIRS })));
}));

r.get('/reports/detail', asyncH(async (req, res) => {
  const orders = await loadOrders(pool);
  const [groups] = await pool.query(
    'SELECT order_id, done_depts AS d, open_dept AS o, COUNT(*) AS n FROM job_cards GROUP BY order_id, done_depts, open_dept');
  res.json(orders.map((o) => {
    const mine = groups.filter((g) => g.order_id === o.id);
    const stages = [1, 2, 3, 4].map((d) => {
      const inQ = mine.filter((g) => g.d >= d || g.o === d).reduce((a, g) => a + g.n, 0) * PAIRS;
      const outQ = mine.filter((g) => g.d >= d).reduce((a, g) => a + g.n, 0) * PAIRS;
      return { in: inQ, out: outQ, wip: inQ - outQ };
    });
    return { customer: o.customer, style: `${o.article} (${o.part})`, party: o.party, planned: o.total, stages };
  }));
}));

export default r;
