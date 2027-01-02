import { useState, type FormEvent } from 'react';
import { api, useFetch } from '../api';
import ExportMenu from '../components/ExportMenu';
import { Badge, Combobox, Empty, Field, hit, notify, SearchBox, SortTh, useConfirm, useSort } from '../components/ui';
import { DCOL, fmt, GREEN, GREY, PAIRS } from '../lib/util';
import type { Order, SizeGroup } from '../types';

interface Lookup { name: string; code: string }
const EMPTY = {
  customer: '', orderNo: '', party: '', due: '', article: '', part: '', color: '',
  leatherGroup: '', leather: '', norms: '', classement: '', fit: '',
};
const sizeText = (o: Order) =>
  Object.entries(o.sizes).filter(([, q]) => q > 0).map(([k, q]) => `${k}: ${fmt(q)}`).join(', ');
const errMsg = (e: unknown) => (e as Error).message;

export default function Orders() {
  const orders = useFetch<Order[]>('/orders');
  const groups = useFetch<SizeGroup[]>('/size-groups');
  const customers = useFetch<Lookup[]>('/florence/customers');
  const styles = useFetch<Lookup[]>('/florence/styles');
  const colors = useFetch<Lookup[]>('/florence/colors');
  const leathers = useFetch<Lookup[]>('/florence/leathers');
  // keep an existing value (e.g. an older order) selectable even if it isn't in the florence list
  const withCurrent = (list: Lookup[] | null, cur: string) => {
    const names = (list || []).map((x) => x.name);
    return cur && !names.includes(cur) ? [cur, ...names] : names;
  };
  const codeOf = (list: Lookup[] | null, name: string) => (list || []).find((x) => x.name === name)?.code || name;
  /** Picking a customer or article fills Customer/Style no as "<customer code>-<style code>". It stays editable. */
  function pick(k: 'customer' | 'article', v: string) {
    const next = { ...form, [k]: v };
    if (!locked && next.customer && next.article) {
      next.part = `${codeOf(customers.data, next.customer)}-${codeOf(styles.data, next.article)}`.toUpperCase();
    }
    setForm(next);
  }
  const { confirm, dialog } = useConfirm();
  const [form, setForm] = useState(EMPTY);
  const [qty, setQty] = useState<Record<number, number>>({});
  const [groupId, setGroupId] = useState<number | null>(null);
  const [editing, setEditing] = useState<Order | null>(null);
  const [search, setSearch] = useState('');

  const locked = !!editing && editing.planned > 0; // planned orders: only basic details editable
  const list = groups.data || [];
  const gid = groupId ?? list[0]?.id ?? null;
  const group = list.find((g) => g.id === gid);
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const total = Object.values(qty).reduce((a, b) => a + b, 0);

  const clear = () => {
    setForm(EMPTY);
    setQty({});
    setGroupId(null);
    setEditing(null);
  };

  function startEdit(o: Order) {
    setEditing(o);
    setForm({
      customer: o.customer, orderNo: o.orderNo, party: o.party, due: o.due, article: o.article, part: o.part, color: o.color,
      leatherGroup: o.leatherGroup, leather: o.leather, norms: o.norms, classement: o.classement, fit: o.fit,
    });
    setQty(Object.fromEntries(Object.entries(o.sizes).map(([k, q]) => [Number(k), q])));
    setGroupId(o.sizeGroupId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      const body = { ...form, sizeGroupId: gid, sizes: qty };
      if (editing) {
        await api.put(`/orders/${encodeURIComponent(editing.orderNo)}`, body);
        notify({ text: `Order ${editing.orderNo} updated.`, ok: true });
      } else {
        const r = await api.post<{ orderNo: string; customer: string; total: number }>('/orders', body);
        notify({ text: `Order ${r.orderNo} saved for ${r.customer} · ${fmt(r.total)} pairs.`, ok: true });
      }
      clear();
      orders.reload();
      groups.reload();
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
      groups.reload();
    } catch (err) {
      notify({ text: errMsg(err), ok: false });
    }
  }

  function setSizeQty(s: number, v: string) {
    const q = Number(v.trim() || 0);
    if (!Number.isInteger(q) || q < 0) return notify({ text: `${group?.sizeType || ''} ${s}: enter whole numbers, zero or more.`.trim(), ok: false });
    setQty(({ [s]: _, ...rest }) => (q === 0 ? rest : { ...rest, [s]: q }));
  }

  const inputs: [keyof typeof EMPTY, string, string, string?][] = [
    ['customer', 'Customer', 'e.g. Alpha Footwear Co'],
    ['orderNo', 'Order no', 'e.g. ORD-2604'],
    ['party', 'Party no', "Customer's party number"],
    ['due', 'Delivery date', '', 'date'],
    ['article', 'Article', 'e.g. Derby Classic'],
    ['part', 'Customer/Style no', 'e.g. UP-1004'],
    ['color', 'Colour', 'e.g. Tan'],
    ['leatherGroup', 'Material group (cutting slip)', 'e.g. Lining Leather'],
    ['leather', 'Leather (cutting slip)', ''],
    ['norms', 'Norms (cutting slip)', 'e.g. 1.25'],
    ['classement', 'Classement no (cutting slip)', ''],
    ['fit', 'Fit (cutting slip)', 'e.g. EM-FIT'],
  ];

  const sizeLabel = (o: Order) => (o.gender ? `${o.gender} · ${o.sizeType}` : '—');
  const { rows: shown, sort } = useSort(
    (orders.data || []).filter((o) => hit(search, o.orderNo, o.customer, o.party, o.article, o.part, o.color, o.gender, o.sizeType)),
    (o, k) => {
      switch (k) {
        case 'orderNo': return o.orderNo;
        case 'customer': return o.customer;
        case 'party': return o.party;
        case 'article': return o.article;
        case 'part': return o.part;
        case 'color': return o.color;
        case 'type': return sizeLabel(o);
        case 'sizes': return sizeText(o);
        case 'total': return o.total;
        case 'planned': return o.planned;
        case 'balance': return o.total - o.planned;
        default: return o.planned === 0 ? 0 : o.total - o.planned === 0 ? 2 : 1; // status
      }
    },
  );

  return (
    <>
      {dialog}
      <div className="mb-3.5 grid gap-3.5 min-[921px]:grid-cols-[1.25fr_1fr]">
        <form className="panel !mb-0" onSubmit={save} noValidate>
          <h2>{editing ? `Edit order ${editing.orderNo}` : 'New customer order'}</h2>
          {locked && (
            <div className="mb-3 rounded-lg bg-[#FFF4E5] px-3 py-2 text-xs text-[#8A4B00]">
              This order is already planned. Customer/Style no, gender, type and quantities can't be changed.
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {inputs.map(([k, label, ph, type]) => (
              <Field key={k} label={label}>
                {k === 'customer' || k === 'article' || k === 'color' || k === 'leather' ? (
                  <Combobox
                    value={form[k]}
                    onChange={(v) => (k === 'color' || k === 'leather' ? setForm({ ...form, [k]: v }) : pick(k, v))}
                    options={withCurrent(k === 'customer' ? customers.data : k === 'article' ? styles.data : k === 'leather' ? leathers.data : colors.data, form[k])}
                    placeholder={`Select ${label.toLowerCase()}`}
                  />
                ) : (
                <input
                  className="input"
                  type={type || 'text'}
                  placeholder={ph}
                  value={form[k]}
                  onChange={set(k)}
                  readOnly={!!editing && (k === 'orderNo' || (locked && k === 'part'))}
                />
                )}
              </Field>
            ))}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <button className="btn" type="submit">{editing ? 'Update order' : 'Save order'}</button>
            <button className="btn btn-ghost" type="button" onClick={clear}>{editing ? 'Cancel edit' : 'Clear'}</button>
          </div>
        </form>

        <div className="panel !mb-0">
          <h2>Quantity</h2>
          <Field label="Gender · type">
            <select
              className="input"
              disabled={locked}
              value={gid ?? ''}
              onChange={(e) => { setGroupId(Number(e.target.value)); setQty({}); }}
            >
              {list.map((g) => <option key={g.id} value={g.id}>{g.gender} · {g.sizeType}</option>)}
            </select>
            {list.length === 0 && <div className="hint !text-ft-red">Add a gender and type in the Size Master page first.</div>}
          </Field>
          <div className="my-2">
            {(group?.sizes || []).map(({ size }) => (
              <div key={size} className="mb-2 grid max-w-[380px] grid-cols-[90px_1fr] items-center gap-2.5">
                <label className="text-[13px] font-semibold" htmlFor={`sz${size}`}>{group?.sizeType} {size}</label>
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
          <div className="flex flex-wrap items-center gap-2.5">
            <SearchBox value={search} onChange={setSearch} placeholder="Search orders" />
            <ExportMenu
              title="Saved orders"
              fileName="orders"
              getData={() => ({
                head: ['Order no', 'Customer', 'Party no', 'Article', 'Customer/Style no', 'Colour', 'Delivery date', 'Gender · type', 'Quantities', 'Total', 'Planned', 'Balance'],
                rows: shown.map((o) => [
                  o.orderNo, o.customer, o.party, o.article, o.part, o.color, o.due, sizeLabel(o), sizeText(o), o.total, o.planned, o.total - o.planned,
                ]),
              })}
            />
          </div>
        </div>
        <div className="scroll">
          <table className="tbl">
            <thead>
              <tr>
                {([['orderNo', 'Order no'], ['customer', 'Customer'], ['party', 'Party no'], ['article', 'Article'], ['part', 'Customer/Style no'], ['color', 'Colour'], ['type', 'Gender · type'], ['sizes', 'Quantities'], ['total', 'Total'], ['planned', 'Planned'], ['balance', 'Balance'], ['status', 'Status']] as const).map(([k, h]) => (
                  <SortTh key={k} sort={sort} k={k}>{h}</SortTh>
                ))}
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((o) => {
                const bal = o.total - o.planned;
                const status = o.planned === 0 ? 'Not planned' : bal === 0 ? 'Fully planned' : 'Partly planned';
                const col = o.planned === 0 ? GREY : bal === 0 ? GREEN : DCOL[1];
                return (
                  <tr key={o.orderNo}>
                    <td><b>{o.orderNo}</b></td><td>{o.customer}</td><td>{o.party}</td><td>{o.article}</td><td>{o.part}</td>
                    <td>{o.color}</td><td>{sizeLabel(o)}</td><td>{sizeText(o)}</td><td><b>{fmt(o.total)}</b></td><td>{fmt(o.planned)}</td>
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
              {orders.data && shown.length === 0 && <Empty cols={13} text={search ? 'No orders match the search.' : 'No orders saved yet.'} />}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
