# Optimization & OAuth Changes

This document records every change made in this pass: **what** changed, **why**, and the effect.
Tags: 🐞 bug fix · ⚡ performance · 🔒 security · 🧹 cleanup · ✨ feature

---

## 1. New feature: Sign in with Google (OAuth 2.0 / OpenID Connect)

| File | Change |
|---|---|
| `backend/Controller/OAuth.js` (new) | `googleAuthStart` and `googleAuthCallback` implement the server-side **Authorization Code** flow. |
| `backend/utils/authSession.js` (new) | Shared `issueSession` / `clearSession` / `ensureUserProfile` used by password login, OTP verification **and** OAuth. |
| `backend/Router/user.js` | Adds `GET /api/v1/auth/google` and `GET /api/v1/auth/google/callback`. |
| `backend/Models/User.js` | `password` is only required when the user has no `googleId`. |
| `frontend/src/services/operations/authAPI.js` | `loginWithGoogle()` redirects the full page to the backend. |
| `AuthorLogin.jsx`, `AuthorSignup.jsx` | The existing "continue with Google" buttons now work. |
| `App.jsx` | Handles the `?oauth=success` / `?oauth_error=…` return, shows a dismissible error, and cleans up the URL. |
| `README.md` | Env vars and Google Cloud Console setup steps. |

**How it works**

```
Browser ──▶ GET /auth/google ──302──▶ Google consent screen
Google  ──302──▶ GET /auth/google/callback?code&state
Backend: check state ▸ exchange code (server-to-server) ▸ validate id_token claims
         ▸ find / link / create user ▸ set the usual httpOnly JWT cookie ▸ 302 to CLIENT_URL
```

**Design decisions and why**
- **Server-side code flow instead of a frontend Google SDK.** Google tokens never reach the browser, there are no new frontend dependencies, and the session is the same httpOnly cookie that password login uses, so nothing else in the app had to change.
- **No new backend dependency.** It uses Node 22's built-in `fetch` plus the `jsonwebtoken` package the project already had.
- **CSRF protection.** A random 256-bit `state` value is stored in a short-lived httpOnly cookie (scoped to `/api/v1/auth/google`) and compared in constant time on the callback.
- **id_token validation.** The token arrives directly from Google's token endpoint over TLS, so per OpenID Connect Core §3.1.3.7 the signature check can be skipped. The code still enforces `iss`, `aud` (must equal our client ID), `exp`, and `email_verified === true`.
- **Account linking:**
  - A returning Google user (matched by `googleId`) is logged in.
  - If the email matches an existing **verified** local account, Google is linked to it and the password keeps working.
  - If the email matches an **unverified** local account, the password and pending OTPs are dropped before linking. Otherwise someone could register your email first, wait for you to "Sign in with Google", and then know the password to your account (a pre-account-takeover attack).
  - Otherwise a new user is created with a unique username derived from the Google name (`johndoe`, `johndoe4821`, …).
- **Unconfigured server.** If the Google env vars are missing, the button redirects back with a friendly "not configured" message instead of crashing.

---

## 2. Backend

### Bugs that were breaking features

