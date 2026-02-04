import { z } from "zod";

export const TaskSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1, "Title is required").max(100),
  description: z.string().max(500).optional(),
  completed: z.boolean().default(false),
  dueDate: z.string().datetime().optional(), 
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const CreateTaskSchema = TaskSchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const UpdateTaskBodySchema = TaskSchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).partial();

export const TaskIdParamSchema = z.object({
  id: z.string().uuid("Invalid task ID format"),
});

export type Task = z.infer<typeof TaskSchema>;
export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;
export type UpdateTaskInput = z.infer<typeof UpdateTaskBodySchema>;