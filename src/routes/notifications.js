const express = require('express');
const router = express.Router();
const db = require('../models/database');
const { isAuthenticated } = require('../middleware/auth');
const webpush = require('web-push');

// VAPID keys for web push
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY;
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:admin@example.com';

if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  console.log('Web Push configured with VAPID keys');
} else {
  console.warn('VAPID keys not set - push notifications disabled');
}

// Get VAPID public key
router.get('/vapid-public-key', (req, res) => {
  res.json({ publicKey: VAPID_PUBLIC_KEY });
});

// Subscribe to push notifications
router.post('/subscribe', isAuthenticated, (req, res) => {
  try {
    const { endpoint, keys } = req.body;

    if (!endpoint || !keys || !keys.p256dh || !keys.auth) {
      return res.status(400).json({ error: '잘못된 구독 정보입니다.' });
    }

    // Remove existing subscription for this endpoint
    db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(endpoint);

    // Save new subscription
    const stmt = db.prepare(`
      INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth)
      VALUES (?, ?, ?, ?)
    `);
    stmt.run(req.user.id, endpoint, keys.p256dh, keys.auth);

    res.json({ message: '알림 구독 완료' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Unsubscribe from push notifications
router.post('/unsubscribe', isAuthenticated, (req, res) => {
  try {
    const { endpoint } = req.body;

    if (!endpoint) {
      return res.status(400).json({ error: 'endpoint가 필요합니다.' });
    }

    db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?')
      .run(endpoint, req.user.id);

    res.json({ message: '알림 구독 취소 완료' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Send notification to a user (internal use)
async function sendNotificationToUser(userId, title, body, url = '/') {
  try {
    const subscriptions = db.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').all(userId);

    const payload = JSON.stringify({ title, body, url });

    const results = await Promise.allSettled(
      subscriptions.map(sub => {
        const pushSubscription = {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth
          }
        };

        return webpush.sendNotification(pushSubscription, payload)
          .catch(err => {
            // Remove invalid subscriptions
            if (err.statusCode === 404 || err.statusCode === 410) {
              db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(sub.id);
            }
            throw err;
          });
      })
    );

    return results;
  } catch (err) {
    console.error('Push notification error:', err);
    return [];
  }
}

module.exports = router;
module.exports.sendNotificationToUser = sendNotificationToUser;
