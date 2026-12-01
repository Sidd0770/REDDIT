import jwt from 'jsonwebtoken';
import Profile from '../Models/Profile.js';
import Interest from '../Models/Interest.js';

// Single source of truth for session lifetime: the JWT and the cookie expire together.
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

const cookieOptions = () => ({
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'Lax',
    path: '/',
});

export const signToken = (user) =>
    jwt.sign(
        { id: user._id, username: user.username },
        process.env.JWT_SECRET,
        { expiresIn: SESSION_TTL_MS / 1000 }
    );

// Signs a JWT for the user, sets it as an httpOnly cookie and returns the token.
export const issueSession = (res, user) => {
    const token = signToken(user);
    res.cookie('token', token, { ...cookieOptions(), maxAge: SESSION_TTL_MS });
    return token;
};

export const clearSession = (res) => {
    res.clearCookie('token', cookieOptions());
};

// Every verified user needs a Profile and an Interest document. Idempotent: safe to call on
// every login. Interest is keyed by the user's _id (that is what the recommendation
// pipeline in TimlyRun/ReRun.js and Profile.UserFeed look up).
export const ensureUserProfile = async (user) => {
    const [profile] = await Promise.all([
        Profile.findOneAndUpdate(
            { userID: user._id },
            { $setOnInsert: { userID: user._id, username: user.username } },
            { upsert: true, new: true }
        ),
        Interest.updateOne(
            { _id: user._id },
            { $setOnInsert: { likes: {}, frequent: {} } },
            { upsert: true }
        ),
    ]);
    return profile;
};
