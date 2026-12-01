import Post from "../Models/Post.js";
import Interactions from "../Models/Interactions.js";
import Profile from "../Models/Profile.js";

const toNullableId = (value) => (value === 'null' || !value ? null : value);
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// GET /comments/getComments/:postId[?parentID=...]
// Without parentID it returns the WHOLE thread for the post in one query, so the client can
// build the tree locally instead of firing one request per comment (N+1).
export const getComments = async (req, res) => {
    try {
        const filter = { rootID: req.params.postId };
        if (req.query.parentID) filter.parentID = req.query.parentID;

        const comments = await Post.find(filter)
            .select('-viewedBy')
            .sort({ createdAt: 1 })
            .lean();

        res.status(200).json({
            success: true,
            data: comments,
            message: "comments fetched succesfully"
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message,
        });
    }
};

export const createPost = async (req, res) => {
    try {
        const author = req.user.username;
        const { title, desc, votes, subreddit } = req.body;
        const rootID = toNullableId(req.body.rootID);
        const parentID = toNullableId(req.body.parentID);

        const newPost = await Post.create({
            author,
            title,
            subreddit,
            image: req.cloudinaryUrl || null,
            imagePublicid: req.cloudinaryPublicId || null,
            desc,
            votes,
            rootID,
            parentID,
        });

        const updates = [
            // A comment goes into commentsCreated only. (Previously top-level items were
            // pushed into both lists and karma was incremented twice.)
            Profile.updateOne(
                { username: author },
                {
                    $push: {
                        commentsCreated: newPost._id,
                        recentPosts: { $each: [newPost._id], $slice: -10 }
                    },
                    $inc: { PostKarma: 1 }
                },
                { upsert: true }
            ),
            // NOTE: no longer upserts the Subreddit — that created half-empty subreddit
            // documents (no description/creator) whenever a comment named an unknown one,
            // and comments were being appended to Subreddit.Posts.
        ];
        if (rootID !== null) {
            updates.push(
                Post.findById(rootID, { topics: 1 }).lean().then(rootPost => rootPost &&
                    Interactions.create({ userId: req.user.id, postId: rootID, type: "comment", topics: rootPost.topics }))
            );
        }
        await Promise.all(updates);

        res.status(200).json({
            success: true,
            data: newPost,
            message: "Post created successfully"
        });
    } catch (error) {
        console.error("Error in createComment:", error);
        res.status(500).json({
            success: false,
            error: error.message,
            message: "Error while creating post"
        });
    }
};

export const searchComments = async (req, res) => {
    try {
        const text = String(req.query.search || '').trim();
        if (!text) {
            return res.status(200).json({ success: true, data: [], message: "comments fetched succesfully" });
        }
        // Escape user input: raw input in $regex allowed regex injection / catastrophic
        // backtracking (ReDoS). Also the '.*' wrappers were redundant for an unanchored regex.
        const pattern = { $regex: escapeRegex(text), $options: 'i' };
        const comments = await Post.find({ $or: [{ title: pattern }, { desc: pattern }] })
            .select('-viewedBy')
            .limit(50)
            .lean();
        res.status(200).json({
            success: true,
            data: comments,
            message: "comments fetched succesfully"
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message,
        });
    }
};
