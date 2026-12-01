import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { getComments } from '../../services/operations/commentAPI';
import Comment from './Comment';

// Fetches the WHOLE comment thread of a post in a single request and builds the reply
// tree in memory. Previously every <Comment> rendered its own <CommentListing>, which
// fired its own request — a thread with N comments cost N+1 sequential round trips.
const CommentListing = ({ rootID, parentID, subreddit, newCommentAdded }) => {
  const [comments, setComments] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getComments(rootID).then((response) => {
      if (!cancelled) setComments(response || []);
    });
    return () => { cancelled = true; };
  }, [rootID, newCommentAdded, refreshKey]);

  // parentID -> [child comments], already sorted oldest-first by the API
  const childrenByParent = useMemo(() => {
    const map = new Map();
    for (const comment of comments) {
      const key = String(comment.parentID);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(comment);
    }
    return map;
  }, [comments]);

  // Any reply anywhere in the tree refreshes the thread once.
  const onReplyAdded = useCallback(() => setRefreshKey(k => k + 1), []);

  const topLevel = childrenByParent.get(String(parentID ?? rootID)) || [];

  return (
    <div className='overflow-y-auto scrollbar-hide'>
      {topLevel.map((comment) => (
        <Comment
          {...comment}
          key={comment._id}
          subreddit={subreddit}
          childrenByParent={childrenByParent}
          onReplyAdded={onReplyAdded}
        />
      ))}
    </div>
  )
}

export default CommentListing
