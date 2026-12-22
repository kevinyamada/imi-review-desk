// Local preview: node tools/serve.mjs [port]. Serves this folder on localhost only.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {extname, join, normalize, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = {'.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8'};
const port = Number(process.argv[2] || process.env.PORT || 4173);
createServer(async (request, response) => {
  let path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  if (path.endsWith('/')) path += 'index.html';
  let file = normalize(join(root, path));
  const type = types[extname(file)];
  // Only the published page files are served; the private folder and tools never are.
  if (!file.startsWith(root) || !type || file.includes(sep + 'private' + sep) || file.includes(sep + 'tools' + sep)) {
    response.writeHead(404).end('Not found');
    return;
  }
  // A locally sealed snapshot, when present, stands in for the published one in this preview only.
  const local = join(root, 'private', 'snapshot.local.mjs');
  if (path === '/team/snapshot.mjs' && existsSync(local)) file = local;
  try {
    response.writeHead(200, {'Content-Type': type, 'Cache-Control': 'no-store'}).end(await readFile(file));
  } catch {
    response.writeHead(404).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`Review desk: http://localhost:${port}/`));
