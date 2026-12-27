import { useCallback, useState } from 'react';

export function useNotifications() {
  const isSupported = typeof window !== 'undefined' && 'Notification' in window;
  const [enabled, setEnabled] = useState(
    () => isSupported && Notification.permission === 'granted' && localStorage.getItem('krikbuzz_wicket_alerts') === 'true'
  );
  const [permission, setPermission] = useState(() => (isSupported ? Notification.permission : 'denied'));

  const toggleAlerts = useCallback(async () => {
    if (!isSupported) {
      return {
        enabled: false,
        reason: 'unsupported',
        message: 'On iOS/mobile, add this PWA to your Home Screen to enable wicket alerts.',
      };
    }

    if (enabled) {
      setEnabled(false);
      localStorage.setItem('krikbuzz_wicket_alerts', 'false');
      return { enabled: false };
    }

    let perm = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission();
      setPermission(perm);
    }

    if (perm === 'granted') {
      setEnabled(true);
      localStorage.setItem('krikbuzz_wicket_alerts', 'true');
      return { enabled: true };
    }
    return {
      enabled: false,
      reason: 'denied',
      message: 'Notifications are blocked. Enable them in your browser site settings.',
    };
  }, [enabled, isSupported]);

  const notifyWicket = useCallback(
    async (ball) => {
      if (!enabled || !isSupported || Notification.permission !== 'granted') return;

      const title = `WICKET! ${ball.batter} is OUT`;
      const body = `${ball.bowler} strikes (${ball.dismissalType || 'out'}) — Score ${ball.scorecard?.runs}/${ball.scorecard?.wickets} (${ball.scorecard?.overs} ov)`;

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
    [enabled, isSupported]
  );

  return {
    isSupported,
    enabled,
    permission,
    toggleAlerts,
    notifyWicket,
  };
}
