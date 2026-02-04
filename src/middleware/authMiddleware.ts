import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

const ACCESS_TOKEN_SECRET = process.env.JWT_ACCESS_SECRET;
if (!ACCESS_TOKEN_SECRET) {
  throw new Error("JWT_ACCESS_SECRET is not defined");
}

// Extend Express Request to include user property
declare global {
  namespace Express {
    interface Request {
      user?: {
        userId: string;
      };
    }
  }
}

/**
 * Authentication Middleware
 * WHY: Protects routes by verifying the JWT in the Authorization header
 * 
 * Level 2: Differentiates between expired and invalid tokens
 */
export const authenticate = (req: Request, res: Response, next: NextFunction) => {
  // Extract token from "Bearer <token>" format
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return res.status(401).json({ 
      success: false,
      message: "Access token is missing",
      code: "TOKEN_MISSING"
    });
  }

  try {
    // Verify token signature and expiration
    const decoded = jwt.verify(token, ACCESS_TOKEN_SECRET) as { userId: string };
    req.user = decoded;
    next();
  } catch (error) {
    // Level 2: Differentiate error types
    if (error instanceof jwt.TokenExpiredError) {
      return res.status(401).json({ 
        success: false,
        message: "Access token has expired",
        code: "TOKEN_EXPIRED"
      });
    }
    
    if (error instanceof jwt.JsonWebTokenError) {
      return res.status(403).json({ 
        success: false,
        message: "Invalid access token",
        code: "TOKEN_INVALID"
      });
    }

    return res.status(500).json({ 
      success: false,
      message: "Token verification failed" 
    });
  }
};