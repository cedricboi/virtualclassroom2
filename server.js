const path = require("path");
const crypto = require("crypto");
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" },
  pingInterval: 20_000,
  pingTimeout: 20_000
});

const PORT = process.env.PORT || 3000;
const MAX_STUDENTS = 40;
const SLIDE_COUNT = 6;
const SIGNALS = new Set(["hand", "help"]);
const REACTIONS = new Set(["understood", "confused", "agree", "finished"]);
const STATIONS = new Set(["particles", "circuits", "graphs"]);
const RECONNECT_GRACE_MS = 60_000;
const rooms = new Map();

// Forty assigned places arranged as four rows of ten. Each group has five students.
const seatXs = [-10.45, -7.85, -6.35, -3.15, -1.65, 1.65, 3.15, 6.35, 7.85, 10.45];
const seatZs = [-1.75, 1.25, 4.25, 7.25];
const SEATS = seatZs.flatMap((z) => seatXs.map((x) => ({ x, z })));

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok", rooms: rooms.size });
});

app.use(express.static(path.join(__dirname, "public")));

function cleanText(value, fallback, maxLength = 30) {
  const text = String(value ?? "").trim().replace(/[<>]/g, "");
  return (text || fallback).slice(0, maxLength);
}

function getRoom(roomCode) {
  if (!rooms.has(roomCode)) {
    rooms.set(roomCode, {
      slideIndex: 0,
      players: new Map(),
      teacherId: null,
      movementLocked: false,
      poll: null,
      nextPollId: 1,
      reconnectTimers: new Map(),
      groupWorkspaces: new Map()
    });
  }
  return rooms.get(roomCode);
}

function cleanToken(value) {
  const token = String(value || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 72);
  return token.length >= 16 ? token : crypto.randomUUID();
}

function getGroupWorkspace(room, groupNumber) {
  if (!room.groupWorkspaces.has(groupNumber)) {
    room.groupWorkspaces.set(groupNumber, { revision: 0, strokes: [], messages: [] });
  }
  return room.groupWorkspaces.get(groupNumber);
}

function workspaceSnapshot(workspace, groupNumber) {
  return {
    groupNumber,
    revision: workspace.revision,
    strokes: workspace.strokes,
    messages: workspace.messages
  };
}

function emitToGroup(room, groupNumber, event, payload) {
  for (const player of room.players.values()) {
    if (player.connected && (player.role === "teacher" || player.groupNumber === groupNumber)) {
      io.to(player.id).emit(event, payload);
    }
  }
}

function participationScore(player) {
  const metrics = player.metrics || {};
  return (metrics.pollResponses || 0) * 3
    + (metrics.signals || 0)
    + (metrics.groupMessages || 0)
    + Math.min(10, metrics.whiteboardStrokes || 0)
    + (player.stationsCompleted?.length || 0) * 5;
}

function pollSnapshot(room, viewerId) {
  if (!room.poll) return null;
  const counts = room.poll.options.map(() => 0);
  for (const optionIndex of room.poll.responses.values()) {
    if (Number.isInteger(optionIndex) && counts[optionIndex] !== undefined) counts[optionIndex] += 1;
  }
  return {
    id: room.poll.id,
    question: room.poll.question,
    options: room.poll.options,
    active: room.poll.active,
    counts,
    responseCount: room.poll.responses.size,
    selectedOption: room.poll.responses.has(viewerId) ? room.poll.responses.get(viewerId) : null
  };
}

function playerSnapshot(player) {
  const { sessionToken: _privateToken, ...publicPlayer } = player;
  return { ...publicPlayer, participationScore: participationScore(player) };
}

function roomSnapshot(room, viewerId) {
  return {
    slideIndex: room.slideIndex,
    teacherId: room.teacherId,
    movementLocked: room.movementLocked,
    players: Array.from(room.players.values()).map(playerSnapshot),
    poll: pollSnapshot(room, viewerId)
  };
}

function broadcastRoomState(roomCode, room) {
  for (const playerId of room.players.keys()) {
    io.to(playerId).emit("room-state", roomSnapshot(room, playerId));
  }
}

function isTeacher(socket, room) {
  return Boolean(room && room.teacherId === socket.id);
}

function assignedSeat(room) {
  const occupied = new Set(
    Array.from(room.players.values())
      .filter((player) => player.role === "student")
      .map((player) => player.seatNumber)
  );
  for (let number = 1; number <= MAX_STUDENTS; number += 1) {
    if (!occupied.has(number)) return number;
  }
  return null;
}

function seatPosition(seatNumber) {
  const seat = SEATS[Math.max(0, Math.min(SEATS.length - 1, seatNumber - 1))];
  return { x: seat.x, y: 1.65, z: seat.z, yaw: 0 };
}

