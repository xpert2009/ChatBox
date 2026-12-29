# Username Search QA Report

## Implemented

- Usernames are generated from the email local part, with a four-digit suffix when a username is already taken. Missing usernames are also generated before model validation and by an asynchronous startup migration.
- User search now requires authentication, accepts an optional `@`, matches one exact username, and is limited to 10 searches per user per minute.
- Search results contain only `_id`, `displayName`, `username`, `photoURL`, and `online`, with photo/online privacy respected and no email returned.
- Main and group-member search now require Enter or the Search button. The profile includes a copyable `@username` card.

## Validation

- Server tests: **20 passed**; server lint: **passed**.
- Client production build: **passed**.
- Client lint: **passed** with two existing `react(set-state-in-effect)` warnings at `client/src/App.jsx:395` and `client/src/App.jsx:428`.
- Live backend: unauthenticated `GET /api/users/search?q=test` returned **401**; `/api/health` returned **200**.
- Live frontend: Vercel served a JavaScript bundle containing the new exact-username search prompt.
- An authenticated exact-match search was not tested against production because no production session token was available.

## Deployment

- Commit `5c3f993` (`Feature: Exact username search for privacy`) was pushed to `origin/main`.
