import { Router } from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { findOrCreateConv, storeInbound } from '../lib/commsInbox.js';

const router = Router();

// Contact form and feedback. Messages appear in the admin panel under Comms → Website.
router.post('/', requireAuth, (req, res) => {
  const subject = typeof req.body.subject === 'string' ? req.body.subject.trim().slice(0, 100) : '';
  const message = typeof req.body.message === 'string' ? req.body.message.trim() : '';
  if (!subject || !message) return res.status(400).json({ error: 'Please enter a message' });
  if (message.length > 2000) return res.status(400).json({ error: 'Message must be 2000 characters or less' });

  const user = db.prepare('SELECT client_id FROM users WHERE id=?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'Not found' });

  storeInbound(findOrCreateConv(user.client_id, 'website').id, `[${subject}] ${message}`);
  res.status(201).json({ success: true });
});

export default router;
