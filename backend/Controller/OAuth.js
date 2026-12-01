// Google OAuth 2.0 / OpenID Connect — server-side Authorization Code flow.
//
//   browser ──GET /api/v1/auth/google──▶ backend ──302──▶ accounts.google.com (consent)
//   accounts.google.com ──302──▶ GET /api/v1/auth/google/callback?code&state ──▶ backend
//   backend: verify state ▸ exchange code for tokens ▸ validate id_token claims
//            ▸ find / link / create user ▸ set the same httpOnly JWT cookie as password login
//            ▸ 302 back to the React app
//
// The frontend never sees Google tokens; it just picks up the session cookie via
// GET /api/v1/auth/protected exactly like after a normal login.

import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import User from '../Models/User.js';
import OTPVerification from '../Models/OTPVerification.js';
import { issueSession, ensureUserProfile } from '../utils/authSession.js';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const STATE_COOKIE = 'oauth_state';
const STATE_TTL_MS = 10 * 60 * 1000;

const config = () => {
    const port = process.env.PORT || 5000;
    return {
        clientId: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        redirectUri: process.env.GOOGLE_REDIRECT_URI || `http://localhost:${port}/api/v1/auth/google/callback`,
        clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
    };
};

const stateCookieOptions = () => ({
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'Lax', // must be Lax (not Strict) so it is sent on the top-level redirect back from Google
    path: '/api/v1/auth/google',
});

const redirectToClient = (res, params) => {
    const { clientUrl } = config();
    res.redirect(`${clientUrl}/?${new URLSearchParams(params)}`);
};

const safeEqual = (a, b) => {
    const bufA = Buffer.from(String(a));
    const bufB = Buffer.from(String(b));
    return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
};

// Turns "John Doe" / "john.doe@gmail.com" into a free username like "johndoe" or "johndoe4821".
const generateUniqueUsername = async (seed) => {
    const base = (seed || 'user').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20) || 'user';
    if (!(await User.exists({ username: base }))) return base;
    for (let i = 0; i < 5; i++) {
        const candidate = `${base}${crypto.randomInt(1000, 10000)}`;
        if (!(await User.exists({ username: candidate }))) return candidate;
    }
    return `${base}_${crypto.randomBytes(4).toString('hex')}`;
};

// Step 1: send the browser to Google's consent screen.
export const googleAuthStart = (req, res) => {
    const { clientId, redirectUri } = config();
    if (!clientId || !process.env.GOOGLE_CLIENT_SECRET) {
        return redirectToClient(res, { oauth_error: 'not_configured' });
    }

    // CSRF protection: random state stored in an httpOnly cookie and echoed back by Google.
    const state = crypto.randomBytes(32).toString('hex');
    res.cookie(STATE_COOKIE, state, { ...stateCookieOptions(), maxAge: STATE_TTL_MS });

    const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        state,
        prompt: 'select_account',
    });
    res.redirect(`${GOOGLE_AUTH_URL}?${params}`);
};

// Step 2: Google redirects back here with ?code=...&state=...
export const googleAuthCallback = async (req, res) => {
    const { code, state, error } = req.query;
    const expectedState = req.cookies?.[STATE_COOKIE];
    res.clearCookie(STATE_COOKIE, stateCookieOptions());

    if (error) {
        // e.g. the user clicked "Cancel" on Google's consent screen
        return redirectToClient(res, { oauth_error: String(error) });
    }
    if (!code || !state || !expectedState || !safeEqual(state, expectedState)) {
        return redirectToClient(res, { oauth_error: 'invalid_state' });
    }

    try {
        const { clientId, clientSecret, redirectUri } = config();

        // Exchange the one-time authorization code for tokens (server-to-server).
        const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                code: String(code),
                client_id: clientId,
                client_secret: clientSecret,
                redirect_uri: redirectUri,
                grant_type: 'authorization_code',
            }),
            signal: AbortSignal.timeout(10000),
        });
        const tokens = await tokenRes.json();
        if (!tokenRes.ok || !tokens.id_token) {
            console.error('Google token exchange failed:', tokens.error, tokens.error_description);
            return redirectToClient(res, { oauth_error: 'token_exchange_failed' });
        }

        // The id_token came straight from Google's token endpoint over TLS, so per
        // OpenID Connect Core §3.1.3.7 the TLS server validation stands in for a signature
        // check. We still validate the claims that matter.
        const claims = jwt.decode(tokens.id_token);
        const now = Math.floor(Date.now() / 1000);
        if (
            !claims ||
            !GOOGLE_ISSUERS.includes(claims.iss) ||
            claims.aud !== clientId ||
            !claims.exp || claims.exp < now
        ) {
            return redirectToClient(res, { oauth_error: 'invalid_token' });
        }
        if (!claims.email || claims.email_verified !== true) {
            return redirectToClient(res, { oauth_error: 'email_not_verified' });
        }

        const user = await findOrCreateGoogleUser(claims);
        await ensureUserProfile(user);
        issueSession(res, user);

        redirectToClient(res, { oauth: 'success' });
    } catch (err) {
        console.error('Google OAuth callback error:', err);
        redirectToClient(res, { oauth_error: 'server_error' });
    }
};

const findOrCreateGoogleUser = async ({ sub: googleId, email, name }) => {
    email = email.toLowerCase();

    // 1. Returning Google user
    let user = await User.findOne({ googleId });
    if (user) return user;

    // 2. Existing email/password account with the same (Google-verified) email → link it
    user = await User.findOne({ email });
    if (user) {
        user.googleId = googleId;
        if (!user.isVerified) {
            // An unverified local account could have been registered by someone who does not
            // own this inbox (pre-account-takeover). Google just proved ownership, so drop the
            // unverified password and pending OTPs instead of trusting them.
            user.password = undefined;
            user.isVerified = true;
            await OTPVerification.deleteMany({ userId: user._id });
        }
        await user.save();
        return user;
    }

    // 3. Brand-new user
    const username = await generateUniqueUsername(name || email.split('@')[0]);
    return User.create({ email, username, googleId, isVerified: true });
};
