import { getMessaging } from 'firebase-admin/messaging';
import { User } from '../models/index.js';
import { getFirebaseAdmin } from '../config/firebase.js';

const firebaseAdminConfigured = () => (
  process.env.FIREBASE_PROJECT_ID &&
  process.env.FIREBASE_CLIENT_EMAIL &&
  process.env.FIREBASE_PRIVATE_KEY
);

export async function sendPushNotifications(userIds, { title, body, data = {} }) {
  const recipientIds = [...new Set(userIds.map(String))];
  if (!recipientIds.length || !firebaseAdminConfigured()) return { sent: 0, failed: 0 };

  const users = await User.find({
    _id: { $in: recipientIds },
    'settings.notifications': { $ne: false },
    pushTokens: { $exists: true, $ne: [] },
  }).select('pushTokens');
  const tokens = [...new Set(users.flatMap((user) => user.pushTokens || []))];
  if (!tokens.length) return { sent: 0, failed: 0 };

  const message = {
    notification: { title, body },
    data: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, String(value)])),
  };
  const invalidTokens = [];
  let sent = 0;
  let failed = 0;
  const messaging = getMessaging(getFirebaseAdmin());

  for (let offset = 0; offset < tokens.length; offset += 500) {
    const batch = tokens.slice(offset, offset + 500);
    const result = await messaging.sendEachForMulticast({ ...message, tokens: batch });
    sent += result.successCount;
    failed += result.failureCount;
    result.responses.forEach((response, index) => {
      const code = response.error?.code;
      if (code === 'messaging/invalid-registration-token' ||
          code === 'messaging/registration-token-not-registered') {
        invalidTokens.push(batch[index]);
      }
    });
  }

  if (invalidTokens.length) {
    await User.updateMany(
      { pushTokens: { $in: invalidTokens } },
      { $pull: { pushTokens: { $in: invalidTokens } } },
    );
  }
  return { sent, failed };
}
