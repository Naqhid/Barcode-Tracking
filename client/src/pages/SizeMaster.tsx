import { useState, type FormEvent } from 'react';
import { api, useFetch } from '../api';
import { Empty, Field, hit, notify, SearchBox, SortTh, useConfirm, useSort } from '../components/ui';
import type { SizeGroup } from '../types';

export const GENDERS = ['Men', 'Women', 'Kids'];
const errMsg = (e: unknown) => (e as Error).message;

/** "1,2,3" or "6-11" or a mix -> [1,2,3] / [6..11] */
function parseSizes(text: string): number[] {
  const out: number[] = [];
  for (const part of text.split(/[,\s]+/).filter(Boolean)) {
    const m = /^(\d+)-(\d+)$/.exec(part);
    if (m) for (let n = Number(m[1]); n <= Number(m[2]); n++) out.push(n);
    else out.push(Number(part));
  }
  return out;
}

export default function SizeMaster() {
  const groups = useFetch<SizeGroup[]>('/size-groups');
  const { confirm, dialog } = useConfirm();
  const [gender, setGender] = useState(GENDERS[0]);
  const [sizeType, setSizeType] = useState('');
  const [sizes, setSizes] = useState('');
  const [add, setAdd] = useState<Record<number, string>>({});
  const [search, setSearch] = useState('');

  async function create(e: FormEvent) {
    e.preventDefault();
    const list = parseSizes(sizes);
    if (list.some((n) => !Number.isInteger(n) || n < 1 || n > 99)) return notify({ text: 'Sizes must be whole numbers from 1 to 99, e.g. 1,2,3 or 6-11.', ok: false });
    try {
      await api.post('/size-groups', { gender, sizeType, sizes: list });
      notify({ text: `${gender} · ${sizeType} added.`, ok: true });
      setSizeType('');
      setSizes('');
      groups.reload();
    } catch (err) {
      notify({ text: errMsg(err), ok: false });
    }
  }

  async function addSize(g: SizeGroup) {
    try {
      await api.post(`/size-groups/${g.id}/sizes`, { size: Number(add[g.id]) });
      setAdd({ ...add, [g.id]: '' });
      groups.reload();
    } catch (err) {
      notify({ text: errMsg(err), ok: false });
    }
  }

  async function removeSize(g: SizeGroup, s: number) {
    try {
      await api.del(`/size-groups/${g.id}/sizes/${s}`);
      groups.reload();
    } catch (err) {
      notify({ text: errMsg(err), ok: false });
    }
  }

  async function removeGroup(g: SizeGroup) {
    if (!(await confirm(`Delete ${g.gender} · ${g.sizeType} and all its sizes?`))) return;
    try {
      await api.del(`/size-groups/${g.id}`);
      notify({ text: 'Size group deleted.', ok: true });
      groups.reload();
    } catch (err) {
      notify({ text: errMsg(err), ok: false });
    }
  }

  const { rows, sort } = useSort(
    (groups.data || []).filter((g) => hit(search, g.gender, g.sizeType, g.sizes.map((s) => s.size))),
    (g, k) => (k === 'sizes' ? g.sizes[0]?.size : k === 'orders' ? g.orders : k === 'gender' ? g.gender : g.sizeType),
  );

  return (
    <>
      {dialog}
      <form className="panel" onSubmit={create} noValidate>
        <h2>New size group</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Gender">
            <select className="input" value={gender} onChange={(e) => setGender(e.target.value)}>
              {GENDERS.map((g) => <option key={g}>{g}</option>)}
            </select>
          </Field>
          <Field label="Size type">
            <input className="input" placeholder="e.g. UK, EU, US" value={sizeType} onChange={(e) => setSizeType(e.target.value)} />
          </Field>
          <Field label="Sizes">
            <input className="input" placeholder="e.g. 1,2,3 or 6-11" value={sizes} onChange={(e) => setSizes(e.target.value)} />
          </Field>
        </div>
        <button className="btn" type="submit">Add size group</button>
      </form>

      <div className="panel">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="!mb-0">Size master</h2>
          <SearchBox value={search} onChange={setSearch} placeholder="Search gender, size type or size" />
        </div>
        <div className="hint mb-2">Orders pick a gender and size type, then enter quantities for its sizes. A size used by a saved order can't be removed.</div>
        <div className="scroll">
          <table className="tbl">
            <thead>
              <tr>
                <SortTh sort={sort} k="gender">Gender</SortTh>
                <SortTh sort={sort} k="sizeType">Size type</SortTh>
                <SortTh sort={sort} k="sizes">Sizes</SortTh>
                <th>Add size</th>
                <SortTh sort={sort} k="orders">Orders</SortTh>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((g) => (
                <tr key={g.id}>
                  <td><b>{g.gender}</b></td>
                  <td>{g.sizeType}</td>
                  <td>
                    <div className="flex flex-wrap gap-1.5">
                      {g.sizes.map(({ size, used }) => (
                        <span key={size} className="inline-flex items-center gap-1 rounded-full bg-ft-bg px-2.5 py-0.5 text-[13px] font-semibold">
                          {size}
                          {used ? (
                            <span className="text-[10px] font-normal text-ft-muted" title="Used by a saved order">in use</span>
                          ) : (
                            <button type="button" aria-label={`Remove size ${size}`} className="cursor-pointer border-0 bg-transparent p-0 text-ft-red" onClick={() => removeSize(g, size)}>×</button>
                          )}
                        </span>
                      ))}
                      {g.sizes.length === 0 && <span className="text-ft-muted">No sizes yet</span>}
                    </div>
                  </td>
                  <td className="whitespace-nowrap">
                    <input
                      className="input-sm w-[80px]" type="number" min={1} max={99} placeholder="Size"
                      value={add[g.id] || ''}
                      onChange={(e) => setAdd({ ...add, [g.id]: e.target.value })}
                      onKeyDown={(e) => e.key === 'Enter' && addSize(g)}
                    />{' '}
                    <button type="button" className="btn btn-ghost" onClick={() => addSize(g)}>Add</button>
                  </td>
                  <td>{g.orders}</td>
                  <td>
                    <button
                      className="cursor-pointer border-0 bg-transparent px-1 text-ft-red disabled:cursor-not-allowed disabled:opacity-40"
                      disabled={g.orders > 0}
                      title={g.orders > 0 ? 'Used by saved orders' : ''}
                      onClick={() => removeGroup(g)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
              {groups.data && rows.length === 0 && <Empty cols={6} text="No size groups found." />}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
