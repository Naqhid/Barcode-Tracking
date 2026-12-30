import { useState, type FormEvent } from 'react';
import { api, useFetch } from '../api';
import ExportMenu from '../components/ExportMenu';
import { Badge, Empty, Field, notify, useConfirm } from '../components/ui';
import { DCOL, fmt, GREEN, GREY, PAIRS } from '../lib/util';
import type { Order, SizeRow } from '../types';

const EMPTY = { customer: '', orderNo: '', party: '', due: '', article: '', part: '', color: '' };
const sizeText = (o: Order) =>
  Object.entries(o.sizes).filter(([, q]) => q > 0).map(([k, q]) => `${k}: ${fmt(q)}`).join(', ');
const errMsg = (e: unknown) => (e as Error).message;

export default function Orders() {
  const orders = useFetch<Order[]>('/orders');
  const sizes = useFetch<SizeRow[]>('/sizes');
  const { confirm, dialog } = useConfirm();
  const [form, setForm] = useState(EMPTY);
  const [qty, setQty] = useState<Record<number, number>>({});
  const [newSize, setNewSize] = useState('');
  const [editing, setEditing] = useState<Order | null>(null);

  const locked = !!editing && editing.planned > 0; // planned orders: only basic details editable
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const total = Object.values(qty).reduce((a, b) => a + b, 0);

  const clear = () => {
    setForm(EMPTY);
    setQty({});
    setEditing(null);
  };

  function startEdit(o: Order) {
    setEditing(o);
    setForm({ customer: o.customer, orderNo: o.orderNo, party: o.party, due: o.due, article: o.article, part: o.part, color: o.color });
    setQty(Object.fromEntries(Object.entries(o.sizes).map(([k, q]) => [Number(k), q])));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/orders/${encodeURIComponent(editing.orderNo)}`, { ...form, sizes: qty });
        notify({ text: `Order ${editing.orderNo} updated.`, ok: true });
      } else {
        const r = await api.post<{ orderNo: string; customer: string; total: number }>('/orders', { ...form, sizes: qty });
        notify({ text: `Order ${r.orderNo} saved for ${r.customer} · ${fmt(r.total)} pairs.`, ok: true });
      }
      clear();
      orders.reload();
      sizes.reload();
    } catch (err) {
      notify({ text: errMsg(err), ok: false });
    }
  }

  async function remove(o: Order) {
    if (!(await confirm(`Delete order ${o.orderNo} (${o.customer})?`))) return;
    try {
      await api.del(`/orders/${encodeURIComponent(o.orderNo)}`);
      notify({ text: `Order ${o.orderNo} deleted.`, ok: true });
      if (editing?.orderNo === o.orderNo) clear();
      orders.reload();
      sizes.reload();
    } catch (err) {
      notify({ text: errMsg(err), ok: false });
    }
  }

  async function addSize() {
    try {
      await api.post('/sizes', { size: Number(newSize) });
      notify({ text: `Size ${newSize} added to the master.`, ok: true });
      setNewSize('');
      sizes.reload();
    } catch (err) {
      notify({ text: errMsg(err), ok: false });
    }
  }

  async function removeSize(s: number) {
    if (!(await confirm(`Remove size ${s} from the size master?`))) return;
    try {
      await api.del(`/sizes/${s}`);
      notify({ text: `Size ${s} removed.`, ok: true });
      setQty(({ [s]: _, ...rest }) => rest);
      sizes.reload();
    } catch (err) {
      notify({ text: errMsg(err), ok: false });
    }
  }

  function setSizeQty(s: number, v: string) {
    const q = Number(v.trim() || 0);
    if (!Number.isInteger(q) || q < 0) return notify({ text: `Size ${s}: enter whole numbers, zero or more.`, ok: false });
    setQty(({ [s]: _, ...rest }) => (q === 0 ? rest : { ...rest, [s]: q }));
  }

  const inputs: [keyof typeof EMPTY, string, string, string?][] = [
    ['customer', 'Customer', 'e.g. Alpha Footwear Co'],
    ['orderNo', 'Order no', 'e.g. ORD-2604'],
    ['party', 'Party no', "Customer's party number"],
    ['due', 'Delivery date', '', 'date'],
    ['article', 'Article', 'e.g. Derby Classic'],
    ['part', 'Style / part no', 'e.g. UP-1004'],
    ['color', 'Colour', 'e.g. Tan'],
  ];

  return (
    <>
      {dialog}
      <div className="mb-3.5 grid gap-3.5 min-[921px]:grid-cols-[1.25fr_1fr]">
        <form className="panel !mb-0" onSubmit={save} noValidate>
          <h2>{editing ? `Edit order ${editing.orderNo}` : 'New customer order'}</h2>
          {locked && (
            <div className="mb-3 rounded-lg bg-[#FFF4E5] px-3 py-2 text-xs text-[#8A4B00]">
              This order is already planned. Part no and sizes can't be changed.
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {inputs.map(([k, label, ph, type]) => (
              <Field key={k} label={label}>
                <input
                  className="input"
                  type={type || 'text'}
                  placeholder={ph}
                  value={form[k]}
                  onChange={set(k)}
                  readOnly={!!editing && (k === 'orderNo' || (locked && k === 'part'))}
                />
              </Field>
            ))}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <button className="btn" type="submit">{editing ? 'Update order' : 'Save order'}</button>
            <button className="btn btn-ghost" type="button" onClick={clear}>{editing ? 'Cancel edit' : 'Clear'}</button>
          </div>
        </form>

        <div className="panel !mb-0">
          <h2>Size master</h2>
          <div className="mb-2.5 text-xs text-ft-muted">
            Size-wise quantity (pairs). Enter the quantity for each size type from the size master.
          </div>
          <div className="mb-1.5 flex flex-wrap gap-2">
            <input className="input-sm w-[140px]" type="number" min={1} max={99} placeholder="Size type" value={newSize} onChange={(e) => setNewSize(e.target.value)} />
            <button className="btn btn-ghost" type="button" onClick={addSize}>Add size type</button>
          </div>
          <div className="hint">Sizes in this master appear in the order form. A size used by a saved order can't be removed.</div>
          <div className="my-2">
            {(sizes.data || []).map(({ size, used }) => (
              <div key={size} className="mb-2 grid max-w-[380px] grid-cols-[90px_1fr_30px] items-center gap-2.5">
                <label className="text-[13px] font-semibold" htmlFor={`sz${size}`}>Size {size}</label>
                <input
                  id={`sz${size}`}
                  className="input-sm w-full text-right disabled:bg-ft-bg"
                  type="number"
                  min={0}
                  step={1}
                  disabled={locked}
                  value={qty[size] || 0}
                  onChange={(e) => setSizeQty(size, e.target.value)}
                />
                {used ? (
                  <span className="text-xs text-ft-muted">in use</span>
                ) : (
                  <button type="button" aria-label={`Remove size ${size}`} className="cursor-pointer border-0 bg-transparent text-lg text-ft-red" onClick={() => removeSize(size)}>×</button>
                )}
              </div>
            ))}
          </div>
          <div className="hint">
            Total <b>{fmt(total)}</b> pairs ·{' '}
            {total === 0 ? '—' : total % PAIRS === 0 ? `${total / PAIRS} job cards` : `not a multiple of ${PAIRS} yet`}
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="!mb-0">Saved orders</h2>
          <ExportMenu
            title="Saved orders"
            fileName="orders"
            getData={() => ({
              head: ['Order no', 'Customer', 'Party no', 'Article', 'Part no', 'Colour', 'Delivery date', 'Sizes', 'Total', 'Planned', 'Balance'],
              rows: (orders.data || []).map((o) => [
                o.orderNo, o.customer, o.party, o.article, o.part, o.color, o.due, sizeText(o), o.total, o.planned, o.total - o.planned,
              ]),
            })}
          />
        </div>
        <div className="scroll">
          <table className="tbl">
            <thead>
              <tr>
                {['Order no', 'Customer', 'Party no', 'Article', 'Part no', 'Colour', 'Sizes', 'Total', 'Planned', 'Balance', 'Status', 'Actions'].map((h) => <th key={h}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {(orders.data || []).map((o) => {
                const bal = o.total - o.planned;
                const status = o.planned === 0 ? 'Not planned' : bal === 0 ? 'Fully planned' : 'Partly planned';
                const col = o.planned === 0 ? GREY : bal === 0 ? GREEN : DCOL[1];
                return (
                  <tr key={o.orderNo}>
                    <td><b>{o.orderNo}</b></td><td>{o.customer}</td><td>{o.party}</td><td>{o.article}</td><td>{o.part}</td>
                    <td>{o.color}</td><td>{sizeText(o)}</td><td><b>{fmt(o.total)}</b></td><td>{fmt(o.planned)}</td>
                    <td><b>{fmt(bal)}</b></td><td><Badge color={col}>{status}</Badge></td>
                    <td className="whitespace-nowrap">
                      <button className="cursor-pointer border-0 bg-transparent px-1 text-ft-blue" onClick={() => startEdit(o)}>Edit</button>
                      <button
                        className="cursor-pointer border-0 bg-transparent px-1 text-ft-red disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={o.planned > 0}
                        title={o.planned > 0 ? 'Planned orders cannot be deleted' : ''}
                        onClick={() => remove(o)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })}
              {orders.data?.length === 0 && <Empty cols={12} text="No orders saved yet." />}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
