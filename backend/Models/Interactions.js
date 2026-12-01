import mongoose from "mongoose";

const InteractionSchema = new mongoose.Schema({
    userId:{ 
        type: mongoose.Schema.Types.ObjectId, 
        ref:'User', 
        index:true 
    },
    postId:{
        type: mongoose.Schema.Types.ObjectId, 
        ref:'Post' 
    },
    type:{ 
        type:String,
        enum:['view','upvote','downvote','comment'] 
    },
    topics :{
        type: [String],     
    },  

},{timestamps:true});

// ReRun.js filters by type (and createdAt for the 7-day "frequent" window)
InteractionSchema.index({ type:1, createdAt:1 });

const Interaction=mongoose.model('Interaction',InteractionSchema);
export default Interaction;
