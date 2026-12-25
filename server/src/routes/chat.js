import { Router } from 'express';
import { query } from '../config/db.js';
import { recordRateLimit } from '../config/redis.js';
import { requireAuth } from '../middleware/auth.js';
import { chatRateLimit } from '../middleware/rateLimit.js';
import { moderateChatMessage } from '../services/ai.js';
import { wsHub } from '../services/wsHub.js';

const router = Router();

function formatChatRow(row) {
  return {
    id: row.id,
    matchId: row.match_id,
    userId: row.user_id,
    userName: row.user_name,
    text: row.text,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString(),
  };
}

router.get('/:id/chat', async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const result = await query(
      `SELECT id, match_id, user_id, user_name, text, created_at
       FROM chat_messages
       WHERE match_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [matchId]
    );

    const messages = result.rows.reverse().map(formatChatRow);
    return res.status(200).json({ messages });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/chat', requireAuth, chatRateLimit, async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const rawText = req.body?.text;

    if (typeof rawText !== 'string' || rawText.trim().length === 0) {
      return res.status(400).json({ error: 'Message text is required' });
    }
    const text = rawText.trim();
    if (text.length > 300) {
      return res.status(400).json({ error: 'Message cannot exceed 300 characters' });
    }

    const moderation = await moderateChatMessage(text);
    if (!moderation.allowed) {
      return res.status(422).json({ error: 'Message blocked by moderation' });
    }

    if (req.rateLimitKey) {
      await recordRateLimit(req.rateLimitKey, 10000);
    }

    const insertRes = await query(
      `INSERT INTO chat_messages (match_id, user_id, user_name, text)
       VALUES ($1, $2, $3, $4)
       RETURNING id, match_id, user_id, user_name, text, created_at`,
      [matchId, req.user.id, req.user.name, text]
    );

    const message = formatChatRow(insertRes.rows[0]);
    await wsHub.broadcastChat(matchId, message);

    return res.status(201).json({ message });
  } catch (err) {
    return next(err);
  }
});

export default router;
