const express = require('express');
const router = express.Router();
const db = require('../models/database');
const { isAuthenticated } = require('../middleware/auth');

// Get all posts (with pagination)
router.get('/', (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const offset = (page - 1) * limit;

    const posts = db.prepare(`
      SELECT p.*, u.name as author_name,
        (SELECT COUNT(*) FROM comments WHERE post_id = p.id) as comment_count
      FROM posts p
      JOIN users u ON p.user_id = u.id
      ORDER BY p.created_at DESC
      LIMIT ? OFFSET ?
    `).all(limit, offset);

    const total = db.prepare('SELECT COUNT(*) as count FROM posts').get().count;

    res.json({
      posts,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get single post with attachments
router.get('/:id', (req, res) => {
  try {
    const post = db.prepare(`
      SELECT p.*, u.name as author_name
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.id = ?
    `).get(req.params.id);

    if (!post) {
      return res.status(404).json({ error: '게시글을 찾을 수 없습니다.' });
    }

    const attachments = db.prepare(`
      SELECT * FROM attachments WHERE post_id = ?
    `).all(req.params.id);

    res.json({ post, attachments });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create post
router.post('/', isAuthenticated, (req, res) => {
  try {
    const { title, content, attachmentIds } = req.body;

    if (!title || !content) {
      return res.status(400).json({ error: '제목과 내용은 필수입니다.' });
    }

    const stmt = db.prepare('INSERT INTO posts (user_id, title, content) VALUES (?, ?, ?)');
    const result = stmt.run(req.user.id, title, content);

    // Link attachments to post
    if (attachmentIds && attachmentIds.length > 0) {
      const updateStmt = db.prepare('UPDATE attachments SET post_id = ? WHERE id = ?');
      for (const attachmentId of attachmentIds) {
        updateStmt.run(result.lastInsertRowid, attachmentId);
      }
    }

    const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(post);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update post
router.put('/:id', isAuthenticated, (req, res) => {
  try {
    const { title, content } = req.body;
    const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);

    if (!post) {
      return res.status(404).json({ error: '게시글을 찾을 수 없습니다.' });
    }

    if (post.user_id !== req.user.id) {
      return res.status(403).json({ error: '수정 권한이 없습니다.' });
    }

    db.prepare('UPDATE posts SET title = ?, content = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .run(title, content, req.params.id);

    const updatedPost = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
    res.json(updatedPost);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete post
router.delete('/:id', isAuthenticated, (req, res) => {
  try {
    const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);

    if (!post) {
      return res.status(404).json({ error: '게시글을 찾을 수 없습니다.' });
    }

    if (post.user_id !== req.user.id) {
      return res.status(403).json({ error: '삭제 권한이 없습니다.' });
    }

    db.prepare('DELETE FROM posts WHERE id = ?').run(req.params.id);
    res.json({ message: '게시글이 삭제되었습니다.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
