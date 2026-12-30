import { useEffect, useRef, useState } from 'react';
import { exportTable, type ExportKind, type TableData } from '../lib/exporter';
import { notify } from './ui';

interface Props {
  title: string;
  fileName: string;
  /** Return the table to export, or null when there is no data yet. */
  getData: () => TableData | null;
}

const ACTIONS: [ExportKind, string][] = [
  ['view', 'View PDF'],
  ['pdf', 'Download PDF'],
  ['xlsx', 'Download Excel'],
];

export default function ExportMenu({ title, fileName, getData }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // close when clicking outside or pressing Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function run(kind: ExportKind) {
    setOpen(false);
    const data = getData();
    if (!data || !data.rows.length) return notify({ text: 'There is no data to export.', ok: false });
    setBusy(true);
    try {
      await exportTable(kind, title, fileName, data);
    } catch (e) {
      notify({ text: `Export failed: ${(e as Error).message}`, ok: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={box} className="relative inline-block">
      <button type="button" className="btn btn-ghost" disabled={busy} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {busy ? 'Exporting…' : 'Export ▾'}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-1 min-w-[170px] overflow-hidden rounded-lg border border-ft-line bg-white py-1 shadow-lg">
          {ACTIONS.map(([k, label]) => (
            <button
              key={k}
              role="menuitem"
              type="button"
              className="block w-full cursor-pointer border-0 bg-transparent px-3.5 py-2 text-left text-sm text-ft-text hover:bg-ft-bg"
              onClick={() => run(k)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
