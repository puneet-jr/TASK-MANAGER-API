import {Queue} from 'bullmq';

import {getRedisClient} from '../utils/client';

export interface SendTaskReminderJob{

    taskId:string;
    userId:string;
    taskTitle:string;
    dueDate:string;

}

export interface WelcomeEmailJob{
    userId:string;
    email:string;
}

export interface TaskAnalyticsJob{
    userId: string;
    period: 'daily' | 'weekly';
}

let taskQueue: Queue | null =null;

export async function getTaskQueue(): Promise<Queue> {

    if(!taskQueue){
        taskQueue=new Queue('taskQueue',{
            connection:{
                host: process.env.REDIS_HOST || 'localhost',
                port: parseInt(process.env.REDIS_PORT || '6379'),
            }
        });
        console.log("Task Queue initialized");
    }
    return taskQueue;
}

export async function closeTaskQueue(): Promise<void> {
    if(taskQueue){  
        await taskQueue.close();
        taskQueue=null;
        console.log("Task Queue closed");
    }
}