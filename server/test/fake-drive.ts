import { createHash, randomUUID } from 'node:crypto';
import http from 'node:http';

export interface FakeFile {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  appProperties: Record<string, string>;
  trashed: boolean;
  createdTime: string;
  modifiedTime: string;
  revision: number;
  content: Buffer;
}
interface Failure {
  when: (method: string, path: string) => boolean;
  times: number;
  status: number;
  reason: string;
  headers: Record<string, string>;
  /** The request takes effect and only its answer is lost. */
  afterEffect: boolean;
}

const FOLDER = 'application/vnd.google-apps.folder';
const PAGE = 3;

/**
 * The parts of the Drive v3 HTTP API that Worknest uses, following the documented behaviour,
 * so that tests run through the real Google client library.
 */
export class FakeDrive {
  readonly files = new Map<string, FakeFile>();
  readonly requests: string[] = [];
  readonly uploads = new Map<string, { id: string; meta: Partial<FakeFile>; isNew: boolean }>();
  tokens = 0;
  refuseToken = false;
  /** When false, the next calls are answered with 401 until a new token is fetched. */
  private validToken = '';
  private failures: Failure[] = [];
  private clock = Date.parse('2026-01-01T00:00:00Z');
  private server = http.createServer((req, res) => void this.handle(req, res));
  url = '';

  async start() {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    this.url = `http://127.0.0.1:${(this.server.address() as { port: number }).port}`;
    return this;
  }
  stop() {
    this.server.closeAllConnections();
    return new Promise((resolve) => this.server.close(resolve));
  }
  expireToken() {
    this.validToken = 'expired';
  }
  fail(when: Failure['when'], options: Partial<Omit<Failure, 'when'>> = {}) {
    this.failures.push({
      when,
      times: 1,
      status: 503,
      reason: 'backendError',
      headers: {},
      afterEffect: false,
      ...options,
    });
  }
  folder(path: string) {
    return [...this.files.values()].find((f) => f.appProperties.worknestPath === path);
  }
  inFolder(path: string) {
    const parent = this.folder(path)?.id ?? '';
    return [...this.files.values()].filter((f) => f.parents.includes(parent) && f.mimeType !== FOLDER);
  }

  private present(file: FakeFile) {
    const { content, revision, ...rest } = file;
    if (file.mimeType === FOLDER) return rest;
    return {
      ...rest,
      size: String(content.length),
      md5Checksum: createHash('md5').update(content).digest('hex'),
      headRevisionId: `rev${revision}`,
    };
  }

  private matches(file: FakeFile, q: string): boolean {
    return q.split(' and ').every((part, i, parts) => {
      let m;
      if ((m = /^mimeType (!?=) '(.+)'$/.exec(part))) return (file.mimeType === m[2]) === (m[1] === '=');
      if ((m = /^'(.+)' in parents$/.exec(part))) return file.parents.includes(m[1]!);
      if (part === 'trashed = false') return !file.trashed;
      if ((m = /^appProperties has \{ key='(.+)'$/.exec(part))) {
        const value = /^value='(.*)' \}$/.exec(parts[i + 1] ?? '')?.[1]?.replaceAll("\\'", "'");
        return file.appProperties[m[1]!] === value;
      }
      if (part.startsWith('value=')) return true;
      throw new Error(`query not supported: ${part}`);
    });
  }

  private save(id: string, meta: Partial<FakeFile>, content: Buffer | null, isNew: boolean) {
    const now = new Date((this.clock += 1000)).toISOString();
    const current = this.files.get(id);
    const file: FakeFile = {
      name: 'Untitled',
      mimeType: 'application/octet-stream',
      parents: ['root'],
      appProperties: {},
      trashed: false,
      createdTime: now,
      revision: 0,
      ...(isNew ? {} : current),
      ...meta,
      id,
      modifiedTime: now,
      content: content ?? current?.content ?? Buffer.alloc(0),
    };
    file.revision++;
    this.files.set(id, file);
    return this.present(file);
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse) {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks);
    const url = new URL(req.url!, this.url);
    const path = url.pathname;
    const method = req.method!;
    const send = (status: number, value?: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(status, { 'content-type': 'application/json', ...headers });
      res.end(value === undefined ? undefined : JSON.stringify(value));
    };
    const refuse = (status: number, reason: string, headers = {}) =>
      send(status, { error: { code: status, message: reason, errors: [{ reason }] } }, headers);

