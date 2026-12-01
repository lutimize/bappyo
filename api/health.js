import { handleHealth } from '../lib/handlers.js';
import { send } from './_send.js';

export default function handler(req, res) {
  send(res, handleHealth());
}
