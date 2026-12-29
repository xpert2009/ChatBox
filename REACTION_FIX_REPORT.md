# Reaction Fix Report

## Result: FIXED

The local frontend sends `PUT /api/messages/:id/reaction`. The backend on `main` already registers both `PUT /:id/reaction` and the legacy `PUT /:id` to the same reaction handler. That handler accepts either `emoji` or `reaction`, and the existing Message schema stores reactions in the array format used by the handler. The server mounts the messages router at `/api/messages`.

The route implementation was already present in commit `a024b83`; the issue was consistent with Render running stale code. No changes to the route or model were needed in this task.

## Files changed in this task

- `server/tests/messageReactions.test.js` — authenticated integration coverage verifies both URL forms reach the handler and toggle reactions.
- `server/package.json` — version bumped from `1.0.1` to `1.0.2` to trigger a Render rebuild.

## Validation and deployment

- `npm test` in `server/`: **21 passed**.
- `npm run lint` in `server/`: **passed**.
- Commit `4b5027d` added route regression coverage and was pushed to `main`.
- Commit `7cb634b` bumped the server version and was pushed to `main`; waited 120 seconds for Render.
- Live `/api/health`: **200**.
- Live `PUT /api/messages/:id/reaction` with valid JSON and no token: **401 Authentication required**, not a route-not-found response.
- Live `PUT /api/messages/:id` with valid JSON and no token: **401 Authentication required**, not a route-not-found response.

The messages router applies authentication before route dispatch, so an unauthenticated `401` alone cannot distinguish a registered path from an unknown one. Both route forms are confirmed to dispatch successfully by the authenticated local integration test.
