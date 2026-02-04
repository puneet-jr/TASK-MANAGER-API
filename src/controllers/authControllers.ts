import { Request, Response, NextFunction } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { randomUUID } from "crypto";
import { getDatabasePool } from "../utils/database";
import { RowDataPacket, ResultSetHeader } from "mysql2";
import { getTaskQueue } from '../queues/taskQueue';
import type { WelcomeEmailJob } from '../queues/taskQueue';


const ACCESS_TOKEN_SECRET = process.env.JWT_ACCESS_SECRET;
if (!ACCESS_TOKEN_SECRET) {
  throw new Error("JWT_ACCESS_SECRET is not defined");
}
const REFRESH_TOKEN_SECRET = process.env.JWT_REFRESH_SECRET;

if(!REFRESH_TOKEN_SECRET){
    throw new Error("REFRESH_TOKEN SECRET is not defined");
}

// Token expiration times
const ACCESS_TOKEN_EXPIRY = "15m";  
const REFRESH_TOKEN_EXPIRY = "7d";

const generateTokens=(userId:string)=>{
    const accessToken=jwt.sign({userId},ACCESS_TOKEN_SECRET,{expiresIn:ACCESS_TOKEN_EXPIRY});

    const refreshToken=jwt.sign({userId},REFRESH_TOKEN_SECRET,{expiresIn:REFRESH_TOKEN_EXPIRY});

    return  {accessToken,refreshToken};
}


export const register = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { email, password } = req.body;

        const db = getDatabasePool();

        const redis =await getRedisClient();

        const [userExists] = await db.query<RowDataPacket[]>(
            "SELECT id FROM users WHERE email=?", [email]
        );

        if (userExists.length > 0) {
            return res.status(409).json({
                success: false,
                message: "Email already in use"
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const userId = randomUUID();

        await db.query<ResultSetHeader>(
            "INSERT INTO users (id, email, password, createdAt, updatedAt) VALUES (?, ?, ?, NOW(), NOW())",
            [userId, email, hashedPassword]
        );

        const queue = await getTaskQueue();
        await queue.add('welcome-email',{
            userId,
            email
        } as WelcomeEmailJob);
        res.status(201).json({ 
            success: true, 
            message: "User registered successfully" 
        });
    } catch (error) {
        next(error);
    }
}


export const login=async(req:Request,res:Response,next:NextFunction)=>{

    try{
        const {email,password}=req.body;

        const db = getDatabasePool();
    const [users] = await db.query<RowDataPacket[]>(
      "SELECT * FROM users WHERE email = ?", 
      [email]
    );
    const user = users[0];

    if (!user) {
      return res.status(401).json({ 
        success: false, 
        message: "Invalid credentials" 
      });
    }

    const isPasswordValid=await bcrypt.compare(password,user.password);

    if(!isPasswordValid){

        return res.status(401).json({
            success: false,
            message:"invalid credentials"
        });
    }

    const {accessToken,refreshToken}=generateTokens(user.id);

    const hashedRefreshToken = await bcrypt.hash(refreshToken,10);


    await db.query(
      "UPDATE users SET refresh_token = ? WHERE id = ?", 
      [hashedRefreshToken, user.id]
    );

    res.json({
        success:true,
        accessToken,
        refreshToken,
        expiresIn: ACCESS_TOKEN_EXPIRY
    });

    }catch(error){
        next(error);
    }
};

export async function logout(req: Request, res: Response, next: NextFunction) {
  try {
    const { userId } = (req as any).user; // Populated by authMiddleware
    const db = getDatabasePool();

    // Set refresh_token to NULL (Level 3: Token Revocation)
    await db.query(
      "UPDATE users SET refresh_token = NULL WHERE id = ?", 
      [userId]
    );

    res.json({ 
      success: true, 
      message: "Logged out successfully" 
    });
  } catch (error) {
    next(error);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction) {

    try{

        const {refreshToken}=req.body;

        if(!refreshToken){
            return res.status(401).json({
                success:false,
                message:"refresh token is required"
            });
        }

        let payload:{userId:string};

        try{
            payload=jwt.verify(refreshToken,REFRESH_TOKEN_SECRET!) as {userId:string};
        }catch(error){
            return res.status(403).json({
                success:false,
                message:"invalid or expired refresh token"
            });
        }

        const db= getDatabasePool();

        // Query by user ID only, then verify the hashed token
        const [users]=await db.query<RowDataPacket[]>(
            "SELECT * FROM users WHERE id = ?",
            [payload.userId] 
        );
        
        // Check if user exists and has a refresh token stored
        if(!users[0] || !users[0].refresh_token){
            return res.status(403).json({
                success:false,
                message:"refresh token has been revoked"
            });
        }

        // Compare plain token with the hashed token in database
        const isTokenValid = await bcrypt.compare(refreshToken, users[0].refresh_token);

        if(!isTokenValid){
            return res.status(403).json({
                success:false,
                message:"Invalid refresh token"
            });
        }

        const tokens=generateTokens(payload.userId);

        const hashedRefreshToken = await bcrypt.hash(tokens.refreshToken,10);

        await db.query(
            "UPDATE users SET refresh_token = ? WHERE id = ?",
            [hashedRefreshToken,payload.userId]
        );

        res.json({
            success:true,
            ...tokens,
            expiresIn: ACCESS_TOKEN_EXPIRY
        });

    }catch(error){
        next(error);
    }

}