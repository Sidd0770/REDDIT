import multer from 'multer';
import path from 'path';
import * as fs from 'fs';
import { fileURLToPath } from 'url'; 
import { dirname } from 'path'; 
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// public/ is not in git, so create the temp dir once at startup (a fresh clone would
// otherwise fail every upload with ENOENT).
const UPLOAD_DIR = path.join(__dirname, '..', 'public', 'temp');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage =multer.diskStorage({
    destination:(req,file,cb)=>{
        cb(null, UPLOAD_DIR);
    },
    filename:(req,file,cb)=>{
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const fileExtension = path.extname(file.originalname);
        const fileName = `${file.fieldname}-${uniqueSuffix}${fileExtension}`; // Use a unique name
        cb(null, fileName);
    }
})

//export multer instance with storage configuration
export const upload=multer({
    storage:storage,
    limits:{fileSize:1024 * 1024 * 5}, //5MB
    fileFilter:(req,file,cb)=>{
        //accept only images
        if(file.mimetype.startsWith('image/')){
            cb(null,true);
        }else{
            cb(new Error('Only images are allowed'),false);
        }
    }
})