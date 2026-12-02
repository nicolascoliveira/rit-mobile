/* A fetch for the server that waits as long as a job may.
 *
 * Node's global fetch is undici with its defaults, and one of those defaults is a hard
 * 300-second headers timeout — the connection is torn down and the adapter sees a generic
 * "fetch failed", however long the job's own timeout was. A cloud API answers well inside
 * that; a local model on a small box legitimately does not, and COACH_JOB_TIMEOUT_MS exists
 * precisely for it. So the job runner hands the HTTP adapters this fetch instead, with the
 * transport timeouts derived from the job timeout rather than from undici's idea of patience.
 *
 * Node-only by design: the phone's transport is capacitor-fetch.js, and the core adapters
 * take whichever fetch they are given. */
// undici's own fetch alongside its Agent, so the dispatcher option is honoured by the same
// undici version on every Node the image or a dev box happens to run.
import { fetch as undiciFetch, Agent } from 'undici';
import { outboundLookup, outboundUrlError } from '../net-guard.js';

const GRACE_MS = 15000;

let agent = null;
const strictSsrfActive = () => process.env.NODE_ENV === 'production' || process.env.COACH_STRICT_SSRF === '1';

/** The dispatcher, built once for the job timeout in force. */
export function dispatcherFor(timeoutMs) {
  const budget = Math.max(60000, +timeoutMs || 0) + GRACE_MS;
  const strict = strictSsrfActive();
  const allowLan = process.env.COACH_ALLOW_LAN === '1';
  const key = `${budget}:${strict ? 1 : 0}:${allowLan ? 1 : 0}`;
  if (!agent || agent._coachKey !== key) {
    agent = new Agent({
      headersTimeout: budget,
      bodyTimeout: budget,
      connectTimeout: 30000,
      ...(strict ? { connect: { lookup: outboundLookup({ allowLan }) } } : {})
    });
    agent._coachBudget = budget;
    agent._coachKey = key;
  }
  return agent;
}

/** fetch(url, init) that will wait `timeoutMs` for the provider; AbortController still wins. */
export function fetchFor(timeoutMs) {
  const dispatcher = dispatcherFor(timeoutMs);
  return (url, init = {}) => {
    if (strictSsrfActive()) {
      const err = outboundUrlError(String(url || ''), { allowLan: process.env.COACH_ALLOW_LAN === '1' });
      if (err) return Promise.reject(Object.assign(new Error(err), { code: 'ERR_SSRF_BLOCKED' }));
    }
    return undiciFetch(url, { redirect: 'error', ...init, dispatcher });
  };
}
