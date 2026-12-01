import mongoose from "mongoose";
import Post from "../Models/Post.js";
import Profile from "../Models/Profile.js";
import Subreddit from "../Models/Subreddit.js";
import Interactions from "../Models/Interactions.js";
import { tagPostInBackground } from "../utils/classifier.js";

// viewedBy grows with every unique viewer and the client never uses it — keep it off the wire.
const PUBLIC_FIELDS = '-viewedBy';

const toNullableId = (value) => (value === 'null' || !value ? null : value);

// Records an interaction without blocking the HTTP response. Analytics must never
// slow down or fail a user-facing request.
const logInteraction = (doc) => {
    Interactions.create(doc).catch(err => console.error('Failed to log interaction:', err.message));
};

export const getPosts = async (req, res) => {
    try {
        // Was `rooID:null` (typo) which matched every document.
        const filter = { rootID: null, parentID: null };
        // Filter server-side instead of shipping every post to the browser to filter there.
        if (req.query.subreddit) filter.subreddit = req.query.subreddit;

        const data = await Post.find(filter).select(PUBLIC_FIELDS).lean();
        res.status(200).json({
            success: true,
            data: data
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Error while fetching posts"
        });
    }
};

export const getpostID = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.isValidObjectId(id)) {
            return res.status(404).json({ success: false, message: "Post not found" });
        }
        const data = await Post.findById(id).select(PUBLIC_FIELDS).lean();
        if (!data) {
            return res.status(404).json({ success: false, message: "Post not found" });
        }
        if (req.user) {
            logInteraction({ userId: req.user.id, postId: id, type: "view", topics: data.topics });
        }

        res.status(200).json({
            success: true,
            data: data
        });
    } catch (error) {
        console.error("Error in getpostID:", error);
        res.status(500).json({
            success: false,
            message: "Error while fetching posts"
        });
    }
};

export const createPost = async (req, res) => {
    try {
        const author = req.user.username;
        const { title, desc, votes, subreddit } = req.body;
        const rootID = toNullableId(req.body.rootID);
        const parentID = toNullableId(req.body.parentID);

        // Validate first — previously the (slow) ML classification ran before this check.
        if (!(await Subreddit.exists({ name: subreddit }))) {
            return res.status(404).json({
                success: false,
                message: `Subreddit '${subreddit}' does not exist. Please create it first.`
            });
        }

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
            topics: [],
        });

        // Topic classification takes seconds on CPU. Respond now; topics are filled in
        // asynchronously so the user isn't kept waiting (and the post isn't lost if the
        // ML service is down).
        tagPostInBackground(newPost._id, title, desc);

        const isTopLevel = rootID === null && parentID === null;
        const profileField = isTopLevel ? 'postsCreated' : 'commentsCreated';

        const updates = [
            Profile.updateOne(
                { username: author },
                {
                    $push: {
                        [profileField]: newPost._id,
                        recentPosts: { $each: [newPost._id], $slice: -10 }
                    },
                    $inc: { PostKarma: 1 }
                },
                { upsert: true }
            ),
            Subreddit.updateOne({ name: subreddit }, { $push: { Posts: newPost._id } }),
        ];
        if (rootID !== null) {
            updates.push(
                Post.findById(rootID, { topics: 1 }).lean().then(rootPost => rootPost &&
                    Interactions.create({ userId: req.user.id, postId: rootID, type: "comment", topics: rootPost.topics }))
            );
        }
        // Independent writes — run them concurrently instead of one after another.
        await Promise.all(updates);

        res.status(200).json({
            success: true,
            data: newPost,
            message: "Post created successfully"
        });
    } catch (error) {
        console.error("Error in createPost:", error);
        res.status(500).json({
            success: false,
            error: error.message,
            message: "Error while creating post: " + error.message
        });
    }
};

const vote = (delta, type) => async (req, res) => {
    try {
        const postId = req.params.id;
        const post = await Post.findByIdAndUpdate(postId, { $inc: { votes: delta } }, { projection: { topics: 1 } }).lean();
        if (!post) {
            return res.status(404).json({ success: false, message: "Post not found" });
        }
        logInteraction({ userId: req.user.id, postId, type, topics: post.topics });
        res.status(200).json({ success: true, message: `${type === 'upvote' ? 'Upvoted' : 'Downvoted'} successfully` });
    } catch (error) {
        console.log(`Error in ${type} post`, error);
        res.status(500).json({
            success: false,
            error: error.message,
            message: `Error while ${type === 'upvote' ? 'upvoting' : 'downvoting'} post`
        });
    }
};

