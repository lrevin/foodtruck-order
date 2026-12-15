import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';

/**
 * 손님 화면 공통 데이터: 가게 정보(영업 여부) + 메뉴(품절)
 *
 * 손님 메뉴 화면은 소켓을 쓰지 않아요. 대신 이럴 때 새로 불러와요.
 *   - 화면을 처음 열 때
 *   - 다른 앱/탭에 갔다가 다시 돌아올 때
 *   - 메뉴 화면에서 필요할 때 reload() 호출 (담기, 주문하기, 장바구니 확인)
 * 품절된 메뉴를 주문하면 서버가 주문 순간에 한 번 더 막기 때문에 정확성은 그대로예요.
 */
export function useStoreData() {
  const [store, setStore] = useState(null);
  const [menus, setMenus] = useState([]);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(true);
  const lastLoadedAt = useRef(0);
  const inFlight = useRef(null);

  const reload = useCallback(async () => {
    if (inFlight.current) return inFlight.current; // 동시에 여러 번 부르면 한 번만 요청
    inFlight.current = (async () => {
      try {
        const [s, m] = await Promise.all([api('/store'), api('/menus')]);
        setStore(s);
        setMenus(m);
        setError('');
        setConnected(true);
        lastLoadedAt.current = Date.now();
      } catch (e) {
        setError(e.message);
        setConnected(false);
      } finally {
        inFlight.current = null;
      }
    })();
    return inFlight.current;
  }, []);

  // 마지막으로 불러온 지 minAgeMs 이상 지났을 때만 다시 불러오기
  const reloadIfStale = useCallback(
    (minAgeMs = 10000) => {
      if (Date.now() - lastLoadedAt.current >= minAgeMs) return reload();
      return Promise.resolve();
    },
    [reload]
  );

  useEffect(() => {
    reload();
    // 다른 앱 갔다가 돌아오면 최신 상태로 맞추기
    const onVisible = () => {
      if (document.visibilityState === 'visible') reloadIfStale(3000);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', reload);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', reload);
    };
  }, [reload, reloadIfStale]);

  return { store, menus, error, connected, reload, reloadIfStale };
}
