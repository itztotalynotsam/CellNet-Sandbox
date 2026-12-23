// Web Worker for coverage grid computation. Keeps the UI responsive while the radio
// engine evaluates every grid point against every cell. Progress is reported row by row.

import { computeCoverageGrid, type CoverageRequest } from '../sim/radio';

interface WorkerRequest {
  id: number;
  req: CoverageRequest;
}

const send = (msg: unknown, transfer?: Transferable[]) => {
  const w = self as unknown as { postMessage: (m: unknown, t?: Transferable[]) => void };
  if (transfer) w.postMessage(msg, transfer);
  else w.postMessage(msg);
};

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const { id, req } = e.data;
  try {
    const grid = computeCoverageGrid(req, (done, total) => {
      send({ id, progress: total > 0 ? done / total : 1 });
    });
    const transfer: Transferable[] = [
      grid.found.buffer, grid.tech.buffer, grid.rsrp.buffer, grid.rsrq.buffer, grid.sinr.buffer,
      grid.interference.buffer, grid.dl.buffer, grid.ul.buffer, grid.load.buffer, grid.latency.buffer,
    ];
    send({ id, grid }, transfer);
  } catch (err) {
    send({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
