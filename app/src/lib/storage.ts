import { audioStore, audioStoreSupported } from './audioStore';

export type StorageInfo = { usageMB: number; quotaMB: number; percent: number; audioMB: number; audioPercent: number; supported: boolean };

export async function getStorageInfo(): Promise<StorageInfo> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate)
    return { usageMB: 0, quotaMB: 0, percent: 0, audioMB: 0, audioPercent: 0, supported: false };
  const { usage = 0, quota = 0 } = await navigator.storage.estimate();
  const audio = Math.min(usage, audioStoreSupported() ? await audioStore.bytes().catch(() => 0) : 0);
  return {
    usageMB: +(usage / 1048576).toFixed(2),
    quotaMB: +(quota / 1048576).toFixed(1),
    percent: quota > 0 ? +((usage / quota) * 100).toFixed(2) : 0,
    audioMB: +(audio / 1048576).toFixed(2),
    audioPercent: quota > 0 ? +((audio / quota) * 100).toFixed(2) : 0,
    supported: true,
  };
}

/** 같은 호스트의 다른 앱(SMCB 등)의 캐시와 기록은 삭제하지 않는다. */
async function clearScopedCaches(includePrecache: boolean): Promise<number> {
  if (typeof caches === 'undefined') return 0;
  const prefix = new URL(import.meta.env.BASE_URL, location.origin).href;
  const names = await caches.keys();
  let count = 0;
  for (const name of names) {
    if (!includePrecache && name.startsWith('workbox-precache')) continue;
    const cache = await caches.open(name);
    const requests = (await cache.keys()).filter((request) => request.url.startsWith(prefix));
    if (!requests.length && !name.startsWith('chinspeak2-')) continue;
    await Promise.all(requests.map((request) => cache.delete(request)));
    if (!(await cache.keys()).length) await caches.delete(name);
    count++;
  }
  return count;
}

/** 기본 교재·단어장 및 학습 기록은 유지하고 다운로드한 음원을 지운다. */
export const clearContentCaches = () => clearScopedCaches(false);

export async function clearAllCaches(): Promise<number> {
  const count = await clearScopedCaches(true);
  if ('serviceWorker' in navigator) {
    const scope = new URL(import.meta.env.BASE_URL, location.origin).href;
    const registration = await navigator.serviceWorker.getRegistration(scope);
    if (registration?.scope === scope) await registration.unregister();
  }
  return count;
}

const KEYS = ['chinspeak2-settings', 'chinspeak2-progress', 'chinspeak2-highlight', 'chinspeak2-review', 'chinspeak2-flashcards'];
export type Backup = { app: 'chinspeak2'; version: 1; exportedAt: string; data: Record<string, string> };

export function exportBackup(): Backup {
  const data: Record<string, string> = {};
  for (const k of KEYS) {
    const v = localStorage.getItem(k);
    if (v != null) data[k] = v;
  }
  return { app: 'chinspeak2', version: 1, exportedAt: new Date().toISOString(), data };
}

export function importBackup(b: Backup): number {
  if (b?.app !== 'chinspeak2' || b.version !== 1 || !b.data || typeof b.data !== 'object' || Array.isArray(b.data)) {
    throw new Error('ChinSpeak2 백업 파일이 아닙니다.');
  }
  const entries = KEYS.flatMap((key) => {
    if (!Object.prototype.hasOwnProperty.call(b.data, key)) return [];
    const value = b.data[key];
    try {
      if (typeof value !== 'string') throw new Error();
      const store = JSON.parse(value);
      if (!store?.state || typeof store.state !== 'object' || Array.isArray(store.state)) throw new Error();
      if (key === 'chinspeak2-settings') {
        return [{ key, value: JSON.stringify(store), previous: localStorage.getItem(key) }];
      }
    } catch {
      throw new Error('백업 파일에 읽을 수 없는 학습 기록이 있어요.');
    }
    return [{ key, value, previous: localStorage.getItem(key) }];
  });

  let applied = 0;
  try {
    for (const { key, value } of entries) {
      localStorage.setItem(key, value);
      applied++;
    }
  } catch {
    const changed = entries.slice(0, applied);
    changed.forEach(({ key }) => localStorage.removeItem(key));
    changed.forEach(({ key, previous }) => { if (previous !== null) localStorage.setItem(key, previous); });
    throw new Error('저장 공간을 확인한 뒤 복원을 다시 시도해 주세요.');
  }
  return entries.length;
}

export function resetAllUserData() {
  for (const k of KEYS) localStorage.removeItem(k);
}
