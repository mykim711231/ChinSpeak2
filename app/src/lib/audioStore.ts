// 녹음 음원(MP3 Blob)을 Cache Storage가 아니라 IndexedDB에 저장한다.
// Cache Storage에 수천 개 엔트리를 쌓으면 iOS PWA의 서비스 워커/네비게이션
// 기동이 느려져 흰 화면 지연이 생긴다. IndexedDB는 SW 기동 경로에서 열리지 않아
// 부팅을 방해하지 않는다.
const DB_NAME = 'chinspeak2-audio';
const STORE = 'files';

export function audioStoreSupported(): boolean {
  return typeof indexedDB !== 'undefined';
}

/** 검색·볼륨 쿼리를 제거한 정규 키. 자동 다운로드와 권별 다운로드가 같은 파일을 공유한다. */
export function audioKey(url: string): string {
  const u = new URL(url, window.location.origin);
  u.search = '';
  u.hash = '';
  return u.href;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function request<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then((db) => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

const notifyChanged = () => window.dispatchEvent(new Event('speak-audio-changed'));

export const audioStore = {
  async put(url: string, blob: Blob): Promise<void> {
    await request('readwrite', (s) => s.put(blob, audioKey(url)));
    notifyChanged();
  },
  async get(url: string): Promise<Blob | undefined> {
    return request<Blob | undefined>('readonly', (s) => s.get(audioKey(url)));
  },
  async has(url: string): Promise<boolean> {
    const key = await request<IDBValidKey | undefined>('readonly', (s) => s.getKey(audioKey(url)));
    return key !== undefined;
  },
  async delete(url: string): Promise<void> {
    await request('readwrite', (s) => s.delete(audioKey(url)));
    notifyChanged();
  },
  /** 저장한 녹음 음원의 총 바이트. */
  async bytes(): Promise<number> {
    const db = await openDb();
    return new Promise<number>((resolve, reject) => {
      let total = 0;
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return resolve(total);
        const value = cursor.value as Blob | undefined;
        total += value?.size ?? 0;
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    });
  },
  async keys(): Promise<string[]> {
    const keys = await request<IDBValidKey[]>('readonly', (s) => s.getAllKeys());
    return keys.map(String);
  },
};
