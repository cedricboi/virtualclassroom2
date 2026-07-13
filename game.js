import * as THREE from "three";
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const slides = [
  {
    title: "Welcome to the Virtual Science Classroom",
    bullets: [
      "Move around the room in first-person view.",
      "Walk near the board and press E to enlarge the lesson slide.",
      "The teacher controls the shared board for the whole class."
    ],
    footer: "Shared classroom orientation"
  },
  {
    title: "Learning Goals: Kinetic Particle Model",
    bullets: [
      "Compare the arrangement and movement of particles in solids, liquids and gases.",
      "Relate temperature to the average kinetic energy of particles.",
      "Explain changes of state using energy transfer."
    ],
    footer: "Secondary Science"
  },
  {
    title: "Particles in a Solid",
    bullets: [
      "Particles are closely packed in a regular arrangement.",
      "They vibrate continuously about fixed positions.",
      "Strong attractive forces hold the particles together."
    ],
    footer: "Key idea: fixed positions do not mean motionless particles"
  },
  {
    title: "Heating a Substance",
    bullets: [
      "Energy is transferred to the particles.",
      "Their average kinetic energy increases.",
      "The particles move or vibrate faster, so temperature rises."
    ],
    footer: "Internal energy includes kinetic and potential energy"
  },
  {
    title: "During Melting",
    bullets: [
      "Temperature remains constant while melting occurs.",
      "Transferred energy is used to overcome attractive forces.",
      "Particle potential energy increases as separation changes."
    ],
    footer: "A plateau does not mean that no energy is transferred"
  },
  {
    title: "Check for Understanding",
    question: "Why can the internal energy of a substance increase even when its temperature remains constant during melting?",
    footer: "Discuss with a partner, then send your answer in class chat"
  }
];

const state = {
  socket: null,
  me: null,
  room: "",
  role: "student",
  slideIndex: 0,
  joined: false,
  players: new Map(),
  avatars: new Map(),
  keys: new Set(),
  touchMove: new Set(),
  modalOpen: false,
  dashboardOpen: false,
  groupOpen: false,
  stationOpen: false,
  interfaceOpen: false,
  movementLocked: false,
  poll: null,
  sessionToken: "",
  joinCredentials: null,
  rejoining: false,
  activeGroup: null,
  groupWorkspace: { revision: 0, strokes: [], messages: [] },
  penColour: "#17324d",
  particleState: "solid",
  particleTemperature: 25,
  circuitClosed: false,
  mobileLooking: false,
  lastMoveSent: 0,
  lastSentPosition: null
};

const ui = {
  joinScreen: document.querySelector("#joinScreen"),
  joinButton: document.querySelector("#joinButton"),
  joinStatus: document.querySelector("#joinStatus"),
  nameInput: document.querySelector("#nameInput"),
  roomInput: document.querySelector("#roomInput"),
  hud: document.querySelector("#hud"),
  roomLabel: document.querySelector("#roomLabel"),
  roleLabel: document.querySelector("#roleLabel"),
  connectionLabel: document.querySelector("#connectionLabel"),
  participantCount: document.querySelector("#participantCount"),
  participantList: document.querySelector("#participantList"),
  statusBanner: document.querySelector("#statusBanner"),
  teacherPanel: document.querySelector("#teacherPanel"),
  prevSlide: document.querySelector("#prevSlide"),
  nextSlide: document.querySelector("#nextSlide"),
  slideCounter: document.querySelector("#slideCounter"),
  interactPrompt: document.querySelector("#interactPrompt"),
  slideModal: document.querySelector("#slideModal"),
  largeSlide: document.querySelector("#largeSlide"),
  closeSlide: document.querySelector("#closeSlide"),
  modalPrev: document.querySelector("#modalPrev"),
  modalNext: document.querySelector("#modalNext"),
  modalCounter: document.querySelector("#modalCounter"),
  pauseScreen: document.querySelector("#pauseScreen"),
  resumeButton: document.querySelector("#resumeButton"),
  chatPanel: document.querySelector("#chatPanel"),
  chatMessages: document.querySelector("#chatMessages"),
  chatForm: document.querySelector("#chatForm"),
  chatInput: document.querySelector("#chatInput"),
  toggleChat: document.querySelector("#toggleChat"),
  touchRead: document.querySelector("#touchRead"),
  studentActions: document.querySelector("#studentActions"),
  pollPanel: document.querySelector("#pollPanel"),
  pollQuestion: document.querySelector("#pollQuestion"),
  pollOptions: document.querySelector("#pollOptions"),
  pollResults: document.querySelector("#pollResults"),
  pollResponseCount: document.querySelector("#pollResponseCount"),
  closeActivePoll: document.querySelector("#closeActivePoll"),
  teacherDashboard: document.querySelector("#teacherDashboard"),
  dashboardMetrics: document.querySelector("#dashboardMetrics"),
  dashboardRoster: document.querySelector("#dashboardRoster"),
  dashboardPollResults: document.querySelector("#dashboardPollResults"),
  dashboardClosePoll: document.querySelector("#dashboardClosePoll"),
  groupWorkspace: document.querySelector("#groupWorkspace"),
  workspaceTitle: document.querySelector("#workspaceTitle"),
  groupWhiteboard: document.querySelector("#groupWhiteboard"),
  groupMessages: document.querySelector("#groupMessages"),
  groupChatForm: document.querySelector("#groupChatForm"),
  groupChatInput: document.querySelector("#groupChatInput"),
  clearWhiteboard: document.querySelector("#clearWhiteboard"),
  teacherGroupSelect: document.querySelector("#teacherGroupSelect"),
  scienceStations: document.querySelector("#scienceStations"),
  stationProgress: document.querySelector("#stationProgress"),
  particleCanvas: document.querySelector("#particleCanvas"),
  temperatureSlider: document.querySelector("#temperatureSlider"),
  temperatureValue: document.querySelector("#temperatureValue"),
  circuitDiagram: document.querySelector("#circuitDiagram"),
  circuitSwitch: document.querySelector("#circuitSwitch"),
  studentSearch: document.querySelector("#studentSearch"),
  freezeMovement: document.querySelector("#freezeMovement"),
  dashboardFreeze: document.querySelector("#dashboardFreeze")
};

const reactionLabels = {
  understood: "👍 Understands",
  confused: "🤔 Confused",
  agree: "✅ Agrees",
  finished: "🏁 Finished"
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdceaf3);
scene.fog = new THREE.Fog(0xdceaf3, 25, 58);

const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 100);
camera.position.set(0, 1.65, 6.2);
camera.rotation.order = "YXZ";

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, isCoarsePointerDevice() ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
document.querySelector("#game").appendChild(renderer.domElement);

const controls = new PointerLockControls(camera, renderer.domElement);
const isCoarsePointer = matchMedia("(pointer: coarse)").matches;

let yaw = 0;
let pitch = 0;
let boardMesh;
let boardTexture;
const clock = new THREE.Clock();
const colliders = [];

function isCoarsePointerDevice() {
  return matchMedia("(pointer: coarse)").matches;
}

function material(color, roughness = 0.72, metalness = 0.02, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...options });
}

function addBox({
  position, size, color, rotation = [0,0,0], cast = true, receive = true, collider = false,
  roughness = 0.72, metalness = 0.02, radius = 0, map = null, emissive = 0x000000,
  emissiveIntensity = 0, transparent = false, opacity = 1
}) {
  const safeRadius = Math.min(radius, Math.min(...size) * 0.45);
  const mesh = new THREE.Mesh(
    safeRadius > 0.001
      ? new RoundedBoxGeometry(size[0], size[1], size[2], 3, safeRadius)
      : new THREE.BoxGeometry(size[0], size[1], size[2]),
    material(color, roughness, metalness, { map, emissive, emissiveIntensity, transparent, opacity })
  );
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  scene.add(mesh);
  if (collider) {
    colliders.push(new THREE.Box3().setFromObject(mesh).expandByScalar(0.08));
  }
  return mesh;
}

function addCylinder({ position, radius = 0.08, height = 1, color = 0x45515d, rotation = [0,0,0],
  cast = true, receive = true, roughness = 0.5, metalness = 0.35, radialSegments = 16 }) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, height, radialSegments),
    material(color, roughness, metalness)
  );
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  scene.add(mesh);
  return mesh;
}

