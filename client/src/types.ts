export interface Order {
  orderNo: string;
  customer: string;
  party: string;
  article: string;
  part: string;
  color: string;
  due: string;
  sizes: Record<string, number>;
  total: number;
  planned: number;
}

export interface Card {
  id: string;
  batch: string;
  orderNo: string;
  customer: string;
  article: string;
  part: string;
  color: string;
  done: number; // departments completed, 4 = packed
  open: number; // department currently IN (1..4), 0 = none
}

export interface SizeRow {
  size: number;
  used: boolean;
}

export interface PlanRow {
  row: number;
  orderNo: string;
  pairs: string;
  error: string;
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
