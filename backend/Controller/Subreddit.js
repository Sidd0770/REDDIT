import Subreddit from '../Models/Subreddit.js';
import Profile from '../Models/Profile.js';

export const createSubreddit = async (req, res) => {
    try {
        // Route is now behind verifyToken — before, req.user was always undefined here, so
        // createdBy was null and the required-field validation rejected every request.
        const createdBy = req.user.username;
        const { name, description, icon } = req.body;
        const newSubreddit = await Subreddit.create({
            name,
            description,
            icon,
            createdBy,
            members: [req.user.id],
            Moderators: [req.user.id],
        });

        // $addToSet instead of a plain assignment, which overwrote the whole subCreated array.
        await Profile.updateOne(
            { username: createdBy },
            { $addToSet: { subCreated: newSubreddit._id, subJoined: newSubreddit.name } }
        );
        res.status(201).json({
            success: true,
            data: newSubreddit,
            message: "Subreddit created successfully"
        });

    } catch (error) {
        const duplicate = error.code === 11000;
        res.status(duplicate ? 409 : 500).json({
            success: false,
            error: error.message,
            message: duplicate ? "A subreddit with this name already exists" : "Error while creating subreddit"
        });
    }
};

export const joinSubreddit = async (req, res) => {
    try {
        const id = req.user.id;
        const { subreddit } = req.body;

        // Update both sides of the membership together. Previously Profile.subJoined was only
        // synced lazily by checkMember, so the home feed missed newly joined subreddits.
        const [result] = await Promise.all([
            Subreddit.updateOne({ name: subreddit }, { $addToSet: { members: id } }),
            Profile.updateOne({ userID: id }, { $addToSet: { subJoined: subreddit } }),
        ]);
        if (result.matchedCount === 0) {
            return res.status(404).json({ success: false, message: "Subreddit not found" });
        }
        res.status(200).json({
            success: true,
            message: "Joined Subreddit Successfully"
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message,
            message: "Error while joining subreddit"
        });
    }
};

export const checkMember = async (req, res) => {
    try {
        const id = req.user.id;
        const { subreddit } = req.query;

        // exists() asks MongoDB the yes/no question directly instead of downloading the
        // entire members array and scanning it in JS.
        const isMember = !!(await Subreddit.exists({ name: subreddit, members: id }));

        if (isMember) {
            // Heals profiles of users who joined before joinSubreddit kept both sides in sync.
            await Profile.updateOne({ userID: id }, { $addToSet: { subJoined: subreddit } });
        }
        res.status(200).json({
            success: true,
            sucess: true, // legacy misspelled key kept for backward compatibility
            isMember,
            message: isMember ? "User is a member of the subreddit" : "User is not a member of the subreddit"
        });

    } catch (e) {
        res.status(500).json({
            success: false,
            error: e.message,
            message: "Error while checking member"
        });
    }
};

export const ModControls = async (req, res) => {
    try {
        const id = req.user.id;
        const { subreddit } = req.query;
        const isModerator = !!(await Subreddit.exists({ name: subreddit, Moderators: id }));
        res.status(200).json({
            success: true,
            isModerator,
            message: isModerator ? "User is a moderator of the subreddit" : "User is not a moderator of the subreddit"
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message,
            message: "Error while checking moderator status"
        });
    }
};

export const getAllSubreddits = async (req, res) => {
    try {
        // Explore only needs a member count, not every member id and every post id.
        const subreddits = await Subreddit.aggregate([
            { $sort: { createdAt: -1 } },
            {
                $project: {
                    name: 1,
                    description: 1,
                    icon: 1,
                    image: 1,
                    createdBy: 1,
                    createdAt: 1,
                    memberCount: { $size: { $ifNull: ['$members', []] } },
                }
            }
        ]);
        res.status(200).json({
            success: true,
            data: subreddits,
            message: "Fetched all subreddits successfully"
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message,
            message: "Error while fetching all subreddits"
        });
    }
};
