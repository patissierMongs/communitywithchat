const express = require('express');
const router = express.Router();
const nodemailer = require('nodemailer');
const db = require('../models/database');

// Create email transporter (only if credentials are configured)
function createTransporter() {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    return null;
  }

  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS // Gmail App Password (not regular password)
    }
  });
}

// Send contact message (save to DB + optional email)
router.post('/', async (req, res) => {
  try {
    const { title, content, senderEmail, senderName } = req.body;

    if (!title || !content) {
      return res.status(400).json({ error: '제목과 내용은 필수입니다.' });
    }

    // Always save to database first
    const stmt = db.prepare(`
      INSERT INTO contact_messages (sender_name, sender_email, title, content)
      VALUES (?, ?, ?, ?)
    `);
    stmt.run(senderName || null, senderEmail || null, title, content);

    // Try to send email if configured
    const transporter = createTransporter();
    if (transporter) {
      try {
        await transporter.sendMail({
          from: process.env.SMTP_USER,
          to: process.env.CONTACT_EMAIL || 'admin@example.com',
          subject: `[문의하기] ${title}`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
              <h2 style="color: #333; border-bottom: 2px solid #007bff; padding-bottom: 10px;">
                새로운 문의가 도착했습니다
              </h2>
              <div style="background-color: #f8f9fa; padding: 20px; border-radius: 5px; margin: 20px 0;">
                <p><strong>제목:</strong> ${title}</p>
                ${senderName ? `<p><strong>보낸 사람:</strong> ${senderName}</p>` : ''}
                ${senderEmail ? `<p><strong>이메일:</strong> ${senderEmail}</p>` : ''}
              </div>
              <div style="padding: 20px; background-color: #fff; border: 1px solid #ddd; border-radius: 5px;">
                <h3>문의 내용</h3>
                <div style="white-space: pre-wrap;">${content}</div>
              </div>
            </div>
          `
        });
        console.log('Contact email sent successfully');
      } catch (emailErr) {
        console.error('Email send failed (but saved to DB):', emailErr.message);
        // Don't fail the request, email is optional
      }
    }

    res.json({ message: '문의가 성공적으로 전송되었습니다.' });
  } catch (err) {
    console.error('Contact save error:', err);
    res.status(500).json({ error: '문의 저장에 실패했습니다.' });
  }
});

// Get all contact messages (admin only)
router.get('/', (req, res) => {
  try {
    const messages = db.prepare(`
      SELECT * FROM contact_messages ORDER BY created_at DESC
    `).all();
    res.json(messages);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
