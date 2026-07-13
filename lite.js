const slides = [
  { title:"Welcome to the Virtual Science Classroom", bullets:["Follow the shared lesson board.","Participate through signals, polls and group work.","Your seat and progress reconnect automatically."], footer:"Low-spec 2D classroom mode" },
  { title:"Learning Goals: Kinetic Particle Model", bullets:["Compare particles in solids, liquids and gases.","Relate temperature to average kinetic energy.","Explain changes of state using energy transfer."], footer:"Secondary Science" },
  { title:"Particles in a Solid", bullets:["Particles are closely packed in a regular arrangement.","They vibrate continuously about fixed positions.","Strong attractive forces hold the particles together."], footer:"Fixed positions do not mean motionless particles" },
  { title:"Heating a Substance", bullets:["Energy is transferred to the particles.","Their average kinetic energy increases.","They move or vibrate faster, so temperature rises."], footer:"Internal energy includes kinetic and potential energy" },
  { title:"During Melting", bullets:["Temperature remains constant while melting occurs.","Energy is used to overcome attractive forces.","Particle potential energy increases."], footer:"A plateau does not mean no energy is transferred" },
  { title:"Check for Understanding", question:"Why can internal energy increase even when temperature remains constant during melting?", footer:"Submit your thinking in class or group chat" }
];

const state = {
  socket:null, joined:false, rejoining:false, credentials:null, me:null, room:"", role:"student",
  players:new Map(), slideIndex:0, poll:null, movementLocked:false, activeGroup:null,
  workspace:{ strokes:[], messages:[], revision:0 }, penColour:"#17324d"
};

const $ = selector => document.querySelector(selector);
const ui = {
  join:$("#liteJoin"), app:$("#liteApp"), name:$("#liteName"), room:$("#liteRoom"), joinButton:$("#liteJoinButton"), joinStatus:$("#liteJoinStatus"),
  roomLabel:$("#liteRoomLabel"), roleLabel:$("#liteRoleLabel"), connection:$("#liteConnection"), board:$("#liteBoard"), counter:$("#liteSlideCounter"),
  teacherSlides:$("#liteTeacherSlides"), teacherControls:$("#liteTeacherControls"), studentActions:$("#liteStudentActions"), roster:$("#liteRoster"), count:$("#liteParticipantCount"), metrics:$("#liteMetrics"), seatLabel:$("#liteSeatLabel"),
  poll:$("#litePoll"), pollQuestion:$("#litePollQuestion"), pollOptions:$("#litePollOptions"), pollResults:$("#litePollResults"), pollCount:$("#litePollCount"),
  groupTitle:$("#liteGroupTitle"), groupChooser:$("#liteGroupChooser"), groupSelect:$("#liteGroupSelect"), whiteboard:$("#liteWhiteboard"), clearBoard:$("#liteClearBoard"), groupMessages:$("#liteGroupMessages"), groupForm:$("#liteGroupForm"), groupInput:$("#liteGroupInput"),
  stationProgress:$("#liteStationProgress"), chatMessages:$("#liteChatMessages"), chatForm:$("#liteChatForm"), chatInput:$("#liteChatInput")
};

function escapeHtml(value) {
  return String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
}

