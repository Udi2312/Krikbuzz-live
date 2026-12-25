import { Router } from 'express';
import { optionalAuth } from '../middleware/auth.js';
import { computeMatchFacts } from '../services/stats.js';
import { askMatch } from '../services/ai.js';

const router = Router();

router.post('/:id/ask', optionalAuth, async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const question = req.body?.question;

    if (typeof question !== 'string' || question.trim().length === 0) {
      return res.status(400).json({ error: 'Question is required' });
    }

    const facts = await computeMatchFacts(matchId);
    if (!facts) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const answer = await askMatch(question.trim(), facts);
    return res.status(200).json({ answer });
  } catch (err) {
    return next(err);
  }
});

export default router;
