// === Agent color map ===
const AGENT_COLORS = {
  yellow: '#e3b341',
  purple: '#a371f7',
  orange: '#d18616',
  cyan: '#39d3c3',
  red: '#f85149',
  blue: '#58a6ff',
  green: '#3fb950',
};

function getAgentColor(colorName) {
  return AGENT_COLORS[colorName] || '#7d8da1';
}

function hexAlpha(hex, alpha) {
  // Returns rgba() string from a #rrggbb hex color and 0-1 alpha
  if (!hex || !hex.startsWith('#')) return hex;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

// === State ===
let teams = {};
let selectedTeam = null;
let activityPaused = false;
let isDemoMode = false;

// === DOM refs ===
const teamListEl = document.getElementById('team-list');
const teamNameEl = document.getElementById('team-name');
const teamDescEl = document.getElementById('team-description');
const teamMetaEl = document.getElementById('team-meta');
const agentsGridEl = document.getElementById('agents-grid');
const agentsGridWrap = agentsGridEl.parentElement;
const emptyStateEl = document.getElementById('empty-state');
const activityListEl = document.getElementById('activity-list');
const pauseBtn = document.getElementById('pause-btn');
const clearBtn = document.getElementById('clear-btn');
const connectionDot = document.getElementById('connection-dot');
const connectionText = document.getElementById('connection-text');
const headerStats = document.getElementById('header-stats');
const headerSubtitle = document.getElementById('header-subtitle');
const sidebarCount = document.getElementById('sidebar-count');
const demoToggle = document.getElementById('demo-toggle');
const demoToggleText = document.getElementById('demo-toggle-text');
const terminateBtn = document.getElementById('terminate-btn');

// === Utility ===
function timeAgo(timestamp) {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 5) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function formatTime(timestamp) {
  const d = new Date(timestamp);
  return d.toTimeString().slice(0, 8);
}

function truncate(str, len) {
  if (!str) return '';
  return str.length > len ? str.slice(0, len) + '...' : str;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// === Header stats ===
function updateHeaderStats() {
  const teamCount = Object.keys(teams).length;
  const agentCount = Object.values(teams).reduce((sum, t) => sum + (t.members || []).length, 0);
  const activeCount = Object.values(teams).reduce((sum, t) => {
    return sum + (t.members || []).filter(m => m.tmuxPaneId === 'in-process' || m.backendType === 'in-process').length;
  }, 0);

  headerStats.innerHTML = `
    <div class="header-stat">
      <span class="header-stat-value">${teamCount}</span>
      <span class="header-stat-label">Teams</span>
    </div>
    <div class="header-stat">
      <span class="header-stat-value">${agentCount}</span>
      <span class="header-stat-label">Agents</span>
    </div>
    <div class="header-stat">
      <span class="header-stat-value" style="color: ${activeCount > 0 ? 'var(--status-active)' : 'var(--text-dim)'}">${activeCount}</span>
      <span class="header-stat-label">Active</span>
    </div>
  `;

  sidebarCount.textContent = teamCount;
  headerSubtitle.textContent = isDemoMode ? 'Demo Mode' : 'Dashboard';
}

// === Demo mode toggle ===
function updateDemoToggle() {
  demoToggle.classList.toggle('demo-toggle--active', isDemoMode);
}

async function toggleDemo() {
  try {
    const res = await fetch('/api/demo', { method: 'POST' });
    const data = await res.json();
    isDemoMode = data.demoMode;
    updateDemoToggle();
  } catch {}
}

demoToggle.addEventListener('click', toggleDemo);

// === Render sidebar ===
function renderTeamList() {
  teamListEl.innerHTML = '';
  const teamNames = Object.keys(teams);

  if (teamNames.length === 0) {
    emptyStateEl.style.display = 'flex';
    agentsGridWrap.style.display = 'none';
    document.getElementById('team-header').style.display = 'none';
    terminateBtn.style.display = 'none';
    updateHeaderStats();
    return;
  }

  emptyStateEl.style.display = 'none';
  // Restore whichever sub-view (chart or chat) was active — don't force 'block' here
  const chatIsActive = document.getElementById('chat-view')?.style.display === 'flex';
  agentsGridWrap.style.display = chatIsActive ? 'none' : 'block';
  document.getElementById('team-header').style.display = 'block';

  for (const name of teamNames) {
    const team = teams[name];
    const memberCount = (team.members || []).length;
    const activeMembers = (team.members || []).filter(m => m.tmuxPaneId === 'in-process' || m.backendType === 'in-process').length;
    const isActive = activeMembers > 0;
    const isSelected = name === selectedTeam;

    const agentDots = (team.members || []).map(m => {
      const c = m.name === 'team-lead' ? getAgentColor('blue') : getAgentColor(m.color);
      const active = m.tmuxPaneId === 'in-process' || m.backendType === 'in-process';
      return `<span class="team-agent-dot${active ? '' : ' team-agent-dot--inactive'}" style="background:${c}"></span>`;
    }).join('');

    const li = document.createElement('li');
    li.className = `team-list-item${isSelected ? ' team-list-item--active' : ''}`;
    li.innerHTML = `
      <span class="dot ${isActive ? 'dot--active' : 'dot--inactive'}"></span>
      <div class="team-info">
        <span class="team-label">${escapeHtml(name)}</span>
        <span class="team-count">${activeMembers}/${memberCount} active</span>
        <div class="team-agent-dots">${agentDots}</div>
      </div>
    `;
    li.addEventListener('click', () => selectTeam(name));
    teamListEl.appendChild(li);
  }

  updateHeaderStats();
}

// === Render main area ===
function renderTeamView() {
  if (!selectedTeam || !teams[selectedTeam]) {
    teamNameEl.textContent = 'Select a team';
    teamDescEl.textContent = '';
    teamMetaEl.innerHTML = '';
    agentsGridEl.innerHTML = '';
    terminateBtn.style.display = 'none';
    return;
  }

  const team = teams[selectedTeam];
  const members = team.members || [];
  const lead = members.find(m => m.name === 'team-lead') || members[0];
  const activeCount = members.filter(m => m.tmuxPaneId === 'in-process' || m.backendType === 'in-process').length;

  teamNameEl.textContent = team.name || selectedTeam;
  teamDescEl.textContent = team.description || '';
  terminateBtn.style.display = 'flex';

  const created = team.createdAt ? new Date(team.createdAt).toLocaleDateString() : 'Unknown';
  const models = [...new Set(members.map(m => (m.model || '').replace('claude-', '')))].join(', ');

  teamMetaEl.innerHTML = `
    <div class="team-meta-item">
      <span class="team-meta-label">Created</span>
      <span class="team-meta-value">${created}</span>
    </div>
    <div class="team-meta-item">
      <span class="team-meta-label">Agents</span>
      <span class="team-meta-value">${members.length}</span>
    </div>
    <div class="team-meta-item">
      <span class="team-meta-label">Active</span>
      <span class="team-meta-value" style="color: ${activeCount > 0 ? 'var(--status-active)' : 'var(--text-dim)'}">${activeCount}</span>
    </div>
    <div class="team-meta-item">
      <span class="team-meta-label">Lead</span>
      <span class="team-meta-value">${lead ? escapeHtml(lead.name) : 'none'}</span>
    </div>
    <div class="team-meta-item">
      <span class="team-meta-label">Models</span>
      <span class="team-meta-value">${escapeHtml(models)}</span>
    </div>
  `;

  renderAgentCards(members);
}

function buildAgentCard(member) {
  const isInProcess = member.tmuxPaneId === 'in-process' || member.backendType === 'in-process';
  const isLead = member.name === 'team-lead' || member.agentType === 'team-lead';
  const color = isLead ? getAgentColor('blue') : getAgentColor(member.color);
  const initial = (member.name || '?')[0].toUpperCase();

  const card = document.createElement('div');
  card.className = 'agent-card';
  if (isInProcess) card.classList.add('agent-card--active');
  else if (!isLead) card.classList.add('agent-card--inactive');
  card.style.setProperty('--agent-color', color);
  card.dataset.agentName = member.name;
  card.dataset.agentColor = color;

  // First sentence of prompt for preview
  const promptPreview = member.prompt
    ? truncate(member.prompt.split('\n').find(l => l.trim()) || member.prompt, 58)
    : '';

  const pulseDot = isLead
    ? `<span class="lead-ring"><span class="pulse-dot ${isInProcess ? 'pulse-dot--active' : 'pulse-dot--inactive'}" style="--agent-color: ${color}"></span></span>`
    : `<span class="pulse-dot ${isInProcess ? 'pulse-dot--active' : 'pulse-dot--inactive'}" style="--agent-color: ${color}"></span>`;

  card.innerHTML = `
    <div class="agent-card-header">
      <div class="agent-card-title-row">
        <span class="agent-avatar" style="--agent-color: ${color}">${initial}</span>
        <span class="agent-name-text">${escapeHtml(member.name)}</span>
      </div>
      <div class="agent-card-status-row">
        ${pulseDot}
        ${isInProcess ? `<span class="typing-indicator" style="--agent-color: ${color}"><span></span><span></span><span></span></span>` : ''}
        <span class="agent-role-badge ${isLead ? 'agent-role-badge--lead' : 'agent-role-badge--worker'}">${isLead ? 'LEAD' : 'WORKER'}</span>
        <span class="agent-card-model">${escapeHtml((member.model || 'unknown').replace('claude-', ''))}</span>
      </div>
    </div>
    ${promptPreview ? `<div class="agent-card-preview">${escapeHtml(promptPreview)}</div>` : ''}
    <div class="agent-card-details">
      <span>&#128193; ${escapeHtml(truncate((member.cwd || '').replace(/\\\\/g, '/'), 40))}</span>
      <span>&#128337; ${member.joinedAt ? timeAgo(member.joinedAt) : 'unknown'}</span>
    </div>
    <div class="agent-card-expanded">
      ${member.prompt ? `<div class="agent-card-prompt">${escapeHtml(truncate(member.prompt, 2000))}</div>` : '<div class="agent-card-prompt" style="opacity:0.3">No prompt assigned</div>'}
      <div class="agent-card-meta">
        <span>agentId: ${escapeHtml(member.agentId || 'n/a')}</span>
        <span>backend: ${escapeHtml(member.backendType || 'n/a')}</span>
      </div>
    </div>
    <span class="agent-card-chevron">›</span>
  `;

  card.addEventListener('click', () => {
    card.classList.toggle('agent-card--open');
    setTimeout(drawOrgChartLines, 50);
  });

  return card;
}

function renderAgentCards(members) {
  agentsGridEl.innerHTML = '';

  const lead = members.find(m => m.name === 'team-lead' || m.agentType === 'team-lead');
  const workers = members.filter(m => m.name !== 'team-lead' && m.agentType !== 'team-lead');

  // Lead row (top center)
  const leadRow = document.createElement('div');
  leadRow.className = 'org-chart-lead-row';
  if (lead) leadRow.appendChild(buildAgentCard(lead));
  agentsGridEl.appendChild(leadRow);

  // Workers row wrapped in scroll container with arrow buttons
  const scrollWrap = document.createElement('div');
  scrollWrap.className = 'org-chart-scroll-wrap';

  const workersRow = document.createElement('div');
  workersRow.className = 'org-chart-workers-row';
  for (const worker of workers) workersRow.appendChild(buildAgentCard(worker));
  workersRow.addEventListener('scroll', () => { updateScrollBtns(); drawOrgChartLines(); });

  const btnLeft = document.createElement('button');
  btnLeft.className = 'org-chart-scroll-btn org-chart-scroll-btn--left';
  btnLeft.innerHTML = '‹';
  btnLeft.addEventListener('click', () => { workersRow.scrollBy({ left: -320, behavior: 'smooth' }); });

  const btnRight = document.createElement('button');
  btnRight.className = 'org-chart-scroll-btn org-chart-scroll-btn--right';
  btnRight.innerHTML = '›';
  btnRight.addEventListener('click', () => { workersRow.scrollBy({ left: 320, behavior: 'smooth' }); });

  scrollWrap.appendChild(btnLeft);
  scrollWrap.appendChild(workersRow);
  scrollWrap.appendChild(btnRight);
  agentsGridEl.appendChild(scrollWrap);

  function updateScrollBtns() {
    const sl = workersRow.scrollLeft;
    const maxSl = workersRow.scrollWidth - workersRow.clientWidth;
    btnLeft.classList.toggle('visible', sl > 4);
    btnRight.classList.toggle('visible', sl < maxSl - 4);
  }
  setTimeout(updateScrollBtns, 320);
  new ResizeObserver(updateScrollBtns).observe(workersRow);

  // SVG overlay for connector lines (starts hidden, fades in)
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'org-chart-lines hidden');
  agentsGridEl.appendChild(svg);

  // Animate cards in — use CSS transitions so cards are always visible
  const allCards = Array.from(agentsGridEl.querySelectorAll('.agent-card'));
  allCards.forEach((card, i) => {
    card.style.opacity = '0';
    card.style.transform = 'translateY(12px)';
    card.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
    setTimeout(() => {
      card.style.opacity = '';
      card.style.transform = '';
    }, 40 + i * 55);
  });

  setTimeout(drawOrgChartLines, 300);
}

// === Org Chart Lines ===
function drawOrgChartLines() {
  const svg = agentsGridEl.querySelector('.org-chart-lines');
  if (!svg) return;
  svg.innerHTML = '';

  const leadCard = agentsGridEl.querySelector('.org-chart-lead-row .agent-card');
  const workerCards = Array.from(agentsGridEl.querySelectorAll('.org-chart-workers-row .agent-card'));
  if (!leadCard || workerCards.length === 0) { svg.classList.remove('hidden'); return; }

  const containerRect = agentsGridEl.getBoundingClientRect();
  const leadRect = leadCard.getBoundingClientRect();

  const leadCX = leadRect.left + leadRect.width / 2 - containerRect.left;
  const leadBottom = leadRect.bottom - containerRect.top;

  const workerPoints = workerCards.map(card => {
    const r = card.getBoundingClientRect();
    return {
      x: r.left + r.width / 2 - containerRect.left,
      y: r.top - containerRect.top,
      color: card.dataset.agentColor || 'rgba(88,166,255,0.3)',
    };
  });

  const midY = leadBottom + (workerPoints[0].y - leadBottom) / 2;
  const ns = 'http://www.w3.org/2000/svg';
  const stemColor = 'rgba(88, 166, 255, 0.35)';
  const sw = '1.5';
  const da = '5 4';

  function makeLine(x1, y1, x2, y2, color, animated) {
    const el = document.createElementNS(ns, 'line');
    el.setAttribute('x1', x1); el.setAttribute('y1', y1);
    el.setAttribute('x2', x2); el.setAttribute('y2', y2);
    el.setAttribute('stroke', color);
    el.setAttribute('stroke-width', sw);
    el.setAttribute('stroke-dasharray', da);
    if (animated) el.style.animation = 'dash-march 1.8s linear infinite';
    return el;
  }

  function makeDot(cx, cy, color, r = 5) {
    const el = document.createElementNS(ns, 'circle');
    el.setAttribute('cx', cx); el.setAttribute('cy', cy);
    el.setAttribute('r', r);
    el.setAttribute('fill', color);
    el.setAttribute('stroke', 'var(--bg-primary)');
    el.setAttribute('stroke-width', '1.5');
    return el;
  }

  // Vertical stem from lead bottom to midY (accent blue)
  svg.appendChild(makeLine(leadCX, leadBottom, leadCX, midY, stemColor, true));
  svg.appendChild(makeDot(leadCX, leadBottom, stemColor));

  if (workerPoints.length === 1) {
    const wp = workerPoints[0];
    const cLine = hexAlpha(wp.color, 0.5);
    const cDot  = hexAlpha(wp.color, 0.7);
    svg.appendChild(makeLine(leadCX, midY, wp.x, midY, cLine, true));
    svg.appendChild(makeLine(wp.x, midY, wp.x, wp.y, cLine, true));
    svg.appendChild(makeDot(wp.x, wp.y, cDot));
  } else {
    // Horizontal crossbar in accent blue
    const minX = Math.min(...workerPoints.map(p => p.x));
    const maxX = Math.max(...workerPoints.map(p => p.x));
    svg.appendChild(makeLine(minX, midY, maxX, midY, stemColor, true));
    svg.appendChild(makeDot(leadCX, midY, stemColor, 4));

    // Colored drop lines per worker
    for (const wp of workerPoints) {
      const cLine = hexAlpha(wp.color, 0.5);
      const cDot  = hexAlpha(wp.color, 0.75);
      svg.appendChild(makeLine(wp.x, midY, wp.x, wp.y, cLine, true));
      svg.appendChild(makeDot(wp.x, wp.y, cDot));
    }
  }

  // Fade in
  svg.classList.remove('hidden');
}

window.addEventListener('resize', drawOrgChartLines);
document.querySelector('.main')?.addEventListener('scroll', drawOrgChartLines);

// === Activity feed ===
function addActivity(timestamp, message) {
  const li = document.createElement('li');
  li.className = 'activity-item';
  li.innerHTML = `
    <span class="timestamp">${formatTime(timestamp)}</span>
    <span class="activity-msg">${escapeHtml(message)}</span>
  `;
  activityListEl.appendChild(li);

  while (activityListEl.children.length > 200) {
    activityListEl.removeChild(activityListEl.firstChild);
  }

  if (!activityPaused) {
    activityListEl.scrollTop = activityListEl.scrollHeight;
  }
}

pauseBtn.addEventListener('click', () => {
  activityPaused = !activityPaused;
  pauseBtn.textContent = activityPaused ? 'resume' : 'pause';
  pauseBtn.classList.toggle('feed-btn--active', activityPaused);
});

clearBtn.addEventListener('click', () => {
  activityListEl.innerHTML = '';
  addActivity(Date.now(), 'Activity feed cleared');
});

// === Team selection ===
function selectTeam(name) {
  if (name === selectedTeam) return;
  selectedTeam = name;
  renderTeamList();

  // Fade-out → render → fade-in
  agentsGridEl.classList.add('transitioning');
  setTimeout(() => {
    renderTeamView();
    agentsGridEl.classList.remove('transitioning');
  }, 180);

  // If chat view is active, reload for new team
  if (chatView && chatView.style.display !== 'none') {
    loadChatForTeam(name);
  }
}

// === WebSocket ===
let ws;
let reconnectDelay = 1000;

function setConnectionStatus(status) {
  connectionDot.className = `status-dot status-dot--${status}`;
  connectionText.textContent = status === 'connected' ? 'Connected'
    : status === 'reconnecting' ? 'Reconnecting...'
    : 'Disconnected';
}

function connect() {
  ws = new WebSocket(`ws://${location.host}`);

  ws.onopen = () => {
    reconnectDelay = 1000;
    setConnectionStatus('connected');
    addActivity(Date.now(), 'Dashboard connected');
  };

  ws.onclose = () => {
    setConnectionStatus('reconnecting');
    setTimeout(() => {
      reconnectDelay = Math.min(reconnectDelay * 2, 30000);
      connect();
    }, reconnectDelay);
  };

  ws.onerror = () => {};

  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);

    switch (msg.type) {
      case 'init':
        teams = msg.data.teams || {};
        isDemoMode = !!msg.data.demoMode;
        updateDemoToggle();
        if (!selectedTeam || !teams[selectedTeam]) {
          selectedTeam = Object.keys(teams)[0] || null;
        }
        // Always reset to chart view on fresh connection
        { const cv = document.getElementById('chat-view'); const gw = agentsGridWrap;
          if (cv) cv.style.display = 'none';
          const cBtn = document.getElementById('view-chat-btn');
          const grBtn = document.getElementById('view-chart-btn');
          if (cBtn) cBtn.classList.remove('view-toggle-btn--active');
          if (grBtn) grBtn.classList.add('view-toggle-btn--active');
        }
        renderTeamList();
        renderTeamView();
        break;

      case 'team_added':
        teams[msg.data.teamName] = msg.data.team;
        renderTeamList();
        if (!selectedTeam) selectTeam(msg.data.teamName);
        break;

      case 'team_update':
        teams[msg.data.teamName] = msg.data.team;
        renderTeamList();
        if (selectedTeam === msg.data.teamName) renderTeamView();
        break;

      case 'team_removed':
        delete teams[msg.data.teamName];
        if (selectedTeam === msg.data.teamName) {
          selectedTeam = Object.keys(teams)[0] || null;
        }
        renderTeamList();
        renderTeamView();
        break;

      case 'activity':
        addActivity(msg.data.timestamp, msg.data.message);
        break;
    }
  };
}

