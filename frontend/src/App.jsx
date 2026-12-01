import './App.css'
import { useState, useEffect } from 'react'
// Must match the file name's case: "./Components/header" works on Windows but breaks
// the build on Linux/macOS CI (case-sensitive file systems).
import Header from './Components/Header'
import AuthorLogin from './Components/AuthorLogin'
import AuthorSignup from './Components/AuthorSignup'
import Homepage from './Components/Posts/Homepage'
import Post from './Components/Posts/Post'
import PostListing from './Components/Posts/PostListing'
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import Sidebar from './Components/Sidebar'
import CreatePosts from './Components/Posts/CreatePosts'
import PostPage from './Components/Posts/PostPage'
import SearchPage from './Components/SearchPage'
import { useDispatch } from 'react-redux'
import { GetDataFromCookie } from './services/operations/authAPI'
import { setUser, setLogin, setUserId } from './services/Slices/loginSlice'
import Subreddit from './Components/Posts/Subreddit'
import ProfilePage from './Components/UserProfile/ProfilePage'
import CustomFeeds from './Components/NavigationPanel/CustomFeeds'
import Trending from './Components/NavigationPanel/Trending'
import Explore from './Components/NavigationPanel/Explore'

const OAUTH_ERRORS = {
  access_denied: 'Google sign-in was cancelled.',
  not_configured: 'Google sign-in is not configured on the server.',
  email_not_verified: 'Your Google email address is not verified.',
}

function App() {
  const [login, setlogin] = useState(false);
  const [signup, setsignup] = useState(false);
  const [authError, setAuthError] = useState('');
  const dispatch = useDispatch();
  const location = useLocation();
  const navigate = useNavigate();

  // Restore the session from the httpOnly cookie ONCE on mount.
  // (This effect had no dependency array, so it re-ran — and re-hit /auth/protected —
  // after every single render of the app.)
  useEffect(() => {
    GetDataFromCookie().then((data) => {
      if (!data) return;
      dispatch(setUser(data.username));
      dispatch(setUserId(data.id));
      dispatch(setLogin(true));
    })
  }, [dispatch]);

  // Handle the redirect back from the Google OAuth callback (?oauth=success / ?oauth_error=...)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!params.has('oauth') && !params.has('oauth_error')) return;
    const error = params.get('oauth_error');
    if (error) setAuthError(OAUTH_ERRORS[error] || 'Google sign-in failed. Please try again.');
    navigate(location.pathname, { replace: true }); // clean the URL
  }, [location.search, location.pathname, navigate]);

  return (
    <div className='min-h-screen bg-[#0e1113] text-[#d7dadc]'>
      <Header setlogin={setlogin}/>
      {login && <AuthorLogin setlogin={setlogin} setsignup={setsignup} />}
      {signup && <AuthorSignup setlogin={setlogin} setsignup={setsignup} />}

      {authError && (
        <div className='max-w-[1200px] mx-auto mt-3 px-4'>
          <div className='flex justify-between items-center rounded-lg border border-[#ff4500]/40 bg-[#ff4500]/10 px-4 py-2 text-sm'>
            <span>{authError}</span>
            <button onClick={() => setAuthError('')} className='text-[#818384] hover:text-[#d7dadc]'>Dismiss</button>
          </div>
        </div>
      )}

      {/* LAYOUT OF THE MAIN MENU */}
      <div className='flex max-w-[1200px] mx-auto pt-4 gap-6 px-4'>

        {/* SIDEBAR */}
        <div className='w-[220px] shrink-0 sticky top-[60px] self-start h-[calc(100vh-76px)] overflow-y-auto hidden md:block pr-2'>
          <Sidebar/>
        </div>

        {/* MAIN CONTENT */}
        <div className='flex-1 min-w-0 border-l border-[#343536] pl-6 min-h-[calc(100vh-76px)]'>
          <Routes>
            <Route path="/" element={<Homepage/>}/>
            <Route path="/post" element={<Post/>}/>
            <Route path="/editpost" element={<PostListing/>}/>
            <Route path="/createpost" element={<CreatePosts/>}/>
            <Route path="/posts/:id" element={<PostPage/>}/>
            <Route path="/r/:subreddit" element={<Subreddit/>}/>
            <Route path="/search/:keyword" element={<SearchPage/>}/>
            <Route path="/explore" element={<Explore/>}/>
            <Route path="/profile/:username" element={<ProfilePage/>}/>
            <Route path="/feed/:username" element={<CustomFeeds/>}/>
            <Route path="/Popular" element={<Trending/>}/>
          </Routes>
        </div>
      </div>
    </div>
  )
}

export default App
