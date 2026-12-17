import { NETWORK_ERROR_MESSAGE } from './constants.js';

async function request(path, init) {
  let res;
  try {
    res = await fetch(path, init);
  } catch {
    throw new Error(NETWORK_ERROR_MESSAGE);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || NETWORK_ERROR_MESSAGE);
  return data;
}

export async function startAnalysis(url, target) {
  const { id } = await request('/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, target: target || undefined }),
  });
  return id;
}

export const fetchCriteria = () => request('/api/criteria');

/** Polls every second until the job is done or failed. Returns a stop function. */
export function pollAnalysis(id, onUpdate, onError) {
  let stopped = false;
  let timer;
  const tick = async () => {
    try {
      const data = await request(`/api/analyze/${encodeURIComponent(id)}`);
      if (stopped) return;
      onUpdate(data);
      if (data.status === 'running') timer = setTimeout(tick, 1000);
    } catch (err) {
      if (!stopped) onError(err);
    }
  };
  tick();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
