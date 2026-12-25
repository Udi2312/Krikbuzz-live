import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  getLeaderboard,
  getUserPredictions,
  HttpError,
  submitPrediction,
} from '../services/predictions.js';

const router = Router();

router.post('/:id/predictions', requireAuth, async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const { innings, over, bucket } = req.body || {};

    const prediction = await submitPrediction({
      matchId,
      userId: req.user.id,
      innings,
      over,
      bucket,
    });

    return res.status(201).json({ prediction });
  } catch (err) {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message });
    }
    return next(err);
  }
});

router.get('/:id/predictions/me', requireAuth, async (req, res, next) => {
  try {
    const predictions = await getUserPredictions(req.params.id, req.user.id);
    return res.status(200).json({ predictions });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/leaderboard', async (req, res, next) => {
  try {
    const leaderboard = await getLeaderboard(req.params.id);
    return res.status(200).json({ leaderboard });
  } catch (err) {
    return next(err);
  }
});

export default router;
