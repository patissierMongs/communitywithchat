const express = require('express');
const router = express.Router();
const db = require('../models/database');
const { isAuthenticated } = require('../middleware/auth');

// Get comments for a post
router.get('/post/:postId', (req, res) => {
  try {
    const comments = db.prepare(`
      SELECT c.*, u.name as author_name
      FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.post_id = ?
      ORDER BY c.created_at ASC
    `).all(req.params.postId);

    // Get attachments for each comment
    const commentsWithAttachments = comments.map(comment => {
      const attachments = db.prepare(`
        SELECT * FROM attachments WHERE comment_id = ?
      `).all(comment.id);
      return { ...comment, attachments };
    });

    res.json(commentsWithAttachments);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create comment
router.post('/', isAuthenticated, (req, res) => {
  try {
    const { postId, content, attachmentIds } = req.body;

    if (!postId || !content) {
      return res.status(400).json({ error: '게시글 ID와 내용은 필수입니다.' });
    }

    // Check if post exists
    const post = db.prepare('SELECT id FROM posts WHERE id = ?').get(postId);
    if (!post) {
      return res.status(404).json({ error: '게시글을 찾을 수 없습니다.' });
    }

    const stmt = db.prepare('INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)');
    const result = stmt.run(postId, req.user.id, content);

    // Link attachments to comment
    if (attachmentIds && attachmentIds.length > 0) {
      const updateStmt = db.prepare('UPDATE attachments SET comment_id = ? WHERE id = ?');
      for (const attachmentId of attachmentIds) {
        updateStmt.run(result.lastInsertRowid, attachmentId);
      }
    }

    const comment = db.prepare(`
      SELECT c.*, u.name as author_name
      FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.id = ?
    `).get(result.lastInsertRowid);

    res.status(201).json(comment);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete comment
router.delete('/:id', isAuthenticated, (req, res) => {
  try {
    const comment = db.prepare('SELECT * FROM comments WHERE id = ?').get(req.params.id);

    if (!comment) {
      return res.status(404).json({ error: '댓글을 찾을 수 없습니다.' });
    }

    if (comment.user_id !== req.user.id) {
      return res.status(403).json({ error: '삭제 권한이 없습니다.' });
    }

    db.prepare('DELETE FROM comments WHERE id = ?').run(req.params.id);
    res.json({ message: '댓글이 삭제되었습니다.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
