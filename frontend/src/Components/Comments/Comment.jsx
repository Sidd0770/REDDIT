import React, { useState } from 'react'
import { format } from 'timeago.js';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowUp, faArrowDown, faComment } from '@fortawesome/free-solid-svg-icons';
import { upvotePost, downvotePost } from '../../services/operations/postsAPI';
import CommentForm from './CommentForm';

// Renders one comment and, recursively, its replies from the pre-built
// childrenByParent map (no network request per comment).
const Comment = (props) => {
    const { _id: ID, rootID, subreddit, childrenByParent, onReplyAdded } = props;
    const [voteCount, setVoteCount] = useState(props.votes); //counts the votes of the comment
    const [comment, setComment] = useState(false);            //open the commentForm

    const replies = childrenByParent?.get(String(ID)) || [];

    const handleReplySubmit = () => {
        setComment(false);
        onReplyAdded?.();
    };

  return (
    <div className='border-l-2 m-3 '>
        {/* Author || date || Commentbody */}
        <div className='atext-black'>
             <div className='flex  items-center mt-3 mb-0.5'>
                <p className='text-[15px] pl-2 mr-3'>/{props.author}</p>
                <p className='text-[15px] pl-2'>{format(props.createdAt)}</p>
             </div>
             <div className='text-m px-2 border-indigo-950 '>
                {props.desc}
             </div>
        </div>

        {/* UPVOTE || DOWNVOTE || COMMENT */}
        <div className='flex my-4'>
            <button onClick={()=>{
                            upvotePost(ID).catch(()=>{});
                            setVoteCount(v => v + 1);
            }} className=' border-1 border-gray-400 mx-1  rounded-full w-[3rem] h-[2rem] flex justify-center items-center hover:scale-110'>
                <FontAwesomeIcon  icon={faArrowUp} />
                <p className='m-2'>{voteCount}</p>
            </button>
            <button onClick={()=>{
                            downvotePost(ID).catch(()=>{});
                            setVoteCount(v => v - 1);
            }}  className=' border-1 border-gray-400 m-1 rounded-full w-[3rem] h-[2rem] flex justify-center items-center hover:scale-110'>
                <FontAwesomeIcon icon={faArrowDown} />
            </button>
            {/* this is the comments section */}
            <button onClick={()=> setComment(open => !open)}
                className=' border-1 border-gray-400 m-1 rounded-full w-[3rem] h-[2rem]  flex justify-center items-center hover:scale-110'>
                <FontAwesomeIcon icon={faComment} />
            </button>
            {
              comment &&
              <CommentForm
                  rootID={rootID}
                  parentID={ID}
                  subreddit={subreddit} // was missing, so replies were saved with subreddit "undefined"
                  onSubmit={handleReplySubmit}
              />
            }
        </div>

        {replies.map((reply) => (
            <Comment
                {...reply}
                key={reply._id}
                subreddit={subreddit}
                childrenByParent={childrenByParent}
                onReplyAdded={onReplyAdded}
            />
        ))}
    </div>
  )
}

export default Comment
