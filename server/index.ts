import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import { db } from './db.ts';
import { authRoutes } from './routes.ts';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '8kb' }));
app.use(cookieParser());
app.use('/api/auth', authRoutes);
app.use('/api', (_request, response) => response.status(404).json({ error: 'Маршрут не найден.' }));
app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))));
app.get('/', (_request, response) => response.status(503).send('Собери экран командой npm run build:web.'));

app.use((error: Error & { status?: number }, _request: Request, response: Response, _next: NextFunction) => {
  if (error.status === 400 || error.status === 413) {
    return response.status(error.status).json({ error: 'Проверь данные запроса.' });
  }
  console.error(error);
  response.status(500).json({ error: 'Произошла ошибка сервера.' });
});

await db.query('SELECT token_hash FROM auth_sessions LIMIT 0');
const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 3000);
app.listen(port, host, () => console.log(`Открой http://localhost:${port}`));
