const express = require('express');
const router = express.Router();
const db = require('../models/database');
const { isAuthenticated } = require('../middleware/auth');

// Get user's chat rooms
router.get('/rooms', isAuthenticated, (req, res) => {
  try {
    const rooms = db.prepare(`
      SELECT
        cr.*,
        CASE
          WHEN cr.user1_id = ? THEN u2.name
          ELSE u1.name
        END as partner_name,
        CASE
          WHEN cr.user1_id = ? THEN cr.user2_id
          ELSE cr.user1_id
        END as partner_id,
        CASE
          WHEN cr.user1_id = ? THEN u2.is_anonymous
          ELSE u1.is_anonymous
        END as partner_is_anonymous,
        (SELECT message FROM chat_messages WHERE room_id = cr.id ORDER BY created_at DESC LIMIT 1) as last_message,
        (SELECT created_at FROM chat_messages WHERE room_id = cr.id ORDER BY created_at DESC LIMIT 1) as last_message_time
      FROM chat_rooms cr
      JOIN users u1 ON cr.user1_id = u1.id
      JOIN users u2 ON cr.user2_id = u2.id
      WHERE cr.user1_id = ? OR cr.user2_id = ?
      ORDER BY last_message_time DESC
    `).all(req.user.id, req.user.id, req.user.id, req.user.id, req.user.id);

    res.json(rooms);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create or get chat room with another user
router.post('/rooms', isAuthenticated, (req, res) => {
  try {
    const { partnerId } = req.body;

    if (!partnerId) {
      return res.status(400).json({ error: '상대방 ID가 필요합니다.' });
    }

    if (partnerId === req.user.id) {
      return res.status(400).json({ error: '자신과는 채팅할 수 없습니다.' });
    }

    // Check if partner exists
    const partner = db.prepare('SELECT id, name FROM users WHERE id = ?').get(partnerId);
    if (!partner) {
      return res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
    }

    // Check if room already exists (in either direction)
    const user1 = Math.min(req.user.id, partnerId);
    const user2 = Math.max(req.user.id, partnerId);

    let room = db.prepare(`
      SELECT * FROM chat_rooms
      WHERE (user1_id = ? AND user2_id = ?) OR (user1_id = ? AND user2_id = ?)
    `).get(user1, user2, user2, user1);

    let isNewRoom = false;
    if (!room) {
      // Create new room
      const stmt = db.prepare('INSERT INTO chat_rooms (user1_id, user2_id) VALUES (?, ?)');
      const result = stmt.run(user1, user2);
      room = db.prepare('SELECT * FROM chat_rooms WHERE id = ?').get(result.lastInsertRowid);
      isNewRoom = true;
    }

    // Get partner's anonymous status
    const partnerFull = db.prepare('SELECT id, name, is_anonymous FROM users WHERE id = ?').get(partnerId);
    const currentUser = db.prepare('SELECT id, name, is_anonymous FROM users WHERE id = ?').get(req.user.id);

    const roomData = {
      ...room,
      partner_name: partnerFull.name,
      partner_id: partnerId,
      partner_is_anonymous: partnerFull.is_anonymous
    };

    // Notify both users about new room via socket
    if (isNewRoom) {
      const io = req.app.get('io');
      if (io) {
        // Notify partner about new chat room
        io.to(`user:${partnerId}`).emit('room:created', {
          ...room,
          partner_name: currentUser.name,
          partner_id: req.user.id,
          partner_is_anonymous: currentUser.is_anonymous
        });
        // Notify current user too (for other tabs/devices)
        io.to(`user:${req.user.id}`).emit('room:created', roomData);
      }
    }

    res.json(roomData);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get messages for a room
router.get('/rooms/:roomId/messages', isAuthenticated, (req, res) => {
  try {
    const room = db.prepare('SELECT * FROM chat_rooms WHERE id = ?').get(req.params.roomId);

    if (!room) {
      return res.status(404).json({ error: '채팅방을 찾을 수 없습니다.' });
    }

    // Check if user is part of this room
    if (room.user1_id !== req.user.id && room.user2_id !== req.user.id) {
      return res.status(403).json({ error: '접근 권한이 없습니다.' });
    }

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const offset = (page - 1) * limit;

    const messages = db.prepare(`
      SELECT cm.*, u.name as sender_name
      FROM chat_messages cm
      JOIN users u ON cm.sender_id = u.id
      WHERE cm.room_id = ?
      ORDER BY cm.created_at DESC
      LIMIT ? OFFSET ?
    `).all(req.params.roomId, limit, offset);

    res.json(messages.reverse());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get all users (for starting new chat)
router.get('/users', isAuthenticated, (req, res) => {
  try {
    const users = db.prepare(`
      SELECT id, name, is_anonymous FROM users WHERE id != ?
    `).all(req.user.id);

    res.json(users);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Check if partner can receive messages (for anonymous session check)
router.get('/rooms/:roomId/partner-status', isAuthenticated, (req, res) => {
  try {
    const room = db.prepare('SELECT * FROM chat_rooms WHERE id = ?').get(req.params.roomId);

    if (!room) {
      return res.status(404).json({ error: '채팅방을 찾을 수 없습니다.' });
    }

    // Check if user is part of this room
    if (room.user1_id !== req.user.id && room.user2_id !== req.user.id) {
      return res.status(403).json({ error: '접근 권한이 없습니다.' });
    }

    const partnerId = room.user1_id === req.user.id ? room.user2_id : room.user1_id;
    const partner = db.prepare('SELECT id, name, is_anonymous FROM users WHERE id = ?').get(partnerId);

    res.json({
      partnerId: partner.id,
      partnerName: partner.name,
      isAnonymous: partner.is_anonymous === 1
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