function canvasTexture(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"), canvas);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

function createFloorTexture() {
  const texture = canvasTexture(1024, 1024, (ctx, canvas) => {
    ctx.fillStyle = "#b89368";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const plankHeight = 128;
    for (let row = 0; row < 8; row += 1) {
      const offset = row % 2 ? -128 : 0;
      for (let column = 0; column < 6; column += 1) {
        const x = offset + column * 256;
        const hue = 31 + ((row * 7 + column * 11) % 6);
        ctx.fillStyle = `hsl(${hue} 32% ${62 + ((row + column) % 3) * 2}%)`;
        ctx.fillRect(x + 3, row * plankHeight + 3, 250, plankHeight - 6);
        const grain = ctx.createLinearGradient(x, 0, x + 250, 0);
        grain.addColorStop(0, "rgba(70,42,24,.10)");
        grain.addColorStop(.45, "rgba(255,255,255,.08)");
        grain.addColorStop(1, "rgba(70,42,24,.07)");
        ctx.fillStyle = grain;
        ctx.fillRect(x + 3, row * plankHeight + 3, 250, plankHeight - 6);
      }
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2.4, 1.8);
  return texture;
}

function createWallTexture() {
  const texture = canvasTexture(512, 512, (ctx, canvas) => {
    ctx.fillStyle = "#eeeae2";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let index = 0; index < 1800; index += 1) {
      const shade = 205 + Math.floor(Math.random() * 35);
      ctx.fillStyle = `rgba(${shade},${shade},${shade - 4},.09)`;
      ctx.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 1.2, 1.2);
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(5, 2);
  return texture;
}

function addClassroom() {
  const hemi = new THREE.HemisphereLight(0xf3f8ff, 0x88755f, 1.12);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff5df, 2.65);
  sun.position.set(-7, 10, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -14;
  sun.shadow.camera.right = 14;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);

  const floorTexture = createFloorTexture();
  const wallTexture = createWallTexture();
  addBox({ position:[0,-0.12,0], size:[24,0.24,18], color:0xffffff, map:floorTexture, roughness:0.68, cast:false, receive:true });
  addBox({ position:[0,4.25,0], size:[24,0.22,18], color:0xf5f2eb, roughness:0.96, cast:false, receive:true });

  addBox({ position:[0,2.05,-9], size:[24,4.1,0.24], color:0xffffff, map:wallTexture, roughness:0.94, collider:true });
  addBox({ position:[0,2.05,9], size:[24,4.1,0.24], color:0xffffff, map:wallTexture, roughness:0.94, collider:true });
  addBox({ position:[-12,2.05,0], size:[0.24,4.1,18], color:0xffffff, map:wallTexture, roughness:0.94, collider:true });
  addBox({ position:[12,2.05,0], size:[0.24,4.1,18], color:0xffffff, map:wallTexture, roughness:0.94, collider:true });

  // Architectural trim and warm acoustic details add scale and visual depth.
  addBox({ position:[0,0.12,-8.82], size:[23.7,0.25,0.12], color:0x34505e, radius:0.04, cast:false });
  addBox({ position:[0,0.12,8.82], size:[23.7,0.25,0.12], color:0x34505e, radius:0.04, cast:false });
  addBox({ position:[-11.82,0.12,0], size:[0.12,0.25,17.7], color:0x34505e, radius:0.04, cast:false });
  addBox({ position:[11.82,0.12,0], size:[0.12,0.25,17.7], color:0x34505e, radius:0.04, cast:false });
  for (const x of [-9.4,-7.8,7.8,9.4]) {
    addBox({ position:[x,2.45,-8.7], size:[1.25,2.55,0.12], color:x < 0 ? 0xc7d9db : 0xe0cda9, radius:0.08, roughness:0.92 });
  }

  // Front feature wall and teaching platform
  addBox({ position:[0,0.08,-7.4], size:[11.1,0.16,2.7], color:0x7f746a, radius:0.06, roughness:0.82, receive:true });
  addBox({ position:[-4.7,1.13,-6.35], size:[1.55,0.14,0.86], color:0x9a704b, radius:0.07, roughness:0.48, collider:true });
  addBox({ position:[-4.7,0.61,-6.35], size:[0.82,1.02,0.62], color:0x36515f, radius:0.08, roughness:0.65, collider:true });
  addBox({ position:[-4.7,1.24,-6.42], size:[0.72,0.035,0.46], color:0x233846, radius:0.025, roughness:0.25, metalness:0.12 });

  // Board frame and board
  addBox({ position:[0,2.62,-8.76], size:[7.92,4.62,0.18], color:0x182a35, radius:0.09, roughness:0.32, metalness:0.22, cast:true });
  addBox({ position:[0,2.62,-8.655], size:[7.58,4.28,0.045], color:0x0b1720, radius:0.04, roughness:0.28, metalness:0.08 });
  const boardCanvas = document.createElement("canvas");
  boardCanvas.width = 1600;
  boardCanvas.height = 900;
  boardTexture = new THREE.CanvasTexture(boardCanvas);
  boardTexture.colorSpace = THREE.SRGBColorSpace;
  boardTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();

  boardMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(7.4, 4.16),
    new THREE.MeshStandardMaterial({ map: boardTexture, roughness:0.46, metalness:0.02, emissive:0xffffff, emissiveIntensity:0.05 })
  );
  boardMesh.position.set(0, 2.62, -8.625);
  scene.add(boardMesh);
  const boardGlow = new THREE.PointLight(0xbddfff, 0.7, 8, 2);
  boardGlow.position.set(0, 2.7, -6.8);
  scene.add(boardGlow);

  // Ceiling lights
  for (const x of [-7.5, -2.5, 2.5, 7.5]) {
    for (const z of [-4.5, 0, 4.5]) {
      addBox({
        position:[x,4.08,z], size:[2.05,0.075,0.58], color:0xfff7dc, radius:0.035,
        cast:false, receive:false, emissive:0xffe8a8, emissiveIntensity:1.15, roughness:0.36
      });
    }
  }
  for (const x of [-7.5,-2.5,2.5,7.5]) {
    const ceilingFill = new THREE.PointLight(0xfff2cf, 0.42, 8.5, 2);
    ceilingFill.position.set(x,3.88,0);
    scene.add(ceilingFill);
  }

  // Windows and exterior light
  for (const z of [-5.8, -1.9, 2, 5.9]) addWindow(z);

  // Door
  addBox({ position:[9.6,1.58,8.73], size:[2.26,3.16,0.22], color:0x304958, radius:0.07, roughness:0.52, collider:true });
  addBox({ position:[9.6,1.62,8.59], size:[1.94,2.84,0.08], color:0x8d6548, radius:0.045, roughness:0.55 });
  addBox({ position:[9.6,2.34,8.53], size:[1.55,0.82,0.035], color:0x85aec0, radius:0.03, roughness:0.14, metalness:0.05, transparent:true, opacity:0.72 });
  addCylinder({ position:[10.34,1.42,8.47], radius:0.075, height:0.12, color:0xd8b661, rotation:[Math.PI/2,0,0], metalness:0.72, roughness:0.24 });

  // Desks and chairs
  const deskXs = [-7.1, -2.4, 2.4, 7.1];
  const deskZs = [-3.5, -0.5, 2.5, 5.5];
  for (const z of deskZs) {
    for (const x of deskXs) {
      addDesk(x, z);
    }
  }
  deskZs.forEach((z, row) => {
    addGroupMarker(row * 2 + 1, -5.7, z);
    addGroupMarker(row * 2 + 2, 5.7, z);
  });

  addStorageWall();
  addScienceDisplay();
  addPlant(-10.65, -7.2, 0.9);
  addPlant(10.65, 7.5, 0.78);

  // Posters
  addPoster(11.84, 2.55, -4.8, -Math.PI/2, "ASK\nWHY");
  addPoster(11.84, 2.55, 0, -Math.PI/2, "TEST\nIDEAS");
  addPoster(11.84, 2.55, 4.8, -Math.PI/2, "EXPLAIN\nEVIDENCE");

  // Decorative clock
  addClock();

  updateBoard();
}

function addDesk(x, z) {
  // Warm laminate top with a softly bevelled edge and powder-coated steel frame.
  addBox({ position:[x,0.84,z], size:[2.28,0.17,1.1], color:0xb98252, radius:0.065, roughness:0.46, collider:true });
  addBox({ position:[x,0.72,z], size:[1.84,0.09,0.08], color:0x3b4d57, radius:0.025, roughness:0.38, metalness:0.48 });
  for (const dx of [-0.9,0.9]) {
    for (const dz of [-0.38,0.38]) {
      addCylinder({ position:[x+dx,0.4,z+dz], radius:0.052, height:0.79, color:0x344650, roughness:0.36, metalness:0.52 });
      addCylinder({ position:[x+dx,0.045,z+dz], radius:0.072, height:0.035, color:0x1f2930, roughness:0.72, metalness:0.08 });
    }
  }

  // Moulded chair with curved-looking rounded seat and back.
  addBox({ position:[x,0.5,z+1.05], size:[1.16,0.15,0.94], color:0x3f718d, radius:0.07, roughness:0.48, collider:true });
  addBox({ position:[x,1.04,z+1.44], size:[1.16,0.92,0.14], color:0x467c98, radius:0.07, roughness:0.45, collider:true });
  addBox({ position:[x,0.58,z+1.35], size:[0.9,0.055,0.055], color:0x32444e, radius:0.02, metalness:0.45 });
  for (const dx of [-0.45,0.45]) {
    addCylinder({ position:[x+dx,0.24,z+0.86], radius:0.042, height:0.48, color:0x344650, roughness:0.36, metalness:0.52 });
    addCylinder({ position:[x+dx,0.24,z+1.28], radius:0.042, height:0.48, color:0x344650, roughness:0.36, metalness:0.52 });
  }

  // A restrained set of school objects makes repeated desks feel lived in.
  const propVariant = Math.abs(Math.round(x * 10 + z * 10)) % 4;
  if (propVariant === 0) {
    addBox({ position:[x-0.35,0.955,z], size:[0.58,0.045,0.78], color:0x2f5e8c, radius:0.025, roughness:0.58 });
    addBox({ position:[x-0.35,0.982,z], size:[0.5,0.018,0.69], color:0xf2ead8, radius:0.012, roughness:0.8 });
  } else if (propVariant === 1) {
    addBox({ position:[x+0.28,0.955,z], size:[0.72,0.055,0.5], color:0x253743, radius:0.035, roughness:0.32, metalness:0.12 });
    addBox({ position:[x+0.28,0.988,z-0.01], size:[0.63,0.012,0.41], color:0x6fa4be, radius:0.01, emissive:0x6fa4be, emissiveIntensity:0.15 });
  }
}

function addWindow(z) {
  const viewTexture = canvasTexture(700, 520, (ctx, canvas) => {
    const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
    sky.addColorStop(0, "#79b8dc");
    sky.addColorStop(0.62, "#c9e2ec");
    sky.addColorStop(1, "#e7d9bd");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(255,255,255,.72)";
    for (const cloud of [[105,100,86],[410,78,110],[590,150,74]]) {
      ctx.beginPath();
      ctx.ellipse(cloud[0],cloud[1],cloud[2],cloud[2]*0.28,0,0,Math.PI*2);
      ctx.fill();
    }
    ctx.fillStyle = "#6e91a0";
    const buildings = [[20,285,95,235],[130,330,80,190],[225,260,110,260],[350,315,82,205],[450,235,95,285],[565,300,115,220]];
    buildings.forEach(([x,y,w,h],index) => {
      ctx.fillStyle = index % 2 ? "#7698a6" : "#587d8d";
      ctx.fillRect(x,y,w,h);
      ctx.fillStyle = "rgba(230,241,224,.52)";
      for (let wy=y+18;wy<canvas.height-15;wy+=34) for(let wx=x+14;wx<x+w-10;wx+=28) ctx.fillRect(wx,wy,10,15);
    });
    ctx.fillStyle = "#47735d";
    ctx.beginPath();
    ctx.moveTo(0,455);
    for(let x=0;x<=canvas.width;x+=36) ctx.lineTo(x,430-Math.sin(x*.08)*28);
    ctx.lineTo(canvas.width,canvas.height);ctx.lineTo(0,canvas.height);ctx.fill();
  });
  const view = new THREE.Mesh(
    new THREE.PlaneGeometry(2.96,2.3),
    new THREE.MeshBasicMaterial({ map:viewTexture, side:THREE.DoubleSide })
  );
  view.position.set(-11.7,2.3,z);
  view.rotation.y = Math.PI/2;
  scene.add(view);

  addBox({ position:[-11.62,3.57,z], size:[0.13,0.12,3.2], color:0x304957, radius:0.025, metalness:0.35, roughness:0.42 });
  addBox({ position:[-11.62,1.03,z], size:[0.13,0.12,3.2], color:0x304957, radius:0.025, metalness:0.35, roughness:0.42 });
  addBox({ position:[-11.62,2.3,z-1.54], size:[0.13,2.65,0.12], color:0x304957, radius:0.025, metalness:0.35, roughness:0.42 });
  addBox({ position:[-11.62,2.3,z+1.54], size:[0.13,2.65,0.12], color:0x304957, radius:0.025, metalness:0.35, roughness:0.42 });
  addBox({ position:[-11.6,2.3,z], size:[0.14,0.075,3.05], color:0x56707c, radius:0.02, metalness:0.42, roughness:0.38 });
  addBox({ position:[-11.59,2.3,z], size:[0.025,2.45,2.98], color:0xbfe3ef, roughness:0.08, metalness:0.03, transparent:true, opacity:0.18, cast:false });
}

function addStorageWall() {
  for (const x of [-7.6,-5.2,-2.8,-0.4,2]) {
    addBox({ position:[x,0.66,8.48], size:[2.22,1.22,0.72], color:0xe3ddd0, radius:0.07, roughness:0.74, collider:true });
    addBox({ position:[x,1.3,8.48], size:[2.28,0.1,0.78], color:0xa97b54, radius:0.04, roughness:0.48 });
    addBox({ position:[x-0.53,0.68,8.095], size:[1.04,1.04,0.035], color:0xc8d5d2, radius:0.04, roughness:0.69 });
    addBox({ position:[x+0.53,0.68,8.095], size:[1.04,1.04,0.035], color:0xd6cfbf, radius:0.04, roughness:0.69 });
    addCylinder({ position:[x-0.08,0.68,8.04], radius:0.025, height:0.16, color:0x6f7f85, rotation:[Math.PI/2,0,0], metalness:0.6 });
    addCylinder({ position:[x+0.08,0.68,8.04], radius:0.025, height:0.16, color:0x6f7f85, rotation:[Math.PI/2,0,0], metalness:0.6 });
  }
  // Books and labelled storage trays along the counter.
  const bookColours = [0x3e7294,0xcc765e,0x6c8e68,0xd3a956,0x7b6898];
  for(let index=0;index<10;index+=1) {
    addBox({ position:[-8.4+index*.38,1.48,8.45], size:[0.12,0.34+((index%3)*.04),0.46], color:bookColours[index%bookColours.length], radius:0.018, roughness:0.58 });
  }
}

function addScienceDisplay() {
  addBox({ position:[10.95,0.72,-5.45], size:[0.72,1.34,3.15], color:0x3e5964, radius:0.08, roughness:0.62, collider:true });
  addBox({ position:[10.86,1.43,-5.45], size:[0.94,0.13,3.35], color:0x9a714e, radius:0.055, roughness:0.44 });
  for (const z of [-6.45,-5.45,-4.45]) {
    addBox({ position:[10.51,0.72,z], size:[0.035,1.05,0.82], color:0xb9c8c8, radius:0.035, roughness:0.64 });
  }
  // Glassware catches the warm room lighting without external model assets.
  for (const [z,height,colour] of [[-6.25,.52,0x64b3c4],[-5.5,.64,0xd7a35d],[-4.75,.44,0x79ad7b]]) {
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15,0.2,height,24,1,true),
      new THREE.MeshPhysicalMaterial({ color:0xd9f2f4, roughness:0.08, transmission:0.35, transparent:true, opacity:0.56, side:THREE.DoubleSide })
    );
    glass.position.set(10.82,1.52+height/2,z);
    glass.castShadow = true;
    scene.add(glass);
    const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.145,0.19,height*.42,24), material(colour,0.3,0.02,{transparent:true,opacity:.78}));
    liquid.position.set(10.82,1.5+height*.21,z);
    scene.add(liquid);
  }

  const atoms = [[9.55,2.5,-6.5,0xcf655b],[10.2,2.86,-6.18,0x4b85b8],[9.75,3.2,-5.62,0xe4b84e],[10.45,2.55,-5.35,0x62a77c]];
  atoms.forEach(([x,y,z,colour]) => {
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(.14,18,12),material(colour,.38,.08));
    sphere.position.set(x,y,z);sphere.castShadow=true;scene.add(sphere);
  });
  addBond(new THREE.Vector3(9.55,2.5,-6.5),new THREE.Vector3(10.2,2.86,-6.18));
  addBond(new THREE.Vector3(10.2,2.86,-6.18),new THREE.Vector3(9.75,3.2,-5.62));
  addBond(new THREE.Vector3(9.75,3.2,-5.62),new THREE.Vector3(10.45,2.55,-5.35));
}

