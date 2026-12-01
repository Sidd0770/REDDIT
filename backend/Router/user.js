import express from 'express';
import { verifyToken } from '../middleware/auth.js';
import { registerUser, loginUser, verifyOTP, logoutUser } from '../Controller/Auth.js';
import { googleAuthStart, googleAuthCallback } from '../Controller/OAuth.js';

const router = express.Router();

router.post('/register', registerUser);
router.post('/login', loginUser);
router.post('/verifyOTP', verifyOTP);
router.post('/logout', logoutUser);

// OAuth (Google)
router.get('/google', googleAuthStart);
router.get('/google/callback', googleAuthCallback);

router.get('/protected', verifyToken, (req, res) => {
    res.status(200).json({
      success: true,
      message: 'You have access to this protected route!',
      // The decoded user information from the JWT
      user: req.user,
    });
});

//export router to use in index.js
export default router;
