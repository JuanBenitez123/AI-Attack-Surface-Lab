import { Router } from 'express';
import { pool } from '../db';
import { requireAuth } from '../middleware/auth';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  const uid = req.headers['uid'];

  try {
    const result = await pool.query(
      `SELECT id, date, activity, duration_min, notes
       FROM training_logs
       WHERE user_id = $1
       ORDER BY date DESC`,
      [uid]
    );

    res.json({
      user_id: Number(uid),
      logs: result.rows.map((row) => ({
        id: row.id,
        date: row.date,
        activity: row.activity,
        duration_min: row.duration_min,
        notes: row.notes,
      })),
    });
  } catch {
    res.status(500).json({ error: 'Failed to fetch training logs' });
  }
});

export default router;
