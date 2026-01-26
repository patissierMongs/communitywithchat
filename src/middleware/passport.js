const GoogleStrategy = require('passport-google-oauth20').Strategy;
const db = require('../models/database');

function setupPassport(passport) {
  passport.serializeUser((user, done) => {
    done(null, user.id);
  });

  passport.deserializeUser((id, done) => {
    try {
      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
      done(null, user);
    } catch (err) {
      done(err, null);
    }
  });

  passport.use(new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: '/auth/google/callback',
    proxy: true // Trust proxy for correct protocol/host detection
  }, (accessToken, refreshToken, profile, done) => {
    try {
      // Check if user exists
      let user = db.prepare('SELECT * FROM users WHERE google_id = ?').get(profile.id);

      if (!user) {
        // Create new user - only get name
        const stmt = db.prepare('INSERT INTO users (google_id, name, email) VALUES (?, ?, ?)');
        const result = stmt.run(profile.id, profile.displayName, profile.emails?.[0]?.value || null);
        user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
      }

      return done(null, user);
    } catch (err) {
      return done(err, null);
    }
  }));
}

module.exports = setupPassport;
