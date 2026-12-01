import { handleSearch } from '../lib/handlers.js';
import { send, methodNotAllowed } from './_send.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, 'GET');
  send(res, await handleSearch(req.query || {}));
}
