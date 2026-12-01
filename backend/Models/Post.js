import mongoose from "mongoose";

const PostSchema=new mongoose.Schema({
    author:{
        type:String,
        required:true,
    },
    subreddit:{
        type:String,
        required:true,    
    },
    title:{
        type:String,
        
    },
    desc:{
        type:String,
        required:true
    }, 
    image:{
        type:String,
    },
    imagePublicid:{
        type:String,
    },
    link:{
        type:String,
    },
    votes:{
        type:Number,
        default:0
    },
    rootID:{
        type:mongoose.Schema.Types.ObjectId,
    },
    parentID:{
        type:mongoose.Schema.Types.ObjectId,
    },
    view_count:{
        type:Number,
        default:0
    },
    viewedBy:{
        type:[mongoose.Schema.Types.ObjectId],
        ref:'User',
        default:[]
    },
    lastViewedAt:{
        type:Date,
        default:null,
        index:true
    },
    topics :{
        type:[String]
    } 
  
},{timestamps:true});

// Indexes matching the hot query patterns:
// - subreddit feed / UserFeed: { subreddit, parentID:null } sorted by createdAt
PostSchema.index({ subreddit:1, parentID:1, createdAt:-1 });
// - comment threads: { rootID } (optionally + parentID)
PostSchema.index({ rootID:1, parentID:1 });
// - recommendations: { topics: { $in: [...] } }
PostSchema.index({ topics:1 });
// - homepage / trending: top-level posts only
PostSchema.index({ parentID:1, createdAt:-1 });

const Post =mongoose.model('Post',PostSchema);
export default Post;