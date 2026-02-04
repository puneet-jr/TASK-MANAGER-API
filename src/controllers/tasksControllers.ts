import { Request, Response, NextFunction } from "express";
import { randomUUID } from "crypto";
import { getRedisClient } from "../utils/client";
import { getDatabasePool } from "../utils/database";
import type { Task, CreateTaskInput, UpdateTaskInput } from "../models/tasks";
import { RowDataPacket, ResultSetHeader } from "mysql2";

const CACHE_TTL = 3600; // 1 hour cache expiration
const TASKS_CACHE_KEY = "tasks:all";
const TASK_CACHE_PREFIX = "task:";


const toMySQLDateTime = (date: Date = new Date()): string => {
  return date.toISOString().slice(0, 19).replace('T', ' ');
};


export async function getTasks(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const redis = await getRedisClient();
    
    // 1. Try to get from cache first
    const cachedTasks = await redis.get(TASKS_CACHE_KEY);
    
    if (cachedTasks) {
      console.log('🎯 Cache HIT: Returning tasks from Redis');
      const tasks: Task[] = JSON.parse(cachedTasks);
      res.status(200).json({
        success: true,
        count: tasks.length,
        data: tasks,
        cached: true,
      });
      return;
    }

    console.log('❌ Cache MISS: Querying MySQL');
    
    // 2. Cache miss - query MySQL
    const db = getDatabasePool();
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT * FROM tasks ORDER BY createdAt DESC'
    );

    const tasks: Task[] = rows.map(row => ({
      id: row.id,
      title: row.title,
      description: row.description,
      completed: Boolean(row.completed),
      dueDate: row.dueDate,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));

    // 3. Store in cache with expiration
    await redis.setEx(
      TASKS_CACHE_KEY,
      CACHE_TTL,
      JSON.stringify(tasks)
    );

    res.status(200).json({
      success: true,
      count: tasks.length,
      data: tasks,
      cached: false,
    });
  } catch (error) {
    next(error);
  }
}

export async function getTaskById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = req.params;
    const redis = await getRedisClient();
    const cacheKey = `${TASK_CACHE_PREFIX}${id}`;

    // 1. Try cache
    const cachedTask = await redis.get(cacheKey);
    
    if (cachedTask) {
      console.log(`🎯 Cache HIT: Task ${id}`);
      res.status(200).json({
        success: true,
        data: JSON.parse(cachedTask),
        cached: true,
      });
      return;
    }

    console.log(`❌ Cache MISS: Querying MySQL for task ${id}`);

    // 2. Query MySQL
    const db = getDatabasePool();
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT * FROM tasks WHERE id = ?',
      [id]
    );

    if (rows.length === 0) {
      res.status(404).json({
        success: false,
        message: `Task with id '${id}' not found`,
      });
      return;
    }

    const task: Task = {
      id: rows[0].id,
      title: rows[0].title,
      description: rows[0].description,
      completed: Boolean(rows[0].completed),
      dueDate: rows[0].dueDate,
      createdAt: rows[0].createdAt,
      updatedAt: rows[0].updatedAt,
    };

    // 3. Cache it
    await redis.setEx(cacheKey, CACHE_TTL, JSON.stringify(task));

    res.status(200).json({
      success: true,
      data: task,
      cached: false,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * ✅ POST /tasks
 * Write-Through Pattern: Write to MySQL → Invalidate cache
 */
export async function createTask(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const input: CreateTaskInput = req.body;
    const now = toMySQLDateTime();
    const newTask: Task = {
      id: randomUUID(),
      ...input,
      completed: input.completed ?? false,
      createdAt: now,
      updatedAt: now,
    };

    // 1. Write to MySQL (source of truth)
    const db = getDatabasePool();
    await db.query<ResultSetHeader>(
      'INSERT INTO tasks (id, title, description, completed, dueDate, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        newTask.id,
        newTask.title,
        newTask.description || null,
        newTask.completed,
        newTask.dueDate ? toMySQLDateTime(new Date(newTask.dueDate)) : null,
        newTask.createdAt,
        newTask.updatedAt,
      ]
    );

    // 2. Invalidate cache (so next GET fetches fresh data)
    const redis = await getRedisClient();
    await redis.del(TASKS_CACHE_KEY);
    
    console.log('✅ Task created in MySQL, cache invalidated');

    res.status(201).json({
      success: true,
      message: "Task created successfully",
      data: newTask,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * ✅ PUT /tasks/:id
 * Write-Through: Update MySQL → Invalidate cache
 */
export async function updateTask(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = req.params;
    const updates: UpdateTaskInput = req.body;
    const db = getDatabasePool();

    // 1. Check if task exists in MySQL
    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT * FROM tasks WHERE id = ?',
      [id]
    );

    if (rows.length === 0) {
      res.status(404).json({
        success: false,
        message: `Task with id '${id}' not found`,
      });
      return;
    }

    const existingTask = rows[0];

    // 2. Update MySQL
    const updatedTask: Task = {
      id: existingTask.id,
      title: updates.title ?? existingTask.title,
      description: updates.description ?? existingTask.description,
      completed: updates.completed ?? existingTask.completed,
      dueDate: updates.dueDate ?? existingTask.dueDate,
      createdAt: existingTask.createdAt,
      updatedAt: toMySQLDateTime(),
    };

    await db.query<ResultSetHeader>(
      'UPDATE tasks SET title = ?, description = ?, completed = ?, dueDate = ?, updatedAt = ? WHERE id = ?',
      [
        updatedTask.title,
        updatedTask.description,
        updatedTask.completed,
        updatedTask.dueDate ? toMySQLDateTime(new Date(updatedTask.dueDate)) : null,
        updatedTask.updatedAt,
        id,
      ]
    );

    // 3. Invalidate both caches
    const redis = await getRedisClient();
    await redis.del(TASKS_CACHE_KEY);
    await redis.del(`${TASK_CACHE_PREFIX}${id}`);

    console.log(`✅ Task ${id} updated in MySQL, cache invalidated`);

    res.status(200).json({
      success: true,
      message: "Task updated successfully",
      data: updatedTask,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * ✅ DELETE /tasks/:id
 * Write-Through: Delete from MySQL → Invalidate cache
 */
export async function deleteTask(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = req.params;
    const db = getDatabasePool();

    // 1. Delete from MySQL
    const [result] = await db.query<ResultSetHeader>(
      'DELETE FROM tasks WHERE id = ?',
      [id]
    );

    if (result.affectedRows === 0) {
      res.status(404).json({
        success: false,
        message: `Task with id '${id}' not found`,
      });
      return;
    }

    // 2. Invalidate cache
    const redis = await getRedisClient();
    await redis.del(TASKS_CACHE_KEY);
    await redis.del(`${TASK_CACHE_PREFIX}${id}`);

    console.log(`✅ Task ${id} deleted from MySQL, cache invalidated`);

    res.status(204).send();
  } catch (error) {
    next(error);
  }
}