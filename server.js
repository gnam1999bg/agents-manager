require('dotenv').config();
const express = require('express');
const http = require('http');
const https = require('https');
const { WebSocketServer } = require('ws');
const chokidar = require('chokidar');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Anthropic = require('@anthropic-ai/sdk');

const PORT = 3200;
const HTTPS_PORT = 3201;
const CLAUDE_DIR = path.join(os.homedir(), '.claude');
const TEAMS_DIR = path.join(CLAUDE_DIR, 'teams');
const TASKS_DIR = path.join(CLAUDE_DIR, 'tasks');
const WORKSPACE_DIR = path.join(os.homedir(), '.openclaw', 'workspace');

// --- State ---
let teamsCache = {};
let demoMode = false;

// --- Demo data (based on real team structures) ---
function getDemoTeams() {
  const now = Date.now();
  return {
    'card-game-phase2-3': {
      name: 'card-game-phase2-3',
      description: 'Card Game Phase 2+3 parallel implementation',
      createdAt: now - 3600000,
      leadAgentId: 'team-lead@card-game-phase2-3',
      members: [
        { agentId: 'team-lead@card-game-phase2-3', name: 'team-lead', agentType: 'team-lead', model: 'claude-sonnet-4-6', joinedAt: now - 3600000, tmuxPaneId: '', cwd: 'F:\\Card_game', color: undefined, backendType: undefined },
        { agentId: 'marketplace@card-game-phase2-3', name: 'marketplace', model: 'claude-opus-4-6', color: 'yellow', joinedAt: now - 3540000, tmuxPaneId: 'in-process', cwd: 'F:\\Card_game', backendType: 'in-process', prompt: 'You are implementing the Marketplace for the Card Game.\n\nCreate Cloud Functions for listing, buying, and cancelling marketplace items.\nBuild Flutter screens for browsing listings, creating listings, and purchase flow.' },
        { agentId: 'leaderboard-events@card-game-phase2-3', name: 'leaderboard-events', model: 'claude-opus-4-6', color: 'purple', joinedAt: now - 3480000, tmuxPaneId: 'in-process', cwd: 'F:\\Card_game', backendType: 'in-process', prompt: 'You are implementing the Leaderboard and Events system.\n\nCreate leaderboard rankings with weekly resets.\nBuild event system with progress tracking and reward claiming.' },
        { agentId: 'diamond-store@card-game-phase2-3', name: 'diamond-store', model: 'claude-opus-4-6', color: 'orange', joinedAt: now - 3420000, tmuxPaneId: 'in-process', cwd: 'F:\\Card_game', backendType: 'in-process', prompt: 'You are implementing the Diamond Store with in-app purchases.\n\nBuild purchase verification Cloud Function and Flutter store UI with package cards.' },
        { agentId: 'battle-fusion@card-game-phase2-3', name: 'battle-fusion', model: 'claude-opus-4-6', color: 'cyan', joinedAt: now - 1800000, tmuxPaneId: 'in-process', cwd: 'F:\\Card_game', backendType: 'in-process', prompt: 'You are implementing Battle System and Card Fusion.\n\nBuild matchmaking, type-advantage combat, and 3-card fusion mechanics.' },
        { agentId: 'achievements-pass@card-game-phase2-3', name: 'achievements-pass', model: 'claude-opus-4-6', color: 'red', joinedAt: now - 1740000, tmuxPaneId: 'in-process', cwd: 'F:\\Card_game', backendType: 'in-process', prompt: 'You are implementing Achievements, Battle Pass, and Referral System.\n\n14 achievements with rewards, 30-tier battle pass, and referral code system.' },
      ]
    },
    'team5-operations-analytics': {
      name: 'team5-operations-analytics',
      description: 'Operations & Analytics modules for university management system',
      createdAt: now - 7200000,
      leadAgentId: 'team-lead@team5-operations-analytics',
      members: [
        { agentId: 'team-lead@team5-ops', name: 'team-lead', agentType: 'team-lead', model: 'claude-opus-4-6', joinedAt: now - 7200000, tmuxPaneId: '', cwd: 'F:\\PGN Showcase\\university-management', color: undefined, backendType: undefined },
        { agentId: 'qa-lead@team5-ops', name: 'qa-lead', model: 'claude-opus-4-6', color: 'green', joinedAt: now - 7100000, tmuxPaneId: 'in-process', cwd: 'F:\\PGN Showcase\\university-management', backendType: 'in-process', prompt: 'QA Team Leader for Vietnamese university management system.\nSpawn sub-agents to test routes, APIs, and pages.' },
        { agentId: 'fee-mgmt@team5-ops', name: 'fee-management', model: 'claude-opus-4-6', color: 'blue', joinedAt: now - 7000000, tmuxPaneId: 'in-process', cwd: 'F:\\PGN Showcase\\university-management', backendType: 'in-process', prompt: 'Implement fee management module with payment tracking, receipts, and reporting.' },
        { agentId: 'announcements@team5-ops', name: 'announcements', model: 'claude-opus-4-6', color: 'yellow', joinedAt: now - 6900000, tmuxPaneId: 'in-process', cwd: 'F:\\PGN Showcase\\university-management', backendType: 'in-process', prompt: 'Build announcements and articles system with rich text editing and notifications.' },
        { agentId: 'reports@team5-ops', name: 'reports', model: 'claude-sonnet-4-6', color: 'purple', joinedAt: now - 6800000, tmuxPaneId: 'in-process', cwd: 'F:\\PGN Showcase\\university-management', backendType: 'in-process', prompt: 'Generate analytics reports and dashboards for university operations.' },
        { agentId: 'search@team5-ops', name: 'search', model: 'claude-sonnet-4-6', color: 'cyan', joinedAt: now - 6700000, tmuxPaneId: '', cwd: 'F:\\PGN Showcase\\university-management', backendType: undefined, prompt: 'Implement global search across students, courses, and documents.' },
      ]
    },
    'ux-content-team': {
      name: 'ux-content-team',
      description: 'UX improvements and content creation',
      createdAt: now - 14400000,
      leadAgentId: 'team-lead@ux-content',
      members: [
        { agentId: 'team-lead@ux-content', name: 'team-lead', agentType: 'team-lead', model: 'claude-opus-4-6', joinedAt: now - 14400000, tmuxPaneId: '', cwd: 'F:\\PGN Showcase', color: undefined, backendType: undefined },
        { agentId: 'ux-designer@ux-content', name: 'ux-designer', model: 'claude-opus-4-6', color: 'purple', joinedAt: now - 14300000, tmuxPaneId: '', cwd: 'F:\\PGN Showcase', backendType: undefined, prompt: 'Design and implement UX improvements across the application.' },
        { agentId: 'content-writer@ux-content', name: 'content-writer', model: 'claude-sonnet-4-6', color: 'green', joinedAt: now - 14200000, tmuxPaneId: '', cwd: 'F:\\PGN Showcase', backendType: undefined, prompt: 'Create content for the application including copy, documentation, and guides.' },
        { agentId: 'qa@ux-content', name: 'qa-tester', model: 'claude-haiku-4-5', color: 'orange', joinedAt: now - 14100000, tmuxPaneId: '', cwd: 'F:\\PGN Showcase', backendType: undefined, prompt: 'Test UX changes across browsers and screen sizes.' },
      ]
    }
  };
}

