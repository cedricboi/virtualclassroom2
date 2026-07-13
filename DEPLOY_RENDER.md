# Deploy the Virtual Classroom on Render

This folder is already configured for Render through `render.yaml`.

## Easiest method: GitHub + Render Blueprint

### 1. Put the folder on GitHub

1. Create a new empty GitHub repository.
2. Upload **the contents of this folder** to the repository root.
3. Confirm that these files are visible at the top level:
   - `render.yaml`
   - `package.json`
   - `server.js`
   - `public/`

Do not upload only the ZIP without extracting it first.

### 2. Create the app on Render

1. Sign in to Render.
2. Select **New** and then **Blueprint**.
3. Connect your GitHub account if prompted.
4. Select the repository containing this game.
5. Render will read `render.yaml`.
6. Review the service and approve the deployment.

The Blueprint already specifies:

- Node runtime
- Singapore region
- Free instance
- Build command: `npm install --omit=dev`
- Start command: `npm start`
- Health check: `/health`
- Automatic redeployment whenever you push to GitHub

### 3. Open and share the game

After deployment, Render gives you an address similar to:

`https://virtual-science-classroom.onrender.com`

The teacher and students open the same address and enter the same classroom code.

## Manual Web Service method

Use this only if you do not want to use the Blueprint option.

Create **New > Web Service**, connect the GitHub repository, and use:

- Language: Node
- Region: Singapore
- Build command: `npm install --omit=dev`
- Start command: `npm start`
- Health check path: `/health`
- Instance: Free for testing, or a paid always-on instance for lessons

You do not need to create a `PORT` environment variable. Render supplies it automatically, and the server already reads `process.env.PORT`.

## Updating the game later

Edit the files in GitHub and commit the changes. Render is configured to redeploy automatically after each commit.

## Important classroom note

The free Render instance sleeps after inactivity. Open the game before students join so the service has time to wake up. Active classroom WebSocket traffic keeps the running service active, but an unexpected restart or deployment will disconnect the room because this prototype stores room state in memory.

For a lesson where reliability matters, use an always-on paid web service. A future production version should also store room state outside the server process so sessions can recover after a restart.
