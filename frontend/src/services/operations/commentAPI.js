import axios from "axios";
import { commentEndPoints } from "../api.js";

const {
    GET_COMMENTS,
    CREATE_COMMENT,
    SEARCH_COMMENTS,
} = commentEndPoints;

// Without parentID the backend returns every comment in the thread (one request);
// with parentID it returns only the direct replies to that comment.
export const getComments = async (rootID, parentID) => {
    try {
        const response = await axios.get(GET_COMMENTS + rootID, {
            params: parentID ? { parentID } : undefined,
            withCredentials: true,
        });
        return response.data.data;
    } catch (error) {
        console.log("Comment fetching failed", error);
        return [];
    }
};

export const createComment = async (data) => {
    try {
        const response = await axios.post(CREATE_COMMENT, data, { withCredentials: true });
        return response.data;
    } catch (error) {
        console.log("Post Creation Failed ", error);
        throw error;
    }
};

export const searchComments = async (text) => {
    try {
        const response = await axios.get(SEARCH_COMMENTS, {
            params: { search: text },
            withCredentials: true,
        });
        return response.data.data;
    } catch (error) {
        console.log("Comment searching failed", error);
        return [];
    }
};