function connect() {
  const role = document.querySelector('input[name="liteRole"]:checked').value;
  const name = ui.name.value.trim() || (role === "teacher" ? "Teacher" : "Student");
  const room = ui.room.value.trim().toUpperCase() || "SCIENCE";
  const storageKey = `virtual-classroom-session:${room}:${role}`;
  const sessionToken = localStorage.getItem(storageKey) || (crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  state.credentials = { name, room, role, sessionToken, storageKey };
  ui.joinButton.disabled = true;
  ui.joinStatus.textContent = "Connecting…";
  state.socket = io();
  bindSocket();
  submitJoin(false);
}

function submitJoin(reconnecting) {
  if (!state.socket || !state.credentials || state.rejoining) return;
  state.rejoining = reconnecting;
  const { storageKey, ...payload } = state.credentials;
  state.socket.emit("join-room", payload, response => {
    state.rejoining = false;
    if (!response?.ok) {
      if (reconnecting) ui.connection.textContent = "Reconnection failed";
      else { ui.joinStatus.textContent = response?.error || "Unable to join."; ui.joinButton.disabled = false; state.socket.disconnect(); }
      return;
    }
    state.me = response.player;
    state.role = response.player.role;
    state.room = response.player.room;
    state.credentials.sessionToken = response.sessionToken || state.credentials.sessionToken;
    localStorage.setItem(storageKey, state.credentials.sessionToken);
    state.slideIndex = response.state.slideIndex || 0;
    state.poll = response.state.poll || null;
    state.movementLocked = Boolean(response.state.movementLocked);
    state.joined = true;
    ui.join.hidden = true;
    ui.app.hidden = false;
    ui.roomLabel.textContent = `Room ${state.room}`;
    ui.roleLabel.textContent = state.role;
    ui.teacherSlides.hidden = state.role !== "teacher";
    ui.teacherControls.hidden = state.role !== "teacher";
    ui.studentActions.hidden = state.role !== "student";
    ui.groupChooser.hidden = state.role !== "teacher";
    ui.clearBoard.hidden = state.role !== "teacher";
    ui.connection.textContent = response.restored ? "Reconnected" : "Connected";
    rebuild(response.state.players || []);
    setActiveGroup(state.role === "teacher" ? Number(ui.groupSelect.value) : state.me.groupNumber);
    render();
  });
}

function bindSocket() {
  state.socket.on("connect", () => { if (state.joined) { ui.connection.textContent = "Restoring…"; submitJoin(true); } });
  state.socket.on("disconnect", () => { ui.connection.textContent = "Reconnecting… seat reserved"; });
  state.socket.on("connect_error", () => { ui.connection.textContent = "Connection unavailable"; });
  state.socket.on("room-state", room => {
    state.slideIndex = room.slideIndex ?? state.slideIndex;
    state.poll = room.poll || null;
    state.movementLocked = Boolean(room.movementLocked);
    rebuild(room.players || []);
    render();
  });
  state.socket.on("slide-changed", index => { state.slideIndex = index; renderBoard(); });
  state.socket.on("chat-message", payload => addChat(payload.name, payload.message, payload.role));
  state.socket.on("player-joined", player => { state.players.set(player.id,player); rebuild([...state.players.values()]); });
  state.socket.on("player-left", id => { state.players.delete(id); rebuild([...state.players.values()]); });
  state.socket.on("player-disconnected", id => { const player=state.players.get(id); if(player)player.connected=false; rebuild([...state.players.values()]); });
  state.socket.on("player-reconnected", payload => { state.players.delete(payload.oldId); state.players.set(payload.player.id,payload.player); rebuild([...state.players.values()]); });
  state.socket.on("teacher-action", payload => {
    if (payload.action === "movement-lock") state.movementLocked = payload.locked;
    if (payload.action === "focus-board") { ui.board.scrollIntoView({behavior:"smooth",block:"center"}); addChat("System","The teacher focused the lesson board."); }
    if (payload.action === "return-seats") addChat("System","Your assigned seat remains active in 2D mode.");
    render();
  });
  state.socket.on("group-workspace-state", workspace => { if(workspace.groupNumber===state.activeGroup){state.workspace=workspace;renderWhiteboard();renderGroupMessages();} });
  state.socket.on("group-whiteboard-stroke", payload => { if(payload.groupNumber!==state.activeGroup)return;state.workspace.strokes.push(payload.stroke);if(payload.stroke.authorId!==state.me?.id)drawStroke(payload.stroke); });
  state.socket.on("group-whiteboard-cleared", payload => { if(payload.groupNumber!==state.activeGroup)return;state.workspace.strokes=[];clearCanvas(); });
  state.socket.on("group-message", payload => { if(payload.groupNumber!==state.activeGroup)return;state.workspace.messages.push(payload.entry);renderGroupMessages(); });
}

function rebuild(players) {
  state.players.clear();
  players.forEach(player => state.players.set(player.id,player));
  const mine = state.me && state.players.get(state.me.id);
  if (mine) Object.assign(state.me,mine);
  renderRoster();
}

function render() { renderBoard(); renderRoster(); renderPoll(); renderSignals(); renderStations(); }

function renderBoard() {
  const slide = slides[state.slideIndex];
  ui.counter.textContent = `${state.slideIndex+1} / ${slides.length}`;
  ui.board.innerHTML = `<h1>${escapeHtml(slide.title)}</h1>${slide.question?`<div class="question">${escapeHtml(slide.question)}</div>`:`<ul>${slide.bullets.map(item=>`<li>${escapeHtml(item)}</li>`).join("")}</ul>`}<footer>${escapeHtml(slide.footer||"")}</footer>`;
}

function status(player) { if(player.signal==="help")return"🛟 Help";if(player.signal==="hand")return"✋ Hand";if(player.reaction)return player.reaction;return"Ready"; }
function renderRoster() {
  const players=[...state.players.values()].sort((a,b)=>a.role!==b.role?(a.role==="teacher"?-1:1):(a.seatNumber||0)-(b.seatNumber||0));
  const students=players.filter(player=>player.role==="student");
  ui.count.textContent=`${players.filter(player=>player.connected!==false).length} online`;
  ui.roster.innerHTML=players.map(player=>`<div class="lite-person ${player.connected===false?"offline":""}"><span>${escapeHtml(player.name)} ${player.signal==="hand"?"✋":player.signal==="help"?"🛟":""}</span><small>${player.role==="teacher"?"Teacher":`S${player.seatNumber} · G${player.groupNumber}`}</small></div>`).join("");
  const hands=students.filter(player=>player.signal==="hand").length,help=students.filter(player=>player.signal==="help").length;
  ui.metrics.textContent=`${students.filter(player=>player.connected!==false).length}/${students.length} online · ${hands} hands · ${help} help`;
  if(state.me?.seatNumber)ui.seatLabel.textContent=`Seat ${state.me.seatNumber} · Group ${state.me.groupNumber}`;
}

function renderSignals() {
  document.querySelectorAll("[data-lite-signal]").forEach(button=>button.classList.toggle("active",state.me?.signal===button.dataset.liteSignal));
  document.querySelectorAll("[data-lite-reaction]").forEach(button=>button.classList.toggle("active",state.me?.reaction===button.dataset.liteReaction));
  $("#liteFreeze").textContent=state.movementLocked?"Unfreeze movement":"Freeze movement";
}

function renderPoll() {
  const poll=state.poll;ui.poll.hidden=!poll;if(!poll)return;
  const totalStudents=[...state.players.values()].filter(player=>player.role==="student").length;
  ui.pollQuestion.textContent=poll.question;ui.pollCount.textContent=`${poll.responseCount}/${totalStudents} responses`;
  ui.pollOptions.innerHTML=poll.options.map((option,index)=>`<button class="lite-poll-option ${poll.selectedOption===index?"selected":""}" data-lite-poll-option="${index}" ${state.role!=="student"||!poll.active?"disabled":""}>${String.fromCharCode(65+index)}. ${escapeHtml(option)}</button>`).join("");
  ui.pollResults.innerHTML=state.role==="teacher"||!poll.active?`<div class="lite-results">${poll.options.map((option,index)=>`<div class="lite-result"><span>${escapeHtml(option)}</span><strong>${poll.counts[index]||0}</strong></div>`).join("")}</div>`:`<small>${poll.selectedOption===null?"Choose one response.":"Response recorded."}</small>`;
}

function setActiveGroup(group) { state.activeGroup=Number(group);ui.groupTitle.textContent=`Group ${state.activeGroup} workspace`;state.workspace={strokes:[],messages:[]};clearCanvas();renderGroupMessages();if(state.socket?.connected)state.socket.emit("join-group-workspace",state.activeGroup); }
function clearCanvas(){const c=ui.whiteboard,ctx=c.getContext("2d");ctx.fillStyle="#fffdf7";ctx.fillRect(0,0,c.width,c.height);ctx.strokeStyle="rgba(23,50,77,.07)";for(let x=0;x<c.width;x+=45){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,c.height);ctx.stroke()}for(let y=0;y<c.height;y+=45){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(c.width,y);ctx.stroke()}}
function drawStroke(s){const c=ui.whiteboard,ctx=c.getContext("2d");ctx.strokeStyle=s.color;ctx.lineWidth=s.size;ctx.lineCap="round";ctx.beginPath();ctx.moveTo(s.x1*c.width,s.y1*c.height);ctx.lineTo(s.x2*c.width,s.y2*c.height);ctx.stroke()}
function renderWhiteboard(){clearCanvas();(state.workspace.strokes||[]).forEach(drawStroke)}
function renderGroupMessages(){ui.groupMessages.innerHTML=(state.workspace.messages||[]).map(entry=>`<div class="lite-group-message"><strong>${escapeHtml(entry.name)}${entry.role==="teacher"?" · Teacher":""}</strong>${escapeHtml(entry.message)}</div>`).join("")||"<small>No group messages yet.</small>";ui.groupMessages.scrollTop=ui.groupMessages.scrollHeight}

