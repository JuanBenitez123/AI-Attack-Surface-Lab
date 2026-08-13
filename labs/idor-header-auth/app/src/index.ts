import express from 'express';
import trainingLogsRouter from './routes/training-logs';
import leaderboardRouter from './routes/leaderboard';

const app = express();
const port = Number(process.env.PORT ?? 3001);

app.use(express.json());
app.use('/api/training-logs', trainingLogsRouter);
app.use('/api/leaderboard', leaderboardRouter);

app.listen(port, () => {
  console.log(`Internal API listening on port ${port}`);
});