function addBond(start, end) {
  const direction = end.clone().sub(start);
  const bond = new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,direction.length(),10),material(0xb6c1c4,.42,.36));
  bond.position.copy(start).add(end).multiplyScalar(.5);
  bond.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction.clone().normalize());
  bond.castShadow=true;scene.add(bond);
}

function addPlant(x, z, scale = 1) {
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(.28*scale,.22*scale,.48*scale,24),material(0xa96f4f,.62,.03));
  pot.position.set(x,.24*scale,z);pot.castShadow=true;scene.add(pot);
  for(let index=0;index<8;index+=1) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(.22*scale,16,10),material(index%2?0x4d8b63:0x6ca06e,.68,.01));
    leaf.scale.set(.52,1.55,.34);
    leaf.position.set(x+Math.sin(index*.9)*.18*scale,.65*scale+(index%3)*.16*scale,z+Math.cos(index*.9)*.18*scale);
    leaf.rotation.z = Math.sin(index)*.55;
    leaf.rotation.x = Math.cos(index)*.45;
    leaf.castShadow=true;scene.add(leaf);
  }
}

function addClock() {
  const faceTexture = canvasTexture(512,512,(ctx,canvas) => {
    ctx.fillStyle="#f8f4e9";ctx.beginPath();ctx.arc(256,256,232,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle="#28414f";ctx.lineWidth=12;ctx.stroke();
    ctx.fillStyle="#28414f";ctx.textAlign="center";ctx.textBaseline="middle";ctx.font="bold 32px Arial";
    for(let hour=1;hour<=12;hour+=1){const angle=hour/12*Math.PI*2-Math.PI/2;ctx.fillText(String(hour),256+Math.cos(angle)*178,256+Math.sin(angle)*178)}
    ctx.strokeStyle="#263b47";ctx.lineCap="round";ctx.lineWidth=14;ctx.beginPath();ctx.moveTo(256,256);ctx.lineTo(256,145);ctx.stroke();
    ctx.strokeStyle="#c66b4d";ctx.lineWidth=10;ctx.beginPath();ctx.moveTo(256,256);ctx.lineTo(348,276);ctx.stroke();
    ctx.fillStyle="#263b47";ctx.beginPath();ctx.arc(256,256,15,0,Math.PI*2);ctx.fill();
  });
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(.5,.5,.12,48),material(0x203541,.38,.34));
  rim.rotation.x=Math.PI/2;rim.position.set(8.35,3.25,-8.72);rim.castShadow=true;scene.add(rim);
  const face = new THREE.Mesh(new THREE.CircleGeometry(.45,48),new THREE.MeshStandardMaterial({map:faceTexture,roughness:.5}));
  face.position.set(8.35,3.25,-8.645);scene.add(face);
}

function addPoster(x, y, z, rotY, text) {
  const posterIndex = text.startsWith("ASK") ? 0 : text.startsWith("TEST") ? 1 : 2;
  const palettes = [
    ["#214c68","#65a8b9","#f2c96e"],
    ["#3b526f","#8f7ab5","#efb26b"],
    ["#315c52","#6eaa81","#e4c268"]
  ];
  const [dark,accent,gold] = palettes[posterIndex];
  const texture = canvasTexture(700,920,(ctx,canvas) => {
    const background = ctx.createLinearGradient(0,0,canvas.width,canvas.height);
    background.addColorStop(0,"#fffdf7");background.addColorStop(1,"#edf3f0");
    ctx.fillStyle=background;ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle=dark;ctx.fillRect(0,0,canvas.width,132);
    ctx.fillStyle=accent;ctx.fillRect(0,132,canvas.width,14);
    ctx.fillStyle="rgba(255,255,255,.08)";
    for(let index=0;index<14;index+=1){ctx.beginPath();ctx.arc(60+index*70,72+(index%2)*20,34,0,Math.PI*2);ctx.fill()}
    ctx.fillStyle=dark;ctx.textAlign="center";ctx.font="bold 96px Arial";
    text.split("\n").forEach((line,index)=>ctx.fillText(line,350,370+index*116));
    ctx.strokeStyle=accent;ctx.lineWidth=16;ctx.lineCap="round";
    if(posterIndex===0){
      ctx.beginPath();ctx.arc(350,685,92,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.moveTo(417,752);ctx.lineTo(493,826);ctx.stroke();
      ctx.fillStyle=gold;ctx.beginPath();ctx.arc(350,685,26,0,Math.PI*2);ctx.fill();
    } else if(posterIndex===1){
      ctx.beginPath();ctx.moveTo(170,780);ctx.bezierCurveTo(240,600,320,825,385,665);ctx.bezierCurveTo(430,565,470,750,540,620);ctx.stroke();
      ctx.fillStyle=gold;for(const point of [[170,780],[385,665],[540,620]]){ctx.beginPath();ctx.arc(point[0],point[1],20,0,Math.PI*2);ctx.fill()}
    } else {
      const nodes=[[210,710],[350,620],[490,710],[350,805]];
      ctx.beginPath();nodes.forEach((node,index)=>index?ctx.lineTo(...node):ctx.moveTo(...node));ctx.closePath();ctx.stroke();
      ctx.fillStyle=gold;nodes.forEach(node=>{ctx.beginPath();ctx.arc(node[0],node[1],26,0,Math.PI*2);ctx.fill()});
    }
    ctx.fillStyle=dark;ctx.font="bold 25px Arial";ctx.letterSpacing="4px";ctx.fillText("THINK  •  INVESTIGATE  •  EXPLAIN",350,875);
  });
  addBox({ position:[x-0.075,y,z], size:[0.11,2.62,1.98], color:0x263b47, radius:0.055, roughness:0.46, metalness:0.25 });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.82,2.46),
    new THREE.MeshStandardMaterial({ map:texture, roughness:0.62, side:THREE.DoubleSide })
  );
  mesh.position.set(x-0.14,y,z);
  mesh.rotation.y = rotY;
  mesh.castShadow = true;
  scene.add(mesh);
}

