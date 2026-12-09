import { io } from 'socket.io-client';

export const socket = io({ transports: ['websocket', 'polling'], reconnectionDelayMax: 3000 });

/** Emits with an ack and resolves to the server's reply (never rejects). */
export function emit(event, payload = {}) {
  return new Promise((resolve) => {
    socket.timeout(8000).emit(event, payload, (err, res) => {
      resolve(err ? { ok: false, error: 'אין חיבור לשרת, נסו שוב' } : res || { ok: true });
    });
  });
}