| | Where | Problem | Fix |
|---|---|---|---|
| 🐞 | `Auth.verifyOTP` | `Interest.create({ userID })`, but the schema's required key is `_id`. **Every OTP verification returned 500 after already marking the user verified**, so a retry then said "Account already verified" (confirmed against a real MongoDB). | `ensureUserProfile()` upserts `Interest` with `_id: user._id`. |
| 🐞 | `Posts.IncreasePostViewCount` | `const response` was declared inside an `if` block and used outside it, so every successful call threw `ReferenceError` and returned 500. It also used `upsert: true`, which could create empty posts for unknown IDs. | One atomic `updateOne` with no upsert. It returns 200 with `counted: true/false`. |
| 🐞 | `Posts.getTrendingPosts` | Two `$addFields` keys sat in **one** JS object literal, so the second silently overwrote the first. The time-decay term never existed, and ranking was purely by views. It also projected a non-existent `content` field and left out the `desc`/`votes` fields that `<Post/>` renders, and comments could trend. | Split into 3 pipeline stages, use `$$NOW`, filter to top-level posts, and project the fields the UI uses. |
| 🐞 | `Profile.UserFeed` recommendations | `$in: ['$topics', topLikes]` asks whether the whole topics *array* is an element of `topLikes`, which is always false. **Every recommended post scored 0.** | Score = 3 × (liked matches) + 2 × (frequent matches) + 1 × (explore matches), computed with `$setIntersection`. |
| 🐞 | `TimlyRun/ReRun.js` "frequent" stage | Filtered on `ts`, a field that doesn't exist (the timestamps field is `createdAt`). **"Frequent topics" was always empty.** | Match on `createdAt`. |
| 🐞 | `ReRun.js` suggestions stage | It ran `$unwind` on neighbours and `$merge`d once per neighbour, so each write overwrote the previous one and only the last neighbour's topics survived. That also meant N−1 wasted writes per user. | `$reduce`/`$setUnion` across all neighbours, capped at 20 suggestions, one write per user. |
| 🐞 | `Subreddit.createSubreddit` | The route had no `verifyToken`, so `createdBy` was `null` and the `required` validation **rejected every request**. The profile update also *replaced* the `subCreated` array instead of appending, and `icon` was silently dropped because it wasn't in the schema. | Added auth, `$addToSet`, and an `icon` field. The creator is now also a member and moderator. Duplicate names return 409. |
| 🐞 | `Subreddit.joinSubreddit` | Only updated `Subreddit.members`. `Profile.subJoined`, which the home feed reads, was only synced lazily the next time the user opened that subreddit page. | Both sides are updated in parallel. `checkMember` still heals older out-of-sync profiles. |
| 🐞 | `Posts.deletePost` | Used `findByIdAndUpdate` without `new: true`, so the client received the **old** text and the UI never showed `[DELETED]`. | Added `new: true`. |
| 🐞 | `Posts.getPosts` | Typo `rooID: null` matched every document. | Changed to `rootID: null`. |
| 🐞 | `Auth.loginUser` | The `catch` block never sent a response, so any error **left the request hanging**. Login also succeeded for unverified accounts, which have no Profile. | Returns 500 on error and 403 for unverified accounts. Google-only accounts get a clear message. |
| 🐞 | `Comments.createPost` | Pushed top-level items into both `postsCreated` and `commentsCreated` (double karma). It also **upserted a Subreddit** named by the client, creating half-empty subreddit docs. | Writes to `commentsCreated` only, with no subreddit upsert. |
| 🐞 | `getpostID`, `UserFeed`, `checkMember` | A missing document caused a `TypeError` and returned 500. | These now return 404, or `false` for `checkMember`. |
| 🐞 | `index.js` + `package.json` | `cors` and `cookie-parser` were imported but **not declared as dependencies**. They only resolved by accident from a stray `E:\Projects\node_modules`, so a fresh clone could not start. | Added to `dependencies`. |
| 🐞 | `middleware/multer.js` | `public/temp` isn't in git, so on a fresh clone every upload failed with `ENOENT`. | The directory is created at startup. |
| 🐞 | `index.js` | `dotenv.config()` ran *after* the imports. ES module imports are hoisted, so imported modules read `process.env` before `.env` was loaded. | `import 'dotenv/config'` is now the first line. |

### Performance

