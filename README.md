# PawMatch

**Find a dog that fits your life and understand the commitment before adopting.**

SOEN 287 — Web Programming, Concordia University, Fall 2026

Team: Sandra Maalaoui and Ouadii Ouassini

## What it does

PawMatch is an English-language educational prototype for prospective dog adopters. Browse 20 breed profiles, filter by lifestyle-related traits, complete a nine-question quiz, see rule-based compatibility scores with reasons, and keep a private shortlist with editable notes and research statuses. The quiz is public; the shortlist requires an account.

## Run locally

Install Node.js 22 or newer from https://nodejs.org/ if you do not already have it. Open the **PawMatch** folder in VS Code, open a terminal in that folder and run:

```bash
npm start
```

Visit **http://localhost:3000**. No npm install is necessary because the application uses built-in Node.js modules only. Stop the server with Ctrl+C. Do not use VS Code Live Server or open the HTML files directly: the back end must be running.

To run the automated tests:

```bash
npm test
```

For a persistent local JWT secret, create a random one privately and set the `JWT_SECRET` environment variable (or run `node --env-file=.env server.js` with a private `.env` file). Without a configured secret, the development server generates a new one at each startup, so you must log in again after restarting. Saved data remains in `data/users.json` unless DATA_DIR is set. Never commit that file or a real `.env` file.

## Architecture

```text
Browser (HTML, CSS, JavaScript, DOM)
       | HTTP / fetch / JSON
       v
server.js (Node HTTP server, routing, validation, authentication)
       |                     |
       v                     v
matching.js              JSON data on disk
                         breeds.json / users.json
```

- `public/`: HTML pages, styles, browser JavaScript and original stylized SVG illustrations.
- `server.js`: HTTP routes, JWT authentication, password hashing, authorization and persistent JSON storage.
- `matching.js`: question definitions and deterministic weighted scoring.
- `data/breeds.json`: 20 simplified breed records. `data/users.json` is generated when the server starts and is private.
- `tests/app.test.js`: automated API and security checks using Node's built-in test runner.
- Supporting documentation (deployment guide, milestone demo, test checklist, test results and AI collaboration record) is provided separately in `PawMatch_Presentation_Documents.zip`, not in this source-code repository.

The proposed Node.js/JWT architecture is retained. This version uses the native `node:http` module instead of Express and `node:crypto` scrypt instead of bcrypt so it can run without external packages. JWTs use HS256, a fixed algorithm, signature and expiry checks, and a server-side session identifier that is rotated on login and revoked on logout. For a public production product, prefer a maintained authentication library and a more thoroughly reviewed security design.

### API

| Method | Route | Access |
| --- | --- | --- |
| GET | /api/breeds, /api/questions | Public |
| POST | /api/match | Public |
| POST | /api/register, /api/login, /api/logout | Public (logout clears the cookie) |
| GET | /api/me | Public; returns current user name if logged in |
| GET, POST | /api/saved | Authenticated |
| PATCH, DELETE | /api/saved/:id | Authenticated and owner only |

### Security

Passwords are salted and hashed with scrypt. JWTs are stored in an HttpOnly, SameSite=Strict cookie, marked Secure in production. Protected endpoints identify the owner using the verified token, not user IDs supplied by the client. Server-side checks validate fields, quiz values and saved breed IDs. Browser-generated content uses DOM text APIs instead of inserting raw HTML. A required custom request header and no cross-origin permissions help prevent cross-site requests; a content security policy restricts scripts. Rate limiting on account endpoints is simple and in-memory. JSON updates are written through a temporary file and rename; run a single process against the data directory.

## Deploy

- Source code: https://github.com/diwa45/PawMatch
- Public deployment: https://pawmatch-vo0m.onrender.com

PawMatch was deployed on Render as a Node.js web service. To reproduce the deployment, connect the GitHub repository, use `npm install` as the build command and `npm start` as the start command, and configure `NODE_ENV=production` and a privately generated `JWT_SECRET` of at least 32 characters in the hosting environment. Render provides the `PORT` variable. Never commit the secret.

The free hosting instance does not provide persistent disk storage: accounts and saved breeds may be lost on service restarts or redeployments. For durable online storage, configure `DATA_DIR` to point to a persistent volume. The detailed deployment guide is provided separately as `DEPLOYMENT.md` in the supporting documentation archive.

## Sources and limitations

- American Kennel Club breed library: https://www.akc.org/dog-breeds/
- Purina Canada breed library: https://www.purina.ca/dogs/dog-breeds
- AKC Labrador: https://www.akc.org/dog-breeds/labrador-retriever/
- AKC Golden Retriever: https://www.akc.org/dog-breeds/golden-retriever/

The numerical traits and weights are provisional team-review estimates, not validated or official AKC scores. Review each breed against reliable sources before public use. The original stylized illustrations are not photos or precise breed-identification images. Individual dogs differ; scores are not probabilities, veterinary guidance, or adoption guarantees. No real shelter integration, payment, email verification, password recovery or AI recommendation service is included. One active session per account, one server process, small-scale JSON storage and no external security audit. Use fictional accounts for demos. Do not collect real user information without an appropriate privacy and retention plan.

This project was developed with AI assistance permitted by the course; the team must review, test, modify, and be able to defend the code. Both students must make real contributions and Git commits under their own accounts. The AI collaboration record (`AI-COLLABORATION.md`) is provided separately in the supporting documentation archive.
