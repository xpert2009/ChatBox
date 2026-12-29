import { Router } from 'express';
import { CallHistory } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { serializeVisibleUser } from '../utils/privacy.js';

const router = Router();
router.use(requireAuth);

export function getCallHistoryLimit(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? Math.min(Math.max(parsed, 1), 100) : 50;
}

router.get('/history', async (req, res, next) => {
  try {
    const calls = await CallHistory.find({
      $or: [{ callerId: req.user.id }, { receiverId: req.user.id }],
    })
      .sort({ createdAt: -1, _id: -1 })
      .limit(getCallHistoryLimit(req.query.limit))
      .populate('callerId', 'name username photoURL privacy')
      .populate('receiverId', 'name username photoURL privacy');

    res.json({
      calls: calls.map((call) => {
        const result = call.toObject();
        result.caller = call.callerId ? serializeVisibleUser(call.callerId, true) : null;
        result.receiver = call.receiverId ? serializeVisibleUser(call.receiverId, true) : null;
        delete result.callerId;
        delete result.receiverId;
        return result;
      }),
    });
  } catch (error) {
    next(error);
  }
});

export default router;
