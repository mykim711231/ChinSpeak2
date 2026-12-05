import { create } from 'zustand';

type OfflineState = {
  core: 'idle' | 'preparing' | 'ready' | 'error' | 'unsupported';
  audio: 'idle' | 'downloading' | 'ready' | 'paused' | 'offline' | 'error';
  done: number;
  total: number;
  failed: number;
  updateReady: boolean;
  updateState: 'idle' | 'checking' | 'downloading' | 'current' | 'ready' | 'applying' | 'offline' | 'error';
  playbackError: string | null;
};

export const useOfflineStore = create<OfflineState>(() => ({
  core: 'idle', audio: 'idle', done: 0, total: 0, failed: 0, updateReady: false, updateState: 'idle', playbackError: null,
}));
