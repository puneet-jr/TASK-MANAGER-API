import express from "express";
import {register,login,logout,refresh} from "../controllers/authControllers"; 

import { validateRequest } from "../middleware/validateRequest";
import { RegisterSchema, LoginSchema, RefreshTokenSchema } from "../models/users";
import { authenticate } from "../middleware/authMiddleware"; 

export const authRouter = express.Router();

// Public route - User Registration

authRouter.post("/register", validateRequest(RegisterSchema, "body"), register);
authRouter.post("/login", validateRequest(LoginSchema, "body"), login);
authRouter.post("/refresh", validateRequest(RefreshTokenSchema, "body"), refresh);


//protected route-valid token required
authRouter.post("/logout", authenticate, logout);