function addGroupMarker(groupNumber, x, z) {
  const colours = ["#3975a6","#765aa4","#2f826f","#ac633e","#367d91","#925170","#667d39","#5062a0"];
  const accent = colours[groupNumber-1];
  const texture = canvasTexture(520,210,(ctx) => {
    const gradient=ctx.createLinearGradient(0,0,520,210);gradient.addColorStop(0,"#132b3b");gradient.addColorStop(1,"#244a5f");
    ctx.fillStyle=gradient;ctx.roundRect(8,8,504,194,34);ctx.fill();
    ctx.strokeStyle=accent;ctx.lineWidth=14;ctx.stroke();
    ctx.fillStyle="#ffffff";ctx.font="bold 76px Arial";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(`GROUP ${groupNumber}`,260,105);
  });
  addCylinder({ position:[x,1.08,z-.45], radius:.035, height:.55, color:0x485961, metalness:.5, roughness:.38 });
  addCylinder({ position:[x,.82,z-.45], radius:.2, height:.035, color:0x344650, metalness:.42, roughness:.45 });
  const marker = new THREE.Mesh(
    new RoundedBoxGeometry(1.62,.64,.065,3,.05),
    new THREE.MeshStandardMaterial({ map:texture, roughness:.42, metalness:.12 })
  );
  marker.position.set(x,1.38,z-.45);
  marker.castShadow=true;
  scene.add(marker);
}

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, bullet = false) {
  const words = text.split(" ");
  let line = "";
  let currentY = y;
  for (let n = 0; n < words.length; n++) {
    const testLine = line + words[n] + " ";
    if (ctx.measureText(testLine).width > maxWidth && n > 0) {
      ctx.fillText((bullet && currentY === y ? "• " : "  ") + line.trim(), x, currentY);
      line = words[n] + " ";
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  ctx.fillText((bullet && currentY === y ? "• " : "  ") + line.trim(), x, currentY);
  return currentY + lineHeight;
}

function drawSlideToCanvas(slide) {
  const canvas = boardTexture.image;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createLinearGradient(0,0,1600,900);
  gradient.addColorStop(0, "#fbfaf5");
  gradient.addColorStop(.62, "#f4f7f6");
  gradient.addColorStop(1, "#e8f0f3");
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,1600,900);

  ctx.fillStyle="#2c617b";ctx.fillRect(0,0,28,900);
  ctx.fillStyle="#dfa74b";ctx.fillRect(28,0,10,900);
  ctx.fillStyle="rgba(44,97,123,.045)";
  for(let x=80;x<1600;x+=92)for(let y=40;y<900;y+=92){ctx.beginPath();ctx.arc(x,y,3,0,Math.PI*2);ctx.fill()}

  ctx.fillStyle = "#274e65";
  ctx.roundRect(86,52,510,58,29);ctx.fill();
  ctx.fillStyle="#dfa74b";ctx.beginPath();ctx.arc(118,81,15,0,Math.PI*2);ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 22px Arial";
  ctx.letterSpacing = "2px";
  ctx.fillText("VIRTUAL SCIENCE CLASSROOM", 150, 89);

  ctx.fillStyle="#274e65";ctx.beginPath();ctx.arc(1490,82,44,0,Math.PI*2);ctx.fill();
  ctx.fillStyle="#ffffff";ctx.font="bold 27px Arial";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(String(state.slideIndex+1).padStart(2,"0"),1490,83);
  ctx.textAlign="left";ctx.textBaseline="alphabetic";

  ctx.fillStyle = "#172f42";
  ctx.font = "bold 64px Arial";
  let y = wrapText(ctx, slide.title, 92, 205, 1360, 74, false) + 18;
  ctx.fillStyle="#dfa74b";ctx.roundRect(92,y-18,124,8,4);ctx.fill();

  if (slide.bullets) {
    ctx.font = "34px Arial";
    slide.bullets.forEach((bullet,index) => {
      const cardY=y+18;
      ctx.fillStyle=index%2?"rgba(44,97,123,.055)":"rgba(255,255,255,.72)";
      ctx.roundRect(92,cardY,1380,128,22);ctx.fill();
      ctx.strokeStyle="rgba(44,97,123,.1)";ctx.lineWidth=2;ctx.stroke();
      ctx.fillStyle=index===0?"#2c617b":index===1?"#4d8174":"#a36d39";
      ctx.beginPath();ctx.arc(142,cardY+64,23,0,Math.PI*2);ctx.fill();
      ctx.fillStyle="#ffffff";ctx.font="bold 24px Arial";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(String(index+1),142,cardY+65);
      ctx.textAlign="left";ctx.textBaseline="alphabetic";ctx.fillStyle="#263e50";ctx.font="34px Arial";
      wrapText(ctx,bullet,190,cardY+54,1210,43,false);
      y=cardY+128;
    });
  }

  if (slide.question) {
    const questionGradient=ctx.createLinearGradient(92,300,1480,660);questionGradient.addColorStop(0,"#fff2d6");questionGradient.addColorStop(1,"#f7e2b9");
    ctx.fillStyle=questionGradient;
    roundRect(ctx, 92, 300, 1380, 330, 30);
    ctx.fill();
    ctx.strokeStyle="#dfa74b";ctx.lineWidth=5;ctx.stroke();
    ctx.fillStyle="#a36b2b";ctx.font="bold 23px Arial";ctx.letterSpacing="3px";ctx.fillText("CHECK FOR UNDERSTANDING",142,370);
    ctx.fillStyle = "#593d20";
    ctx.font = "bold 43px Arial";
    wrapText(ctx, slide.question, 142, 445, 1260, 60, false);
    ctx.fillStyle="#dfa74b";ctx.beginPath();ctx.arc(1360,555,52,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#fff";ctx.font="bold 58px Arial";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText("?",1360,557);ctx.textAlign="left";ctx.textBaseline="alphabetic";
  }

  if(!slide.question) {
    ctx.fillStyle="rgba(44,97,123,.08)";ctx.roundRect(1220,735,252,70,20);ctx.fill();
    ctx.fillStyle="#2c617b";ctx.font="bold 21px Arial";ctx.letterSpacing="2px";ctx.fillText("OBSERVE  •  EXPLAIN",1250,779);
  }

  ctx.fillStyle = "#617585";
  ctx.font = "23px Arial";
  ctx.fillText(slide.footer || "", 92, 842);
  ctx.fillStyle="#2c617b";ctx.roundRect(92,858,1380,3,1.5);ctx.fill();
  boardTexture.needsUpdate = true;
}

function updateBoard() {
  drawSlideToCanvas(slides[state.slideIndex]);
  ui.slideCounter.textContent = `${state.slideIndex + 1} / ${slides.length}`;
  ui.modalCounter.textContent = `${state.slideIndex + 1} / ${slides.length}`;
  renderLargeSlide();
}

function renderLargeSlide() {
  const slide = slides[state.slideIndex];
  const body = slide.question
    ? `<div class="question">${escapeHtml(slide.question)}</div>`
    : `<ul>${slide.bullets.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
  ui.largeSlide.innerHTML = `
    <article class="slide-render">
      <div class="slide-number">VIRTUAL SCIENCE CLASSROOM • SLIDE ${state.slideIndex + 1}</div>
      <h2>${escapeHtml(slide.title)}</h2>
      ${body}
      <footer>${escapeHtml(slide.footer || "")}</footer>
    </article>`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;");
}

function createAvatar(player) {
  if (player.id === state.me?.id) return;
  const group = new THREE.Group();
  const detail = new THREE.Group();
  const groupColours = [0x3975a6,0x765aa4,0x2f826f,0xac633e,0x367d91,0x925170,0x667d39,0x5062a0];
  const accent = groupColours[(player.groupNumber || 1) - 1];
  const nameHash = [...player.name].reduce((total,char)=>total+char.charCodeAt(0),0);
  const skinTones = [0xf1c7a5,0xe7b58c,0xd89b72,0xbd7e59,0x8f5a3d];
  const hairColours = [0x221d1a,0x34251f,0x4a352a,0x171b20,0x60422e];
  const skin = skinTones[nameHash % skinTones.length];
  const hairColour = hairColours[(nameHash * 3) % hairColours.length];

  // Trousers, legs and shoes create a grounded human silhouette.
  const trousers = new THREE.Mesh(new RoundedBoxGeometry(.56,.38,.34,3,.09),material(0x263b4c,.62,.04));
  trousers.position.y=.78;trousers.castShadow=true;detail.add(trousers);
  for(const side of [-1,1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(.105,.095,.58,12),material(0x253949,.68,.03));
    leg.position.set(side*.17,.42,0);leg.castShadow=true;detail.add(leg);
    const shoe = new THREE.Mesh(new RoundedBoxGeometry(.23,.12,.4,3,.055),material(0x19232a,.42,.1));
    shoe.position.set(side*.17,.1,-.065);shoe.castShadow=true;detail.add(shoe);
  }

  const bodyColour = player.role === "teacher" ? 0x344f68 : 0xf3f5f4;
  const torso = new THREE.Mesh(new RoundedBoxGeometry(.68,.82,.36,4,.13),material(bodyColour,.55,.03));
  torso.position.y=1.18;torso.castShadow=true;detail.add(torso);
  if(player.role !== "teacher") {
    const collarLeft = new THREE.Mesh(new THREE.ConeGeometry(.12,.23,3),material(0xd7e2e3,.64,.02));
    collarLeft.position.set(-.1,1.51,-.205);collarLeft.rotation.z=-.25;detail.add(collarLeft);
    const collarRight = collarLeft.clone();collarRight.position.x=.1;collarRight.rotation.z=.25;detail.add(collarRight);
    const tie = new THREE.Mesh(new THREE.ConeGeometry(.065,.35,4),material(accent,.42,.08));
    tie.position.set(0,1.3,-.235);tie.rotation.z=Math.PI;detail.add(tie);
  } else {
    const lapelLeft = new THREE.Mesh(new THREE.ConeGeometry(.12,.34,3),material(0x49677d,.48,.05));
    lapelLeft.position.set(-.12,1.34,-.215);lapelLeft.rotation.z=-.2;detail.add(lapelLeft);
    const lapelRight=lapelLeft.clone();lapelRight.position.x=.12;lapelRight.rotation.z=.2;detail.add(lapelRight);
  }

  for(const side of [-1,1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(.095,.48,4,9),material(bodyColour,.58,.02));
    arm.position.set(side*.42,1.18,0);arm.rotation.z=side*.08;arm.castShadow=true;detail.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(.105,14,10),material(skin,.72,.01));
    hand.position.set(side*.445,.86,-.005);hand.castShadow=true;detail.add(hand);
  }

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(.11,.12,.16,14),material(skin,.72,.01));
  neck.position.y=1.64;detail.add(neck);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.265, 24, 18),
    material(skin,.7,.01)
  );
  head.position.y = 1.83;
  head.scale.set(.92,1.08,.92);
  head.castShadow = true;
  detail.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.274, 24, 14, 0, Math.PI*2, 0, Math.PI/2),
    material(hairColour,.8,.01)
  );
  hair.position.y = 1.92;
  hair.scale.set(.94,1.04,.94);
  hair.castShadow=true;
  detail.add(hair);

  for(const side of [-1,1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.026,10,8),material(0x1d2529,.4,.02));
    eye.position.set(side*.086,1.85,-.237);detail.add(eye);
    const brow = new THREE.Mesh(new RoundedBoxGeometry(.075,.018,.018,2,.006),material(hairColour,.75,.01));
    brow.position.set(side*.086,1.91,-.248);brow.rotation.z=side*.04;detail.add(brow);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(.055,.009,6,18,Math.PI),material(0x8f4e45,.55,.01));
  smile.position.set(0,1.77,-.252);smile.rotation.set(Math.PI,0,0);detail.add(smile);

  const badge = new THREE.Mesh(new THREE.CylinderGeometry(.055,.055,.015,18),material(accent,.38,.12));
  badge.position.set(.23,1.28,-.2);badge.rotation.x=Math.PI/2;detail.add(badge);

  // Beyond seven metres, switch to a clean three-mesh silhouette to keep 40-player rooms smooth.
  const silhouette = new THREE.Group();
  const simpleBody = new THREE.Mesh(new THREE.CapsuleGeometry(.29,.82,5,10),material(bodyColour,.62,.03));
  simpleBody.position.y=1.02;simpleBody.castShadow=true;silhouette.add(simpleBody);
  const simpleHead = new THREE.Mesh(new THREE.SphereGeometry(.255,14,10),material(skin,.72,.01));
  simpleHead.position.y=1.78;simpleHead.castShadow=true;silhouette.add(simpleHead);
  const simpleAccent = new THREE.Mesh(new RoundedBoxGeometry(.46,.12,.32,2,.04),material(accent,.48,.05));
  simpleAccent.position.set(0,1.34,-.08);silhouette.add(simpleAccent);
  const avatarLod = new THREE.LOD();
  avatarLod.addLevel(detail,0);
  avatarLod.addLevel(silhouette,7);
  group.add(avatarLod);

  const label = makeNameSprite(
    player.role === "teacher" ? `${player.name}  •  TEACHER` : `${player.name}  •  GROUP ${player.groupNumber || "?"}`,
    player.role === "teacher" ? "#c67259" : `#${new THREE.Color(accent).getHexString()}`
  );
  label.position.set(0,2.42,0);
  group.add(label);

  const handBadge = makeStatusSprite("✋", "HAND RAISED", "#e4ad49");
  const helpBadge = makeStatusSprite("!", "NEEDS HELP", "#d96666");
  handBadge.position.set(0,2.78,0);helpBadge.position.set(0,2.78,0);
  group.add(handBadge,helpBadge);
  group.userData.handBadge=handBadge;
  group.userData.helpBadge=helpBadge;
  group.userData.targetPosition=new THREE.Vector3(player.x,0,player.z);
  group.userData.targetYaw=player.yaw||0;

  group.position.set(player.x, 0, player.z);
  group.rotation.y = player.yaw || 0;
  updateAvatarStatus(player,group);
  scene.add(group);
  state.avatars.set(player.id, group);
}

function makeNameSprite(text, accent = "#6b9ed1") {
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 132;
  const ctx = canvas.getContext("2d");
  const background=ctx.createLinearGradient(0,0,720,132);background.addColorStop(0,"rgba(8,22,33,.9)");background.addColorStop(1,"rgba(19,43,58,.88)");
  ctx.fillStyle=background;
  ctx.roundRect(10,10,700,112,30);
  ctx.fill();
  ctx.strokeStyle=accent;ctx.lineWidth=6;ctx.stroke();
  ctx.fillStyle=accent;ctx.roundRect(28,40,14,52,7);ctx.fill();
  ctx.fillStyle = "#ffffff";
  let fontSize=38;
  ctx.font = `bold ${fontSize}px Arial`;
  while(ctx.measureText(text).width>620&&fontSize>26){fontSize-=2;ctx.font=`bold ${fontSize}px Arial`;}
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text,376,66);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map:texture, transparent:true }));
  sprite.scale.set(2.75,.505,1);
  return sprite;
}

