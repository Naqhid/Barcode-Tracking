export const PAIRS = 12;
export const DEPTS = ['Cutting', 'Pre-fitting', 'Closing Line', 'Packing'];

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const asyncH = (fn) => (req, res, next) => fn(req, res, next).catch(next);

export const CARD_SELECT = `
  SELECT j.id, j.card_no, j.done_depts, j.open_dept, b.batch_no,
         o.order_no, o.customer, o.party_no, o.article, o.part_no, o.color
  FROM job_cards j
  JOIN batches b ON b.id = j.batch_id
  JOIN orders o ON o.id = j.order_id`;

export const cardDto = (r) => ({
  id: r.card_no,
  batch: r.batch_no,
  orderNo: r.order_no,
  party: r.party_no,
  customer: r.customer,
  article: r.article,
  part: r.part_no,
  color: r.color,
  done: r.done_depts,
  open: r.open_dept,
});

/** All orders with size map, total pairs and planned pairs. */
export async function loadOrders(db) {
  const [orders] = await db.query(`
    SELECT o.id, o.order_no, o.customer, o.party_no, o.article, o.part_no, o.color,
           o.due_date AS due, o.size_group_id, g.gender, g.size_type,
           COALESCE((SELECT SUM(s.qty) FROM order_sizes s WHERE s.order_id = o.id), 0) AS total,
           (SELECT COUNT(*) FROM job_cards j WHERE j.order_id = o.id) AS cards
    FROM orders o LEFT JOIN size_groups g ON g.id = o.size_group_id ORDER BY o.id`);
  const [sizes] = await db.query('SELECT order_id, size_no, qty FROM order_sizes ORDER BY size_no');
  const map = new Map(orders.map((o) => [o.id, {}]));
  sizes.forEach((s) => (map.get(s.order_id)[s.size_no] = s.qty));
  return orders.map((o) => ({
    id: o.id,
    orderNo: o.order_no,
    customer: o.customer,
    party: o.party_no,
    article: o.article,
    part: o.part_no,
    color: o.color,
    due: o.due || '',
    sizeGroupId: o.size_group_id,
    gender: o.gender || '',
    sizeType: o.size_type || '',
    sizes: map.get(o.id),
    total: Number(o.total),
    planned: Number(o.cards) * PAIRS,
  }));
}
