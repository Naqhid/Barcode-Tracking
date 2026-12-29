import type { Card } from '../types';

export const DEPTS = ['Cutting', 'Pre-fitting', 'Closing Line', 'Packing'];
export const DCOL = ['#1E6FD9', '#E8730C', '#6B2FA0', '#0E8F6B'];
export const GREY = '#8A97AD';
export const GREEN = '#22A552';
export const PAIRS = 12;

export const fmt = (n: number | string) => Number(n).toLocaleString('en-US');

export const timeOf = (iso?: string | null) =>
  iso ? new Date(iso.replace(' ', 'T')).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—';

export type Group = 'packed' | 'planned' | 'wip';
export const groupOf = (c: Card): Group => (c.done === 4 ? 'packed' : c.done === 0 && !c.open ? 'planned' : 'wip');

export const colorOf = (c: Card) =>
  c.open ? DCOL[c.open - 1] : c.done === 4 ? GREEN : c.done === 0 ? GREY : DCOL[c.done - 1];

export const labelOf = (c: Card) =>
  c.open ? 'IN at ' + DEPTS[c.open - 1] : c.done === 4 ? 'Packed' : c.done === 0 ? 'Planned' : 'Out of ' + DEPTS[c.done - 1];

export const nextOf = (c: Card) =>
  c.open ? DEPTS[c.open - 1] + ' OUT' : c.done === 4 ? 'Complete' : DEPTS[c.done] + ' IN';

export function downloadCsv(name: string, head: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = [head, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
