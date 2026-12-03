/** Local test data loaded (dev server only): the pile of this browser is not synced with the account. */
export const SANDBOX = 'cf.dev.sandbox';
export const isSandbox = () => {
  if (!import.meta.env.DEV) return false;
  try {
    return localStorage.getItem(SANDBOX) === '1';
  } catch {
    return false;
  }
};
