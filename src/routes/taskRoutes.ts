import express from 'express';
import { getTasks, getTaskById, createTask, deleteTask, updateTask } from '../controllers/tasksControllers';

import { validateRequest } from '../middleware/validateRequest';
import { 
  CreateTaskSchema, 
  TaskIdParamSchema, 
  UpdateTaskBodySchema 
} from '../models/tasks';

export const taskRouter=express.Router();

taskRouter.get("/",getTasks);
// Get single task by ID

taskRouter.get("/:id", validateRequest(TaskIdParamSchema,'params'), getTaskById);

taskRouter.post("/",validateRequest(CreateTaskSchema,'body'),createTask);

taskRouter.put("/:id",validateRequest(TaskIdParamSchema,'params'),validateRequest(UpdateTaskBodySchema,'body'),updateTask);

taskRouter.delete("/:id",validateRequest(TaskIdParamSchema,'params'),deleteTask);