function makeStatusSprite(icon, text, colour) {
  const texture=canvasTexture(560,120,(ctx)=>{
    ctx.fillStyle="rgba(12,27,38,.94)";ctx.roundRect(8,8,544,104,30);ctx.fill();
    ctx.strokeStyle=colour;ctx.lineWidth=7;ctx.stroke();
    ctx.fillStyle=colour;ctx.beginPath();ctx.arc(66,60,34,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#fff";ctx.font="bold 34px Arial";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(icon,66,60);
    ctx.textAlign="left";ctx.font="bold 30px Arial";ctx.fillText(text,118,61);
  });
  const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthTest:false}));
  sprite.scale.set(2.15,.46,1);sprite.visible=false;return sprite;
}

function updateAvatarStatus(player, avatar) {
  if(!avatar?.userData)return;
  if(avatar.userData.handBadge)avatar.userData.handBadge.visible=player.signal==="hand";
  if(avatar.userData.helpBadge)avatar.userData.helpBadge.visible=player.signal==="help";
}

function removeAvatar(id) {
  const avatar = state.avatars.get(id);
  if (!avatar) return;
  scene.remove(avatar);
  avatar.traverse(obj => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material?.map) obj.material.map.dispose();
    if (obj.material) obj.material.dispose();
  });
  state.avatars.delete(id);
}