// --- Read helpers ---
function readJsonSafe(filePath) {
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function loadAllTeams() {
  const teams = {};
  if (!fs.existsSync(TEAMS_DIR)) return teams;
  for (const dir of fs.readdirSync(TEAMS_DIR)) {
    const dirPath = path.join(TEAMS_DIR, dir);
    try {
      if (!fs.statSync(dirPath).isDirectory()) continue;
    } catch { continue; }
    const configPath = path.join(dirPath, 'config.json');
    const config = readJsonSafe(configPath);
    if (config) teams[dir] = config;
  }
  return teams;
}

function getEffectiveTeams() {
  if (demoMode) return getDemoTeams();
  return teamsCache;
}

// --- Activity diffing ---
function diffTeams(oldTeams, newTeams) {
  const activities = [];
  const now = Date.now();

  for (const name of Object.keys(newTeams)) {
    if (!oldTeams[name]) {
      activities.push({ timestamp: now, message: `Team "${name}" created` });
      continue;
    }
    const oldMembers = (oldTeams[name].members || []).map(m => m.name);
    const newMembers = (newTeams[name].members || []).map(m => m.name);
    for (const m of newMembers) {
      if (!oldMembers.includes(m)) {
        activities.push({ timestamp: now, message: `${m} joined ${name}` });
      }
    }
    for (const m of oldMembers) {
      if (!newMembers.includes(m)) {
        activities.push({ timestamp: now, message: `${m} left ${name}` });
      }
    }
  }
  for (const name of Object.keys(oldTeams)) {
    if (!newTeams[name]) {
      activities.push({ timestamp: now, message: `Team "${name}" removed` });
    }
  }
  return activities;
}

// --- Terminate team ---
function rmDirRecursive(dirPath) {
  if (!fs.existsSync(dirPath)) return;
  fs.rmSync(dirPath, { recursive: true, force: true });
}

function terminateTeam(teamName) {
  if (!teamName || /[\/\\\.]+/.test(teamName) || teamName.includes('..')) {
    throw new Error('Invalid team name');
  }

  // Demo mode: just remove from demo data
  if (demoMode) {
    return Promise.resolve();
  }

  const teamDir = path.join(TEAMS_DIR, teamName);
  const tasksDir = path.join(TASKS_DIR, teamName);

  if (!fs.existsSync(teamDir)) {
    throw new Error('Team not found');
  }

  const shutdownMarker = path.join(teamDir, 'shutdown.json');
  fs.writeFileSync(shutdownMarker, JSON.stringify({
    reason: 'Dashboard termination',
    timestamp: Date.now()
  }));

  return new Promise((resolve) => {
    setTimeout(() => {
      rmDirRecursive(teamDir);
      rmDirRecursive(tasksDir);
      handleChange();
      resolve();
    }, 2000);
  });
}

// --- Express ---
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// API: Create new team
app.post('/api/teams/create', (req, res) => {
  const { name, description, cwd, members } = req.body;

  if (!name || typeof name !== 'string') {
    return res.status(400).json({ success: false, message: 'Team name is required' });
  }
  const safeName = name.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  if (!safeName) {
    return res.status(400).json({ success: false, message: 'Invalid team name' });
  }
  if (/[\/\\.]/.test(safeName) || safeName.includes('..')) {
    return res.status(400).json({ success: false, message: 'Invalid team name' });
  }

  const teamDir = path.join(TEAMS_DIR, safeName);
  if (fs.existsSync(teamDir)) {
    return res.status(400).json({ success: false, message: `Team "${safeName}" already exists` });
  }

  const now = Date.now();
  // Default: create a subfolder inside the workspace dir named after the team
  const providedCwd = cwd && cwd.trim();
  const defaultCwd = path.join(WORKSPACE_DIR, safeName);
  const resolvedCwd = (!providedCwd || providedCwd === WORKSPACE_DIR) ? defaultCwd : providedCwd;
  // Ensure the working directory exists
  fs.mkdirSync(resolvedCwd, { recursive: true });

  const teamMembers = [
    {
      agentId: `team-lead@${safeName}`,
      name: 'team-lead',
      agentType: 'team-lead',
      model: 'claude-sonnet-4-6',
      joinedAt: now,
      tmuxPaneId: '',
      cwd: resolvedCwd,
      color: undefined,
      backendType: undefined,
    },
    ...(members || []).map((m, i) => ({
      agentId: `${m.name || `worker-${i+1}`}@${safeName}`,
      name: m.name || `worker-${i+1}`,
      model: m.model || 'claude-opus-4-6',
      joinedAt: now + (i + 1) * 1000,
      tmuxPaneId: '',
      cwd: resolvedCwd,
      color: m.color || undefined,
      backendType: undefined,
      prompt: m.prompt || '',
    })),
  ];

  const config = {
    name: safeName,
    description: description || '',
    createdAt: now,
    leadAgentId: `team-lead@${safeName}`,
    members: teamMembers,
  };

  try {
    fs.mkdirSync(teamDir, { recursive: true });
    fs.writeFileSync(path.join(teamDir, 'config.json'), JSON.stringify(config, null, 2));
    handleChange();
    res.json({ success: true, teamName: safeName, config });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// API: Terminate team
app.post('/api/terminate/:teamName', async (req, res) => {
  const { teamName } = req.params;
  try {
    await terminateTeam(teamName);
    res.json({ success: true, message: `Team "${teamName}" terminated` });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// API: Chat with team lead (SSE streaming)
app.post('/api/chat/:teamName', async (req, res) => {
  const { teamName } = req.params;
  const { messages: reqMessages, message, history = [] } = req.body;
  // Support both { messages: [...] } and legacy { message, history }
  const allMessages = reqMessages || [
    ...history.map(h => ({ role: h.role, content: h.content })),
    { role: 'user', content: message },
  ];

  if (!allMessages.length) return res.status(400).json({ error: 'messages required' });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || apiKey === 'your-key-here') {
    return res.status(500).json({ error: 'ANTHROPIC_API_KEY not configured. Edit agents-manager/.env and set your key, then restart the server.' });
  }

  // Get team config for context
  const team = demoMode
    ? getDemoTeams()[teamName]
    : readJsonSafe(path.join(TEAMS_DIR, teamName, 'config.json'));

  if (!team) return res.status(404).json({ error: 'Team not found' });

  const lead = (team.members || []).find(m => m.name === 'team-lead' || m.agentType === 'team-lead');
  const workers = (team.members || []).filter(m => m.name !== 'team-lead' && m.agentType !== 'team-lead');
  const model = (lead?.model) || 'claude-sonnet-4-6';

  const workersList = workers.map(w =>
    `- **${w.name}** (${(w.model||'').replace('claude-','')})${w.prompt ? ': ' + w.prompt.split('\n')[0] : ''}`
  ).join('\n');

  const systemPrompt = [
    `You are the team lead for "${team.name}" — ${team.description || 'an agent team'}.`,
    `You coordinate a team of ${workers.length} worker agent${workers.length !== 1 ? 's' : ''}:`,
    workersList || '(no workers assigned yet)',
    '',
    'You have deep knowledge of the team\'s goals, progress, and technical context.',
    'Be concise and direct. Use markdown for code and structured information.',
    `Working directory: ${lead?.cwd || team.members?.[0]?.cwd || 'not specified'}`,
  ].join('\n');

  // SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  try {
    const client = new Anthropic({ apiKey });
    const stream = client.messages.stream({
      model,
      max_tokens: 2048,
      system: systemPrompt,
      messages: allMessages,
    });

    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
        res.write(`data: ${JSON.stringify({ text: event.delta.text })}\n\n`);
      }
    }

    res.write('data: [DONE]\n\n');
    res.end();
  } catch (err) {
    res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
    res.end();
  }
});

// API: Toggle demo mode
app.post('/api/demo', (req, res) => {
  demoMode = !demoMode;
  // Send full state update to all clients
  const teams = getEffectiveTeams();
  broadcast({ type: 'init', data: { teams, demoMode } });
  broadcast({ type: 'activity', data: { timestamp: Date.now(), message: demoMode ? 'Demo mode activated — showing sample teams' : 'Demo mode deactivated — showing live data' } });
  res.json({ success: true, demoMode });
});

// API: Get status
app.get('/api/status', (req, res) => {
  const teams = getEffectiveTeams();
  const teamCount = Object.keys(teams).length;
  const agentCount = Object.values(teams).reduce((sum, t) => sum + (t.members || []).length, 0);
  res.json({ teamCount, agentCount, demoMode, watching: TEAMS_DIR, workspaceDir: WORKSPACE_DIR });
});

const server = http.createServer(app);

// --- HTTPS server (for camera/mic access from remote devices) ---
const certPath = path.join(__dirname, 'certs', 'cert.pem');
const keyPath  = path.join(__dirname, 'certs', 'key.pem');
let httpsServer = null;
if (fs.existsSync(certPath) && fs.existsSync(keyPath)) {
  httpsServer = https.createServer({ cert: fs.readFileSync(certPath), key: fs.readFileSync(keyPath) }, app);
}

// --- WebSocket (attached to both HTTP and HTTPS) ---
const wss = new WebSocketServer({ noServer: true });

function attachWs(srv) {
  srv.on('upgrade', (req, socket, head) => {
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });
}
attachWs(server);
if (httpsServer) attachWs(httpsServer);

function broadcast(msg) {
  const data = JSON.stringify(msg);
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(data);
  }
}

wss.on('connection', (ws) => {
  const teams = getEffectiveTeams();
  ws.send(JSON.stringify({ type: 'init', data: { teams, demoMode } }));
});

// --- File watcher ---
function handleChange() {
  if (demoMode) return; // Don't process file changes in demo mode

  const newTeams = loadAllTeams();
  const activities = diffTeams(teamsCache, newTeams);

  for (const name of Object.keys(newTeams)) {
    if (!teamsCache[name]) {
      broadcast({ type: 'team_added', data: { teamName: name, team: newTeams[name] } });
    } else if (JSON.stringify(teamsCache[name]) !== JSON.stringify(newTeams[name])) {
      broadcast({ type: 'team_update', data: { teamName: name, team: newTeams[name] } });
    }
  }
  for (const name of Object.keys(teamsCache)) {
    if (!newTeams[name]) {
      broadcast({ type: 'team_removed', data: { teamName: name } });
    }
  }

  for (const activity of activities) {
    broadcast({ type: 'activity', data: activity });
  }

  teamsCache = newTeams;
}

// Initial load
teamsCache = loadAllTeams();

// Auto-enable demo mode if no real teams found
if (Object.keys(teamsCache).length === 0) {
  demoMode = true;
  console.log('No active teams found — starting in demo mode');
}

// Watch teams and tasks directories
const watchPaths = [];
if (fs.existsSync(TEAMS_DIR)) watchPaths.push(TEAMS_DIR);
if (fs.existsSync(TASKS_DIR)) watchPaths.push(TASKS_DIR);

if (watchPaths.length > 0) {
  const watcher = chokidar.watch(watchPaths, {
    ignoreInitial: true,
    persistent: true,
    depth: 3,
    awaitWriteFinish: { stabilityThreshold: 300, pollInterval: 100 }
  });
  watcher.on('all', () => handleChange());
}

setInterval(() => handleChange(), 5000);

// --- Start ---
const nets = Object.values(os.networkInterfaces()).flat()
  .filter(n => n.family === 'IPv4' && !n.internal)
  .map(n => n.address);
const localIP = nets[0] || 'localhost';

server.listen(PORT, '0.0.0.0', () => {
  console.log(`HTTP  → http://localhost:${PORT}`);
  console.log(`HTTP  → http://${localIP}:${PORT}`);
});

if (httpsServer) {
  httpsServer.listen(HTTPS_PORT, '0.0.0.0', () => {
    console.log(`HTTPS → https://localhost:${HTTPS_PORT}  (camera/mic enabled)`);
    console.log(`HTTPS → https://${localIP}:${HTTPS_PORT}  (camera/mic enabled — accept cert warning)`);
    console.log(`Watching: ${TEAMS_DIR}`);
    if (demoMode) console.log('Demo mode: ON');
  });
} else {
  console.log(`Watching: ${TEAMS_DIR}`);
  if (demoMode) console.log('Demo mode: ON');
}
