import express from 'express';
import cors from 'cors';
import { createProxyMiddleware } from 'http-proxy-middleware';
import authRouter from './routes/auth';
import { getTokenPayload, requireAuth } from './middleware/auth';

const app = express();
const port = Number(process.env.PORT ?? 3000);
const webOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:3002';
const internalApiUrl = process.env.INTERNAL_API_URL ?? 'http://internal-api:3001';

app.use(
  cors({
    origin: webOrigin,
    allowedHeaders: ['Content-Type', 'Authorization', 'Uid'],
  })
);
app.use(express.json());

app.use('/auth', authRouter);

app.use('/api', requireAuth, (req, res, next) => {
  const payload = getTokenPayload(req);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired token' });
    return;
  }

  delete req.headers['uid'];
  delete req.headers['Uid'];
  req.headers['uid'] = String(payload.uid);

  next();
});

app.use(
  '/api',
  createProxyMiddleware({
    target: internalApiUrl,
    changeOrigin: true,
    pathRewrite: (path) => `/api${path}`,
    on: {
      proxyReq: (proxyReq, req) => {
        const payload = getTokenPayload(req as express.Request);
        if (payload) {
          proxyReq.removeHeader('uid');
          proxyReq.removeHeader('Uid');
          proxyReq.setHeader('Uid', String(payload.uid));
        }
      },
    },
  })
);

app.listen(port, () => {
  console.log(`Gateway listening on port ${port}`);
});