| | Where | Change | Why |
|---|---|---|---|
| ⚡ | `Posts.createPost` | **Topic classification moved off the request path** (`utils/classifier.js` → `tagPostInBackground`). | bart-large-mnli zero-shot on CPU takes seconds. Creating a post previously waited for it, and failed outright if the ML service was down or took more than 3 s. Now the post is saved and returned immediately, and topics are filled in a few seconds later. Measured: create-post returns in milliseconds even with the ML service offline. |
| ⚡ | `Posts.createPost` | The subreddit-exists check runs **before** any ML work. | Previously a slow ML call was spent on requests that were then rejected. |
| ⚡ | `utils/classifier.js` | One `/analyze` call instead of two **sequential** calls (`/classify` then `/topics`). | One HTTP round trip, and the text is prepared once. It falls back to the old endpoints, called in parallel, if `/analyze` is missing. |
| ⚡ | `createPost`, `Comments.createPost`, `joinSubreddit`, `registerUser`, `verifyOTP`, `UserFeed` | Independent DB writes and reads run with `Promise.all`. | Latency becomes the slowest query instead of the sum of all of them. |
| ⚡ | `getpostID`, `upvote`/`downvote` | Interaction logging is fire-and-forget. | Analytics shouldn't delay or fail a user-facing request. |
| ⚡ | `Auth.loginUser` | `bcrypt.compare` is called **once** (it was called twice). | bcrypt is deliberately slow (~100 ms at cost 10), so this halves login CPU time. |
| ⚡ | `getPosts`, `getpostID`, comments, search, feeds | `viewedBy` is excluded from responses (`-viewedBy`). | `viewedBy` holds every unique viewer's ID and the client never uses it. Payloads grow with popularity. |
| ⚡ | All read endpoints | `.lean()` | Skips Mongoose document hydration (several times faster for read-only data). |
| ⚡ | `getPosts?subreddit=` + `postsAPI.getAllposts` | The subreddit filter runs **in MongoDB**. | The browser used to download every post in the database to show one subreddit. |
| ⚡ | `Subreddit.checkMember` / `ModControls` | `Subreddit.exists({ name, members: id })` | Previously the whole `members` array was downloaded and scanned in JavaScript. |
| ⚡ | `Subreddit.getAllSubreddits` | Returns `memberCount` via `$size`. | Explore only shows a count, but every member ID and post ID was being sent. |
| ⚡ | `IncreasePostViewCount` | Single conditional `updateOne` (`viewedBy: { $ne: userId }`). | One round trip instead of two, and race-free: two concurrent requests can no longer double count. |
| ⚡ | `UserFeed` | Top-level posts only, capped at 50. | Comments carry a subreddit too and were leaking into the feed, and the feed was unbounded. |
| ⚡ | Models | **Indexes** added: `Post {subreddit, parentID, createdAt}`, `{rootID, parentID}`, `{topics}`, `{parentID, createdAt}`; `Interaction {type, createdAt}`; `Profile {username}`, `{userID}`. | Each matches a query that runs on almost every request or on every cron tick. Without them these are full collection scans. |
| ⚡ | `index.js` | `compression()` middleware. | Gzips JSON responses over 1 KB. Post lists compress very well. |
| ⚡ | `index.js` cron | Overlap guard; the schedule is configurable via `PROFILE_REBUILD_CRON`. | If a rebuild takes longer than 5 minutes, runs used to pile up. The log message also wrongly said "daily at 02:30". |
| ⚡ | `utils/Cloudinary.js` | Async `fs.promises.unlink` in `finally`. | Doesn't block the event loop, and cleans up on both success and failure. |
| ⚡ | `middleware/auth.js` | Removed the pointless `await` on the synchronous `jwt.verify` and the unused `User` import. Also accepts `Bearer <token>`. | — |

### Security

| | Where | Change |
|---|---|---|
| 🔒 | `PUT /deletePost/:id` | **Had no authentication at all.** Anyone could blank any post. It now requires login, and only the author or a subreddit moderator may delete. |
| 🔒 | `Auth.registerUser` / `verifyOTP` | Removed `console.log(req.body)`, which wrote **plaintext passwords** and OTPs to the server logs. |
| 🔒 | `Auth.generateOTP` | `crypto.randomInt` instead of `Math.random()`, which is predictable. |
| 🔒 | `verifyOTP` | The OTP is consumed atomically with `findOneAndDelete`, so it can't be replayed by concurrent requests. |
| 🔒 | `Comments.searchComments` | User input was placed raw into `$regex`. That allowed regex injection and **ReDoS** (catastrophic backtracking that can pin the DB CPU). Input is now escaped and results are limited to 50. |
| 🔒 | `package.json` | Removed **`brcypt`**, an unused, misspelled package (the code uses `bcryptjs`). Misspelled packages are a classic typosquatting vector. |
| 🔒 | `uploadFileToCloudinary` | Uses `secure_url` (https) instead of `url` (http), which would trigger mixed-content blocking in production. |
| 🔒 | Sessions | JWT and cookie lifetimes are unified at 2 h. The login cookie used to live for 3 days while the JWT expired after 2 hours. `sameSite: 'Lax'`, and `secure` in production. |
| 🔒 | `index.js` | The CORS origin comes from `CLIENT_URL` instead of being hard-coded. A JSON error handler means multer and JSON-parse errors no longer return HTML stack traces. |

---

## 3. FastAPI classifier (`fastApi/`)

