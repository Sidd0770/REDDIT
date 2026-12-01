import {v2 as cloudinary} from 'cloudinary';
import * as fs from 'fs';
import dotenv from 'dotenv';
dotenv.config();

cloudinary.config({ 
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME, 
        api_key:process.env.CLOUDINARY_CLOUD_API_KEY, 
        api_secret:process.env.CLOUDINARY_CLOUD_API_SECRET
});

// Remove the local temp file without blocking the event loop.
const removeLocalFile = (file) => fs.promises.unlink(file).catch(() => {});

export const uploadOnCloudinary =async(file)=>{
    if(!file){
        console.log("No local file path provided for Cloudinary upload");
        return null;
    }
    try{
        return await cloudinary.uploader.upload(file,{ resource_type:'auto' });
    }catch(error){
        console.error("Cloudinary upload failed with error:", error);
        return null;
    }finally{
        // Always clean up the temp file, success or failure
        await removeLocalFile(file);
    }
}
