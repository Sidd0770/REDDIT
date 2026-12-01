import crypto from "crypto";
import User from "../Models/User.js";
import bcrypt from "bcryptjs";
import OTPVerification from '../Models/OTPVerification.js';
import sendEmail from '../utils/sendEmail.js';
import { issueSession, clearSession, ensureUserProfile } from '../utils/authSession.js';

// crypto.randomInt is cryptographically secure; Math.random() is predictable.
const generateOTP = () => crypto.randomInt(100000, 1000000).toString();

export const registerUser = async (req, res) => {
    try {
        const { username, email, password: plainPassword } = req.body;

        if (!username || !email || !plainPassword) {
            return res.status(400).json({ success: false, message: "Username, email and password are required." });
        }

        // 1. Check if user already exists
        let user = await User.findOne({ $or: [{ email }, { username }] });

        if (user && user.isVerified) {
            return res.status(409).json({
                success: false,
                message: "User with this email or username already exists and is verified."
            });
        }

        // Hash the password and clear stale OTPs in parallel
        const [password] = await Promise.all([
            bcrypt.hash(plainPassword, 10),
            user ? OTPVerification.deleteMany({ userId: user._id }) : null,
        ]);

        if (!user) {
            user = await User.create({ email, username, password, isVerified: false });
        } else {
            // Existing unverified user retrying registration with new details
            user.username = username;
            user.email = email;
            user.password = password;
            await user.save();
        }

        const otp = generateOTP();
        await OTPVerification.create({ userId: user._id, otp });

        const emailSent = await sendEmail(
            user.email,
            'Verify Your Account - OTP',
            `<p>Your One-Time Password (OTP) for account verification is: <strong>${otp}</strong></p><p>This OTP is valid for 10 minutes.</p>`
        );

        if (!emailSent) {
            return res.status(500).json({
                success: false,
                message: "Failed to send OTP email. Please try again.",
            });
        }

        // Do NOT create profile or generate token yet. That happens after OTP verification.
        res.status(202).json({
            success: true,
            message: "User registered. Please check your email for OTP to verify your account.",
            data: { userId: user._id, email: user.email, username: user.username }
        });

    } catch (err) {
        console.error(err);
        res.status(500).json({
            success: false,
            message: "User Registration Failed",
            error: err.message,
        });
    }
};

export const verifyOTP = async (req, res) => {
    try {
        const { userId, otp } = req.body;

        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found." });
        }
        if (user.isVerified) {
            return res.status(400).json({ success: false, message: "Account already verified." });
        }

        // Atomically consume the OTP (expired ones are already removed by the TTL index)
        const otpRecord = await OTPVerification.findOneAndDelete({ userId, otp: String(otp) });
        if (!otpRecord) {
            return res.status(400).json({ success: false, message: "Invalid or expired OTP." });
        }

        user.isVerified = true;
        const [, profile] = await Promise.all([user.save(), ensureUserProfile(user)]);

        const token = issueSession(res, user);

        res.status(200).json({
            success: true,
            data: {
                _id: user._id,
                username: user.username,
                email: user.email,
                isVerified: user.isVerified,
            },
            token,
            message: "User Verified and Registered Successfully",
            profileID: profile._id
        });

    } catch (err) {
        console.error(err);
        res.status(500).json({
            success: false,
            message: "OTP Verification Failed",
            error: err.message,
        });
    }
};

export const loginUser = async (req, res) => {
    try {
        const { username, password } = req.body;
        if (!username || !password) {
            return res.status(400).json({ success: false, message: "Username and password are required." });
        }

        // The login form says "Email or UserName", so accept either.
        const query = username.includes('@') ? { email: username } : { username };
        const user = await User.findOne(query);

        if (!user) {
            return res.status(404).json({ success: false, message: "User Not Found" });
        }
        if (!user.password) {
            return res.status(400).json({
                success: false,
                message: "This account uses Google sign-in. Please continue with Google."
            });
        }
        if (!user.isVerified) {
            return res.status(403).json({
                success: false,
                message: "Please verify your email before logging in."
            });
        }

        // bcrypt is intentionally slow (~100ms at cost 10) — compare exactly once.
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(401).json({ success: false, message: "Incorrect Password" });
        }

        const token = issueSession(res, user);
        res.status(200).json({
            success: true,
            token,
            user: { _id: user._id, username: user.username, email: user.email },
            message: "token Success"
        });

    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: "Login failed" });
    }
};

export const logoutUser = (req, res) => {
    clearSession(res);
    res.status(200).json({
        success: true,
        message: "Logged out successfully"
    });
};