function rebuildParticipants(players) {
  state.players.clear();
  for (const player of players) state.players.set(player.id, player);
  const currentPlayer = state.me && state.players.get(state.me.id);
  if (currentPlayer) Object.assign(state.me, currentPlayer);

  for (const [id] of state.avatars) {
    if (!state.players.has(id)) removeAvatar(id);
  }
  for (const player of state.players.values()) {
    if (player.id === state.me?.id) continue;
    if (!state.avatars.has(player.id)) createAvatar(player);
    const avatar = state.avatars.get(player.id);
    if (avatar) {
      const nextPosition = new THREE.Vector3(player.x,0,player.z);
      if(avatar.position.distanceTo(nextPosition)>3)avatar.position.copy(nextPosition);
      avatar.userData.targetPosition=nextPosition;
      avatar.userData.targetYaw=player.yaw||0;
      updateAvatarStatus(player,avatar);
      avatar.traverse(object => {
        if (object.material) {
          object.material.transparent = object.isSprite || player.connected === false;
          object.material.opacity = player.connected === false ? 0.38 : 1;
        }
      });
    }
  }

  const sorted = [...state.players.values()].sort((a,b) => {
    if (a.role !== b.role) return a.role === "teacher" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  ui.participantCount.textContent = `${sorted.length} participant${sorted.length === 1 ? "" : "s"}`;
  ui.participantList.innerHTML = sorted.map(p => `
    <div class="person-row">
      <span>${escapeHtml(p.name)}${p.id === state.me?.id ? " (you)" : ""}
        ${p.signal === "hand" ? '<span class="mini-status">✋</span>' : ""}
        ${p.signal === "help" ? '<span class="mini-status help">🛟</span>' : ""}
      </span>
      <span class="person-role">${p.role === "student" ? `S${p.seatNumber} · G${p.groupNumber}` : "teacher"}</span>
    </div>`).join("");
  renderClassManagement();
}

function studentStatus(player) {
  if (player.signal === "help") return "🛟 Needs help";
  if (player.signal === "hand") return "✋ Hand raised";
  if (player.reaction) return reactionLabels[player.reaction] || player.reaction;
  return "Ready";
}

function renderClassManagement() {
  if (!state.joined) return;
  const students = [...state.players.values()].filter((player) => player.role === "student");
  const connectedStudents = students.filter((player) => player.connected !== false);
  const raised = students.filter((player) => player.signal === "hand").length;
  const help = students.filter((player) => player.signal === "help").length;
  const answered = students.filter((player) => player.pollAnswered).length;

  ui.studentActions.hidden = state.role !== "student";
  for (const button of document.querySelectorAll("[data-signal]")) {
    button.classList.toggle("active", state.me?.signal === button.dataset.signal);
  }
  for (const button of document.querySelectorAll("[data-reaction]")) {
    button.classList.toggle("active", state.me?.reaction === button.dataset.reaction);
  }

  const freezeText = state.movementLocked ? "Unfreeze movement" : "Freeze movement";
  ui.freezeMovement.textContent = freezeText;
  ui.dashboardFreeze.textContent = freezeText;
  renderStatusBanner();
  renderPoll();
  renderStationProgress();

  if (state.role !== "teacher") return;
  ui.dashboardMetrics.innerHTML = [
    [`${connectedStudents.length}/${students.length}`, "Students connected"],
    [raised, "Hands raised"],
    [help, "Need help"],
    [state.poll ? `${answered}/${students.length}` : "—", "Poll responses"]
  ].map(([value, label]) => `<div class="metric"><strong>${value}</strong><span>${label}</span></div>`).join("");

  const query = ui.studentSearch.value.trim().toLowerCase();
  const filtered = students
    .filter((player) => !query || player.name.toLowerCase().includes(query))
    .sort((a, b) => (a.seatNumber || 99) - (b.seatNumber || 99));
  ui.dashboardRoster.innerHTML = filtered.map((player) => `
    <tr class="${player.signal ? "attention-row" : ""} ${player.connected === false ? "offline-row" : ""}">
      <td><strong>${escapeHtml(player.name)}</strong></td>
      <td>${player.seatNumber || "—"}</td>
      <td>${player.groupNumber || "—"}</td>
      <td>${player.connected === false ? "Reconnecting…" : escapeHtml(studentStatus(player))}</td>
      <td>${state.poll ? (player.pollAnswered ? "Answered" : "Waiting") : "—"}</td>
      <td>${player.stationsCompleted?.length || 0}/3</td>
      <td>${player.participationScore || 0}</td>
      <td><button class="row-action" data-clear-player="${player.id}" title="Clear this student's signal">Clear</button></td>
    </tr>`).join("") || '<tr><td colspan="8" class="empty-state">No matching students</td></tr>';
}

function renderStatusBanner() {
  const messages = [];
  if (state.role === "student" && state.me?.seatNumber) {
    messages.push(`Seat ${state.me.seatNumber} · Group ${state.me.groupNumber}`);
  }
  if (state.movementLocked && state.role === "student") messages.push("Movement frozen by teacher");
  if (!state.socket?.connected) messages.push("Reconnecting… your seat and progress are reserved");
  if (state.interfaceOpen && !state.dashboardOpen && !state.modalOpen) messages.push("Interaction mode · press Tab to walk");
  ui.statusBanner.textContent = messages.join("  •  ");
  ui.statusBanner.classList.toggle("visible", messages.length > 0);
}

function renderPoll() {
  const poll = state.poll;
  ui.pollPanel.hidden = !poll;
  ui.dashboardClosePoll.hidden = !poll?.active;
  if (!poll) {
    ui.dashboardPollResults.innerHTML = '<p class="empty-state">No poll is running.</p>';
    return;
  }

  const studentCount = [...state.players.values()].filter((player) => player.role === "student").length;
  ui.pollQuestion.textContent = poll.question;
  ui.pollResponseCount.textContent = `${poll.responseCount}/${studentCount} responses`;
  ui.pollOptions.innerHTML = poll.options.map((option, index) => `
    <button data-poll-option="${index}" class="poll-option ${poll.selectedOption === index ? "selected" : ""}"
      ${state.role !== "student" || !poll.active ? "disabled" : ""}>
      <span>${String.fromCharCode(65 + index)}</span>${escapeHtml(option)}
    </button>`).join("");
  ui.closeActivePoll.hidden = state.role !== "teacher" || !poll.active;
  ui.pollResults.innerHTML = state.role === "teacher" || !poll.active
    ? buildPollResults(poll)
    : `<p class="poll-note">${poll.selectedOption === null ? "Choose one answer." : "Response recorded. You may change it while the poll is open."}</p>`;
  ui.dashboardPollResults.innerHTML = `
    <h4>${escapeHtml(poll.question)}</h4>
    ${buildPollResults(poll)}
    <p class="poll-note">${poll.active ? "Responses are open." : "Poll closed."}</p>`;
}

function buildPollResults(poll) {
  const total = Math.max(1, poll.responseCount);
  return `<div class="result-list">${poll.options.map((option, index) => {
    const count = poll.counts[index] || 0;
    const percent = Math.round((count / total) * 100);
    return `<div class="result-row">
      <div><span>${String.fromCharCode(65 + index)}. ${escapeHtml(option)}</span><strong>${count} · ${percent}%</strong></div>
      <div class="result-track"><i style="width:${percent}%"></i></div>
    </div>`;
  }).join("")}</div>`;
}

function setInterfaceMode(open) {
  state.interfaceOpen = open;
  if (open) {
    if (controls.isLocked) controls.unlock();
  } else if (!isCoarsePointer && state.joined && !state.modalOpen && !state.dashboardOpen && !state.groupOpen && !state.stationOpen) {
    controls.lock();
  }
  renderStatusBanner();
}

function openTeacherDashboard() {
  if (state.role !== "teacher") return;
  state.dashboardOpen = true;
  state.interfaceOpen = true;
  ui.teacherDashboard.classList.add("open");
  ui.pauseScreen.classList.remove("open");
  if (controls.isLocked) controls.unlock();
  renderClassManagement();
}

function closeTeacherDashboard() {
  state.dashboardOpen = false;
  ui.teacherDashboard.classList.remove("open");
  setInterfaceMode(false);
}

function teacherControl(action) {
  if (state.role === "teacher") state.socket.emit("teacher-control", action);
}

function openGroupWorkspace(requestedGroup) {
  const groupNumber = state.role === "teacher" ? Number(requestedGroup || ui.teacherGroupSelect.value) : state.me?.groupNumber;
  if (!groupNumber) return;
  state.activeGroup = groupNumber;
  state.groupOpen = true;
  state.interfaceOpen = true;
  state.groupWorkspace = { revision: 0, strokes: [], messages: [] };
  ui.workspaceTitle.textContent = `Group ${groupNumber} workspace`;
  ui.clearWhiteboard.hidden = state.role !== "teacher";
  ui.groupWorkspace.classList.add("open");
  ui.pauseScreen.classList.remove("open");
  if (controls.isLocked) controls.unlock();
  clearWhiteboardCanvas();
  renderGroupMessages();
  state.socket.emit("join-group-workspace", groupNumber);
}

function closeGroupWorkspace() {
  state.groupOpen = false;
  ui.groupWorkspace.classList.remove("open");
  if (state.dashboardOpen) {
    state.interfaceOpen = true;
  } else {
    setInterfaceMode(false);
  }
}

function clearWhiteboardCanvas() {
  const context = ui.groupWhiteboard.getContext("2d");
  context.fillStyle = "#fffdf7";
  context.fillRect(0, 0, ui.groupWhiteboard.width, ui.groupWhiteboard.height);
  context.strokeStyle = "rgba(24,50,75,0.07)";
  context.lineWidth = 1;
  for (let x = 0; x < ui.groupWhiteboard.width; x += 50) {
    context.beginPath(); context.moveTo(x, 0); context.lineTo(x, ui.groupWhiteboard.height); context.stroke();
  }
  for (let y = 0; y < ui.groupWhiteboard.height; y += 50) {
    context.beginPath(); context.moveTo(0, y); context.lineTo(ui.groupWhiteboard.width, y); context.stroke();
  }
}

function drawWhiteboardStroke(stroke) {
  const context = ui.groupWhiteboard.getContext("2d");
  context.strokeStyle = stroke.color;
  context.lineWidth = stroke.size;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  context.moveTo(stroke.x1 * ui.groupWhiteboard.width, stroke.y1 * ui.groupWhiteboard.height);
  context.lineTo(stroke.x2 * ui.groupWhiteboard.width, stroke.y2 * ui.groupWhiteboard.height);
  context.stroke();
}

function renderWhiteboard() {
  clearWhiteboardCanvas();
  for (const stroke of state.groupWorkspace.strokes || []) drawWhiteboardStroke(stroke);
}

function renderGroupMessages() {
  ui.groupMessages.innerHTML = (state.groupWorkspace.messages || []).map(entry => `
    <div class="group-message"><strong>${escapeHtml(entry.name)}${entry.role === "teacher" ? " · Teacher" : ""}</strong>
    <span>${escapeHtml(entry.message)}</span></div>`).join("") || '<p class="empty-state">No messages yet. Start by sharing your group’s first idea.</p>';
  ui.groupMessages.scrollTop = ui.groupMessages.scrollHeight;
}

function openScienceStations() {
  state.stationOpen = true;
  state.interfaceOpen = true;
  ui.scienceStations.classList.add("open");
  ui.pauseScreen.classList.remove("open");
  if (controls.isLocked) controls.unlock();
  renderStationProgress();
}

function closeScienceStations() {
  state.stationOpen = false;
  ui.scienceStations.classList.remove("open");
  setInterfaceMode(false);
}

function renderStationProgress() {
  const completed = state.me?.stationsCompleted || [];
  ui.stationProgress.innerHTML = ["particles", "circuits", "graphs"].map((station, index) => `
    <span class="${completed.includes(station) ? "complete" : ""}">${completed.includes(station) ? "✓" : index + 1} ${station[0].toUpperCase() + station.slice(1)}</span>`).join("");
}

function completeStation(station, feedbackElement) {
  feedbackElement.textContent = "Correct. Station completed and recorded for your teacher.";
  feedbackElement.className = "station-feedback success";
  if (state.role === "student" && !state.me?.stationsCompleted?.includes(station)) {
    state.socket.emit("station-complete", station);
  }
}

function drawParticleLab(now) {
  if (!state.stationOpen || !document.querySelector('[data-station-content="particles"]').classList.contains("active")) return;
  const canvas = ui.particleCanvas;
  const context = canvas.getContext("2d");
  const width = canvas.width;
  const height = canvas.height;
  context.clearRect(0, 0, width, height);
  const gradient = context.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, "#eef7ff");
  gradient.addColorStop(1, "#dceaf3");
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
  context.strokeStyle = "#48657c";
  context.lineWidth = 8;
  context.strokeRect(4, 4, width - 8, height - 8);

  const time = now / 1000;
  const energy = 0.35 + state.particleTemperature / 45;
  for (let index = 0; index < 36; index += 1) {
    let x;
    let y;
    if (state.particleState === "solid") {
      const column = index % 9;
      const row = Math.floor(index / 9);
      x = 85 + column * 67 + Math.sin(time * 7 * energy + index) * energy * 2.2;
      y = 145 + row * 67 + Math.cos(time * 6 * energy + index * 0.7) * energy * 2.2;
    } else if (state.particleState === "liquid") {
      const column = index % 9;
      const row = Math.floor(index / 9);
      x = 75 + column * 69 + Math.sin(time * energy + index * 1.7) * 18;
      y = 205 + row * 61 + Math.cos(time * energy * 0.8 + index) * 12;
    } else {
      x = 38 + ((index * 113 + time * 38 * energy * ((index % 3) + 1)) % (width - 76));
      y = 38 + ((index * 71 + time * 29 * energy * ((index % 4) + 1)) % (height - 76));
    }
    context.beginPath();
    context.arc(x, y, 16, 0, Math.PI * 2);
    context.fillStyle = "#4b8ec8";
    context.fill();
    context.strokeStyle = "#1f5e91";
    context.lineWidth = 3;
    context.stroke();
    context.beginPath();
    context.arc(x - 5, y - 6, 4, 0, Math.PI * 2);
    context.fillStyle = "rgba(255,255,255,0.72)";
    context.fill();
  }
}

function exportParticipationCsv() {
  if (state.role !== "teacher") return;
  const students = [...state.players.values()].filter(player => player.role === "student").sort((a, b) => a.seatNumber - b.seatNumber);
  const rows = [["Student", "Connected", "Seat", "Group", "Status", "Poll answered", "Stations completed", "Class chat messages", "Signals and reactions", "Poll responses", "Group messages", "Whiteboard strokes", "Participation score"]];
  for (const player of students) {
    rows.push([
      player.name,
      player.connected === false ? "No" : "Yes",
      player.seatNumber,
      player.groupNumber,
      studentStatus(player),
      player.pollAnswered ? "Yes" : "No",
      (player.stationsCompleted || []).join("; "),
      player.metrics?.chatMessages || 0,
      player.metrics?.signals || 0,
      player.metrics?.pollResponses || 0,
      player.metrics?.groupMessages || 0,
      player.metrics?.whiteboardStrokes || 0,
      player.participationScore || 0
    ]);
  }
  const csv = rows.map(row => row.map(value => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  link.download = `${state.room}-participation.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function connectToRoom() {
  const name = ui.nameInput.value.trim() || (document.querySelector('input[name="role"]:checked').value === "teacher" ? "Teacher" : "Student");
  const room = ui.roomInput.value.trim().toUpperCase() || "SCIENCE";
  const requestedRole = document.querySelector('input[name="role"]:checked').value;
  const storageKey = `virtual-classroom-session:${room}:${requestedRole}`;
  const storedToken = localStorage.getItem(storageKey);
  const sessionToken = storedToken || (crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`);

  ui.joinButton.disabled = true;
  ui.joinStatus.textContent = "Connecting to classroom…";

  state.sessionToken = sessionToken;
  state.joinCredentials = { name, room, role: requestedRole, sessionToken, storageKey };

  state.socket = io();
  bindSocketEvents();

  submitJoin(false);
}

function submitJoin(reconnecting) {
  if (!state.socket || !state.joinCredentials || state.rejoining) return;
  state.rejoining = reconnecting;
  const { storageKey, ...payload } = state.joinCredentials;
  state.socket.emit("join-room", payload, response => {
    state.rejoining = false;
    if (!response?.ok) {
      if (reconnecting) {
        ui.connectionLabel.textContent = "Reconnection failed";
        renderStatusBanner();
      } else {
        ui.joinStatus.textContent = response?.error || "Unable to join the classroom.";
        ui.joinButton.disabled = false;
        state.socket.disconnect();
      }
      return;
    }

    const oldId = state.me?.id;
    state.me = response.player;
    state.role = response.player.role;
    state.room = response.player.room;
    state.sessionToken = response.sessionToken || state.sessionToken;
    state.joinCredentials.sessionToken = state.sessionToken;
    localStorage.setItem(storageKey, state.sessionToken);
    state.slideIndex = response.state.slideIndex || 0;
    state.movementLocked = Boolean(response.state.movementLocked);
    state.poll = response.state.poll || null;
    state.joined = true;

    if (oldId && oldId !== state.me.id) removeAvatar(oldId);

    camera.position.set(response.player.x, 1.65, response.player.z);
    yaw = response.player.yaw ?? 0;
    camera.rotation.y = yaw;

    ui.joinScreen.classList.remove("open");
    ui.hud.hidden = false;
    ui.roomLabel.textContent = `Room ${state.room}`;
    ui.roleLabel.textContent = state.role;
    ui.teacherPanel.hidden = state.role !== "teacher";
    ui.studentActions.hidden = state.role !== "student";
    ui.modalPrev.hidden = state.role !== "teacher";
    ui.modalNext.hidden = state.role !== "teacher";
    ui.joinStatus.textContent = response.note || "";
    updateBoard();
    rebuildParticipants(response.state.players);
    ui.connectionLabel.textContent = "Connected";

    if (!isCoarsePointer && !state.interfaceOpen && !state.modalOpen) {
      controls.lock();
    }
  });
}

function bindSocketEvents() {
  state.socket.on("connect", () => {
    ui.connectionLabel.textContent = state.joined ? "Restoring session…" : "Connected";
    if (state.joined) submitJoin(true);
  });

  state.socket.on("disconnect", () => {
    ui.connectionLabel.textContent = "Reconnecting…";
    renderStatusBanner();
  });

  state.socket.on("connect_error", () => {
    ui.connectionLabel.textContent = "Connection unavailable";
    renderStatusBanner();
  });

  state.socket.on("room-state", room => {
    if (!room) return;
    state.slideIndex = room.slideIndex ?? state.slideIndex;
    state.movementLocked = Boolean(room.movementLocked);
    state.poll = room.poll || null;
    rebuildParticipants(room.players || []);
    updateBoard();
  });

  state.socket.on("player-joined", player => {
    state.players.set(player.id, player);
    if (!state.avatars.has(player.id)) createAvatar(player);
    rebuildParticipants([...state.players.values()]);
    addChatLine("System", `${player.name} joined the classroom.`);
  });

  state.socket.on("player-left", id => {
    const player = state.players.get(id);
    state.players.delete(id);
    removeAvatar(id);
    rebuildParticipants([...state.players.values()]);
    if (player) addChatLine("System", `${player.name} left the classroom.`);
  });

  state.socket.on("player-disconnected", id => {
    const player = state.players.get(id);
    if (player) player.connected = false;
    rebuildParticipants([...state.players.values()]);
  });

  state.socket.on("player-reconnected", payload => {
    if (!payload?.player) return;
    state.players.delete(payload.oldId);
    removeAvatar(payload.oldId);
    state.players.set(payload.player.id, payload.player);
    rebuildParticipants([...state.players.values()]);
    addChatLine("System", `${payload.player.name} reconnected.`);
  });

  state.socket.on("player-moved", move => {
    const player = state.players.get(move.id);
    if (player) Object.assign(player, move);
    const avatar = state.avatars.get(move.id);
    if (avatar) {
      avatar.userData.targetPosition = new THREE.Vector3(move.x,0,move.z);
      avatar.userData.targetYaw = move.yaw || 0;
    }
  });

  state.socket.on("slide-changed", index => {
    state.slideIndex = index;
    updateBoard();
  });

  state.socket.on("chat-message", payload => {
    addChatLine(payload.name, payload.message, payload.role);
  });

  state.socket.on("teacher-action", payload => {
    if (!payload) return;
    if (payload.action === "movement-lock") {
      state.movementLocked = Boolean(payload.locked);
      renderClassManagement();
      addChatLine("System", state.movementLocked ? "The teacher froze student movement." : "Student movement is available again.");
      return;
    }

    if (payload.position && state.role === "student") {
      camera.position.set(payload.position.x, 1.65, payload.position.z);
      yaw = payload.position.yaw ?? 0;
      pitch = 0;
      camera.rotation.set(pitch, yaw, 0, "YXZ");
    }
    if (payload.action === "return-seats") addChatLine("System", "You have been returned to your assigned seat.");
    if (payload.action === "focus-board") {
      camera.lookAt(0, 2.3, -8.5);
      yaw = camera.rotation.y;
      pitch = camera.rotation.x;
      openSlide();
    }
  });

  state.socket.on("group-workspace-state", workspace => {
    if (!workspace || workspace.groupNumber !== state.activeGroup) return;
    state.groupWorkspace = workspace;
    renderWhiteboard();
    renderGroupMessages();
  });

  state.socket.on("group-whiteboard-stroke", payload => {
    if (!payload || payload.groupNumber !== state.activeGroup) return;
    state.groupWorkspace.strokes.push(payload.stroke);
    state.groupWorkspace.revision = payload.revision;
    if (payload.stroke.authorId !== state.me?.id) drawWhiteboardStroke(payload.stroke);
  });

  state.socket.on("group-whiteboard-cleared", payload => {
    if (!payload || payload.groupNumber !== state.activeGroup) return;
    state.groupWorkspace.strokes = [];
    state.groupWorkspace.revision = payload.revision;
    clearWhiteboardCanvas();
  });

  state.socket.on("group-message", payload => {
    if (!payload || payload.groupNumber !== state.activeGroup) return;
    state.groupWorkspace.messages.push(payload.entry);
    renderGroupMessages();
  });
}

function addChatLine(name, message, role = "") {
  const line = document.createElement("div");
  line.className = "chat-line";
  line.innerHTML = `<strong>${escapeHtml(name)}${role === "teacher" ? " • Teacher" : ""}:</strong> ${escapeHtml(message)}`;
  ui.chatMessages.appendChild(line);
  ui.chatMessages.scrollTop = ui.chatMessages.scrollHeight;
}

function requestSlide(index) {
  if (state.role !== "teacher") return;
  const clamped = Math.max(0, Math.min(slides.length - 1, index));
  state.socket.emit("change-slide", clamped);
}

function openSlide() {
  if (!state.joined) return;
  state.modalOpen = true;
  ui.slideModal.classList.add("open");
  ui.pauseScreen.classList.remove("open");
  if (controls.isLocked) controls.unlock();
  renderLargeSlide();
}

function closeSlide() {
  state.modalOpen = false;
  ui.slideModal.classList.remove("open");
  if (!isCoarsePointer) controls.lock();
}

function canReadBoard() {
  const boardPos = new THREE.Vector3(0, 2.3, -8.5);
  const distance = camera.position.distanceTo(boardPos);
  if (distance > 7.2) return false;

  const direction = new THREE.Vector3();
  camera.getWorldDirection(direction);
  const toBoard = boardPos.clone().sub(camera.position).normalize();
  return direction.dot(toBoard) > 0.42;
}

function wouldCollide(next) {
  const playerBox = new THREE.Box3(
    new THREE.Vector3(next.x - 0.28, 0.05, next.z - 0.28),
    new THREE.Vector3(next.x + 0.28, 1.9, next.z + 0.28)
  );
  return colliders.some(box => box.intersectsBox(playerBox));
}

function updateMovement(delta) {
  if (!state.joined || state.modalOpen || state.dashboardOpen || state.groupOpen || state.stationOpen || state.interfaceOpen) return;
  if (state.movementLocked && state.role !== "teacher") return;
  const allowed = isCoarsePointer || controls.isLocked;
  if (!allowed) return;

  const forwardPressed = state.keys.has("KeyW") || state.keys.has("ArrowUp") || state.touchMove.has("forward");
  const backPressed = state.keys.has("KeyS") || state.keys.has("ArrowDown") || state.touchMove.has("back");
  const leftPressed = state.keys.has("KeyA") || state.keys.has("ArrowLeft") || state.touchMove.has("left");
  const rightPressed = state.keys.has("KeyD") || state.keys.has("ArrowRight") || state.touchMove.has("right");
  const sprint = state.keys.has("ShiftLeft") || state.keys.has("ShiftRight");

  let forwardAmount = Number(forwardPressed) - Number(backPressed);
  let rightAmount = Number(rightPressed) - Number(leftPressed);
  if (!forwardAmount && !rightAmount) return;

  const length = Math.hypot(forwardAmount, rightAmount) || 1;
  forwardAmount /= length;
  rightAmount /= length;

  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);
  forward.y = 0;
  forward.normalize();
  const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();

  const speed = sprint ? 5.2 : 3.15;
  const movement = forward.multiplyScalar(forwardAmount).add(right.multiplyScalar(rightAmount)).multiplyScalar(speed * delta);
  const current = camera.position.clone();

  const tryX = current.clone();
  tryX.x += movement.x;
  if (!wouldCollide(tryX)) camera.position.x = tryX.x;

  const tryZ = camera.position.clone();
  tryZ.z += movement.z;
  if (!wouldCollide(tryZ)) camera.position.z = tryZ.z;

  camera.position.x = THREE.MathUtils.clamp(camera.position.x, -11.3, 11.3);
  camera.position.z = THREE.MathUtils.clamp(camera.position.z, -8.3, 8.3);
  camera.position.y = 1.65;
}

function sendMovement(now) {
  if (!state.socket?.connected || !state.me || now - state.lastMoveSent < 65) return;
  if (state.movementLocked && state.role !== "teacher") return;
  const next = {
    x: camera.position.x,
    y: 1.65,
    z: camera.position.z,
    yaw: camera.rotation.y
  };
  const previous = state.lastSentPosition;
  const unchanged = previous
    && Math.abs(previous.x - next.x) < 0.002
    && Math.abs(previous.z - next.z) < 0.002
    && Math.abs(previous.yaw - next.yaw) < 0.002;
  if (unchanged) return;
  state.lastMoveSent = now;
  state.lastSentPosition = next;
  state.socket.emit("player-move", next);
}

function animate(now = 0) {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  updateMovement(delta);

  if (state.joined) {
    ui.interactPrompt.style.display = canReadBoard() && !state.modalOpen ? "block" : "none";
    sendMovement(now);
  }

  drawParticleLab(now);

  for(const avatar of state.avatars.values()) {
    if(avatar.userData.targetPosition)avatar.position.lerp(avatar.userData.targetPosition,.22);
    if(Number.isFinite(avatar.userData.targetYaw)) {
      let difference=avatar.userData.targetYaw-avatar.rotation.y;
      difference=Math.atan2(Math.sin(difference),Math.cos(difference));
      avatar.rotation.y+=difference*.24;
    }
  }

  renderer.render(scene, camera);
}

ui.joinButton.addEventListener("click", connectToRoom);
ui.nameInput.addEventListener("keydown", event => {
  if (event.key === "Enter") connectToRoom();
});
ui.roomInput.addEventListener("keydown", event => {
  if (event.key === "Enter") connectToRoom();
});

ui.prevSlide.addEventListener("click", () => requestSlide(state.slideIndex - 1));
ui.nextSlide.addEventListener("click", () => requestSlide(state.slideIndex + 1));
ui.modalPrev.addEventListener("click", () => requestSlide(state.slideIndex - 1));
ui.modalNext.addEventListener("click", () => requestSlide(state.slideIndex + 1));
ui.closeSlide.addEventListener("click", closeSlide);
ui.touchRead.addEventListener("click", () => {
  if (canReadBoard()) openSlide();
});

ui.resumeButton.addEventListener("click", () => {
  ui.pauseScreen.classList.remove("open");
  state.interfaceOpen = false;
  controls.lock();
});

document.querySelector("#openDashboard").addEventListener("click", openTeacherDashboard);
document.querySelector("#closeDashboard").addEventListener("click", closeTeacherDashboard);
ui.freezeMovement.addEventListener("click", () => teacherControl("toggle-freeze"));
ui.dashboardFreeze.addEventListener("click", () => teacherControl("toggle-freeze"));
document.querySelector("#focusBoard").addEventListener("click", () => teacherControl("focus-board"));
document.querySelector("#dashboardFocus").addEventListener("click", () => teacherControl("focus-board"));
document.querySelector("#returnSeats").addEventListener("click", () => teacherControl("return-seats"));
document.querySelector("#dashboardSeats").addEventListener("click", () => teacherControl("return-seats"));
document.querySelector("#clearSignals").addEventListener("click", () => state.socket.emit("teacher-clear-signals"));
document.querySelector("#exportParticipation").addEventListener("click", exportParticipationCsv);
document.querySelector("#inspectGroup").addEventListener("click", () => openGroupWorkspace(ui.teacherGroupSelect.value));
document.querySelector("#openGroupWorkspace").addEventListener("click", () => openGroupWorkspace());
document.querySelector("#closeGroupWorkspace").addEventListener("click", closeGroupWorkspace);
document.querySelector("#openScienceStations").addEventListener("click", openScienceStations);
document.querySelector("#closeScienceStations").addEventListener("click", closeScienceStations);
ui.clearWhiteboard.addEventListener("click", () => state.socket.emit("clear-group-whiteboard", state.activeGroup));

for (const button of document.querySelectorAll("[data-pen-colour]")) {
  button.addEventListener("click", () => {
    state.penColour = button.dataset.penColour;
    document.querySelectorAll("[data-pen-colour]").forEach(item => item.classList.toggle("selected", item === button));
  });
}

let whiteboardPointer = null;
let whiteboardLastPoint = null;
let lastWhiteboardSend = 0;
function whiteboardPoint(event) {
  const bounds = ui.groupWhiteboard.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
    y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))
  };
}
ui.groupWhiteboard.addEventListener("pointerdown", event => {
  whiteboardPointer = event.pointerId;
  whiteboardLastPoint = whiteboardPoint(event);
  ui.groupWhiteboard.setPointerCapture(event.pointerId);
});
ui.groupWhiteboard.addEventListener("pointermove", event => {
  if (event.pointerId !== whiteboardPointer || !whiteboardLastPoint || performance.now() - lastWhiteboardSend < 18) return;
  const point = whiteboardPoint(event);
  const stroke = {
    groupNumber: state.activeGroup,
    x1: whiteboardLastPoint.x,
    y1: whiteboardLastPoint.y,
    x2: point.x,
    y2: point.y,
    color: state.penColour,
    size: 4
  };
  drawWhiteboardStroke(stroke);
  state.socket.emit("group-whiteboard-stroke", stroke);
  whiteboardLastPoint = point;
  lastWhiteboardSend = performance.now();
});
const stopWhiteboard = event => {
  if (event.pointerId === whiteboardPointer) {
    whiteboardPointer = null;
    whiteboardLastPoint = null;
  }
};
ui.groupWhiteboard.addEventListener("pointerup", stopWhiteboard);
ui.groupWhiteboard.addEventListener("pointercancel", stopWhiteboard);

