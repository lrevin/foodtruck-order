import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { createSocket } from './socket.js';

/**
 * 손님 화면 공통 데이터: 가게 정보(영업 여부) + 메뉴(품절)
 * 운영자가 품절/영업 상태를 바꾸면 소켓으로 즉시 반영됩니다.
 */
export function useStoreData() {
  const [store, setStore] = useState(null);
  const [menus, setMenus] = useState([]);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(true);

  const reload = useCallback(async () => {
    try {
      const [s, m] = await Promise.all([api('/store'), api('/menus')]);
      setStore(s);
      setMenus(m);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    reload();
    const socket = createSocket();
    socket.on('connect', () => {
      setConnected(true);
      reload(); // 끊겼다가 다시 연결되면 최신 상태로 맞춤
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('menus:updated', setMenus);
    socket.on('store:updated', setStore);
    return () => socket.disconnect();
  }, [reload]);

  return { store, menus, error, connected, reload };
}
