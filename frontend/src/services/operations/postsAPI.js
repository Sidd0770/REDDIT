import axios from "axios";
import { postsEndpoints } from "../api";

const {
  GET_ALL_POSTS,
  GET_POST_BY_ID,
  CREATE_POST,
  CHANGEVOTES,
  TRENDING_POSTS,
  UPVOTE_POST,
  DOWNVOTE_POST,

INCREASE_VIEW_COUNT,
    DELETE_POST
  
}=postsEndpoints;

// The subreddit filter now runs in MongoDB (indexed) instead of downloading every post
// in the database and filtering it in the browser.
export const getAllposts = async (subreddit) => {
    try {
        const response = await axios.get(GET_ALL_POSTS, {
            params: subreddit ? { subreddit } : undefined,
            withCredentials: true,
        });
        return response.data.data;
    } catch (error) {
        console.error('getting Post Failed', error)
        return [];
    }
}

export const createPost=async(data)=>{
    try{
        const response=await axios.post(CREATE_POST,data,
            {withCredentials:true});
        return response.data;

    }catch(error){
        console.log("Post Creation Failed ",error);
        if (error.response && error.response.data && error.response.data.message) {
            alert(error.response.data.message);
        } else {
            alert("Failed to create post. Please try again.");
        }
        throw error;
    }
}

export const getPostById=async(id)=>{
    try{
        const response=await axios.get(GET_POST_BY_ID+id,{
            withCredentials:true
        });
            
        return response;
    }
    catch(error){
        console.log("Post fetching failed",error);
    }
}


export const upvotePost =async (postId)=>{
    try {
        const response = await axios.put(UPVOTE_POST+postId,
            {}, 
            {withCredentials:true});
        return response.data;
    } catch (error) {
        console.log("Error in upvoting post",error);
        throw error;
    }
}

export const downvotePost =async (postId)=>{
    try {
        const response = await axios.put(DOWNVOTE_POST+postId,
            {}, 
            { withCredentials: true });
        return response.data;
    } catch (error) {
        console.log("Error in downvoting post", error);
        throw error;
    }
}

// Fire-and-forget analytics: never throws (it used to, and callers didn't catch it,
// producing an unhandled promise rejection on every post view).
export const increaseViewCount=async(id)=>{
    try{
        await axios.put(INCREASE_VIEW_COUNT+id, {}, {withCredentials:true});
    }catch(error){
        console.log("Error in increasing post view count",error);
    }
}

export const getTrendingPosts =async () =>{
    try{
        const response =await axios.get(TRENDING_POSTS,
            {withCredentials:true})
        return response.data.data;
    }catch(error){
        console.log("error in getting trending posts",error);
        throw error;
    }
}

export const deletePost =async(id)=>{
    try{
        
        const response =await axios.put(DELETE_POST+id,null,{
            
            withCredentials:true
        })
        
        return response;
    }catch(error){
        console.log("Error in deleting post",error);
        throw error;
    }
}
