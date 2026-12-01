import { ENDPOINTS } from '../api.js';
import axios from "axios";

const {
    REGISTER_API,
    LOGIN_API,
    INIT_LOGIN_API,
    VERIFY_OTP_API,
    LOGOUT_API,
    GOOGLE_AUTH_URL,
} = ENDPOINTS;

const messageOf = (error, fallback) => error?.response?.data?.message || fallback;

export const register = async (email, username, password) => {
    try {
        const response = await axios.post(REGISTER_API, { email, username, password }, {
            withCredentials: true,
        });
        return response.data;
    } catch (error) {
        // Return the server's {success:false, message} so the form can show it
        // (previously this returned undefined and the caller crashed on `response.success`).
        return error.response?.data || { success: false, message: 'Registration failed. Please try again.' };
    }
};

export const verifyOTP = async (userId, otp) => {
    try {
        const response = await axios.post(VERIFY_OTP_API, { userId, otp }, {
            withCredentials: true,
        });
        return response.data;
    } catch (error) {
        throw new Error(messageOf(error, "OTP verification failed"));
    }
};

// Resolves with the user on success; throws an Error with the server's message otherwise.
export const Login = async (username, password) => {
    try {
        const response = await axios.post(LOGIN_API, { username, password }, {
            withCredentials: true,
        });
        return response.data.user;
    } catch (error) {
        throw new Error(messageOf(error, "Login failed"));
    }
};

// Returns the decoded JWT ({id, username}) or null when not logged in.
// A 401 here is the normal "not logged in" case, so it isn't logged as an error.
export const GetDataFromCookie = async () => {
    try {
        const response = await axios.get(INIT_LOGIN_API, {
            withCredentials: true,
        });
        return response.data.user;
    } catch {
        return null;
    }
};

export const LogoutBackend = async () => {
    try {
        const response = await axios.post(LOGOUT_API, {}, {
            withCredentials: true,
        });
        return response.data;
    } catch (error) {
        console.error("error in logout api", error);
    }
};

// OAuth is a full-page redirect: backend → Google → backend callback → back to this app
// with the session cookie set. App.jsx then picks the user up via GetDataFromCookie().
export const loginWithGoogle = () => {
    window.location.assign(GOOGLE_AUTH_URL);
};
