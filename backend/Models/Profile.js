import mongoose from "mongoose";

const profileSchema=new mongoose.Schema({
    userID:{
        type:mongoose.Schema.Types.ObjectId,
        ref:'User'
    },
    username:{
        type:String,
        ref:'User',
    },
    subJoined:{
        type:[String],
        ref:'Subreddit',
        default:[]
    },
    subCreated:{
        type:[mongoose.Schema.Types.ObjectId],
        ref:'Subreddit',
        default:[]
    },
    postsCreated:{
        type:[mongoose.Schema.Types.ObjectId],
        ref:'Post',
        default:[]
    },
    commentsCreated:{
        type:[mongoose.Schema.Types.ObjectId],
        ref:'Post',
        default:[]
    }, 
    votes:{
        type:[mongoose.Schema.Types.ObjectId],
        ref:'Post',
        default:[]
    },
    recentPosts:{
        type:[mongoose.Schema.Types.ObjectId],
        ref:'Post',
        default:[]
    },
    PostKarma:{
        type:Number,
        default:0
    },
    CommentKarma:{
        type:Number,
        default:0
    },
    follower:{
        type:[mongoose.Schema.Types.ObjectId],
        ref:'User',
        default:[]
    },
    

})

// Profiles are looked up by username on almost every request, and by userID on join/check.
profileSchema.index({ username:1 });
profileSchema.index({ userID:1 });

const Profile = mongoose.model('Profile',profileSchema);

export default Profile;