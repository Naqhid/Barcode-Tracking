export interface Order {
  orderNo: string;
  customer: string;
  party: string;
  article: string;
  part: string; // Customer / style no
  color: string;
  due: string;
  leatherGroup: string;
  leather: string;
  norms: string;
  classement: string;
  fit: string;
  sizeGroupId: number | null;
  gender: string;
  sizeType: string;
  sizes: Record<string, number>;
  total: number;
  planned: number;
}

export interface Card {
  id: string;
  batch: string;
  orderNo: string;
  party: string;
  customer: string;
  article: string;
  part: string;
  color: string;
  leatherGroup: string;
  leather: string;
  norms: string;
  classement: string;
  fit: string;
  tray?: { no: number; total: number; sizes: { size: number; qty: number }[] };
  done: number; // departments completed, 4 = packed
  open: number; // department currently IN (1..4), 0 = none
}

export interface SizeGroup {
  id: number;
  gender: string;
  sizeType: string;
  orders: number;
  sizes: { size: number; used: boolean }[];
}

export interface PlanRow {
  row: number;
  orderNo: string;
  pairs: string;
  error: string;
  unplanned: number | null;
  balance: number | null;
}

export interface PlanResult {
  ok: boolean;
  rows: PlanRow[];
  batch?: string;
  cards?: number;
}

export interface LogRow {
  id: string;
  batch: string;
  customer: string;
  part: string;
  status: string;
  lastScan: string | null;
}

export interface User {
  id: number;
  username: string;
  name: string;
  role: string;
  isAdmin: boolean;
  pages: string[];
  depts: number[]; // 1..4
  lines: number[]; // Closing Line ids from florence; empty = all lines
}

export interface Line {
  id: number;
  name: string;
}

export interface Role {
  id: number;
  name: string;
  isAdmin: boolean;
  pages: string[];
  depts: number[];
  lines: number[];
  users: number;
}

export interface UserRow {
  id: number;
  username: string;
  name: string;
  roleId: number;
  role: string;
  active: boolean;
}
