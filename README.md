# Render-ready edition

For the easiest online deployment, follow `DEPLOY_RENDER.md`. The included `render.yaml`
configures a Node web service in Render's Singapore region automatically.

---

# Virtual Science Classroom

A multiplayer first-person classroom prototype for teachers and students.

## What is included

- First-person walking and mouse-look controls
- A 3D classroom with desks, chairs, windows, teaching platform and lesson board
- A teacher role and student role
- Shared classroom room codes
- Real-time player positions
- A shared board whose slide changes are controlled by the teacher
- A close-up reading mode for the board
- Classroom text chat
- Desktop keyboard/mouse controls
- Basic touch movement and drag-to-look controls for tablets
- Capacity for 40 students plus one teacher in each room
- Automatic seat numbers and eight table groups
- A live teacher dashboard with a searchable class roster
- Raise-hand, need-help and quick-reaction signals
- Whole-class polls with live response tracking
- Teacher controls to freeze movement, focus the board and return students to seats
- Eight breakout workspaces with synchronized whiteboards and group chat
- Automatic 60-second reconnection that preserves seats, roles and progress
- Participation scoring, station progress and teacher CSV export
- Three interactive science stations for particles, circuits and graph interpretation
- A separate `/lite.html` 2D client for low-powered devices
- A polished 3D environment with rounded furniture, textured surfaces, layered lighting and detailed science-classroom props
- Improved uniformed avatars with group colours, facial details, learning-status badges and distance-based performance LODs

## Run the game

1. Install the current Node.js LTS release.
2. Open a terminal in this folder.
3. Run:

   npm install
   npm start

4. Open `http://localhost:3000`.

## Let students join on the same Wi-Fi

1. Run the server on the teacher's computer.
2. Find the teacher computer's local IP address.
3. Students open:

   `http://TEACHER-COMPUTER-IP:3000`

4. Everyone enters the same classroom code.
5. One person joins as **Teacher**. The rest join as **Student**.

The server listens on all network interfaces. Your computer firewall may ask for permission; allow access on the private school network only.

## Controls

### Desktop

- **WASD / arrow keys:** Move
- **Mouse:** Look around
- **Shift:** Sprint
- **E:** Read the board when nearby
- **Esc:** Release the mouse
- **Enter:** Type in class chat
- **Tab:** Release the mouse to use participation controls
- **H:** Raise or lower your hand
- **J:** Turn the private need-help signal on or off
- **1–4:** Answer an active poll or send a quick reaction
- **G:** Open your table-group workspace and shared whiteboard
- **K:** Open the interactive science activity stations
- **Teacher:** Left/right arrow keys change slides
- **Teacher:** Press T to open the class-management dashboard

### Tablet

- Use the on-screen direction buttons to move.
- Drag on the right side of the 3D view to look around.
- Tap **READ** near the board.
- Use the participation panel for signals, reactions and polls.

## Managing a class of 40

Students are assigned seats 1–40 and groups 1–8 when they join. The teacher dashboard shows each student's seat, group, participation signal and poll status. Teacher controls apply only to students; the teacher remains free to move while student movement is frozen.

The current room state is held in server memory. A Render restart or redeployment clears active rooms, so start or update the service before the lesson rather than during it.

If a device loses its connection briefly, its seat and learning progress remain reserved for 60 seconds. Reconnecting with the same browser restores the session automatically.

## Low-spec 2D mode

Open `/lite.html`, or select the low-spec link on the main join screen. This client does not load Three.js or render the 3D classroom. It remains connected to the same rooms and supports shared slides, attendance, signals, reactions, polls, group whiteboards, group chat, science stations and teacher controls.

## Change the lesson slides

Open `public/game.js` and edit the `slides` array near the top of the file. Each slide may contain:

```js
{
  title: "Slide title",
  bullets: [
    "First point",
    "Second point"
  ],
  footer: "Optional footer"
}
```

For a question slide:

```js
{
  title: "Check for Understanding",
  question: "Your question here",
  footer: "Instructions for students"
}
```

The current server accepts six slides. When adding more slides, change the maximum index in `server.js` inside the `change-slide` event, or replace the hard-coded limit with a shared configuration.

## Important prototype limitations

- This version uses simple 3D geometry rather than final commissioned game artwork.
- It has text chat but not voice chat or video.
- It is designed for a trusted classroom network. Before public internet deployment, add authentication, moderation tools, database storage, rate limits and stronger security controls.
- The 3D library is loaded from a CDN, so client devices need internet access unless you download and host Three.js locally.
