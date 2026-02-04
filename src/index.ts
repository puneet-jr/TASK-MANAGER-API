import 'dotenv/config';

import express from 'express';
import { taskRouter } from './routes/taskRoutes';
import { authRouter } from './routes/authRoutes';           
import { globalErrorHandler } from './middleware/validateRequest';
import { authenticate } from './middleware/authMiddleware'; 
import { getRedisClient, disconnectRedisClient } from './utils/client';
import { getDatabasePool, closeDatabasePool } from './utils/database';
import { getTaskQueue, closeTaskQueue } from './queues/taskQueue';
import { startTaskWorker, stopTaskWorker } from './workers/taskWorker';

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use('/auth', authRouter);

app.use('/tasks', authenticate, taskRouter);
app.use(globalErrorHandler);

async function startServer() {
  try {
    await getRedisClient();
    console.log('Redis initialized');

    getDatabasePool();
    console.log('MySQL initialized');

    // Initialize BullMQ
    await getTaskQueue();
    console.log('Task queue initialized');

    await startTaskWorker();
    console.log('Task worker started');

    const server = app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });

    const shutdown = async (signal: string) => {
      console.log(`\n${signal} received, shutting down gracefully...`);
      
      server.close(async () => {
        console.log('HTTP server closed');
        
        try {
          await stopTaskWorker();
          await closeTaskQueue();
          await disconnectRedisClient();
          await closeDatabasePool();
          console.log('All connections closed');
          process.exit(0);
        } catch (error) {
          console.error('Error during shutdown:', error);
          process.exit(1);
        }
      });

      setTimeout(() => {
        console.error('Forced shutdown after timeout');
        process.exit(1);
      }, 10000);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();