function renderStations(){const completed=state.me?.stationsCompleted||[];ui.stationProgress.textContent=`${completed.length} / 3 completed`;document.querySelectorAll("[data-lite-station]").forEach(card=>card.classList.toggle("complete",completed.includes(card.dataset.liteStation)))}
function addChat(name,message,role=""){const line=document.createElement("div");line.className="lite-chat-line";line.innerHTML=`<strong>${escapeHtml(name)}${role==="teacher"?" · Teacher":""}:</strong> ${escapeHtml(message)}`;ui.chatMessages.appendChild(line);ui.chatMessages.scrollTop=ui.chatMessages.scrollHeight}

function exportCsv(){const students=[...state.players.values()].filter(p=>p.role==="student").sort((a,b)=>a.seatNumber-b.seatNumber);const rows=[["Student","Connected","Seat","Group","Status","Poll answered","Stations","Class chat","Signals","Poll responses","Group messages","Whiteboard strokes","Score"],...students.map(p=>[p.name,p.connected===false?"No":"Yes",p.seatNumber,p.groupNumber,status(p),p.pollAnswered?"Yes":"No",(p.stationsCompleted||[]).join("; "),p.metrics?.chatMessages||0,p.metrics?.signals||0,p.metrics?.pollResponses||0,p.metrics?.groupMessages||0,p.metrics?.whiteboardStrokes||0,p.participationScore||0])];const csv=rows.map(row=>row.map(v=>`"${String(v??"").replaceAll('"','""')}"`).join(",")).join("\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));a.download=`${state.room}-participation.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}

ui.joinButton.addEventListener("click",connect);ui.name.addEventListener("keydown",e=>{if(e.key==="Enter")connect()});
$("#litePrev").addEventListener("click",()=>state.socket.emit("change-slide",Math.max(0,state.slideIndex-1)));$("#liteNext").addEventListener("click",()=>state.socket.emit("change-slide",Math.min(slides.length-1,state.slideIndex+1)));
$("#liteFreeze").addEventListener("click",()=>state.socket.emit("teacher-control","toggle-freeze"));$("#liteFocus").addEventListener("click",()=>state.socket.emit("teacher-control","focus-board"));$("#liteSeats").addEventListener("click",()=>state.socket.emit("teacher-control","return-seats"));$("#liteClearSignals").addEventListener("click",()=>state.socket.emit("teacher-clear-signals"));$("#liteExport").addEventListener("click",exportCsv);
document.querySelectorAll("[data-lite-signal]").forEach(b=>b.addEventListener("click",()=>state.socket.emit("student-signal",b.dataset.liteSignal)));document.querySelectorAll("[data-lite-reaction]").forEach(b=>b.addEventListener("click",()=>state.socket.emit("student-reaction",b.dataset.liteReaction)));
ui.pollOptions.addEventListener("click",e=>{const b=e.target.closest("[data-lite-poll-option]");if(b)state.socket.emit("submit-poll",Number(b.dataset.litePollOption))});
$("#liteLaunchPoll").addEventListener("click",()=>{const question=$("#litePollQuestionInput").value.trim(),options=[...document.querySelectorAll(".lite-poll-option-input")].map(i=>i.value.trim()).filter(Boolean);if(question&&options.length>=2)state.socket.emit("create-poll",{question,options})});$("#liteClosePoll").addEventListener("click",()=>state.socket.emit("close-poll"));$("#liteClearPoll").addEventListener("click",()=>state.socket.emit("clear-poll"));
ui.groupSelect.addEventListener("change",()=>setActiveGroup(ui.groupSelect.value));ui.clearBoard.addEventListener("click",()=>state.socket.emit("clear-group-whiteboard",state.activeGroup));document.querySelectorAll("[data-lite-colour]").forEach(b=>b.addEventListener("click",()=>{state.penColour=b.dataset.liteColour;document.querySelectorAll("[data-lite-colour]").forEach(x=>x.classList.toggle("selected",x===b))}));
let pointer=null,last=null,lastSend=0;const point=e=>{const r=ui.whiteboard.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))}};ui.whiteboard.addEventListener("pointerdown",e=>{pointer=e.pointerId;last=point(e);ui.whiteboard.setPointerCapture(e.pointerId)});ui.whiteboard.addEventListener("pointermove",e=>{if(e.pointerId!==pointer||!last||performance.now()-lastSend<18)return;const next=point(e),stroke={groupNumber:state.activeGroup,x1:last.x,y1:last.y,x2:next.x,y2:next.y,color:state.penColour,size:4};drawStroke(stroke);state.socket.emit("group-whiteboard-stroke",stroke);last=next;lastSend=performance.now()});const stop=e=>{if(e.pointerId===pointer){pointer=null;last=null}};ui.whiteboard.addEventListener("pointerup",stop);ui.whiteboard.addEventListener("pointercancel",stop);
ui.groupForm.addEventListener("submit",e=>{e.preventDefault();const message=ui.groupInput.value.trim();if(message){state.socket.emit("group-message",{groupNumber:state.activeGroup,message});ui.groupInput.value=""}});ui.chatForm.addEventListener("submit",e=>{e.preventDefault();const message=ui.chatInput.value.trim();if(message){state.socket.emit("chat-message",message);ui.chatInput.value=""}});
document.querySelectorAll("[data-lite-answer]").forEach(button=>button.addEventListener("click",()=>{const card=button.closest("[data-lite-station]"),feedback=card.querySelector("small");if(button.dataset.correct!==undefined){feedback.textContent="Correct. Completion recorded.";button.classList.add("correct");if(state.role==="student")state.socket.emit("station-complete",card.dataset.liteStation)}else feedback.textContent="Not quite. Reconsider the scientific explanation."}));
clearCanvas();
