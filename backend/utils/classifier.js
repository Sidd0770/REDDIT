import axios from 'axios';
import Post from '../Models/Post.js';

// Optional: when CLS_SVC_URL is not set (e.g. the free deployment) tagging is skipped and
// posts are saved without topics. Locally: CLS_SVC_URL=http://127.0.0.1:8000
const CLS_URL = process.env.CLS_SVC_URL;
// bart-large-mnli zero-shot on CPU can take several seconds; this runs in the background
// now, so a generous timeout no longer delays the user.
const TIMEOUT_MS = Number(process.env.CLS_TIMEOUT_MS) || 30000;

// Returns [category, ...keywordTopics]. Uses the single /analyze endpoint (one HTTP
// round trip); falls back to the two legacy endpoints in parallel for older services.
export const getCategory = async (title = '', desc = '') => {
    const payload = { title, desc };
    try {
        const { data } = await axios.post(`${CLS_URL}/analyze`, payload, { timeout: TIMEOUT_MS });
        return [data.category, ...data.topics];
    } catch (err) {
        if (err.response?.status !== 404) throw err;
        const [cls, topics] = await Promise.all([
            axios.post(`${CLS_URL}/classify`, payload, { timeout: TIMEOUT_MS }),
            axios.post(`${CLS_URL}/topics`, payload, { timeout: TIMEOUT_MS }),
        ]);
        return [cls.data.category, ...topics.data.topics];
    }
};

// Fire-and-forget: classify a freshly created post and store its topics.
// Never throws — if the ML service is down, the post simply has no topics yet.
export const tagPostInBackground = (postId, title, desc) => {
    if (!CLS_URL) return;
    getCategory(title, desc)
        .then(topics => Post.updateOne({ _id: postId }, { $set: { topics } }))
        .catch(err => console.error(`Topic classification failed for post ${postId}:`, err.message));
};
