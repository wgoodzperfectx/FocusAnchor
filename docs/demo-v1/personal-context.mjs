const DAY = 86_400_000;
const METHODS = new Set(['course_portal', 'blank_note', 'existing_material']);
const SOURCES = new Set(['SYNTHETIC_CONTEXT', 'REAL_AUTHORIZED_CONTEXT']);
const STATES = new Set(['started', 'paused', 'completed']);

export function createPersonalContext({ readObservations, now = () => new Date(),
  isAuthorized = () => false, timeZone = 'Asia/Shanghai', timeoutMs = 1000 }) {
  if (typeof readObservations !== 'function') throw new TypeError('readObservations required');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 5000) throw new RangeError('Invalid timeout');
  const calendar = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'
  });
  let enabled = false;
  let revision = 0;
  const feedback = new Map();
  const response = (status, fields = {}) => ({ status, methodOrigin: 'RULE', ...fields });

  return {
    setEnabled(value) { enabled = value === true; revision++; },
    setFeedback(category, { decision, method } = {}) {
      if (!category?.trim() || !['reject', 'confirm', 'correct'].includes(decision) ||
          (decision !== 'reject' && !METHODS.has(method))) throw new TypeError('Invalid context feedback');
      feedback.set(category, { decision, method });
      revision++;
    },
    async query({ category, authorized } = {}) {
      const canRead = () => enabled && authorized === true && isAuthorized(category) === true;
      if (!category?.trim() || !canRead()) return response('denied');
      const preference = feedback.get(category);
      if (preference?.decision === 'reject') return response('suppressed', { confirmation: 'user_rejected' });
      const currentRevision = revision;
      const current = Number(now());
      if (!Number.isFinite(current)) return response('unavailable');
      if (preference?.decision === 'correct') {
        return response('matched', { category, method: preference.method, source: 'USER_PROVIDED',
          observationIds: [], observationCount: 0, confirmation: 'user_corrected', confidence: 'user_stated' });
      }
      let records;
      let timer;
      const abort = new AbortController();
      try {
        const timeout = new Promise(resolve => {
          timer = setTimeout(() => {
            resolve(null);
            abort.abort();
          }, timeoutMs);
        });
        records = await Promise.race([readObservations({ category, signal: abort.signal }), timeout]);
      } catch { return response('unavailable'); }
      finally { clearTimeout(timer); }
      if (currentRevision !== revision || !canRead()) return response('denied');
      if (!Array.isArray(records)) return response('unavailable');
      const filtered = new Map();
      const duplicated = new Set();
      for (const row of records) {
        if (row?.category !== category || typeof row.id !== 'string' || !row.id.trim() ||
            !SOURCES.has(row.source) || !STATES.has(row.state)) continue;
        const time = Date.parse(row.occurredAt);
        if (!Number.isFinite(time) || time > current || current - time > 30 * DAY) continue;
        if (filtered.has(row.id)) duplicated.add(row.id);
        filtered.set(row.id, { ...row, time });
      }
      for (const id of duplicated) filtered.delete(id);
      const rows = [...filtered.values()];
      if (new Set(rows.map(row => row.source)).size > 1) return response('conflict', { reason: 'mixed_sources' });
      const groups = new Map();
      for (const row of rows) {
        if (row.state !== 'started' || !METHODS.has(row.method)) continue;
        const parts = Object.fromEntries(calendar.formatToParts(row.time).map(part => [part.type, part.value]));
        const day = [parts.year, parts.month, parts.day].join('-');
        const hour = Number(parts.hour);
        const timeBucket = hour < 6 ? 'overnight' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
        const key = row.method + ':' + timeBucket;
        const byDay = groups.get(key) ?? new Map();
        const previous = byDay.get(day);
        if (!previous || previous.time < row.time) byDay.set(day, { ...row, timeBucket });
        groups.set(key, byDay);
      }
      const signals = [...groups.values()]
        .map(group => [...group.values()].sort((a, b) => a.time - b.time))
        .filter(group => group.length >= 3);
      if (!signals.length) return response('insufficient');
      const fresh = signals.filter(group => current - group.at(-1).time <= 14 * DAY);
      if (!fresh.length) return response('stale');
      const ranked = fresh.sort((a, b) => b.length - a.length);
      const [winner, alternate] = ranked;
      if (alternate && winner.length - alternate.length < 2) return response('conflict', { reason: 'competing_patterns' });
      const first = winner[0];
      const last = winner.at(-1);
      const countsByState = Object.fromEntries([...STATES].map(state => [state, rows.filter(row => row.state === state).length]));
      return response('matched', {
        category, source: first.source, method: first.method, timeBucket: first.timeBucket, timeZone,
        observationIds: winner.map(row => row.id), observationCount: winner.length,
        observedFrom: new Date(first.time).toISOString(), lastObservedAt: new Date(last.time).toISOString(),
        expiresAt: new Date(last.time + 14 * DAY).toISOString(), freshness: 'fresh', countsByState,
        confidence: 'repeated_observation',
        confirmation: preference?.method === first.method || winner.every(row => row.confirmed === true)
          ? 'user_confirmed' : 'unconfirmed'
      });
    }
  };
}