ui.groupChatForm.addEventListener("submit", event => {
  event.preventDefault();
  const message = ui.groupChatInput.value.trim();
  if (!message) return;
  state.socket.emit("group-message", { groupNumber: state.activeGroup, message });
  ui.groupChatInput.value = "";
});

for (const button of document.querySelectorAll("[data-station-tab]")) {
  button.addEventListener("click", () => {
    document.querySelectorAll("[data-station-tab]").forEach(item => item.classList.toggle("active", item === button));
    document.querySelectorAll("[data-station-content]").forEach(content => content.classList.toggle("active", content.dataset.stationContent === button.dataset.stationTab));
  });
}

for (const button of document.querySelectorAll("[data-particle-state]")) {
  button.addEventListener("click", () => {
    state.particleState = button.dataset.particleState;
    document.querySelectorAll("[data-particle-state]").forEach(item => item.classList.toggle("active", item === button));
  });
}
ui.temperatureSlider.addEventListener("input", () => {
  state.particleTemperature = Number(ui.temperatureSlider.value);
  ui.temperatureValue.textContent = `${state.particleTemperature} °C`;
});
ui.circuitSwitch.addEventListener("click", () => {
  state.circuitClosed = !state.circuitClosed;
  ui.circuitSwitch.textContent = `Switch: ${state.circuitClosed ? "CLOSED" : "OPEN"}`;
  ui.circuitDiagram.classList.toggle("closed", state.circuitClosed);
});