// === Terminate Modal ===
const terminateModal = document.getElementById('terminate-modal');
const modalTeamName = document.getElementById('modal-team-name');
const modalTeamDetail = document.getElementById('modal-team-detail');
const modalCancel = document.getElementById('modal-cancel');
const modalConfirm = document.getElementById('modal-confirm');

function showTerminateModal() {
  if (!selectedTeam || !teams[selectedTeam]) return;
  const team = teams[selectedTeam];
  const memberCount = (team.members || []).length;

  modalTeamName.textContent = team.name || selectedTeam;
  modalTeamDetail.textContent = `${memberCount} agent${memberCount !== 1 ? 's' : ''} will be shut down`;
  modalConfirm.disabled = false;
  modalConfirm.innerHTML = `
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
    Terminate
  `;
  terminateModal.style.display = 'flex';
}

function hideTerminateModal() {
  terminateModal.style.display = 'none';
}

terminateBtn.addEventListener('click', showTerminateModal);
modalCancel.addEventListener('click', hideTerminateModal);
terminateModal.addEventListener('click', (e) => { if (e.target === terminateModal) hideTerminateModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTerminateModal(); });

modalConfirm.addEventListener('click', async () => {
  if (!selectedTeam) return;
  modalConfirm.disabled = true;
  modalConfirm.textContent = 'Terminating...';

  try {
    const res = await fetch(`/api/terminate/${encodeURIComponent(selectedTeam)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    const data = await res.json();
    if (data.success) {
      addActivity(Date.now(), `Team "${selectedTeam}" terminated from dashboard`);
      hideTerminateModal();
    } else {
      addActivity(Date.now(), `Failed to terminate: ${data.message}`);
      modalConfirm.disabled = false;
      modalConfirm.textContent = 'Terminate';
    }
  } catch (err) {
    addActivity(Date.now(), `Error: ${err.message}`);
    modalConfirm.disabled = false;
    modalConfirm.textContent = 'Terminate';
  }
});

// === Particles ===
function initParticles() {
  if (typeof tsParticles === 'undefined') return;
  tsParticles.load('particles', {
    particles: {
      number: { value: 25, density: { enable: true, area: 1400 } },
      color: { value: '#58a6ff' },
      opacity: { value: 0.06 },
      size: { value: { min: 0.5, max: 1.5 } },
      links: {
        enable: true,
        distance: 180,
        color: '#58a6ff',
        opacity: 0.04,
        width: 0.8,
      },
      move: {
        enable: true,
        speed: 0.2,
        direction: 'none',
        outModes: 'bounce',
      },
    },
    detectRetina: true,
  });
}

// === Resize activity feed ===
const resizeHandle = document.getElementById('resize-handle');
const activityFeed = document.getElementById('activity-feed');
let isResizing = false;

resizeHandle.addEventListener('mousedown', (e) => {
  isResizing = true;
  e.preventDefault();
});

document.addEventListener('mousemove', (e) => {
  if (!isResizing) return;
  const newHeight = window.innerHeight - e.clientY;
  const clamped = Math.max(60, Math.min(400, newHeight));
  activityFeed.style.height = clamped + 'px';
  resizeHandle.style.bottom = clamped + 'px';
  drawOrgChartLines();
});

document.addEventListener('mouseup', () => { isResizing = false; });

// Update relative times every 30s
setInterval(() => {
  if (selectedTeam && teams[selectedTeam]) {
    renderTeamView();
  }
}, 30000);

// === New Session Modal ===
const NS_COLORS = ['yellow','purple','orange','cyan','red','blue','green'];
const NS_COLOR_HEX = { yellow:'#e3b341', purple:'#a371f7', orange:'#d18616', cyan:'#39d3c3', red:'#f85149', blue:'#58a6ff', green:'#3fb950' };
const NS_MODELS = ['claude-sonnet-4-6','claude-opus-4-6','claude-haiku-4-5-20251001'];

const newSessionModal  = document.getElementById('new-session-modal');
const newSessionBtn    = document.getElementById('new-session-btn');
const nsName           = document.getElementById('ns-name');
const nsDesc           = document.getElementById('ns-desc');
const nsCwd            = document.getElementById('ns-cwd');
const nsAgentsList     = document.getElementById('ns-agents-list');
const nsAddAgentBtn    = document.getElementById('ns-add-agent');
const nsCreateBtn      = document.getElementById('ns-create');
const nsCancelBtn      = document.getElementById('ns-cancel');
const nsError          = document.getElementById('ns-error');

let nsAgents = [];
let nsColorPaletteEl = null;
let nsWorkspaceDir = '';

function nsColorIndex() {
  const used = nsAgents.map(a => a.color);
  return NS_COLORS.find(c => !used.includes(c)) || NS_COLORS[nsAgents.length % NS_COLORS.length];
}

function renderNsAgents() {
  nsAgentsList.innerHTML = '';
  nsAgents.forEach((agent, idx) => {
    const row = document.createElement('div');
    row.className = 'ns-agent-row';

    const colorHex = NS_COLOR_HEX[agent.color] || '#7d8da1';

    row.innerHTML = `
      <div class="ns-agent-top">
        <div class="ns-agent-name-wrap">
          <input class="ns-agent-input" type="text" placeholder="agent-name" value="${escapeHtml(agent.name)}" data-idx="${idx}" data-field="name" autocomplete="off" spellcheck="false">
        </div>
        <select class="ns-select" data-idx="${idx}" data-field="model">
          ${NS_MODELS.map(m => `<option value="${m}" ${agent.model === m ? 'selected' : ''}>${m.replace('claude-','')}</option>`).join('')}
        </select>
        <button class="ns-color-dot" style="background:${colorHex}" data-idx="${idx}" title="Pick color"></button>
        <button class="ns-remove-btn" data-idx="${idx}" title="Remove">×</button>
      </div>
      <textarea class="ns-agent-prompt" placeholder="Describe what this agent should do..." data-idx="${idx}" data-field="prompt" rows="2">${escapeHtml(agent.prompt)}</textarea>
    `;

    row.querySelector('[data-field="name"]').addEventListener('input', e => { nsAgents[idx].name = e.target.value; });
    row.querySelector('[data-field="model"]').addEventListener('change', e => { nsAgents[idx].model = e.target.value; });
    row.querySelector('[data-field="prompt"]').addEventListener('input', e => { nsAgents[idx].prompt = e.target.value; });
    row.querySelector('.ns-color-dot').addEventListener('click', e => { e.stopPropagation(); openColorPalette(idx, e.target); });
    row.querySelector('.ns-remove-btn').addEventListener('click', () => { nsAgents.splice(idx, 1); renderNsAgents(); });

    nsAgentsList.appendChild(row);
  });
}

function openColorPalette(idx, dotEl) {
  closeColorPalette();
  const pal = document.createElement('div');
  pal.className = 'ns-color-palette';
  NS_COLORS.forEach(c => {
    const sw = document.createElement('div');
    sw.className = 'ns-swatch' + (nsAgents[idx].color === c ? ' selected' : '');
    sw.style.background = NS_COLOR_HEX[c];
    sw.title = c;
    sw.addEventListener('click', e => {
      e.stopPropagation();
      nsAgents[idx].color = c;
      renderNsAgents();
      closeColorPalette();
    });
    pal.appendChild(sw);
  });
  const rect = dotEl.getBoundingClientRect();
  const modalRect = newSessionModal.querySelector('.modal').getBoundingClientRect();
  pal.style.top = (rect.bottom - modalRect.top + 4) + 'px';
  pal.style.left = (rect.left - modalRect.left) + 'px';
  newSessionModal.querySelector('.modal').appendChild(pal);
  nsColorPaletteEl = pal;
}

function closeColorPalette() {
  if (nsColorPaletteEl) { nsColorPaletteEl.remove(); nsColorPaletteEl = null; }
}

function openNewSessionModal() {
  nsAgents = [];
  nsName.value = '';
  nsDesc.value = '';
  nsCwd.value = nsWorkspaceDir || '';
  nsError.style.display = 'none';
  nsCreateBtn.disabled = false;
  nsCreateBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg> Create Session`;
  renderNsAgents();
  newSessionModal.style.display = 'flex';
  setTimeout(() => nsName.focus(), 50);
}

function closeNewSessionModal() {
  closeColorPalette();
  newSessionModal.style.display = 'none';
}

nsAddAgentBtn.addEventListener('click', () => {
  nsAgents.push({ name: '', model: 'claude-opus-4-6', color: nsColorIndex(), prompt: '' });
  renderNsAgents();
  nsAgentsList.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
});

newSessionBtn.addEventListener('click', openNewSessionModal);
nsCancelBtn.addEventListener('click', closeNewSessionModal);
newSessionModal.addEventListener('click', e => { if (e.target === newSessionModal) closeNewSessionModal(); });
document.addEventListener('click', e => { if (nsColorPaletteEl && !nsColorPaletteEl.contains(e.target)) closeColorPalette(); });

// Auto-slugify the name field
nsName.addEventListener('input', () => {
  const pos = nsName.selectionStart;
  const raw = nsName.value;
  const slugged = raw.toLowerCase().replace(/[^a-z0-9-]/g, '-');
  if (slugged !== raw) {
    nsName.value = slugged;
    nsName.setSelectionRange(pos, pos);
  }
});

nsCreateBtn.addEventListener('click', async () => {
  nsError.style.display = 'none';
  const name = nsName.value.trim();
  if (!name) {
    nsError.textContent = 'Session name is required.';
    nsError.style.display = 'block';
    nsName.focus();
    return;
  }
  // Sync textarea values (in case focus is still in textarea)
  nsAgentsList.querySelectorAll('[data-field="prompt"]').forEach(el => {
    nsAgents[+el.dataset.idx].prompt = el.value;
  });
  nsAgentsList.querySelectorAll('[data-field="name"]').forEach(el => {
    nsAgents[+el.dataset.idx].name = el.value;
  });

  nsCreateBtn.disabled = true;
  nsCreateBtn.textContent = 'Creating...';

  try {
    const res = await fetch('/api/teams/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        description: nsDesc.value.trim(),
        cwd: nsCwd.value.trim(),
        members: nsAgents,
      }),
    });
    const data = await res.json();
    if (data.success) {
      addActivity(Date.now(), `Session "${data.teamName}" created`);
      closeNewSessionModal();
      // Select the new team after a short delay for the watcher to pick it up
      setTimeout(() => { if (teams[data.teamName]) selectTeam(data.teamName); }, 600);
    } else {
      nsError.textContent = data.message || 'Failed to create session.';
      nsError.style.display = 'block';
      nsCreateBtn.disabled = false;
      nsCreateBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg> Create Session`;
    }
  } catch (err) {
    nsError.textContent = `Error: ${err.message}`;
    nsError.style.display = 'block';
    nsCreateBtn.disabled = false;
    nsCreateBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg> Create Session`;
  }
});

// === Chat ===
const chartView    = document.getElementById('chart-view');
const chatView     = document.getElementById('chat-view');
const viewChartBtn = document.getElementById('view-chart-btn');
const viewChatBtn  = document.getElementById('view-chat-btn');
const chatMessages = document.getElementById('chat-messages');
const chatWelcome  = document.getElementById('chat-welcome');
const chatWelcomeTitle = document.getElementById('chat-welcome-title');
const chatInput    = document.getElementById('chat-input');
const chatSendBtn  = document.getElementById('chat-send');

// per-team history: { [teamName]: [{role, content}] }
const chatHistories = {};
let currentChatTeam = null;
let chatStreaming = false;

function switchView(view) {
  const toChart = view === 'chart';
  chartView.style.display = toChart ? '' : 'none';
  chatView.style.display  = toChart ? 'none' : 'flex';
  viewChartBtn.classList.toggle('view-toggle-btn--active', toChart);
  viewChatBtn.classList.toggle('view-toggle-btn--active', !toChart);
  if (!toChart) {
    loadChatForTeam(selectedTeam);
    chatInput.focus();
  }
}

viewChartBtn.addEventListener('click', () => switchView('chart'));
viewChatBtn.addEventListener('click', () => switchView('chat'));

function loadChatForTeam(teamName) {
  currentChatTeam = teamName;
  if (!chatHistories[teamName]) chatHistories[teamName] = [];

  // Update welcome message
  const lead = (teams[teamName]?.members || []).find(m => m.name === 'team-lead');
  chatWelcomeTitle.textContent = `Chat with ${lead?.name || 'team-lead'} — ${teamName}`;

  // Re-render messages
  chatMessages.innerHTML = '';
  chatMessages.appendChild(chatWelcome);
  const history = chatHistories[teamName];
  chatWelcome.style.display = history.length === 0 ? 'flex' : 'none';
  for (const msg of history) {
    appendChatBubble(msg.role, msg.content, false);
  }
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function appendChatBubble(role, content, streaming) {
  const div = document.createElement('div');
  div.className = `chat-msg chat-msg--${role}`;
  const bubble = document.createElement('div');
  bubble.className = 'chat-bubble';
  if (streaming) bubble.classList.add('chat-bubble--streaming');

  if (role === 'assistant') {
    bubble.innerHTML = renderMarkdown(content);
    if (streaming) {
      const cursor = document.createElement('span');
      cursor.className = 'chat-cursor';
      bubble.appendChild(cursor);
    }
  } else {
    bubble.textContent = content;
  }

  div.appendChild(bubble);
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return bubble;
}

function renderMarkdown(text) {
  // Minimal markdown: code blocks, inline code, bold, lists, line breaks
  let html = escapeHtml(text);
  // fenced code blocks
  html = html.replace(/```([a-z]*)\n([\s\S]*?)```/g, (_, lang, code) =>
    `<pre><code class="lang-${lang}">${code.trimEnd()}</code></pre>`);
  // inline code
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  // bold
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // unordered lists
  html = html.replace(/((?:^- .+\n?)+)/gm, (block) => {
    const items = block.trim().split('\n').map(l => `<li>${l.replace(/^- /, '')}</li>`).join('');
    return `<ul>${items}</ul>`;
  });
  // newlines → <br> (not inside pre)
  html = html.replace(/(?<!<\/pre>)\n/g, '<br>');
  return html;
}

async function sendChatMessage() {
  if (chatStreaming || !currentChatTeam) return;
  const text = chatInput.value.trim();
  if (!text) return;

  chatWelcome.style.display = 'none';
  chatInput.value = '';
  chatInput.style.height = 'auto';
  chatSendBtn.disabled = true;

  // Push user message
  if (!chatHistories[currentChatTeam]) chatHistories[currentChatTeam] = [];
  chatHistories[currentChatTeam].push({ role: 'user', content: text });
  appendChatBubble('user', text, false);

  // Create streaming assistant bubble
  let assistantText = '';
  const bubble = appendChatBubble('assistant', '', true);
  chatStreaming = true;

  try {
    const res = await fetch(`/api/chat/${encodeURIComponent(currentChatTeam)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: chatHistories[currentChatTeam] }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      bubble.classList.remove('chat-bubble--streaming');
      bubble.innerHTML = `<span class="chat-error">${escapeHtml(err.message || 'Error')}</span>`;
      chatStreaming = false;
      chatSendBtn.disabled = false;
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop(); // keep incomplete line
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const payload = line.slice(6).trim();
        if (payload === '[DONE]') break;
        try {
          const chunk = JSON.parse(payload);
          if (chunk.error) throw new Error(chunk.error);
          if (chunk.text) {
            assistantText += chunk.text;
            bubble.innerHTML = renderMarkdown(assistantText);
            const cursor = document.createElement('span');
            cursor.className = 'chat-cursor';
            bubble.appendChild(cursor);
            chatMessages.scrollTop = chatMessages.scrollHeight;
          }
        } catch (parseErr) {
          if (parseErr.message !== 'Unexpected end of JSON input') throw parseErr;
        }
      }
    }

    // Finalize
    bubble.classList.remove('chat-bubble--streaming');
    bubble.innerHTML = renderMarkdown(assistantText);
    chatHistories[currentChatTeam].push({ role: 'assistant', content: assistantText });

  } catch (err) {
    bubble.classList.remove('chat-bubble--streaming');
    bubble.innerHTML = `<span class="chat-error">${escapeHtml(err.message)}</span>`;
  }

  chatStreaming = false;
  chatSendBtn.disabled = chatInput.value.trim() === '';
}

chatInput.addEventListener('input', () => {
  chatSendBtn.disabled = chatInput.value.trim() === '' || chatStreaming;
  // auto-resize
  chatInput.style.height = 'auto';
  chatInput.style.height = Math.min(chatInput.scrollHeight, 160) + 'px';
});

chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if (!chatSendBtn.disabled) sendChatMessage();
  }
});

chatSendBtn.addEventListener('click', sendChatMessage);

// === Init ===
initParticles();
connect();
fetch('/api/status').then(r => r.json()).then(d => { if (d.workspaceDir) nsWorkspaceDir = d.workspaceDir; }).catch(() => {});