io.on("connection", (socket) => {
  socket.on("join-room", (payload = {}, acknowledge = () => {}) => {
    const roomCode = cleanText(payload.room, "SCIENCE", 16).toUpperCase();
    const name = cleanText(payload.name, "Student", 24);
    const sessionToken = cleanToken(payload.sessionToken);
    let role = payload.role === "teacher" ? "teacher" : "student";
    const room = getRoom(roomCode);

    const existingPlayer = Array.from(room.players.values())
      .find((candidate) => candidate.sessionToken === sessionToken);
    if (existingPlayer) {
      if (existingPlayer.connected && existingPlayer.id !== socket.id) {
        io.sockets?.sockets?.get(existingPlayer.id)?.disconnect(true);
      }

      const oldId = existingPlayer.id;
      clearTimeout(room.reconnectTimers.get(sessionToken));
      room.reconnectTimers.delete(sessionToken);
      room.players.delete(oldId);
      if (room.poll?.responses.has(oldId)) {
        const previousResponse = room.poll.responses.get(oldId);
        room.poll.responses.delete(oldId);
        room.poll.responses.set(socket.id, previousResponse);
      }

      existingPlayer.id = socket.id;
      existingPlayer.name = name;
      existingPlayer.connected = true;
      existingPlayer.lastActiveAt = Date.now();
      room.players.set(socket.id, existingPlayer);
      if (existingPlayer.role === "teacher") room.teacherId = socket.id;
      socket.data.roomCode = roomCode;
      socket.data.sessionToken = sessionToken;
      socket.data.lastChatAt = 0;
      socket.join(roomCode);

      acknowledge({
        ok: true,
        restored: true,
        sessionToken,
        player: playerSnapshot(existingPlayer),
        state: roomSnapshot(room, socket.id),
        note: "Reconnected to your previous seat and progress."
      });
      socket.to(roomCode).emit("player-reconnected", { oldId, player: playerSnapshot(existingPlayer) });
      broadcastRoomState(roomCode, room);
      return;
    }

    if (role === "teacher" && room.teacherId && room.teacherId !== socket.id) role = "student";

    const seatNumber = role === "student" ? assignedSeat(room) : null;
    if (role === "student" && seatNumber === null) {
      acknowledge({ ok: false, error: "This classroom already has 40 students." });
      return;
    }

    const spawn = role === "teacher"
      ? { x: 0, y: 1.65, z: -5.6, yaw: 0 }
      : seatPosition(seatNumber);

    const player = {
      id: socket.id,
      name,
      role,
      room: roomCode,
      seatNumber,
      groupNumber: seatNumber ? Math.ceil(seatNumber / 5) : null,
      signal: null,
      reaction: null,
      pollAnswered: false,
      connected: true,
      sessionToken,
      stationsCompleted: [],
      metrics: {
        chatMessages: 0,
        signals: 0,
        pollResponses: 0,
        whiteboardStrokes: 0,
        groupMessages: 0
      },
      lastActiveAt: Date.now(),
      ...spawn
    };

    socket.data.roomCode = roomCode;
    socket.data.sessionToken = sessionToken;
    socket.data.lastChatAt = 0;
    socket.join(roomCode);
    room.players.set(socket.id, player);
    if (role === "teacher") room.teacherId = socket.id;

    acknowledge({
      ok: true,
      sessionToken,
      player: playerSnapshot(player),
      state: roomSnapshot(room, socket.id),
      note: payload.role === "teacher" && role !== "teacher"
        ? "A teacher is already connected, so you joined as a student."
        : ""
    });

    socket.to(roomCode).emit("player-joined", playerSnapshot(player));
    broadcastRoomState(roomCode, room);
  });

  socket.on("player-move", (position = {}) => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    const player = room?.players.get(socket.id);
    if (!player || (room.movementLocked && player.role !== "teacher")) return;

    const clamp = (n, min, max, fallback) => {
      const value = Number(n);
      return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
    };

    player.x = clamp(position.x, -11.2, 11.2, player.x);
    player.y = 1.65;
    player.z = clamp(position.z, -8.2, 8.2, player.z);
    player.yaw = clamp(position.yaw, -Math.PI * 4, Math.PI * 4, player.yaw);
    player.lastActiveAt = Date.now();

    socket.to(roomCode).emit("player-moved", {
      id: socket.id,
      x: player.x,
      y: player.y,
      z: player.z,
      yaw: player.yaw,
      lastActiveAt: player.lastActiveAt
    });
  });

  socket.on("change-slide", (requestedIndex) => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    if (!isTeacher(socket, room)) return;

    const index = Number(requestedIndex);
    if (!Number.isInteger(index)) return;
    room.slideIndex = Math.max(0, Math.min(SLIDE_COUNT - 1, index));
    io.to(roomCode).emit("slide-changed", room.slideIndex);
  });

  socket.on("student-signal", (requestedSignal) => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    const player = room?.players.get(socket.id);
    if (!player || player.role !== "student") return;
    const signal = SIGNALS.has(requestedSignal) ? requestedSignal : null;
    player.signal = player.signal === signal ? null : signal;
    if (player.signal) player.metrics.signals += 1;
    player.lastActiveAt = Date.now();
    broadcastRoomState(roomCode, room);
  });

  socket.on("student-reaction", (requestedReaction) => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    const player = room?.players.get(socket.id);
    if (!player || player.role !== "student") return;
    const reaction = REACTIONS.has(requestedReaction) ? requestedReaction : null;
    player.reaction = player.reaction === reaction ? null : reaction;
    if (player.reaction) player.metrics.signals += 1;
    player.lastActiveAt = Date.now();
    broadcastRoomState(roomCode, room);
  });

  socket.on("teacher-clear-signals", (targetId) => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    if (!isTeacher(socket, room)) return;
    for (const player of room.players.values()) {
      if (player.role === "student" && (!targetId || player.id === targetId)) {
        player.signal = null;
        player.reaction = null;
      }
    }
    broadcastRoomState(roomCode, room);
  });

  socket.on("teacher-control", (action) => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    if (!isTeacher(socket, room)) return;

    if (action === "toggle-freeze") {
      room.movementLocked = !room.movementLocked;
      io.to(roomCode).emit("teacher-action", { action: "movement-lock", locked: room.movementLocked });
    }

    if (action === "return-seats" || action === "focus-board") {
      for (const player of room.players.values()) {
        if (player.role !== "student" || !player.seatNumber) continue;
        Object.assign(player, seatPosition(player.seatNumber));
        io.to(player.id).emit("teacher-action", {
          action,
          position: { x: player.x, y: player.y, z: player.z, yaw: player.yaw }
        });
        socket.to(roomCode).emit("player-moved", {
          id: player.id,
          x: player.x,
          y: player.y,
          z: player.z,
          yaw: player.yaw
        });
      }
    }

    broadcastRoomState(roomCode, room);
  });

  socket.on("create-poll", (payload = {}) => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    if (!isTeacher(socket, room)) return;
    const question = cleanText(payload.question, "", 180);
    const options = Array.isArray(payload.options)
      ? payload.options.map((option) => cleanText(option, "", 80)).filter(Boolean).slice(0, 4)
      : [];
    if (!question || options.length < 2) return;

    room.poll = {
      id: room.nextPollId++,
      question,
      options,
      active: true,
      responses: new Map()
    };
    for (const player of room.players.values()) player.pollAnswered = false;
    broadcastRoomState(roomCode, room);
  });

  socket.on("submit-poll", (optionIndex) => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    const player = room?.players.get(socket.id);
    const index = Number(optionIndex);
    if (!player || player.role !== "student" || !room.poll?.active) return;
    if (!Number.isInteger(index) || index < 0 || index >= room.poll.options.length) return;
    const firstResponse = !room.poll.responses.has(socket.id);
    room.poll.responses.set(socket.id, index);
    player.pollAnswered = true;
    if (firstResponse) player.metrics.pollResponses += 1;
    player.lastActiveAt = Date.now();
    broadcastRoomState(roomCode, room);
  });

  socket.on("close-poll", () => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    if (!isTeacher(socket, room) || !room.poll) return;
    room.poll.active = false;
    broadcastRoomState(roomCode, room);
  });

  socket.on("clear-poll", () => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    if (!isTeacher(socket, room)) return;
    room.poll = null;
    for (const player of room.players.values()) player.pollAnswered = false;
    broadcastRoomState(roomCode, room);
  });

  socket.on("join-group-workspace", (requestedGroup) => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    const player = room?.players.get(socket.id);
    const groupNumber = Number(requestedGroup);
    if (!player || !Number.isInteger(groupNumber) || groupNumber < 1 || groupNumber > 8) return;
    if (player.role !== "teacher" && player.groupNumber !== groupNumber) return;
    const workspace = getGroupWorkspace(room, groupNumber);
    socket.emit("group-workspace-state", workspaceSnapshot(workspace, groupNumber));
  });

  socket.on("group-whiteboard-stroke", (payload = {}) => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    const player = room?.players.get(socket.id);
    const groupNumber = Number(payload.groupNumber);
    if (!player || !Number.isInteger(groupNumber) || groupNumber < 1 || groupNumber > 8) return;
    if (player.role !== "teacher" && player.groupNumber !== groupNumber) return;

    const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
    const stroke = {
      x1: Math.max(0, Math.min(1, finite(payload.x1))),
      y1: Math.max(0, Math.min(1, finite(payload.y1))),
      x2: Math.max(0, Math.min(1, finite(payload.x2))),
      y2: Math.max(0, Math.min(1, finite(payload.y2))),
      color: /^#[0-9a-f]{6}$/i.test(payload.color) ? payload.color : "#17324d",
      size: Math.max(1, Math.min(12, finite(payload.size, 3))),
      authorId: socket.id
    };
    const workspace = getGroupWorkspace(room, groupNumber);
    workspace.strokes.push(stroke);
    if (workspace.strokes.length > 1800) workspace.strokes.splice(0, 300);
    workspace.revision += 1;
    player.metrics.whiteboardStrokes += 1;
    player.lastActiveAt = Date.now();
    emitToGroup(room, groupNumber, "group-whiteboard-stroke", { groupNumber, revision: workspace.revision, stroke });
  });

  socket.on("clear-group-whiteboard", (requestedGroup) => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    const groupNumber = Number(requestedGroup);
    if (!isTeacher(socket, room) || !Number.isInteger(groupNumber) || groupNumber < 1 || groupNumber > 8) return;
    const workspace = getGroupWorkspace(room, groupNumber);
    workspace.strokes = [];
    workspace.revision += 1;
    emitToGroup(room, groupNumber, "group-whiteboard-cleared", { groupNumber, revision: workspace.revision });
  });

  socket.on("group-message", (payload = {}) => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    const player = room?.players.get(socket.id);
    const groupNumber = Number(payload.groupNumber);
    if (!player || !Number.isInteger(groupNumber) || groupNumber < 1 || groupNumber > 8) return;
    if (player.role !== "teacher" && player.groupNumber !== groupNumber) return;
    const message = cleanText(payload.message, "", 180);
    if (!message) return;
    const workspace = getGroupWorkspace(room, groupNumber);
    const entry = { id: crypto.randomUUID(), name: player.name, role: player.role, message, timestamp: Date.now() };
    workspace.messages.push(entry);
    if (workspace.messages.length > 80) workspace.messages.shift();
    player.metrics.groupMessages += 1;
    player.lastActiveAt = Date.now();
    emitToGroup(room, groupNumber, "group-message", { groupNumber, entry });
    broadcastRoomState(roomCode, room);
  });

  socket.on("station-complete", (requestedStation) => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    const player = room?.players.get(socket.id);
    const station = String(requestedStation || "");
    if (!player || player.role !== "student" || !STATIONS.has(station)) return;
    if (!player.stationsCompleted.includes(station)) player.stationsCompleted.push(station);
    player.lastActiveAt = Date.now();
    broadcastRoomState(roomCode, room);
  });

  socket.on("chat-message", (rawMessage) => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    const player = room?.players.get(socket.id);
    if (!player) return;

    const now = Date.now();
    if (now - socket.data.lastChatAt < 650) return;
    socket.data.lastChatAt = now;
    const message = cleanText(rawMessage, "", 180);
    if (!message) return;

    player.lastActiveAt = now;
    player.metrics.chatMessages += 1;
    io.to(roomCode).emit("chat-message", {
      name: player.name,
      role: player.role,
      message,
      timestamp: now
    });
  });

  socket.on("disconnect", () => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    if (!room) return;

    const player = room.players.get(socket.id);
    if (!player) return;
    player.connected = false;
    player.lastActiveAt = Date.now();
    io.to(roomCode).emit("player-disconnected", socket.id);
    broadcastRoomState(roomCode, room);

    clearTimeout(room.reconnectTimers.get(player.sessionToken));
    const timer = setTimeout(() => {
      const currentRoom = rooms.get(roomCode);
      const currentPlayer = currentRoom?.players.get(socket.id);
      if (!currentRoom || !currentPlayer || currentPlayer.connected) return;
      currentRoom.players.delete(socket.id);
      currentRoom.poll?.responses.delete(socket.id);
      currentRoom.reconnectTimers.delete(player.sessionToken);
      if (currentRoom.teacherId === socket.id) currentRoom.teacherId = null;
      io.to(roomCode).emit("player-left", socket.id);
      broadcastRoomState(roomCode, currentRoom);
      if (currentRoom.players.size === 0) rooms.delete(roomCode);
    }, RECONNECT_GRACE_MS);
    room.reconnectTimers.set(player.sessionToken, timer);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Virtual Classroom running at http://localhost:${PORT}`);
  console.log(`Capacity: ${MAX_STUDENTS} students plus one teacher per room`);
});