    if (path === '/token') {
      if (this.refuseToken) return send(400, { error: 'invalid_grant', error_description: 'Revoked' });
      this.validToken = `token-${++this.tokens}`;
      return send(200, { access_token: this.validToken, expires_in: 3600, token_type: 'Bearer' });
    }
    this.requests.push(`${method} ${path}`);
    if (req.headers.authorization !== `Bearer ${this.validToken}`) return refuse(401, 'authError');
    const failure = this.failures.find((f) => f.times > 0 && f.when(method, path));
    if (failure) {
      failure.times--;
      if (failure.afterEffect)
        this.route(
          method,
          path,
          url,
          req,
          body,
          () => undefined,
          () => undefined,
        );
      return refuse(failure.status, failure.reason, failure.headers);
    }
    this.route(method, path, url, req, body, send, refuse, res);
  }

  private route(
    method: string,
    path: string,
    url: URL,
    req: http.IncomingMessage,
    body: Buffer,
    send: (status: number, value?: unknown, headers?: Record<string, string>) => void,
    refuse: (status: number, reason: string) => void,
    res?: http.ServerResponse,
  ): void {
    const json = () => JSON.parse(body.toString('utf8')) as Partial<FakeFile>;
    if (path === '/drive/v3/about')
      return send(200, {
        user: { emailAddress: 'owner@example.com' },
        storageQuota: { limit: '16106127360', usage: '2048' },
      });
    if (path === '/drive/v3/files/generateIds')
      return send(200, {
        ids: Array.from({ length: Number(url.searchParams.get('count')) }, () => `gen-${randomUUID()}`),
      });

    if (path.startsWith('/session/')) {
      const upload = this.uploads.get(path.slice(9))!;
      return send(200, this.save(upload.id, upload.meta, body, upload.isNew));
    }
    const uploading = path.startsWith('/upload');
    const id = /\/drive\/v3\/files\/([^/]+)$/.exec(path)?.[1];
    const file = id ? this.files.get(id) : undefined;

    if (method === 'GET' && !id) {
      const found = [...this.files.values()]
        .filter((f) => this.matches(f, url.searchParams.get('q')!))
        .sort((a, b) => a.createdTime.localeCompare(b.createdTime));
      const start = Number(url.searchParams.get('pageToken') ?? 0);
      const more = start + PAGE < found.length;
      return send(200, {
        files: found.slice(start, start + PAGE).map((f) => this.present(f)),
        ...(more ? { nextPageToken: String(start + PAGE) } : {}),
      });
    }
    if (id && !file) return refuse(404, 'notFound');
    if (method === 'DELETE') {
      this.files.delete(id!);
      return send(204);
    }
    if (method === 'GET') {
      if (url.searchParams.get('alt') !== 'media') return send(200, this.present(file!));
      res?.writeHead(200, { 'content-type': file!.mimeType }).end(file!.content);
      return;
    }

    let meta: Partial<FakeFile>;
    let content: Buffer | null = null;
    if (uploading && url.searchParams.get('uploadType') === 'multipart')
      [meta, content] = readMultipart(body, req.headers['content-type']!);
    else meta = json();
    const isNew = method === 'POST';
    const target = id ?? meta.id ?? randomUUID();
    if (isNew && this.files.has(target)) return refuse(409, 'fileIdInUse');
    if (uploading && url.searchParams.get('uploadType') === 'resumable') {
      const session = randomUUID();
      this.uploads.set(session, { id: target, meta, isNew });
      return send(200, undefined, { location: `${this.url}/session/${session}` });
    }
    send(200, this.save(target, meta, content, isNew));
  }
}

function readMultipart(body: Buffer, type: string): [Partial<FakeFile>, Buffer] {
  const boundary = `--${/boundary=(.+)$/.exec(type)![1]}`;
  const text = body.toString('latin1');
  const parts = text.split(boundary).slice(1, 3);
  const inner = parts.map((part) => part.slice(part.indexOf('\r\n\r\n') + 4, -2));
  return [JSON.parse(Buffer.from(inner[0]!, 'latin1').toString('utf8')), Buffer.from(inner[1]!, 'latin1')];
}
