import { Worker, Job } from 'bullmq';
import { getRedisClient } from '../utils/client';
import { getDatabasePool } from '../utils/database';
import type { SendTaskReminderJob, WelcomeEmailJob, TaskAnalyticsJob } from '../queues/taskQueue';

type JobData = SendTaskReminderJob | WelcomeEmailJob | TaskAnalyticsJob;

let taskWorker: Worker | null = null;

async function processJob(job: Job<JobData>): Promise<void> {
  console.log(` Processing job ${job.id} of type ${job.name}`);

  switch (job.name) {
    case 'send-task-reminder':
      await handleTaskReminder(job.data as SendTaskReminderJob);
      break;
    
    case 'welcome-email':
      await handleWelcomeEmail(job.data as WelcomeEmailJob);
      break;
    
    case 'task-analytics':
      await handleTaskAnalytics(job.data as TaskAnalyticsJob);
      break;
    
    default:
      console.warn(`Unknown job type: ${job.name}`);
  }
}

async function handleTaskReminder(data: SendTaskReminderJob): Promise<void> {
  console.log(` Sending reminder for task: ${data.taskTitle} (${data.taskId})`);
  console.log(` Email would be sent to user ${data.userId}`);
  console.log(` Task "${data.taskTitle}" is due on ${data.dueDate}`);
  
  // Simulate email sending delay
  await new Promise(resolve => setTimeout(resolve, 1000));
  
  console.log(` Reminder sent for task ${data.taskId}`);
}

async function handleWelcomeEmail(data: WelcomeEmailJob): Promise<void> {
  console.log(` Sending welcome email to ${data.email}`);
  
  // Simulate email sending
  await new Promise(resolve => setTimeout(resolve, 500));
  
  console.log(` Welcome email sent to ${data.email}`);
}

async function handleTaskAnalytics(data: TaskAnalyticsJob): Promise<void> {
  console.log(` Generating ${data.period} analytics for user ${data.userId}`);
  
  const db = getDatabasePool();
  
  const [result] = await db.query(
    'SELECT COUNT(*) as completed FROM tasks WHERE completed = 1'
  );
  
  console.log(` Analytics generated:`, result);
}

export async function startTaskWorker(): Promise<Worker> {
  if (taskWorker) {
    return taskWorker;
  }
  
  taskWorker = new Worker('taskQueue', processJob, {
    connection: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
    },
    concurrency: 5,
  });

  taskWorker.on('completed', (job) => {
    console.log(` Job ${job.id} completed successfully`);
  });

  taskWorker.on('failed', (job, err) => {
    console.error(` Job ${job?.id} failed:`, err.message);
  });

  taskWorker.on('error', (err) => {
    console.error(' Worker error:', err);
  });

  console.log(' Task worker started');
  
  return taskWorker;
}

export async function stopTaskWorker(): Promise<void> {
  if (taskWorker) {
    await taskWorker.close();
    taskWorker = null;
    console.log(' Task worker stopped');
  }
}