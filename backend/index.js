// Load .env before any other module reads process.env (ES module imports are hoisted,
// so calling dotenv.config() later in this file is too late for imported modules).
import 'dotenv/config';
import express from 'express';
import compression from 'compression';
import cookiesParser from 'cookie-parser';
import cors from 'cors';
import cron from 'node-cron';
import connectDB from './config/database.js';
import userRouter from './Router/user.js';
import postsRouter from './Router/posts.js';
import commentsRouter from './Router/comments.js';
import ProfileRouter from './Router/Profile.js';
import SubredditRouter from './Router/subreddit.js';
import { rebuildProfiles } from './TimlyRun/ReRun.js';

const app = express();
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

// Behind Render's load balancer (and Vercel's rewrite proxy) the client IP / protocol come
// from X-Forwarded-* headers.
app.set('trust proxy', 1);

app.use(compression());
app.use(express.json());
app.use(cookiesParser());
app.use(cors({
    origin: CLIENT_URL,
    credentials: true,
}));

// Health check for Render (and for waking the free instance before a demo).
app.get('/api/v1/health', (req, res) => res.json({ ok: true }));

//mounting the router
app.use('/api/v1/auth', userRouter);
app.use('/api/v1', postsRouter);
app.use('/api/v1/comments', commentsRouter);
app.use('/api/v1/profile', ProfileRouter);
app.use('/api/v1/subreddit', SubredditRouter);

app.get('/', (req, res) => {
    res.send('HELLO BROTHER FROM EXPRESS');
});

// Last-resort error handler (e.g. multer "Only images are allowed" / file too large),
// so errors return JSON instead of Express's default HTML stack trace.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
    console.error(err);
    res.status(err.status || 400).json({ success: false, message: err.message || 'Request failed' });
});

const PORT = process.env.PORT || 5000;
const REBUILD_CRON = process.env.PROFILE_REBUILD_CRON || '*/5 * * * *';

// Guard so a slow rebuild can never overlap with the next scheduled run.
let rebuildRunning = false;
const runRebuild = async () => {
    if (rebuildRunning) {
        console.warn('Profile rebuild still running, skipping this tick.');
        return;
    }
    rebuildRunning = true;
    const started = Date.now();
    try {
        await rebuildProfiles();
        console.log(`Profile rebuild completed in ${Date.now() - started}ms`);
    } catch (error) {
        console.error('Error during profile rebuild:', error);
    } finally {
        rebuildRunning = false;
    }
};

connectDB()
    .then(() => {
        app.listen(PORT, () => {
            console.log(`Server is running on port ${PORT}`);
        });
        cron.schedule(REBUILD_CRON, runRebuild, { timezone: 'Asia/Kolkata' });
        console.log(`Profile rebuild scheduled with cron "${REBUILD_CRON}" (Asia/Kolkata).`);
    })
    .catch(error => {
        console.error('Application failed to start due to database connection error:', error);
    });
