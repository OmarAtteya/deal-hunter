/** Public, secret-free runtime status (served at /api/status). */
export const runtime = {
  startedAt: new Date().toISOString(),
  role: '',
  bot: 'not started' as string,      // 'running' | 'no token' | 'error: ...'
  sender: 'not started' as string,
  discovery: { ticks: 0, lastTickAt: null as string | null, last: null as unknown },
  discoveryBrowser: { ticks: 0, lastTickAt: null as string | null, last: null as unknown },
};
