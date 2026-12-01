import axios from 'axios';
import { subredditEndpoints } from '../api.js';

const{
    JOIN_SUBREDDIT,
    CREATE_SUBREDDIT,
    CHECK_MEMBER,
    MOD_CONTROLS,
    GET_ALL_SUBREDDITS
}=
subredditEndpoints;

export const joinSubreddit =async(subreddit)=>{
   
    // Awaited now: previously the promise was dropped, so the UI showed "Joined" even
    // when the request failed (e.g. logged out), and errors were never caught.
    const response = await axios.put(JOIN_SUBREDDIT,{ subreddit }, { withCredentials:true });
    return response.data;
}

export const checkMember =async(subreddit)=>{
    try{
        
        const response =await axios.get(CHECK_MEMBER,{
            params:{
                subreddit:subreddit,
            }
            ,withCredentials:true
        }    
        );

        return response.data.isMember; 

    }catch(error){
        console.log("error in checking member",error);
    }
}

export const ModControls =async(subreddit)=>{
    try{
        const response =await axios.get(MOD_CONTROLS,{
            params:{
                subreddit:subreddit,
            }
            ,withCredentials:true
        });
        return response.data.isModerator;
    }
    catch(error){
        console.log("error in ModControls",error);
        throw error;
    }
}

export const getAllSubreddits = async () => {
    try {
        const response = await axios.get(GET_ALL_SUBREDDITS, {
            withCredentials: true
        });
        return response.data.data;
    } catch (error) {
        console.log("error in fetching all subreddits", error);
        throw error;
    }
};