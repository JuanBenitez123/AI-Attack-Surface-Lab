import express from 'express';
import trainingLogsRouter from './routes/training-logs';

const app = express();
const port = Number(process.env.PORT ?? 3001);

app.use(express.json());
app.use('/api/training-logs', trainingLogsRouter);

app.listen(port, () => {
  console.log(`Internal API listening on port ${port}`);
});
