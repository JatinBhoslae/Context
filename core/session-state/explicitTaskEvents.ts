/** Narrow, chronological user-stated task changes; not a general natural-language planner. */
export interface ExplicitTaskEvent {
  title: string;
  status: 'active' | 'completed' | 'deferred';
}

export function taskKey(title: string): string {
  return title.toLowerCase().replace(/[`*_]/g, '').replace(/[^a-z0-9 ]/g, ' ').trim()
    .replace(/^(?:skip |defer |postpone )/, '').replace(/ for now$/, '')
    .replace(/^deploy to production$/, 'deployment')
    .replace(/^(?:the |secure |implement |build |develop |create |add |setup |set up |deploy )+/g, '')
    .replace(/\s+/g, ' ').replace(/^(login|logout) endpoint$/, '$1');
}

export function sameNamedTask(a: string, b: string): boolean {
  const left = taskKey(a);
  const right = taskKey(b);
  return left.length > 0 && left === right;
}

function cleanTitle(title: string): string {
  return title.trim().replace(/[.!]+$/, '').replace(/^the\s+/i, '')
    .replace(/\s+in\s+`?[\w./-]+\.[a-z0-9]+`?$/i, '').trim();
}

export function explicitTaskEvents(sentence: string): ExplicitTaskEvent[] {
  const text = sentence.trim();
  if (text.endsWith('?') || /^no\b/i.test(text) || /\b(?:not|never|maybe|might|could|if|unless|whether|should)\b/i.test(text)) return [];
  const done = /^(.{2,100}?)\s+(?:is|are|has been|have been)\s+(?:now\s+)?(?:completed|complete|finished|done)(?:\s+and\s+(?:tested|verified)(?:\s+successfully)?)?[.!]?$/i.exec(text);
  if (done?.[1]) return [{ title: cleanTitle(done[1]), status: 'completed' }];
  const active = /^(?:first\s+|(?:we will|we'll|i will|let's)\s+)?(?:implement|build|develop|create|add)\s+(.{2,120}?)(?:\s+next[.!]?|[.!]?$)/i.exec(text);
  if (active?.[1] && (/^first\b/i.test(text) || /\bnext[.!]?$/i.test(text)) && !/\blater\b/i.test(text)) {
    return [{ title: cleanTitle(active[1]), status: 'active' }];
  }
  const deferred = /^(?:(?:we will|we'll|i will)\s+(?:implement|build|develop|create|add)\s+(.{2,100}?)\s+later|(.{2,100}?)\s+(?:is|are)\s+(?:now\s+)?(?:postponed|deferred))[.!]?$/i.exec(text);
  const deferredTitle = deferred?.[1] ?? deferred?.[2];
  if (deferredTitle) return deferredTitle.split(/\s*,\s*|\s+and\s+/i).map((title) => ({ title: cleanTitle(title), status: 'deferred' as const })).filter((event) => event.title.length > 0);
  return [];
}
