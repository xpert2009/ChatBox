import { firebaseApp, isFirebaseConfigured } from './firebase';

export async function registerPushNotifications(onForegroundMessage) {
  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
  if (!isFirebaseConfigured || !firebaseApp || !vapidKey ||
      !('serviceWorker' in navigator) || !('Notification' in window)) {
    return null;
  }
  const { getMessaging, getToken, isSupported, onMessage } = await import('@firebase/messaging');
  if (!await isSupported()) return null;

  const permission = Notification.permission === 'granted'
    ? 'granted'
    : await Notification.requestPermission();
  if (permission !== 'granted') return null;

  const serviceWorkerRegistration = await navigator.serviceWorker.ready;
  const messaging = getMessaging(firebaseApp);
  const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration });
  if (!token) throw new Error('Firebase did not return a push token.');
  const unsubscribe = onMessage(messaging, onForegroundMessage);
  return { token, unsubscribe };
}
