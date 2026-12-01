import { handleVote } from '../lib/handlers.js';
import { send, methodNotAllowed } from './_send.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, 'POST');
  send(res, await handleVote(req.body));
}
