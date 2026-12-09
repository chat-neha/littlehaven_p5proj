// Thin HTTP client. All state-changing actions go through one serial queue so they reach the server in order.
export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message ?? `HTTP ${status}`);
    this.status = status;
    this.code = body?.error?.code ?? 'HTTP_ERROR';
    this.requestId = body?.error?.requestId;
  }
}

let counter = 0;
export const newActionId = () =>
  `a-${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export class Api {
  constructor() { this.queue = Promise.resolve(); }

  async request(method, url, body) {
    const res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(res.status, data);
    return data;
  }

  world() { return this.request('GET', '/api/world'); }
  create() { return this.request('POST', '/api/sessions'); }
  latest() { return this.request('GET', '/api/sessions/latest'); }
  get(id) { return this.request('GET', `/api/sessions/${id}`); }
  freePlay(id) { return this.request('POST', `/api/sessions/${id}/freeplay`); }
  hint(id) { return this.request('POST', `/api/sessions/${id}/hint`); }

  action(id, body) {
    const run = () => this.request('POST', `/api/sessions/${id}/actions`, { actionId: newActionId(), ...body });
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }
}
