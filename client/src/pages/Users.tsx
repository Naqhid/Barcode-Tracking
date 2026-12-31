import { useState, type FormEvent } from 'react';
import { api, useFetch } from '../api';
import { PAGE_LIST } from '../auth';
import { Badge, Empty, Field, hit, notify, SearchBox, Tabs, useConfirm } from '../components/ui';
import { DEPTS, GREEN, GREY } from '../lib/util';
import type { Role, UserRow } from '../types';

const errMsg = (e: unknown) => (e as Error).message;
const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

function RolesTab() {
  const roles = useFetch<Role[]>('/admin/roles');
  const { confirm, dialog } = useConfirm();
  const [editing, setEditing] = useState<Role | null>(null);
  const [name, setName] = useState('');
  const [pages, setPages] = useState<string[]>([]);
  const [depts, setDepts] = useState<number[]>([]);
  const [search, setSearch] = useState('');

  const clear = () => {
    setEditing(null);
    setName('');
    setPages([]);
    setDepts([]);
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      if (editing) await api.put(`/admin/roles/${editing.id}`, { name, pages, depts });
      else await api.post('/admin/roles', { name, pages, depts });
      notify({ text: `Role ${name} saved.`, ok: true });
      clear();
      roles.reload();
    } catch (err) {
      notify({ text: errMsg(err), ok: false });
    }
  }

  async function remove(r: Role) {
    if (!(await confirm(`Delete role ${r.name}?`))) return;
    try {
      await api.del(`/admin/roles/${r.id}`);
      if (editing?.id === r.id) clear();
      roles.reload();
    } catch (err) {
      notify({ text: errMsg(err), ok: false });
    }
  }

  const rows = (roles.data || []).filter((r) => hit(search, r.name));
  const pageName = (k: string) => PAGE_LIST.find(([, key]) => key === k)?.[2] || k;

  return (
    <>
      {dialog}
      <form className="panel" onSubmit={save} noValidate>
        <h2>{editing ? `Edit role ${editing.name}` : 'New role'}</h2>
        <div className="max-w-sm"><Field label="Role name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field></div>
        <div className="mb-1.5 text-xs text-ft-muted">Page access</div>
        <div className="mb-3 flex flex-wrap gap-x-5 gap-y-2">
          {PAGE_LIST.map(([, key, label]) => (
            <label key={key} className="inline-flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" checked={pages.includes(key)} onChange={() => setPages(toggle(pages, key))} /> {label}
            </label>
          ))}
        </div>
        <div className="mb-1.5 text-xs text-ft-muted">Scan form departments (tabs this role can scan)</div>
        <div className="mb-3 flex flex-wrap gap-x-5 gap-y-2">
          {DEPTS.map((d, i) => (
            <label key={d} className="inline-flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" checked={depts.includes(i + 1)} onChange={() => setDepts(toggle(depts, i + 1))} /> {d}
            </label>
          ))}
        </div>
        <div className="flex gap-2.5">
          <button className="btn" type="submit">{editing ? 'Update role' : 'Save role'}</button>
          <button className="btn btn-ghost" type="button" onClick={clear}>{editing ? 'Cancel edit' : 'Clear'}</button>
        </div>
      </form>

      <div className="panel">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="!mb-0">Roles</h2>
          <SearchBox value={search} onChange={setSearch} placeholder="Search role" />
        </div>
        <div className="scroll">
          <table className="tbl">
            <thead><tr>{['Role', 'Pages', 'Scan departments', 'Users', 'Actions'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><b>{r.name}</b>{r.isAdmin && <> <Badge color={GREEN}>Full access</Badge></>}</td>
                  <td>{r.isAdmin ? 'All pages' : r.pages.map(pageName).join(', ') || '—'}</td>
                  <td>{r.isAdmin ? 'All departments' : r.depts.map((d) => DEPTS[d - 1]).join(', ') || '—'}</td>
                  <td>{r.users}</td>
                  <td className="whitespace-nowrap">
                    {!r.isAdmin && (
                      <>
                        <button className="cursor-pointer border-0 bg-transparent px-1 text-ft-blue" onClick={() => { setEditing(r); setName(r.name); setPages(r.pages); setDepts(r.depts); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button>
                        <button className="cursor-pointer border-0 bg-transparent px-1 text-ft-red disabled:cursor-not-allowed disabled:opacity-40" disabled={r.users > 0} title={r.users > 0 ? 'Users are assigned' : ''} onClick={() => remove(r)}>Delete</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {roles.data && rows.length === 0 && <Empty cols={5} text="No roles found." />}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

const EMPTY = { username: '', name: '', password: '', roleId: 0, active: true };

function UsersTab() {
  const users = useFetch<UserRow[]>('/admin/users');
  const roles = useFetch<Role[]>('/admin/roles');
  const { confirm, dialog } = useConfirm();
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [search, setSearch] = useState('');
  const roleId = form.roleId || roles.data?.[0]?.id || 0;

  const clear = () => {
    setForm(EMPTY);
    setEditing(null);
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      if (editing) await api.put(`/admin/users/${editing.id}`, { ...form, roleId });
      else await api.post('/admin/users', { ...form, roleId });
      notify({ text: `User ${form.username} saved.`, ok: true });
      clear();
      users.reload();
      roles.reload();
    } catch (err) {
      notify({ text: errMsg(err), ok: false });
    }
  }

  async function remove(u: UserRow) {
    if (!(await confirm(`Delete user ${u.username}?`))) return;
    try {
      await api.del(`/admin/users/${u.id}`);
      if (editing?.id === u.id) clear();
      users.reload();
      roles.reload();
    } catch (err) {
      notify({ text: errMsg(err), ok: false });
    }
  }

  const rows = (users.data || []).filter((u) => hit(search, u.username, u.name, u.role));

  return (
    <>
      {dialog}
      <form className="panel" onSubmit={save} noValidate>
        <h2>{editing ? `Edit user ${editing.username}` : 'New user'}</h2>
        <div className="grid gap-3 sm:grid-cols-2 min-[1100px]:grid-cols-4">
          <Field label="Username">
            <input className="input" value={form.username} readOnly={!!editing} onChange={(e) => setForm({ ...form, username: e.target.value })} />
          </Field>
          <Field label="Full name">
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label={editing ? 'New password (leave blank to keep)' : 'Password'}>
            <input className="input" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          <Field label="Role">
            <select className="input" value={roleId} onChange={(e) => setForm({ ...form, roleId: Number(e.target.value) })}>
              {(roles.data || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
        </div>
        {editing && (
          <label className="mb-3 inline-flex cursor-pointer items-center gap-1.5">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Active (can sign in)
          </label>
        )}
        <div className="flex gap-2.5">
          <button className="btn" type="submit">{editing ? 'Update user' : 'Save user'}</button>
          <button className="btn btn-ghost" type="button" onClick={clear}>{editing ? 'Cancel edit' : 'Clear'}</button>
        </div>
      </form>

      <div className="panel">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="!mb-0">Users</h2>
          <SearchBox value={search} onChange={setSearch} placeholder="Search username, name or role" />
        </div>
        <div className="scroll">
          <table className="tbl">
            <thead><tr>{['Username', 'Name', 'Role', 'Status', 'Actions'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id}>
                  <td><b>{u.username}</b></td><td>{u.name}</td><td>{u.role}</td>
                  <td><Badge color={u.active ? GREEN : GREY}>{u.active ? 'Active' : 'Disabled'}</Badge></td>
                  <td className="whitespace-nowrap">
                    <button className="cursor-pointer border-0 bg-transparent px-1 text-ft-blue" onClick={() => { setEditing(u); setForm({ username: u.username, name: u.name, password: '', roleId: u.roleId, active: u.active }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button>
                    <button className="cursor-pointer border-0 bg-transparent px-1 text-ft-red" onClick={() => remove(u)}>Delete</button>
                  </td>
                </tr>
              ))}
              {users.data && rows.length === 0 && <Empty cols={5} text="No users found." />}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

export default function Users() {
  const [tab, setTab] = useState<'users' | 'roles'>('users');
  return (
    <>
      <Tabs items={[['users', 'Users'], ['roles', 'Roles & permissions']]} value={tab} onChange={setTab} />
      {tab === 'users' ? <UsersTab /> : <RolesTab />}
    </>
  );
}
