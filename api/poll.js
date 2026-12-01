import { handlePollGet, handlePollCreate } from '../lib/handlers.js';
import { send, methodNotAllowed } from './_send.js';

export default async function handler(req, res) {
  if (req.method === 'GET') return send(res, await handlePollGet(req.query || {}));
  if (req.method === 'POST') return send(res, await handlePollCreate(req.body));
  return methodNotAllowed(res, 'GET, POST');
}