for (const answerSet of document.querySelectorAll("[data-answer-set]")) {
  answerSet.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    const station = answerSet.dataset.answerSet;
    const feedback = document.querySelector(`#${station === "particles" ? "particle" : station === "circuits" ? "circuit" : "graph"}Feedback`);
    if (station === "circuits" && button.dataset.correct && !state.circuitClosed) {
      feedback.textContent = "Close the switch first, then observe the lamp and try again.";
      feedback.className = "station-feedback";
      return;
    }
    answerSet.querySelectorAll("button").forEach(item => item.classList.remove("correct", "incorrect"));
    if (button.dataset.correct) {
      button.classList.add("correct");
      completeStation(station, feedback);
    } else {
      button.classList.add("incorrect");
      feedback.textContent = "Not quite. Use the observation and scientific model to reconsider.";
      feedback.className = "station-feedback error";
    }
  });
}

for (const button of document.querySelectorAll("[data-signal]")) {
  button.addEventListener("click", () => state.socket.emit("student-signal", button.dataset.signal));
}
for (const button of document.querySelectorAll("[data-reaction]")) {
  button.addEventListener("click", () => state.socket.emit("student-reaction", button.dataset.reaction));
}

ui.pollOptions.addEventListener("click", event => {
  const button = event.target.closest("[data-poll-option]");
  if (button && state.role === "student") state.socket.emit("submit-poll", Number(button.dataset.pollOption));
});
ui.closeActivePoll.addEventListener("click", () => state.socket.emit("close-poll"));
document.querySelector("#dashboardClosePoll").addEventListener("click", () => state.socket.emit("close-poll"));
document.querySelector("#clearActivePoll").addEventListener("click", () => state.socket.emit("clear-poll"));
document.querySelector("#launchPoll").addEventListener("click", () => {
  const questionInput = document.querySelector("#pollQuestionInput");
  const optionInputs = [...document.querySelectorAll(".poll-option-input")];
  const question = questionInput.value.trim();
  const options = optionInputs.map(input => input.value.trim()).filter(Boolean);
  if (!question || options.length < 2) {
    questionInput.focus();
    return;
  }
  state.socket.emit("create-poll", { question, options });
  questionInput.value = "";
  optionInputs.forEach(input => { input.value = ""; });
});

ui.studentSearch.addEventListener("input", renderClassManagement);
ui.dashboardRoster.addEventListener("click", event => {
  const button = event.target.closest("[data-clear-player]");
  if (button) state.socket.emit("teacher-clear-signals", button.dataset.clearPlayer);
});

ui.toggleChat.addEventListener("click", () => {
  ui.chatPanel.classList.toggle("minimised");
  ui.toggleChat.textContent = ui.chatPanel.classList.contains("minimised") ? "+" : "−";
});

ui.chatForm.addEventListener("submit", event => {
  event.preventDefault();
  const message = ui.chatInput.value.trim();
  if (!message || !state.socket) return;
  state.socket.emit("chat-message", message);
  ui.chatInput.value = "";
  state.interfaceOpen = false;
  if (!isCoarsePointer && !state.modalOpen && !state.dashboardOpen) controls.lock();
});

controls.addEventListener("lock", () => {
  ui.pauseScreen.classList.remove("open");
});

controls.addEventListener("unlock", () => {
  if (state.joined && !state.modalOpen && !state.dashboardOpen && !state.groupOpen && !state.stationOpen && !state.interfaceOpen && document.activeElement !== ui.chatInput) {
    ui.pauseScreen.classList.add("open");
  }
});

renderer.domElement.addEventListener("click", () => {
  if (state.joined && !isCoarsePointer && !state.modalOpen && !state.dashboardOpen && !state.groupOpen && !state.stationOpen && !state.interfaceOpen && !controls.isLocked) controls.lock();
});

addEventListener("keydown", event => {
  if (document.activeElement instanceof HTMLInputElement) {
    if (event.key === "Escape") document.activeElement.blur();
    return;
  }

  if (event.code === "Tab" && state.joined && !state.modalOpen && !state.dashboardOpen && !state.groupOpen && !state.stationOpen) {
    event.preventDefault();
    setInterfaceMode(!state.interfaceOpen);
    return;
  }

  if (event.code === "KeyT" && state.role === "teacher" && !state.modalOpen) {
    event.preventDefault();
    state.dashboardOpen ? closeTeacherDashboard() : openTeacherDashboard();
    return;
  }

  if (event.code === "KeyG" && state.joined && !state.modalOpen && !state.stationOpen) {
    event.preventDefault();
    state.groupOpen ? closeGroupWorkspace() : openGroupWorkspace();
    return;
  }

  if (event.code === "KeyK" && state.joined && state.role === "student" && !state.modalOpen && !state.groupOpen) {
    event.preventDefault();
    state.stationOpen ? closeScienceStations() : openScienceStations();
    return;
  }

  if (state.role === "student" && !state.modalOpen) {
    if (event.code === "KeyH") state.socket.emit("student-signal", "hand");
    if (event.code === "KeyJ") state.socket.emit("student-signal", "help");
    const numberIndex = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(event.code);
    if (numberIndex >= 0) {
      if (state.poll?.active && numberIndex < state.poll.options.length) {
        state.socket.emit("submit-poll", numberIndex);
      } else {
        const reactions = ["understood", "confused", "agree", "finished"];
        state.socket.emit("student-reaction", reactions[numberIndex]);
      }
    }
  }

  state.keys.add(event.code);

  if (event.code === "KeyE" && canReadBoard()) openSlide();

  if (state.role === "teacher" && !state.modalOpen) {
    if (event.code === "ArrowLeft") requestSlide(state.slideIndex - 1);
    if (event.code === "ArrowRight") requestSlide(state.slideIndex + 1);
  }

  if (event.code === "Enter" && state.joined) {
    ui.chatInput.focus();
    if (controls.isLocked) controls.unlock();
  }
});

addEventListener("keyup", event => state.keys.delete(event.code));

for (const button of document.querySelectorAll("[data-move]")) {
  const move = button.dataset.move;
  const start = event => {
    event.preventDefault();
    state.touchMove.add(move);
  };
  const stop = event => {
    event.preventDefault();
    state.touchMove.delete(move);
  };
  button.addEventListener("pointerdown", start);
  button.addEventListener("pointerup", stop);
  button.addEventListener("pointercancel", stop);
  button.addEventListener("pointerleave", stop);
}

let touchLookId = null;
let lastTouchX = 0;
let lastTouchY = 0;

renderer.domElement.addEventListener("pointerdown", event => {
  if (!isCoarsePointer || state.modalOpen) return;
  if (event.clientX < innerWidth * 0.38) return;
  touchLookId = event.pointerId;
  lastTouchX = event.clientX;
  lastTouchY = event.clientY;
  renderer.domElement.setPointerCapture(event.pointerId);
});

renderer.domElement.addEventListener("pointermove", event => {
  if (!isCoarsePointer || event.pointerId !== touchLookId || state.modalOpen) return;
  const dx = event.clientX - lastTouchX;
  const dy = event.clientY - lastTouchY;
  lastTouchX = event.clientX;
  lastTouchY = event.clientY;
  yaw -= dx * 0.005;
  pitch -= dy * 0.004;
  pitch = THREE.MathUtils.clamp(pitch, -1.25, 1.25);
  camera.rotation.set(pitch, yaw, 0, "YXZ");
});

renderer.domElement.addEventListener("pointerup", event => {
  if (event.pointerId === touchLookId) touchLookId = null;
});

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

addClassroom();
animate();
