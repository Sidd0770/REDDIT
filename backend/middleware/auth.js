import jwt from 'jsonwebtoken';

// Accepts the token from the httpOnly cookie (normal browser flow), the body, or an
// Authorization header (with or without the "Bearer " prefix).
const extractToken = (req) => {
    const header = req.headers['authorization'];
    const fromHeader = header && header.startsWith('Bearer ') ? header.slice(7) : header;
    return req.cookies?.token || req.body?.token || fromHeader || null;
};

export const verifyToken = (req, res, next) => {
    const token = extractToken(req);
    if (!token) {
        return res.status(401).json({
            success: false,
            message: "Login First"
        });
    }
    try {
        // jwt.verify is synchronous when no callback is given
        req.user = jwt.verify(token, process.env.JWT_SECRET);
        next();
    } catch (error) {
        res.status(401).json({
            success: false,
            message: "Something went wrong while validating the token"
        });
    }
};

export const verifyTokenOptional = (req, res, next) => {
    const token = extractToken(req);
    if (token) {
        try {
            req.user = jwt.verify(token, process.env.JWT_SECRET);
        } catch {
            // Invalid/expired token: proceed as unauthenticated
        }
    }
    next();
};
