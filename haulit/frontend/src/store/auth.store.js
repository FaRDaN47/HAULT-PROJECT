import { create } from 'zustand';
import client from '../api/client';

/**
 * Auth state lives in memory (Zustand), not localStorage — the actual
 * session token is an httpOnly cookie the browser manages automatically.
 * On app load we call /auth/me once to find out if a session already
 * exists; there's nothing to "restore" client-side.
 */
export const useAuthStore = create((set) => ({
  user: null,
  status: 'loading', // 'loading' | 'authenticated' | 'anonymous'

  async fetchMe() {
    try {
      const { data } = await client.get('/auth/me');
      set({ user: data.user, status: 'authenticated' });
    } catch {
      set({ user: null, status: 'anonymous' });
    }
  },

  async login(identifier, password) {
    const { data } = await client.post('/auth/login', { identifier, password });
    set({ user: data.user, status: 'authenticated' });
    return data.user;
  },

  async register(payload) {
    const { data } = await client.post('/auth/register', payload);
    set({ user: data.user, status: 'authenticated' });
    return data.user;
  },

  async logout() {
    await client.post('/auth/logout');
    set({ user: null, status: 'anonymous' });
  },
}));
