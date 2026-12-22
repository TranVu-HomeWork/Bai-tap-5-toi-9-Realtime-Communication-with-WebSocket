export const E = {
  session: 'dispatch:session',
  board: 'dispatch:board',
  orders: 'customer:orders',
  jobs: 'driver:jobs',
  assign: 'dispatch:assign',
  progress: 'driver:progress',
  block: 'driver:block',
  error: 'dispatch:error',
} as const;
export type Actor = { role: 'customer' | 'driver' | 'operator'; id: string };
export type Stage = 'WAITING' | 'ASSIGNED' | 'MOVING' | 'BLOCKED' | 'DONE';
export type Delivery = {
  id: string;
  owner: string;
  driver: string | null;
  place: string;
  stage: Stage;
  reason: string;
  version: number;
};
export type Command = {
  id: string;
  version: number;
  driver?: string;
  reason?: string;
};
export type DriverState = { id: string; online: boolean; free: boolean };
export type Board = { orders: Delivery[]; drivers: DriverState[] };
export type CustomerOrder = Pick<
  Delivery,
  'id' | 'stage' | 'place' | 'version'
>;
export type Job = Omit<Delivery, 'owner'>;