export const upvotePost = vote(1, 'upvote');
export const downvotePost = vote(-1, 'downvote');

export const IncreasePostViewCount = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user ? req.user.id : null;

        // One atomic, race-free update instead of read-then-write. For logged-in users the
        // filter only matches if they haven't viewed the post yet.
        // (Previously `response` was block-scoped inside an `if`, so every successful
        // request threw a ReferenceError and returned 500; it also used upsert:true,
        // which could create empty posts for unknown ids.)
        const filter = userId ? { _id: id, viewedBy: { $ne: userId } } : { _id: id };
        const update = userId
            ? { $inc: { view_count: 1 }, $addToSet: { viewedBy: userId }, $set: { lastViewedAt: new Date() } }
            : { $inc: { view_count: 1 }, $set: { lastViewedAt: new Date() } };

        const result = await Post.updateOne(filter, update);

        res.status(200).json({
            success: true,
            counted: result.modifiedCount === 1,
            message: result.modifiedCount === 1 ? "Post view count increased successfully" : "Post already viewed by the user"
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message,
            message: "Error while increasing post view count"
        });
    }
};

export const getTrendingPosts = async (req, res) => {
    try {
        const posts = await Post.aggregate([
            // Only top-level posts can trend (comments were being scored too).
            { $match: { parentID: null } },
            // Stage 1: when was the post last active?
            // (These used to be two `$addFields` keys in one object literal — the second
            // silently overwrote the first, so the time-decay term never existed.)
            {
                $addFields: {
                    effectiveActivityTime: { $ifNull: ["$lastViewedAt", "$createdAt"] }
                }
            },
            // Stage 2: hours since that activity (needs the field from stage 1)
            {
                $addFields: {
                    normalizeHours: {
                        $max: [1, { $divide: [{ $subtract: ["$$NOW", "$effectiveActivityTime"] }, 3600000] }]
                    }
                }
            },
            // Stage 3: score = log10(1 + views) − hours/24
            {
                $addFields: {
                    trendingScore: {
                        $subtract: [
                            { $log10: { $add: [1, { $ifNull: ["$view_count", 0] }] } },
                            { $divide: ["$normalizeHours", 24] }
                        ]
                    }
                }
            },
            { $sort: { trendingScore: -1 } },
            { $limit: 10 },
            {
                // Include the fields <Post/> actually renders (desc, image, votes) —
                // previously it projected a non-existent "content" field.
                $project: {
                    _id: 1,
                    title: 1,
                    desc: 1,
                    image: 1,
                    votes: 1,
                    author: 1,
                    view_count: 1,
                    createdAt: 1,
                    lastViewedAt: 1,
                    subreddit: 1,
                    trendingScore: 1,
                }
            }
        ]);

        res.status(200).json({
            success: true,
            data: posts
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: 'Server error.',
            details: error.message
        });
    }
};

export const deletePost = async (req, res) => {
    try {
        const { id } = req.params;
        const post = await Post.findById(id, { author: 1, subreddit: 1 }).lean();
        if (!post) {
            return res.status(404).json({ success: false, message: "Post not found" });
        }

        // Only the author or a moderator of the subreddit may delete.
        // (This route previously had no authentication at all.)
        const isAuthor = post.author === req.user.username;
        const isModerator = !isAuthor && await Subreddit.exists({ name: post.subreddit, Moderators: req.user.id });
        if (!isAuthor && !isModerator) {
            return res.status(403).json({ success: false, message: "Not allowed to delete this post" });
        }

        // new:true so the client receives "[DELETED]" (it used to get the old text back,
        // so the UI never updated).
        const updated = await Post.findByIdAndUpdate(id, { desc: "[DELETED]" }, { new: true })
            .select(PUBLIC_FIELDS).lean();
        res.status(200).json({
            success: true,
            data: updated,
            message: "Post deleted successfully"
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message,
            message: "Error while deleting post"
        });
    }
};
