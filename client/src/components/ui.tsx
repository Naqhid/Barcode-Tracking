import { useMemo, useState, type ReactNode } from 'react';
import toast from 'react-hot-toast';
import type { Card } from '../types';
import { colorOf, labelOf } from '../lib/util';

export function Badge({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="inline-block whitespace-nowrap rounded-full px-[9px] py-[3px] text-xs font-semibold text-white" style={{ background: color }}>
      {children}
    </span>
  );
}

export const CardBadge = ({ c }: { c: Card }) => <Badge color={colorOf(c)}>{labelOf(c)}</Badge>;

/** Show a success / error toast. Null is ignored. */
export const notify = (m: { text: string; ok: boolean } | null) => {
  if (m) (m.ok ? toast.success : toast.error)(m.text);
};

/** Promise-based confirm dialog: const { confirm, dialog } = useConfirm(); if (await confirm('...')) ...; render {dialog} */
export function useConfirm() {
  const [state, setState] = useState<{ text: string; resolve: (v: boolean) => void } | null>(null);
  const confirm = (text: string) => new Promise<boolean>((resolve) => setState({ text, resolve }));
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  const dialog = state && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl">
        <div className="mb-4 text-[15px]">{state.text}</div>
        <div className="flex justify-end gap-2.5">
          <button className="btn btn-ghost" type="button" onClick={() => close(false)}>Cancel</button>
          <button className="btn !border-ft-red !bg-ft-red" type="button" autoFocus onClick={() => close(true)}>Confirm</button>
        </div>
      </div>
    </div>
  );
  return { confirm, dialog };
}

/** True when the search text is empty or appears in any of the values. */
export const hit = (q: string, ...vals: unknown[]) => {
  const s = q.trim().toLowerCase();
  return !s || vals.join(' ').toLowerCase().includes(s);
};

/* ---------- Column sorting ---------- */
export interface Sort {
  key: string | null;
  dir: 1 | -1;
  toggle: (key: string) => void;
  reset: () => void;
}

const cmp = (a: unknown, b: unknown) => {
  const an = a == null || a === '';
  const bn = b == null || b === '';
  if (an || bn) return an === bn ? 0 : an ? 1 : -1; // blanks last
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
};

/** Click a header to sort ascending, again for descending, a third time to clear. `get` returns the sort value of a column. */
export function useSort<T>(rows: T[], get: (row: T, key: string) => unknown): { rows: T[]; sort: Sort } {
  const [s, setS] = useState<{ key: string | null; dir: 1 | -1 }>({ key: null, dir: 1 });
  const toggle = (key: string) =>
    setS((p) => (p.key !== key ? { key, dir: 1 } : p.dir === 1 ? { key, dir: -1 } : { key: null, dir: 1 }));
  const sorted = useMemo(() => {
    const k = s.key;
    return k ? [...rows].sort((a, b) => cmp(get(a, k), get(b, k)) * s.dir) : rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, s]);
  return { rows: sorted, sort: { ...s, toggle, reset: () => setS({ key: null, dir: 1 }) } };
}

/** Table header cell with a sort icon. `k` is the key passed to the useSort getter. */
export function SortTh({ sort, k, children, className }: { sort: Sort; k: string; children: ReactNode; className?: string }) {
  const on = sort.key === k;
  return (
    <th className={className} aria-sort={on ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 font-[inherit] uppercase tracking-[inherit] text-inherit" onClick={() => sort.toggle(k)}>
        {children}
        <span className={on ? 'text-ft-blue' : 'opacity-40'} aria-hidden>{on ? (sort.dir === 1 ? '▲' : '▼') : '⇅'}</span>
      </button>
    </th>
  );
}

export function SearchBox({ value, onChange, placeholder = 'Search…' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input className="input-sm" type="search" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />;
}

/** Searchable dropdown: type to filter, pick one option. */
export function Combobox({ value, onChange, options, placeholder, disabled }: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const list = options.filter((o) => hit(q, o)).slice(0, 100);
  const close = () => {
    setOpen(false);
    setQ('');
  };
  return (
    <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && close()}>
      <input
        className="input"
        autoComplete="off"
        disabled={disabled}
        placeholder={placeholder}
        value={open ? q : value}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close();
          if (e.key === 'Enter' && open) {
            e.preventDefault();
            if (list[0]) {
              onChange(list[0]);
              close();
            }
          }
        }}
      />
      {open && (
        <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-ft-line bg-white py-1 shadow-lg">
          {list.map((o) => (
            <li key={o}>
              <button
                type="button"
                className="block w-full cursor-pointer border-0 bg-transparent px-3 py-2 text-left text-sm hover:bg-ft-bg"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(o);
                  close();
                }}
              >
                {o}
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="px-3 py-2 text-sm text-ft-muted">No match</li>}
        </ul>
      )}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mb-3.5">
      <label className="lbl">{label}</label>
      {children}
    </div>
  );
}

export const Empty = ({ cols, text }: { cols: number; text: string }) => (
  <tr>
    <td colSpan={cols} className="!py-[18px] text-center text-ft-muted">
      {text}
    </td>
  </tr>
);

export function Tabs<T extends string>({ items, value, onChange }: { items: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="mb-3 flex flex-wrap gap-2">
      {items.map(([k, l]) => (
        <button key={k} type="button" className={`tab ${k === value ? 'tab-on' : ''}`} onClick={() => onChange(k)}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function Seg({ children, cols = 4 }: { children: ReactNode; cols?: 2 | 4 }) {
  return <div className={`mb-3.5 grid gap-2 ${cols === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}`}>{children}</div>;
}

export function SegBtn({ on, color, onClick, children }: { on: boolean; color: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className="cursor-pointer rounded-[10px] border-2 px-2 py-3 text-[13px] font-semibold"
      style={on ? { background: color, borderColor: color, color: '#fff' } : { background: '#fff', borderColor: '#D9E3F2' }}
    >
      {children}
    </button>
  );
}
