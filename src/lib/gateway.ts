export class Gateway {
  base: string;
  token: string;
  constructor(base: string, token: string) {
    const u = new URL(base);
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password)
      throw new Error('Enter an http(s) gateway URL.');
    this.base = base.replace(/\/$/, '');
    this.token = token;
  }
  async request(path: string, body?: unknown, method?: string) {
    const response = await fetch(this.base + path, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(45000),
    });
    const data = await response.json();
    if (!response.ok)
      throw new Error(
        typeof data.detail === 'string'
          ? data.detail
          : JSON.stringify(data.detail ?? 'Gateway rejected the request.'),
      );
    return data;
  }
}