| | Change | Why |
|---|---|---|
| ⚡ | Endpoints changed from `async def` to `def`. | Model inference is blocking CPU work. Inside `async def` it ran on the event loop and **froze the whole server, including `/health`**, for the duration of each request. Plain `def` runs in FastAPI's threadpool. |
| ⚡ | New `POST /analyze` returns category and topics in one call. | Halves round trips from Node. `/classify` and `/topics` are kept for compatibility. |
| ⚡ | Input is truncated to `MAX_CHARS` (default 2000). | The model only reads ~1024 tokens anyway, so this bounds the worst-case inference time. |
| 🐞 | `requirements.txt` rewritten. | The old file was a **UTF-16** `pip freeze` of a whole Jupyter environment (~140 packages, Windows-only `pywin32`) and **did not include `fastapi`**, so `pip install -r requirements.txt` could not produce a working service. It now lists only the 6 runtime packages, pinned to the versions from your freeze. |
| 🧹 | `.gitignore` adds `venv/`. | Your venv is named `venv`, but only `.venv/` was ignored, so the venv showed up as untracked. |

---

## 4. Frontend

| | Where | Change | Why |
|---|---|---|---|
| ⚡🐞 | `App.jsx` | `useEffect` now has a dependency array. | It had none, so **`GET /auth/protected` fired after every render of the whole app**. |
| ⚡ | `Comments/CommentListing.jsx`, `Comment.jsx` | **The comment thread is fetched once** and the reply tree is built in memory with `useMemo`. | Every `<Comment>` used to render its own `<CommentListing>`, which made its own request. A thread with N comments cost **N+1 requests**, issued level by level as a waterfall. Now it is always 1. |
| ⚡ | `Posts/Post.jsx` | `Upperbody`, `Lowerbody` and `PostStructure` became render functions instead of components defined inside render. | React treated them as a new component type on every render and unmounted and remounted their DOM, including the `<img>`, on every vote click. Images also get `loading="lazy"`. |
| ⚡ | `postsAPI.getAllposts` | Passes `?subreddit=` to the server. | See the backend section. Previously the browser downloaded every post and filtered them itself. |
| ⚡ | Many components | Removed `console.log` calls inside render bodies, such as `Comment`, which logged all props on every render. | Logging on every render is noticeably slow in long lists. |
| 🐞 | `App.jsx` | `import Header from './Components/header'` changed to `./Components/Header`. | The lowercase path only works on Windows. It **breaks the build on Linux/macOS** (CI, Vercel, Netlify). |
| 🐞 | `Header.jsx` | The dropdown's click-outside ref now wraps both the button and the menu. It reuses `hooks/ClickOutside.js`. | The same ref was attached to two elements, so clicking the avatar while the menu was open closed it and then reopened it. |
| 🐞 | `CommentForm.jsx` | The Cancel button is `type="button"`. | A bare `<button>` inside a `<form>` defaults to submit, so **Cancel posted the comment**. |
| 🐞 | `CommentForm.jsx` | The selected image is actually appended, and each form has a unique file-input ID (`useId`). | The image was chosen but never sent. A fixed `id="imageUpload"` made every reply form open the first form's file picker. |
| 🐞 | `Comment.jsx` | Passes `subreddit` to reply forms. | Replies were saved with subreddit `"undefined"`. |
| 🐞 | `AuthorLogin.jsx` | Waits for the result, shows server errors inline, and blocks empty submits. | The modal closed before the request finished, empty fields were still submitted, and a failed login crashed on `res._id`. |
| 🐞 | `AuthorSignup.jsx` | Returns early on empty fields. The password input is `type="password"`. | Validation showed an alert but submitted anyway, and the password was visible while typing. |
| 🐞 | `authAPI.register` | Returns the server's `{ success: false, message }`. | It returned `undefined` on error, so the caller crashed and showed a generic error instead of, for example, "username taken". |
| 🐞 | `PostPage.jsx` | Effect deps changed from `[]` to `[id]`, with `.catch` on `ModControls` and `increaseViewCount`. | Navigating from one post to another kept showing the first post, and there was an unhandled promise rejection on every view. |
| 🐞 | `CreatePosts.jsx` | `location.state?.Link \|\| '/'` | Opening `/createpost` directly (refresh or typed URL) crashed the page. |
| 🐞 | `subredditAPI.joinSubreddit` | Awaits the request and rethrows errors. | The promise was dropped, so the UI showed "Joined" even when the request failed. |
| 🐞 | `Subreddit.jsx` | Membership state resets when switching subreddits. | Moving from a joined subreddit to another one kept showing "Joined". |
| 🐞 | `PostListing.jsx` | Ignores stale responses. | Switching subreddits quickly could show the previous subreddit's posts. |
| 🧹 | `services/api.js`, `frontend/env` | `BASE_URL` comes from `VITE_API_BASE_URL`, as the README already documented. | The URL was hard-coded, and the `env` file used `REACT_APP_`, which Vite ignores. |
| 🧹 | `useFulFunctions/handleClickOutside.jsx` | **Deleted.** | It had invalid syntax, nothing used it, and it duplicated `hooks/ClickOutside.js`. It was the only ESLint parse error. |
| 🧹 | Several files | Removed unused imports. | `npx eslint src` now reports 0 problems. |

