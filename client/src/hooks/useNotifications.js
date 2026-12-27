import { useCallback, useState } from 'react';

export function useNotifications({ onInAppAlert } = {}) {
  const hasNotificationApi = typeof window !== 'undefined' && 'Notification' in window;
  const [enabled, setEnabled] = useState(
    () => localStorage.getItem('krikbuzz_wicket_alerts') === 'true'
  );
  const [permission, setPermission] = useState(() =>
    hasNotificationApi ? Notification.permission : 'unsupported'
  );

  const toggleAlerts = useCallback(async () => {
    if (enabled) {
      setEnabled(false);
      localStorage.setItem('krikbuzz_wicket_alerts', 'false');
      return { enabled: false };
    }

    if (!hasNotificationApi) {
      setEnabled(true);
      localStorage.setItem('krikbuzz_wicket_alerts', 'true');
      return {
        enabled: true,
        message: 'In-app & vibration wicket alerts enabled (OS push not supported in this browser).',
      };
    }

    let perm = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission();
      setPermission(perm);
    }

    if (perm === 'granted') {
      setEnabled(true);
      localStorage.setItem('krikbuzz_wicket_alerts', 'true');
      return { enabled: true, message: 'Wicket alerts enabled!' };
    }

    // Even if OS notification permission is denied, enable in-app + vibration alerts
    setEnabled(true);
    localStorage.setItem('krikbuzz_wicket_alerts', 'true');
    return {
      enabled: true,
      message: 'In-app wicket alerts enabled (OS notifications blocked in browser settings).',
    };
  }, [enabled, hasNotificationApi]);

  const notifyWicket = useCallback(
    async (ball) => {
      if (!enabled) return;

      const title = `WICKET! ${ball.batter} is OUT`;
      const body = `${ball.bowler} strikes (${ball.dismissalType || 'out'}) — Score ${ball.scorecard?.runs}/${ball.scorecard?.wickets} (${ball.scorecard?.overs} ov)`;

      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate([200, 100, 200]);
        } catch {
          // ignore
        }
      }

      if (onInAppAlert) {
        onInAppAlert(`${title} — ${body}`);
      }

      if (!hasNotificationApi || Notification.permission !== 'granted') return;

      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg && reg.showNotification) {
            await reg.showNotification(title, { body, tag: `wicket-${ball.seq}` });
            return;
          }
        }
        new Notification(title, { body });
      } catch {
        // ignore notification errors in restricted contexts
      }
    },
    [enabled, hasNotificationApi, onInAppAlert]
  );

  return {
    isSupported: true,
    hasNotificationApi,
    enabled,
    permission,
    toggleAlerts,
    notifyWicket,
  };
}
