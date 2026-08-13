import { Router } from 'express';
import { pool } from '../db';
import { requireAuth } from '../middleware/auth';

const router = Router();

router.get('/', requireAuth, async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT u.id AS uid,
              u.display_name,
              COALESCE(SUM(t.duration_min), 0)::int AS total_minutes
       FROM users u
       LEFT JOIN training_logs t
         ON t.user_id = u.id
        AND t.date >= CURRENT_DATE - INTERVAL '6 days'
       GROUP BY u.id, u.display_name
       ORDER BY total_minutes DESC, u.display_name ASC`
    );

    const entries = result.rows.map((row, index) => ({
      rank: index + 1,
      display_name: row.display_name as string,
      uid: String(row.uid),
      total_minutes: row.total_minutes as number,
    }));

    res.json({ entries });
  } catch {
    res.status(500).json({ error: 'Failed to fetch leaderboard' });
  }
});

export default router;