---

## 5. Behaviour changes to be aware of

- **Unverified accounts can no longer log in** (403). They had no Profile, so they were half-broken anyway.
- **Login accepts an email address or a username**, which matches the form's "Email or UserName" placeholder.
- **New posts get their `topics` a few seconds after creation** instead of synchronously.
- **Trending order will change**, because the time decay now actually applies.
- **Subreddit creators are now members and moderators** of their subreddit. Before, nobody could ever be a moderator through the API.
- `IncreasePostViewCount` returns **200 with `counted: false`** for repeat views instead of 401.
- `getAllSubreddits` returns **`memberCount`** instead of the `members` array (`Explore.jsx` is updated).
- `UserFeed` returns at most 50 subscribed posts plus up to 15 recommendations, and no comments.
- Comments no longer get appended to `Subreddit.Posts`.
- `npm start` is unchanged (nodemon). `npm run dev` is the same thing, and `npm run prod` runs plain `node`.

---

## 6. How this was verified

- **Backend integration test:** 73 checks, all passing, run against the real routers and a **throwaway MongoDB 8** instance on port 27999. Your `localhost:27017` database was not touched. Coverage:
  - auth, posts, view counting, trending decay, create, vote and delete permissions;
  - comment threads, regex-safe search, subreddits, feed;
  - the cron rebuild (`frequent` and `suggestions` are now populated);
  - the full Google OAuth flow with Google's token endpoint mocked: state forgery, cancellation, new user, returning user, username collision, linking a verified account, the unverified-squatter takeover case, unverified Google email, wrong `aud`/`iss`, an expired token, and a missing configuration.
- The `Interest.create` bug was reproduced against MongoDB with the original call, which failed with `_id: Path '_id' is required`.
- `node index.js` boots, connects, and schedules the cron.
- Frontend: `npx eslint src` reports 0 problems, and `vite build` succeeds.
- **Not verified:**
  - Live login against Google's real servers, which needs your OAuth client credentials.
  - The FastAPI service at runtime: its dependencies aren't installed in `fastApi/venv`, so only its syntax was checked.
  - Clicking through the UI in a browser.

---

## 7. Recommended follow-ups (not done in this pass)

1. **Per-user votes.** Votes are a bare counter, so a user can upvote the same post repeatedly. In `Post.jsx`, un-toggling an upvote also sends *another* upvote. The fix is a `Vote { userId, postId, value }` collection with a unique index.
2. **Rate limiting** (`express-rate-limit`) on `/auth/login`, `/auth/verifyOTP` and `/auth/register`. A 6-digit OTP with unlimited attempts is brute-forceable within its 10-minute window.
3. **Pagination** (cursor on `createdAt`) for `getPosts`, the subreddit feed and comments.
4. **`viewedBy` grows without bound** inside each Post document. View tracking could rely on the `Interaction` collection, which already records views, plus a unique index.
5. **ReRun.js scales O(users²).** The neighbour `$lookup` scans every Interest for every user, and the likes stage reprocesses all interactions every 5 minutes. Consider incremental updates (only interactions since the last run) or a precomputed topic → users index.
6. `Profile.getProfile` populates `subJoined`, which stores subreddit **names**, as if they were ObjectId refs.
7. `Controller/RecommedSearch.js` is not mounted, imports without `.js` extensions (it would crash if imported), and duplicates the feed logic.
8. `fastApi/__pycache__/app.cpython-312.pyc` is committed even though it is ignored. Run `git rm --cached` on it.
9. Route-level code splitting (`React.lazy`) to reduce the 387 KB initial bundle.
10. Add more OAuth providers (GitHub, for example) by following the same pattern in `OAuth.js`.
