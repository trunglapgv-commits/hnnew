import type { IncomingMessage, ServerResponse } from 'http';
import { getServerlessHandler } from '../../server';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const expressHandler = await getServerlessHandler();
  return expressHandler(req, res);
}
