const express = require('express');
const passport = require('passport');
const { v4: uuidv4 } = require('uuid');
const db = require('../models/database');
const router = express.Router();

// Generate random anonymous name
function generateAnonymousName() {
  const adjectives = ['행복한', '즐거운', '신나는', '귀여운', '멋진', '용감한', '지혜로운', '친절한', '활발한', '상냥한'];
  const animals = ['고양이', '강아지', '토끼', '펭귄', '판다', '호랑이', '사자', '여우', '곰', '다람쥐'];
  const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
  const animal = animals[Math.floor(Math.random() * animals.length)];
  const num = Math.floor(Math.random() * 1000);
  return `${adj}${animal}${num}`;
}

// Google OAuth login
router.get('/google', passport.authenticate('google', {
  scope: ['profile', 'email']
}));

// Google OAuth callback
router.get('/google/callback',
  passport.authenticate('google', { failureRedirect: '/?error=login_failed' }),
  (req, res) => {
    res.redirect('/');
  }
);

// Anonymous login
router.post('/anonymous', (req, res) => {
  try {
    const anonymousId = `anon_${uuidv4()}`;
    const name = generateAnonymousName();

    const stmt = db.prepare('INSERT INTO users (google_id, name, is_anonymous) VALUES (?, ?, 1)');
    const result = stmt.run(anonymousId, name);

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);

    req.login(user, (err) => {
      if (err) {
        return res.status(500).json({ error: '로그인 실패' });
      }
      res.json({
        authenticated: true,
        user: {
          id: user.id,
          name: user.name,
          isAnonymous: true
        }
      });
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Logout
router.get('/logout', (req, res) => {
  req.logout((err) => {
    if (err) {
      return res.status(500).json({ error: '로그아웃 실패' });
    }
    res.redirect('/');
  });
});

// Check auth status - returns pending if need to ask about session recovery
router.get('/status', (req, res) => {
  if (req.isAuthenticated()) {
    res.json({
      authenticated: true,
      user: {
        id: req.user.id,
        name: req.user.name,
        isAnonymous: req.user.is_anonymous === 1
      }
    });
  } else {
    // Not authenticated - let client decide if they want to restore or create new
    res.json({ authenticated: false, needsSession: true });
  }
});

// Restore previous anonymous session
router.post('/restore-session', (req, res) => {
  try {
    const { odSecret } = req.body;

    if (!odSecret) {
      return res.status(400).json({ error: 'No session secret provided' });
    }

    // Find user by session secret
    const user = db.prepare('SELECT * FROM users WHERE session_secret = ? AND is_anonymous = 1').get(odSecret);

    if (!user) {
      return res.json({ restored: false, error: 'Session not found' });
    }

    req.login(user, (err) => {
      if (err) {
        return res.status(500).json({ error: 'Login failed' });
      }
      res.json({
        restored: true,
        user: {
          id: user.id,
          name: user.name,
          isAnonymous: true
        }
      });
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create new anonymous session
router.post('/new-session', (req, res) => {
  try {
    const anonymousId = `anon_${uuidv4()}`;
    const name = generateAnonymousName();
    const sessionSecret = uuidv4(); // Secret for session recovery

    const stmt = db.prepare('INSERT INTO users (google_id, name, is_anonymous, session_secret) VALUES (?, ?, 1, ?)');
    const result = stmt.run(anonymousId, name, sessionSecret);

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);

    req.login(user, (err) => {
      if (err) {
        return res.status(500).json({ error: 'Login failed' });
      }
      res.json({
        authenticated: true,
        user: {
          id: user.id,
          name: user.name,
          isAnonymous: true
        },
        sessionSecret // Client should save this to localStorage
      });
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
