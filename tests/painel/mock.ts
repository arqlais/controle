// mock mínimo do supabase-js para testar a função do painel
export const store: Record<string, Record<string, string>> = { paineis: {}, agenda: {} }
export const ws: any[] = []
export const events: any[] = []
export const log: { user_id: string; kind: string; ref: string; sent_at: string }[] = []
class Q {
  rows: any[]; f: ((r: any) => boolean)[] = []; isCount = false; t: string
  constructor(t: string) { this.t = t; this.rows = t === 'subscriptions' ? [{ user_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'dona@ex.com', name: 'Dona', plan: '', status: 'ativa', trial_ends: '', blocked: false }] : t === 'email_log' ? log : t === 'workspace' ? ws : t === 'client_events' ? events : [] }
  select(_c?: string, o?: { count?: string; head?: boolean }) { if (o?.count) this.isCount = true; return this }
  eq(k: string, v: unknown) { this.f.push((r) => r[k] === v); return this }
  like(k: string, v: string) { const re = new RegExp('^' + v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$'); this.f.push((r) => re.test(r[k])); return this }
  gte(k: string, v: string) { this.f.push((r) => r[k] >= v); return this }
  is() { return this }
  order() { return this }
  limit() { return this }
  maybeSingle() { return Promise.resolve({ data: this.rows.filter((r) => this.f.every((f) => f(r)))[0] ?? null }) }
  insert(r: any) { if (this.t === 'client_events') { events.push({ created_at: new Date().toISOString(), ...r }); return Promise.resolve({ error: null }) } if (this.t === 'email_log') { if (log.some((x) => x.user_id === r.user_id && x.kind === r.kind && x.ref === r.ref)) return Promise.resolve({ error: { m: 'dup' } }); log.push({ ...r, sent_at: new Date().toISOString() }) } return Promise.resolve({ error: null }) }
  delete() { return { match: () => Promise.resolve({}) } }
  then(res: any) { const l = this.rows.filter((r) => this.f.every((f) => f(r))); return Promise.resolve(this.isCount ? { count: l.length } : { data: l }).then(res) }
}
export function createClient() {
  return {
    from: (t: string) => new Q(t),
    rpc: () => Promise.resolve({ data: null }),
    auth: { getUser: (tok: string) => Promise.resolve({ data: { user: tok === 'DONA' ? { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' } : null } }), admin: { getUserById: () => Promise.resolve({ data: { user: null } }) } },
    storage: {
      from: (b: string) => ({
        download: (n: string) => Promise.resolve(store[b][n] !== undefined ? { data: new Blob([store[b][n]]), error: null } : { data: null, error: { m: 'nf' } }),
        upload: async (n: string, blob: Blob) => { store[b][n] = await blob.text(); return { error: null } },
        remove: (ns: string[]) => { ns.forEach((n) => delete store[b][n]); return Promise.resolve({}) },
      }),
    },
  }
}
