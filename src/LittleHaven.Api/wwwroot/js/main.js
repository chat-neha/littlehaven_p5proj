// Little Haven: The Last Bloom - browser client.
// The client renders and animates; every rule (ranges, timers, inventory, quests, repairs) is decided by the .NET API.
import { Api, ApiError } from './api.js';
import { initSprites, buildCharacter, buildCat, PEOPLE, ICONS } from './sprites.js';
import * as R from './render.js';
import { Cinematic, INTRO_SCENES } from './intro.js';
import { FARM_BOX, farmTarget, drawFarmField, drawCropPlot } from './farm.js';
import { drawForestWater } from './forest-ground.js';
import { forestDecorItems } from './forest-decor.js';
import { updateForestLife, drawForestLife } from './forest-life.js';
import { drawPenFront, PEN_FRONT_Y } from './dairy.js';
import { Audio } from './audio.js';

const $ = (s) => document.querySelector(s);
const api = new Api();
const audio = new Audio();
const canvas = $('#game');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

const SPEED = 72;
const NAMES = { mia: 'Mia', sam: 'Sam', rachel: 'Rachel' };
const NPC_OF = { bakery: 'mia', museum: 'sam', flower_shop: 'rachel' };
const BUILDING_OF = { mia: 'bakery', sam: 'museum', rachel: 'flower_shop' };
const LAMPS = [[200, 216], [440, 216], [232, 338], [408, 338]];
const ITEM_INFO = {
  carrot: ['carrot', 'Carrots', 'Sell at My Shop for coins.'],
  strawberry: ['strawberry', 'Strawberries', 'Sell at My Shop - worth more than carrots.'],
  wood: ['wood', 'Wood', 'From chopping trees. Used for repairs.'],
  stone: ['stone', 'Stone', 'From stone nodes in the forest. Used for repairs.'],
  flower: ['flower', 'Flowers', 'Plucked in the meadow. Rachel needs 6 for her shop.'],
  treeSeed: ['treeSeed', 'Tree seeds', 'Replant in an empty forest spot, then water.'],
  flowerSeed: ['flowerSeed', 'Flower seeds', 'Replant in an empty flower patch, then water.'],
  milk: ['milk', 'Milk', 'Bought at the Dairy Farm. Feed it to the stray cat.'],
};

const G = {
  world: null, terrain: null, state: null, sessionId: null, skew: 0,
  mode: 'loading',
  player: { x: 14, y: 234, facing: 'right', moving: false, anim: 0 },
  cat: { x: 0, y: 0, facing: 'right', moving: false, anim: 0 },
  keys: new Set(), lastSync: 0, lastSent: null,
  particles: [], popups: [], heartPulse: 0, cows: [],
  dialogQueue: [], pendingEnding: false, modal: null, target: null, t: 0,
  objById: {}, chars: null, catSprites: null, cinematic: null, promptText: '',
  questExpanded: false, holdQuest: false, afterDialogue: [],
  life: 0, farm: -1, lifeLevel: -1, audioLife: -1, pendingLevelUp: 0, 
  butterflies: [], birds: [], grass: [],
  wcanvas: null, wctx: null, buf: null, bctx: null, tmp: null, tctx: null, lushMask: null,
};

// ---------------- helpers ----------------
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const serverNow = () => Date.now() + G.skew;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ICON_URL = {};
const ico = (name) => `<img class="ico" src="${ICON_URL[name]}" alt="">`;

// The stage is 16:9: a 214px side column + the 640x480 village view.
const STAGE_W = 854, STAGE_H = 480;
function fit() {
  const s = Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
  $('#stage').style.transform = `scale(${s})`;
}
window.addEventListener('resize', fit);

function toast(text, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = text;
  const box = $('#toasts');
  box.appendChild(el);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => el.remove(), kind === 'warn' ? 3200 : 4200);
}

function liveStatus(p) {
  if (p.status === 'growing' && p.readyAt && Date.parse(p.readyAt) <= serverNow()) return 'mature';
  return p.status;
}
function remaining(p) { return p.readyAt ? (Date.parse(p.readyAt) - serverNow()) / 1000 : 0; }
function progress(p, total) { return total ? Math.min(1, Math.max(0, 1 - remaining(p) / total)) : 0; }
function stoneAvailable(n) { return n.available || (n.availableAt && Date.parse(n.availableAt) <= serverNow()); }
function catFollowing() {
  const c = G.state?.cat;
  return !!(c?.adopted && c.contentUntil && Date.parse(c.contentUntil) > serverNow());
}

// ---------------- state + server actions ----------------
function applyState(state, syncPlayer) {
  G.state = state;
  G.skew = Date.parse(state.serverTime) - Date.now();
  if (syncPlayer) {
    G.player.x = state.playerPosition.x; G.player.y = state.playerPosition.y;
    G.player.facing = state.playerPosition.facing || 'down';
    G.lastSent = { x: G.player.x, y: G.player.y };
    G.cat.x = state.cat.catPosition.x; G.cat.y = state.cat.catPosition.y;
  }
  renderHud();
  if (G.modal) renderModal();
}

async function act(body, opts = {}) {
  const payload = { ...body };
  if (!opts.noPosition) {
    payload.x = Math.round(G.player.x * 10) / 10;
    payload.y = Math.round(G.player.y * 10) / 10;
    payload.facing = G.player.facing;
    payload.moving = G.player.moving;
    G.lastSent = { x: payload.x, y: payload.y };
  }
  try {
    const res = await api.action(G.sessionId, payload);
    // First Heartwood visit: Grandma's journal line shows first, then the quest panel appears.
    if (G.state && !G.state.heartwoodVisited && res.state.heartwoodVisited) G.holdQuest = true;
    applyState(res.state, false);
    if (opts.sfx) audio.sfx(opts.sfx);
    handleEvents(res.events || [], body.targetId);
    return res;
  } catch (e) {
    if (e instanceof ApiError) {
      if (['BLOCKED_MOVE', 'OUT_OF_BOUNDS', 'MOVE_TOO_FAR'].includes(e.code) && G.state) {
        G.player.x = G.state.playerPosition.x; G.player.y = G.state.playerPosition.y;
        G.lastSent = { x: G.player.x, y: G.player.y };
      }
      if (e.code === 'GAME_COMPLETED') { const s = await api.get(G.sessionId); applyState(s, true); openEnding(); return null; }
      if (!opts.silent) { toast(e.message, 'warn'); audio.sfx('error'); }
      console.warn(`Rejected ${body.type}: ${e.code} (requestId ${e.requestId})`);
    } else if (!opts.silent) {
      toast('Could not reach the village server. Is it running?', 'warn');
    }
    return null;
  }
}

function handleEvents(events, targetId) {
  const at = G.objById[targetId] || G.player;
  const hasDialogue = events.some(e => e.kind === 'dialogue' || e.kind === 'cat') || dialogueOpen();
  for (const e of events) {
    if (hasDialogue && ['quest', 'npc_arrived', 'heartwood'].includes(e.kind)) {
      G.afterDialogue.push(() => handleEvents([e], targetId)); // narrative first, notifications after
      continue;
    }
    switch (e.kind) {
      case 'toast': toast(e.text); break;
      case 'item': toast(e.text, 'good'); popup(at.x, at.y - 18, `+${e.amount ?? 1}`, iconForEvent(e.text)); break;
      case 'coins': toast(e.text, 'good'); popup(G.player.x, G.player.y - 22, `+${e.amount}`, 'coin'); audio.sfx('coin'); break;
      case 'quest': case 'npc_arrived': toast(e.text, 'quest'); audio.sfx('bell'); break;
      case 'dialogue': queueDialogue(e.speaker, e.text); break;
      case 'repair': {
        const b = G.objById[e.target];
        if (b) sparkle(b.bounds.x + b.bounds.w / 2, b.bounds.y + b.bounds.h / 2, 40);
        audio.sfx('repair'); G.heartPulse = 1; toast(e.text, 'quest'); break;
      }
      case 'heartwood':
        toast(e.text, 'quest'); G.heartPulse = 1;
        sparkle(320, 250, 24);
        if (e.amount === 3) audio.sfx('bloom');
        break;
      case 'cat': {
        const fed = /milk|drinks|laps|trusts/i.test(e.text);
        if (fed) { audio.sfx('meowHappy'); hearts(G.cat.x, G.cat.y - 10); }
        else if (/purrs/i.test(e.text)) { audio.purr(1.4); audio.meow({ pitch: 1.15, len: 0.35, vol: 0.04, when: 0.5 }); }
        else audio.sfx('meow');
        G.catMeowAt = G.t + 15 + Math.random() * 20; // don't talk over itself right after
        G.catBubble = 1.2;
        queueDialogue('Cat', e.text);
        break;
      }
      case 'ending': G.pendingEnding = true; break;
    }
  }
  if (G.pendingEnding && G.dialogQueue.length === 0 && $('#dialogue').classList.contains('hidden')) openEnding();
}

function iconForEvent(text) {
  if (/wood/.test(text)) return 'wood';
  if (/stone/.test(text)) return 'stone';
  if (/flower/.test(text)) return 'flower';
  if (/strawberry/.test(text)) return 'strawberry';
  if (/carrot/.test(text)) return 'carrot';
  if (/milk/.test(text)) return 'milk';
  return 'coin';
}

// ---------------- particles ----------------
function popup(x, y, text, icon) { G.popups.push({ x, y, text, icon, life: 1.4 }); }
function sparkle(x, y, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = 10 + Math.random() * 30;
    G.particles.push({ kind: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 10, life: 0.8 + Math.random() * 0.8, color: Math.random() < 0.5 ? '#fff1a8' : '#ffd77a' });
  }
}
function hearts(x, y) { for (let i = 0; i < 3; i++) G.particles.push({ kind: 'heart', x: x + (i - 1) * 6, y, vx: 0, vy: -12, life: 1.2 + i * 0.2 }); }
function droplets(x, y) { for (let i = 0; i < 8; i++) G.particles.push({ kind: 'drop', x: x + (Math.random() - 0.5) * 12, y: y - 14, vx: 0, vy: 30 + Math.random() * 20, life: 0.4 + Math.random() * 0.2, color: '#7ab8e8' }); }

function ambient(dt) {
  const st = G.state, lvl = Math.max(0, G.lifeLevel);
  updateForestLife(dt, G); // forest-life.js
  // falling leaves: at first they never leave the forest; later they drift down over the whole village
  if (Math.random() < dt * (0.6 + lvl * 0.35)) G.particles.push({ kind: 'leaf', x: Math.random() * 640, y: -4, vx: 8 + Math.random() * 6, vy: 10 + Math.random() * 8, life: 30, color: Math.random() < 0.5 ? '#6fae4f' : '#c8a040', ph: Math.random() * 6, maxY: lvl >= 1 ? 490 : 100 + Math.random() * 20 });
  // level 0: still, dusty air. level 1+: dandelion fluff. level 4: blossom petals everywhere
  if (G.mode === 'play' && Math.random() < dt * (lvl === 0 ? 3 : lvl === 1 ? 1.5 : 0.8)) {
    const fluff = lvl >= 1;
    G.particles.push({ kind: 'mote', x: Math.random() * 640, y: 130 + Math.random() * 340, vx: fluff ? 4 + Math.random() * 4 : 1, vy: fluff ? -1 : 0.5, life: 6 + Math.random() * 4, ph: Math.random() * 6,
      color: fluff ? '#fffbe8' : '#a89c88', alpha: fluff ? 0.9 : 0.45 });
  }
  if (lvl >= 4 && Math.random() < dt * 1.5)
    G.particles.push({ kind: 'leaf', x: Math.random() * 600, y: 120 + Math.random() * 40, vx: 8 + Math.random() * 8, vy: 6 + Math.random() * 6, life: 30, color: Math.random() < 0.6 ? '#f4a6c0' : '#fff0f5', ph: Math.random() * 6 });
  if (st && st.heartwoodStage >= 3 && Math.random() < dt * 4)
    G.particles.push({ kind: 'leaf', x: 260 + Math.random() * 120, y: 220 + Math.random() * 30, vx: 6 + Math.random() * 10, vy: 6 + Math.random() * 6, life: 12, color: Math.random() < 0.7 ? '#f4a6c0' : '#fff0f5', ph: Math.random() * 6 });
  if (st && st.repairedBuildings.includes('bakery') && Math.random() < dt * 2) {
    const b = G.objById.bakery.bounds;
    G.particles.push({ kind: 'smoke', x: b.x + b.w - 21, y: b.y - 6, vx: 3, vy: -8, life: 3, r: 2 });
  }
  if (st && !st.heartwoodVisited && G.mode === 'play' && Math.random() < dt * 3)
    G.particles.push({ kind: 'spark', x: 300 + Math.random() * 40, y: 250 + Math.random() * 50, vx: 0, vy: -8, life: 1.2, color: '#fff1a8' });
}

// ---------------- dialogue ----------------
function queueDialogue(speaker, text) {
  G.dialogQueue.push({ speaker, text });
  if ($('#dialogue').classList.contains('hidden')) nextDialogue();
}
function nextDialogue() {
  const box = $('#dialogue');
  const d = G.dialogQueue.shift();
  if (!d) {
    box.classList.add('hidden');
    G.holdQuest = false;
    const after = G.afterDialogue; G.afterDialogue = [];
    after.forEach(fn => fn());
    renderHud();
    if (G.pendingEnding) openEnding();
    return;
  }
  box.classList.remove('hidden');
  $('#dlg-name').textContent = d.speaker || '';
  $('#dlg-text').textContent = d.text;
  drawPortrait($('#portrait'), d.speaker);
  audio.sfx('page');
}
function dialogueOpen() { return !$('#dialogue').classList.contains('hidden'); }

function drawPortrait(cv, who) {
  const key = (who || '').toLowerCase();
  const c = cv.getContext('2d');
  c.imageSmoothingEnabled = false;
  c.clearRect(0, 0, cv.width, cv.height);
  if (G.chars[key]) c.drawImage(G.chars[key].down[0], 0, 0);
  else if (key === 'cat') c.drawImage(G.catSprites.left[0], 0, 0, 12, 12, 0, 4, 12, 12); // 14x12 sprite, cropped to the 12px-wide portrait
  else if (key === 'you') c.drawImage(G.chars.player.down[0], 0, 0);
  else c.drawImage(ICONS.flower, 2, 4);
}

// ---------------- modal panels ----------------
function openModal(kind, data = {}) { G.modal = { kind, ...data }; audio.sfx('open'); renderModal(); }
function closeModal() {
  if (G.modal?.kind === 'ending' && G.state?.mode === 'completed') return; // the assessed session stays on the ending
  G.modal = null; $('#modal').classList.add('hidden');
}

function costRows(cost) {
  const s = G.state, inv = s.inventory;
  const row = (icon, label, have, need) =>
    need > 0 ? `<div class="row">${ico(icon)}<span class="grow">${label}</span><span class="${have >= need ? 'ok' : 'bad'}">${have} / ${need}</span></div>` : '';
  return row('wood', 'Wood', inv.wood, cost.wood) + row('stone', 'Stone', inv.stone, cost.stone) +
    row('coin', 'Coins', s.coins, cost.coins) + row('flower', 'Flowers', inv.flower, cost.flowers);
}

function card(who, name, html) {
  return `<div class="card"><canvas data-portrait="${who}" width="12" height="16"></canvas><div><b>${esc(name)}</b><br>${html}</div></div>`;
}

function lastLine(speaker) {
  const j = G.state.journal || [];
  for (let i = j.length - 1; i >= 0; i--) if (j[i].speaker === speaker) return j[i].text;
  return '';
}

function renderModal() {
  const m = G.modal, s = G.state;
  if (!m || !s) return;
  const box = $('#modal-box');
  let h = '';
  switch (m.kind) {
    case 'seed':
      h = `<h3>Plant seeds</h3><p>Choose a crop for this plot. Seeds are free. Water it after planting.</p>
        <div class="row">${ico('carrot')}<span class="grow">Carrot &middot; grows in ${R.fmtTime(s.growSeconds.carrot)} &middot; sells ${s.prices.carrot}c</span><button class="primary" data-act="plant" data-crop="carrot">1 &middot; Plant</button></div>
        <div class="row">${ico('strawberry')}<span class="grow">Strawberry &middot; grows in ${R.fmtTime(s.growSeconds.strawberry)} &middot; sells ${s.prices.strawberry}c</span><button class="primary" data-act="plant" data-crop="strawberry">2 &middot; Plant</button></div>
        <div class="actions"><button data-act="close">Cancel (Esc)</button></div>`;
      break;
    case 'shop': {
      h = `<h3>My Shop</h3>`;
      if (s.pendingVisitor) {
        const v = s.pendingVisitor;
        h += card(v, NAMES[v], `has come in to buy some of your fresh produce!<div class="actions"><button class="primary" data-act="talk" data-npc="${v}">Talk to ${NAMES[v]}</button></div>`);
      }
      for (const npc of ['mia', 'sam', 'rachel']) {
        const f = s.npcEncounterFlags[npc];
        if (f?.met && !f.resolved) {
          const b = BUILDING_OF[npc], r = s.repairs[b];
          h += card(npc, NAMES[npc], `<i>"${esc(lastLine(NAMES[npc]))}"</i><div class="note">Objective: repair the ${esc(G.objById[b].label)}</div>${costRows(r.cost)}`);
        }
      }
      for (const item of ['carrot', 'strawberry']) {
        const n = s.inventory[item], price = s.prices[item];
        h += `<div class="row">${ico(item)}<span class="grow">${ITEM_INFO[item][1]} &times; ${n} &middot; ${price}c each</span>
          <button data-act="sell" data-item="${item}" ${n < 1 ? 'disabled' : ''}>Sell One</button>
          <button data-act="sellall" data-item="${item}" ${n < 1 ? 'disabled' : ''}>Sell All (${n * price}c)</button></div>`;
      }
      if (s.inventory.carrot + s.inventory.strawberry === 0) h += `<p class="note">Nothing to sell yet. Harvest crops from the farm first.</p>`;
      h += `<div class="row">${ico('coin')}<b>${s.coins} coins</b></div><div class="actions"><button data-act="close">Close (Esc)</button></div>`;
      break;
    }
    case 'building': {
      const o = G.objById[m.id], r = s.repairs[m.id], npc = NPC_OF[m.id];
      h = `<h3>${esc(o.label)}</h3>`;
      if (r.repaired) {
        h += `<p class="ok">Restored! Warm light spills from the windows.</p>` +
          card(npc, NAMES[npc], `<div class="actions"><button class="primary" data-act="talk" data-npc="${npc}">Talk to ${NAMES[npc]}</button></div>`);
      } else {
        h += `<p>Boarded up and dark. Repairing it needs:</p>${costRows(r.cost)}`;
        if (r.lockedReason) h += `<p class="note">${esc(r.lockedReason)}</p>`;
        else if (!r.hasResources) h += `<p class="note">Gather the missing materials and coins, then come back.</p>`;
        h += `<div class="actions"><button class="primary" data-act="repair" data-id="${m.id}" ${r.canRepair ? '' : 'disabled'}>Repair</button></div>`;
      }
      h += `<div class="actions"><button data-act="close">Close (Esc)</button></div>`;
      break;
    }
    case 'dairy': {
      const unlocked = s.cat.unlocked;
      h = `<h3>Dairy Farm</h3>` + card('joan', 'Farmer Joan', unlocked
        ? `"Fresh milk, ${s.dairyMilkPrice} coins a bottle. That stray by the bakery would love some!"`
        : `"Not much call for milk these days. Come back if you ever need some."`);
      h += `<div class="row">${ico('milk')}<span class="grow">Milk in bag: ${s.inventory.milk}</span>${ico('coin')} ${s.coins}</div>
        <div class="actions"><button class="primary" data-act="buymilk" ${unlocked && s.coins >= s.dairyMilkPrice ? '' : 'disabled'}>Buy Milk (${s.dairyMilkPrice}c)</button><button data-act="close">Close (Esc)</button></div>`;
      if (unlocked && s.coins < s.dairyMilkPrice) h += `<p class="note">You need ${s.dairyMilkPrice} coins. Sell some crops first.</p>`;
      break;
    }
    case 'cat': {
      const c = s.cat;
      const heartsTxt = '&#9829;'.repeat(c.friendship) + '&#9825;'.repeat(Math.max(0, c.friendshipThreshold - c.friendship));
      const status = c.adopted ? (catFollowing() ? 'Content and following you.' : 'A little hungry - waiting patiently.') : (c.discovered ? 'Wary, but curious.' : 'A stray cat sitting near the old path.');
      h = `<h3>${c.adopted ? 'Your Cat' : 'Stray Cat'}</h3>` + card('cat', c.adopted ? 'Companion' : 'Stray cat', `<span class="hearts">${heartsTxt}</span><br>${status}`) +
        `<div class="actions"><button class="primary" data-act="feed" ${s.inventory.milk > 0 ? '' : 'disabled'}>Feed Milk (${s.inventory.milk})</button><button data-act="pet">Pet</button><button data-act="close">Leave (Esc)</button></div>`;
      if (s.inventory.milk < 1) h += `<p class="note">You have no milk. The Dairy Farm west of the Heartwood sells it.</p>`;
      break;
    }
    case 'journal': {
      h = `<h3>Journal</h3>`;
      const done = s.completedQuestIds.map(q => q.replace(/_/g, ' ')).join(', ');
      if (done) h += `<p class="note">Completed: ${esc(done)}</p>`;
      const entries = [...(s.journal || [])].reverse();
      h += entries.length ? entries.map(e => `<div class="journal-entry"><b>${esc(e.speaker)}:</b> ${esc(e.text)}</div>`).join('') : '<p class="note">No entries yet. Explore Willowmere.</p>';
      h += `<div class="actions"><button data-act="close">Close (Esc)</button></div>`;
      break;
    }
    case 'pause':
      h = `<h3>Paused</h3>
        <div class="row"><kbd>W A S D</kbd><span class="grow">Move (arrow keys also work)</span></div>
        <div class="row"><kbd>E</kbd><span class="grow">Interact with what's in front of you</span></div>
        <div class="row"><kbd>Esc</kbd><span class="grow">Close panels / this menu</span></div>
        <p class="note">Your progress is saved automatically.</p>
        <div class="actions"><button data-act="home">Home screen</button><button data-act="newgame">New Game</button><button class="primary" data-act="close">Resume</button></div>`;
      break;
    case 'confirm-new':
      h = `<h3>Start a new game?</h3><p>A brand new session will be created. Your current save is kept on the server and can be resumed with its link.</p>
        <div class="actions"><button data-act="close">Cancel</button><button class="primary" data-act="confirmnew">Start New Game</button></div>`;
      break;
    case 'levelup': {
      const n = m.level;
      h = `<div class="lvl-box"><div class="lvl-kicker">Level ${n} cleared!</div>
        <div class="lvl-title">${esc(LIFE_TITLES[n])}</div>
        <div class="lvl-pips">${[1, 2, 3, 4].map(i => `<span class="${i <= n ? 'on' : ''}"></span>`).join('')}</div>
        <p style="text-align:center">${esc(LIFE_TOASTS[n])}</p>
        ${n < 4 ? `<p class="note" style="text-align:center">Next: Level ${n + 1} &middot; ${esc(LIFE_TITLES[n + 1])}</p>` : ''}
        <div class="actions" style="justify-content:center"><button class="primary" data-act="close">Continue (E)</button></div></div>`;
      break;
    }
    case 'ending': {
      const st = s.stats;
      h = `<div class="end-title">Welcome Home</div>
        <p style="text-align:center"><i>"${esc(lastLine('Grandma'))}"</i></p>
        <p style="text-align:center">The Heartwood is in full bloom. Willowmere is alive again.</p>
        <div class="row"><span class="grow">Outcome</span><b>${esc(s.outcome)}</b></div>
        <div class="row"><span class="grow">Score</span><b>${s.score ?? '-'}</b></div>
        <div class="row"><span class="grow">Coins earned &middot; crops sold</span>${st.coinsEarned} &middot; ${st.cropsSold}</div>
        <div class="row"><span class="grow">Trees &middot; flowers replanted</span>${st.treesReplanted} &middot; ${st.flowersReplanted}</div>`;
      h += s.mode === 'completed'
        ? `<p class="note">This story session is now complete and locked. Free play continues in a new linked session.</p>
           <div class="actions"><button data-act="title">Title screen</button><button class="primary" data-act="freeplay">Continue in Free Play</button></div>`
        : `<div class="actions"><button class="primary" data-act="close">Keep playing</button></div>`;
      break;
    }
  }
  box.innerHTML = h;
  box.querySelectorAll('canvas[data-portrait]').forEach(cv => drawPortrait(cv, cv.dataset.portrait));
  $('#modal').classList.remove('hidden');
}

$('#modal-box').addEventListener('click', async (ev) => {
  const b = ev.target.closest('button');
  if (!b || b.disabled) return;
  const m = G.modal;
  switch (b.dataset.act) {
    case 'close': closeModal(); break;
    case 'plant': await plant(b.dataset.crop); break;
    case 'sell': await act({ type: 'SELL', targetId: 'shop', item: b.dataset.item, quantity: 1 }); break;
    case 'sellall': await act({ type: 'SELL', targetId: 'shop', item: b.dataset.item, all: true }); break;
    case 'talk': {
      const res = await act({ type: 'TALK', targetId: `npc:${b.dataset.npc}` });
      if (res && m?.kind === 'building') closeModal();
      break;
    }
    case 'repair': { const res = await act({ type: 'REPAIR', targetId: b.dataset.id }); if (res) closeModal(); break; }
    case 'buymilk': await act({ type: 'BUY_MILK', targetId: 'dairy' }, { sfx: 'coin' }); break;
    case 'feed': { const res = await act({ type: 'FEED_CAT', targetId: 'cat' }); if (res) closeModal(); break; }
    case 'pet': { const res = await act({ type: 'TALK', targetId: 'cat' }); if (res) closeModal(); break; }
    case 'newgame': openModal('confirm-new'); break;
    case 'home': G.modal = null; $('#modal').classList.add('hidden'); showTitle(); break;
    case 'confirmnew': G.modal = null; $('#modal').classList.add('hidden'); await newGame(); break;
    case 'freeplay': await startFreePlay(); break;
    case 'title': G.modal = null; $('#modal').classList.add('hidden'); showTitle(); break;
  }
});

async function plant(crop) {
  const id = G.modal?.plotId;
  closeModal();
  if (id) await act({ type: 'PLANT', targetId: id, cropType: crop }, { sfx: 'plant' });
}

function openEnding() {
  G.pendingEnding = false;
  if (G.state?.outcome !== 'completed') return;
  for (let i = 0; i < 3; i++) setTimeout(() => sparkle(320, 240, 30), i * 400);
  openModal('ending');
}

async function startFreePlay() {
  try {
    const s = await api.freePlay(G.sessionId);
    G.modal = null; $('#modal').classList.add('hidden');
    enterSession(s);
    toast('Free play: Willowmere is yours. Keep farming!', 'quest');
  } catch (e) { toast(e.message, 'warn'); }
}

async function hint() {
  if (!G.sessionId) return;
  try {
    const h = await api.hint(G.sessionId);
    queueDialogue('Hint', h.hint + (h.source === 'fallback' ? `  (offline hint - ${h.fallbackReason})` : ''));
  } catch (e) { toast(e.message, 'warn'); }
}

function toggleMute() {
  const m = audio.toggleMute();
  $('#btn-mute').innerHTML = m ? '&#215;' : '&#9834;';
  toast(m ? 'Sound muted' : 'Sound on');
}

// ---------------- HUD ----------------
function renderHud() {
  const s = G.state;
  if (!s) return;
  const q = $('#quest');
  if (s.heartwoodVisited && s.activeQuest && !G.holdQuest) {
    const aq = s.activeQuest;
    const next = aq.steps.find(x => !x.done);
    const doneCount = aq.steps.filter(x => x.done).length;
    let html = `<div class="qt">${esc(aq.title)}${aq.steps.length ? `<span class="qtoggle">${doneCount}/${aq.steps.length} ${G.questExpanded ? '&#9650;' : '&#9660;'} Q</span>` : ''}</div><div class="qo">&#9656; ${esc(aq.objective)}</div>`;
    if (aq.steps.length && G.questExpanded) html += '<ul>' + aq.steps.map(x => `<li class="${x.done ? 'done' : x === next ? 'next' : ''}">${x.done ? '&#10003;' : '&#9675;'} ${esc(x.label)}</li>`).join('') + '</ul>';
    if (s.sideQuest) html += `<div class="side">&#9829; ${esc(s.sideQuest.title)}: ${esc(s.sideQuest.objective)}</div>`;
    q.innerHTML = html;
    q.classList.remove('hidden');
  } else q.classList.add('hidden');

  $('#coins').innerHTML = `${ico('coin')} ${s.coins}`;
  const inv = s.inventory;
  let h = '';
  for (const [key, [icon, label]] of Object.entries(ITEM_INFO)) {
    if (key === 'milk' && !s.cat.unlocked) continue;
    h += `<div class="inv ${inv[key] ? '' : 'zero'}" data-item="${key}" title="${label}">${ico(icon)}<span class="lbl">${label}</span><span class="n">${inv[key]}</span></div>`;
  }
  if (s.cat.unlocked) h += `<div class="inv" data-item="cat" title="Cat friendship">${ico('catFriend')}<span class="lbl">Cat friendship</span><span class="n">${s.cat.friendship}/${s.cat.friendshipThreshold}</span></div>`;
  $('#inventory').innerHTML = h;
}
function toggleQuest() { G.questExpanded = !G.questExpanded; renderHud(); }
$('#quest').addEventListener('click', toggleQuest);

// Only the in-view HUD (coins, buttons, prompt) is hidden on the home screen and during the intro.
// The side column stays on the home screen (showing the loaded save's satchel); startIntro() hides it via #stage.intro.
function showHud(on) {
  $('#hud').classList.toggle('hidden', !on);
  if (on) $('#stage').classList.remove('intro');
}

$('#inventory').addEventListener('click', (ev) => {
  const el = ev.target.closest('.inv');
  if (!el) return;
  const info = ITEM_INFO[el.dataset.item];
  toast(info ? `${info[1]}: ${info[2]}` : 'Cat friendship: feed the stray cat milk to earn its trust.');
});

// ---------------- interaction ----------------
// Before the Heartwood is touched, it is the only thing the player can interact with (the server enforces this too).
const heartwoodLocked = () => !!G.state && !G.state.heartwoodVisited && !G.state.activeQuestId;

function findTarget() {
  const p = G.player;
  let best = null, bd = Infinity;
  if (heartwoodLocked()) {
    const h = G.objById.heartwood;
    return dist(p, h) <= h.interactRadius ? h : null;
  }
  for (const o of G.world.objects) {
    const d = dist(p, o);
    if (d <= o.interactRadius && d < bd) { best = o; bd = d; }
  }
  const c = G.state?.cat;
  if (!best && c?.unlocked) {
    const sp = c.catPosition;
    if (Math.hypot(p.x - sp.x, p.y - sp.y) <= 28 && dist(p, G.cat) <= 30) best = { id: 'cat', type: 'cat', x: G.cat.x, y: G.cat.y, label: 'Cat' };
  }
  return best;
}

function describe(t) {
  const s = G.state;
  switch (t.type) {
    case 'plot': {
      const p = s.plots.find(x => x.id === t.id), st = liveStatus(p);
      if (st === 'empty') return 'Plant seeds';
      if (st === 'planted') return `Water the ${p.cropType}`;
      if (st === 'growing') return `${cap(p.cropType)} growing &middot; ${R.fmtTime(remaining(p))}`;
      return `Harvest ${p.cropType}`;
    }
    case 'tree': {
      const p = s.trees.find(x => x.id === t.id), st = liveStatus(p);
      if (st === 'mature') return 'Chop tree';
      if (st === 'empty') return `Plant tree seed (${s.inventory.treeSeed})`;
      if (st === 'planted') return 'Water sapling';
      return `Sapling growing &middot; ${R.fmtTime(remaining(p))}`;
    }
    case 'flower': {
      const p = s.flowers.find(x => x.id === t.id), st = liveStatus(p);
      if (st === 'mature') return 'Pluck flower';
      if (st === 'empty') return `Plant flower seeds (${s.inventory.flowerSeed})`;
      if (st === 'planted') return 'Water flower seeds';
      return `Flowers blooming &middot; ${R.fmtTime(remaining(p))}`;
    }
    case 'stone': {
      const n = s.stones.find(x => x.id === t.id);
      return stoneAvailable(n) ? 'Mine stone' : `Stone regrowing &middot; ${R.fmtTime((Date.parse(n.availableAt) - serverNow()) / 1000)}`;
    }
    case 'shop': return s.pendingVisitor ? `Open shop &middot; <b>${NAMES[s.pendingVisitor]} is waiting!</b>` : 'Open shop (sell produce)';
    case 'heartwood': return s.heartwoodVisited ? 'Visit the Heartwood' : 'Touch the Heartwood';
    case 'house': return "Grandma's cottage";
    case 'building': return s.repairs[t.id].repaired ? `Visit the ${t.label}` : `Inspect the ${t.label} (repair)`;
    case 'dairy': return 'Dairy Farm &middot; buy milk';
    case 'cat': return s.inventory.milk > 0 ? 'Feed / pet the cat' : 'Pet the cat';
  }
  return t.label;
}
const cap = (w) => w ? w[0].toUpperCase() + w.slice(1) : '';

async function interact() {
  const t = G.target, s = G.state;
  if (!t || !s) return;
  switch (t.type) {
    case 'plot': {
      const p = s.plots.find(x => x.id === t.id), st = liveStatus(p);
      if (st === 'empty') openModal('seed', { plotId: t.id });
      else if (st === 'planted') { droplets(t.x, t.y); await act({ type: 'WATER', targetId: t.id }, { sfx: 'water' }); }
      else if (st === 'growing') toast(`Still growing - ${R.fmtTime(remaining(p))} to go.`);
      else await act({ type: 'HARVEST', targetId: t.id }, { sfx: 'harvest' });
      break;
    }
    case 'tree': {
      const p = s.trees.find(x => x.id === t.id), st = liveStatus(p);
      if (st === 'mature') await act({ type: 'CHOP', targetId: t.id }, { sfx: 'chop' });
      else if (st === 'empty') await act({ type: 'REPLANT', targetId: t.id }, { sfx: 'plant' });
      else if (st === 'planted') { droplets(t.x, t.y); await act({ type: 'WATER', targetId: t.id }, { sfx: 'water' }); }
      else toast(`The sapling is growing - ${R.fmtTime(remaining(p))} to go.`);
      break;
    }
    case 'flower': {
      const p = s.flowers.find(x => x.id === t.id), st = liveStatus(p);
      if (st === 'mature') await act({ type: 'HARVEST', targetId: t.id }, { sfx: 'pluck' });
      else if (st === 'empty') await act({ type: 'REPLANT', targetId: t.id }, { sfx: 'plant' });
      else if (st === 'planted') { droplets(t.x, t.y); await act({ type: 'WATER', targetId: t.id }, { sfx: 'water' }); }
      else toast(`The flowers are blooming - ${R.fmtTime(remaining(p))} to go.`);
      break;
    }
    case 'stone': await act({ type: 'MINE', targetId: t.id }, { sfx: 'mine' }); break;
    case 'shop': openModal('shop'); break;
    case 'heartwood': await act({ type: 'TALK', targetId: 'heartwood' }, { sfx: 'bell' }); break;
    case 'house': await act({ type: 'TALK', targetId: 'house' }); break;
    case 'building': openModal('building', { id: t.id }); break;
    case 'dairy': openModal('dairy'); break;
    case 'cat': openModal('cat'); break;
  }
}

// ---------------- input ----------------
const MOVE_KEYS = { w: 'up', arrowup: 'up', s: 'down', arrowdown: 'down', a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right' };
window.addEventListener('keydown', (e) => {
  audio.ensure();
  const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();

  if (G.mode === 'intro') {
    if (k === 'escape') G.cinematic.finish();
    else if (k === ' ' || k === 'enter' || k === 'e') G.cinematic.next();
    return;
  }
  if (G.mode !== 'play') return;

  if (dialogueOpen()) {
    if (k === 'e' || k === ' ' || k === 'enter') nextDialogue();
    if (k === 'escape') { G.dialogQueue = []; nextDialogue(); }
    if (k === 'escape') G.keys.clear();
    return;
  }
  if (G.modal) {
    if (k === 'escape' || (k === 'j' && G.modal.kind === 'journal')) closeModal();
    if (G.modal?.kind === 'levelup' && !e.repeat && (k === 'e' || k === ' ' || k === 'enter')) closeModal();
    if (G.modal?.kind === 'seed' && (k === '1' || k === '2')) plant(k === '1' ? 'carrot' : 'strawberry');
    return;
  }
  if (MOVE_KEYS[k]) { G.keys.add(MOVE_KEYS[k]); return; }
  if (e.repeat) return;
  if (k === 'e') interact();
  else if (k === 'escape') openModal('pause');
  else if (k === 'j') openModal('journal');
  else if (k === 'h') hint();
  else if (k === 'm') toggleMute();
  else if (k === 'q') toggleQuest();
});
window.addEventListener('keyup', (e) => { const d = MOVE_KEYS[e.key.toLowerCase()]; if (d) G.keys.delete(d); });
window.addEventListener('blur', () => G.keys.clear());
window.addEventListener('pointerdown', () => audio.ensure());
$('#dialogue').addEventListener('click', () => nextDialogue());
$('#caption').addEventListener('click', () => G.cinematic?.next());
$('#btn-skip').addEventListener('click', () => G.cinematic?.finish());
$('#btn-journal').addEventListener('click', () => G.mode === 'play' && !G.modal && openModal('journal'));
$('#btn-hint').addEventListener('click', () => hint());
$('#btn-mute').addEventListener('click', () => toggleMute());
$('#btn-menu').addEventListener('click', () => G.mode === 'play' && !G.modal && openModal('pause'));
canvas.addEventListener('click', () => { if (G.mode === 'intro') G.cinematic.next(); });

// ---------------- movement + sync ----------------
function blocked(x, y) {
  if (x < 5 || x > G.world.width - 5 || y < 22 || y > G.world.height - 2) return true;
  const bx = x - 5, by = y - 6;
  return G.world.solids.some(s => bx < s.x + s.w && bx + 10 > s.x && by < s.y + s.h && by + 6 > s.y);
}

function updatePlayer(dt) {
  const p = G.player;
  const canMove = G.mode === 'play' && !G.modal && !dialogueOpen() && G.state?.mode !== 'completed';
  let dx = 0, dy = 0;
  if (canMove) {
    if (G.keys.has('up')) dy -= 1;
    if (G.keys.has('down')) dy += 1;
    if (G.keys.has('left')) dx -= 1;
    if (G.keys.has('right')) dx += 1;
  }
  const wasMoving = p.moving;
  p.moving = dx !== 0 || dy !== 0;
  if (p.moving) {
    if (dx && dy) { dx *= Math.SQRT1_2; dy *= Math.SQRT1_2; }
    p.facing = dy < 0 ? 'up' : dy > 0 ? 'down' : dx < 0 ? 'left' : 'right';
    if (Math.abs(dx) > 0 && dy !== 0) p.facing = dx < 0 ? 'left' : 'right';
    const nx = p.x + dx * SPEED * dt, ny = p.y + dy * SPEED * dt;
    const stuck = blocked(p.x, p.y); // never trap a player whose saved spot overlaps a solid
    if (stuck || !blocked(nx, p.y)) p.x = nx;
    if (stuck || !blocked(p.x, ny)) p.y = ny;
    p.anim += dt;
  } else p.anim = 0;

  const now = performance.now();
  const moved = G.lastSent && (Math.abs(G.lastSent.x - p.x) > 0.5 || Math.abs(G.lastSent.y - p.y) > 0.5);
  if (G.state && G.state.mode !== 'completed' && ((moved && now - G.lastSync > 200) || (wasMoving && !p.moving))) {
    G.lastSync = now;
    act({ type: 'MOVE' }, { silent: true });
  }
}

function updateCat(dt) {
  const c = G.state?.cat;
  if (!c?.unlocked) return;
  const p = G.player;
  let tx, ty;
  if (catFollowing()) {
    const off = { up: [0, 12], down: [0, -10], left: [14, 0], right: [-14, 0] }[p.facing];
    tx = p.x + off[0]; ty = p.y + off[1];
  } else { tx = c.catPosition.x; ty = c.catPosition.y; }
  const d = Math.hypot(tx - G.cat.x, ty - G.cat.y);
  if (d > 160) { G.cat.x = tx; G.cat.y = ty; } // snap if separated
  const k = Math.min(1, dt * 3.5);
  const vx = (tx - G.cat.x) * k;
  G.cat.x += vx; G.cat.y += (ty - G.cat.y) * k;
  G.cat.moving = d > 3;
  if (Math.abs(vx) > 0.05) G.cat.facing = vx < 0 ? 'left' : 'right';
  G.cat.anim += dt;

  // Every so often the cat meows on its own - more often when it's hungry and waiting for milk.
  // Louder close by, fading out with distance.
  G.catBubble = Math.max(0, (G.catBubble || 0) - dt);
  if (G.catMeowAt == null) G.catMeowAt = G.t + 8 + Math.random() * 10;
  if (G.mode === 'play' && G.t >= G.catMeowAt) {
    const hungry = c.adopted && !catFollowing();
    const far = Math.hypot(p.x - G.cat.x, p.y - G.cat.y);
    const vol = 0.05 * Math.max(0, 1 - far / 320);
    if (vol > 0.004) {
      audio.meow({ vol, pitch: hungry ? 0.95 : 1.05 + Math.random() * 0.15, len: hungry ? 0.7 : 0.45 + Math.random() * 0.2 });
      G.catBubble = 1.2;
    }
    G.catMeowAt = G.t + (hungry ? 10 + Math.random() * 12 : 22 + Math.random() * 30);
  }
}

function updateCows(dt) {
  for (const c of G.cows) {
    if (G.lifeLevel < 1) { c.vx = 0; continue; }
    c.wait -= dt;
    if (c.wait <= 0) { c.vx = Math.random() < 0.4 ? 0 : (Math.random() < 0.5 ? -6 : 6); c.wait = 2 + Math.random() * 4; }
    c.x = Math.min(c.max, Math.max(c.min, c.x + c.vx * dt));
    if (c.vx) c.flip = c.vx < 0;
  }
}

// ---------------- village life (client-side presentation only) ----------------
// Level 0: just arrived, the village is grey and still (the forest stays lush). Each level restores colour + movement.
function lifeLevel(s) {
  if (!s) return 0;
  if (s.mode !== 'story' || s.repairedBuildings.includes('flower_shop')) return 4;
  if (s.repairedBuildings.includes('museum')) return 3;
  if (s.repairedBuildings.includes('bakery')) return 2;
  if (s.completedQuestIds.includes('learn_the_land')) return 1;
  return 0;
}
const LIFE_TITLES = [null, 'Willowmere Stirs', 'Colour Returns', 'The Birds Come Home', 'Full Bloom'];
const LIFE_TOASTS = [null,
  'Willowmere stirs. A lamp flickers on, and somewhere the crickets begin to sing.',
  'Colour seeps back into the village. The bushes are putting out leaves.',
  'Birds have returned to Willowmere. The flower beds are waking up.',
  'Willowmere is in full bloom!'];

function updateLife(dt) {
  const lvl = lifeLevel(G.state);
  if (lvl !== G.lifeLevel) {
    if (G.lifeLevel >= 0 && lvl > G.lifeLevel && LIFE_TOASTS[lvl]) G.pendingLevelUp = lvl;
    if (G.lifeLevel < 0) G.life = lvl / 4; // first load: no fade
    G.lifeLevel = lvl;
  }
  // show the level-cleared window once nothing else (dialogue, another window) is in the way
  if (G.pendingLevelUp && G.mode === 'play' && !G.modal && !dialogueOpen()) {
    const up = G.pendingLevelUp; G.pendingLevelUp = 0;
    if (!G.pendingEnding && G.state?.outcome !== 'completed') { // the ending screen is the final celebration
      for (let i = 0; i < 2; i++) setTimeout(() => sparkle(320, 240, 24), i * 350);
      openModal('levelup', { level: up });
    }
  }
  const target = lvl / 4;
  if (G.life < target) G.life = Math.min(target, G.life + dt * 0.06); // a slow ~4 s wash of colour per level
  else if (G.life > target) G.life = Math.max(target, G.life - dt * 0.5);
  // The farm recovers on its own, ahead of the village: sowing and watering bring its colour back gradually.
  const ft = Math.max(farmTarget(G.state), lvl / 4);
  if (G.farm < 0) G.farm = ft;
  else if (G.farm < ft) G.farm = Math.min(ft, G.farm + dt * 0.05); // ~6 s for the first watering's step
  else if (G.farm > ft) G.farm = Math.max(ft, G.farm - dt * 0.02);
  if (Math.abs(G.life - G.audioLife) > 0.01) { G.audioLife = G.life; audio.setLife(G.life); }
}

// decorative props on free grass (no collision, purely visual)
const BUSHES = [[18, 168], [158, 176], [226, 196], [418, 172], [456, 198], [616, 178], [300, 458], [124, 310], [208, 300],
  [456, 282], [592, 304], [614, 270], [164, 386], [236, 398], [404, 384], [470, 400], [20, 392], [622, 398]];
const BEDS = [[244, 268], [396, 268], [244, 314], [396, 314]];
// The well east of the Heartwood plaza (bottom-centre of its stone ring; the base is a solid in World.cs),
// with flower tufts around it as [dx, dy] offsets from that point.
const WELL = [522, 300];
const WELL_FLOWERS = [[-22, -4], [-19, 2], [-12, 5], [-4, 7], [5, 6], [13, 5], [20, 2], [23, -4], [-25, -12], [25, -12], [-8, 9], [9, 9]];

function buildDecor() {
  const r = mulberry(11);
  const blocked = (x, y) =>
    G.world.zones.some(z => z.kind !== 'meadow' && x > z.area.x - 4 && x < z.area.x + z.area.w + 4 && y > z.area.y - 2 && y < z.area.y + z.area.h + 8) ||
    G.world.objects.some(o => o.bounds && x > o.bounds.x - 6 && x < o.bounds.x + o.bounds.w + 6 && y > o.bounds.y - 4 && y < o.bounds.y + o.bounds.h + 10) ||
    BUSHES.some(([bx, by]) => Math.abs(bx - x) < 10 && Math.abs(by - y) < 8) ||
    (x > 10 && x < 120 && y > 262 && y < 312) || // cow pen
    (x > WELL[0] - 34 && x < WELL[0] + 34 && y > WELL[1] - 44 && y < WELL[1] + 14); // well + its flowers
  G.grass = [];
  for (let i = 0; i < 400 && G.grass.length < 70; i++) {
    const x = 6 + Math.floor(r() * 628), y = 118 + Math.floor(r() * 356);
    if (!blocked(x, y)) G.grass.push([x, y, i]);
  }
}
function mulberry(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Offscreen buffers: world frame (W), graded chunk buffer, scratch, and the lush-forest mask.
const FILTER_OK = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;
function makeCanvas() { const c = document.createElement('canvas'); c.width = 640; c.height = 480; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return [c, x]; }
function initBuffers() {
  [G.wcanvas, G.wctx] = makeCanvas();
  [G.buf, G.bctx] = makeCanvas();
  [G.tmp, G.tctx] = makeCanvas();
  const [m, mx] = makeCanvas();
  const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  mx.fillStyle = '#000'; mx.fillRect(0, 0, 640, 112);
  for (let y = 112; y < 126; y++) {
    const d = 1 - (y - 111) / 15;
    for (let x = 0; x < 640; x++) if ((BAYER[y % 4][x % 4] + 0.5) / 16 < d) mx.fillRect(x, y, 1, 1);
  }
  G.lushMask = m;
  G.fcanvas = document.createElement('canvas'); G.fcanvas.width = FARM_BOX.w; G.fcanvas.height = FARM_BOX.h;
  G.fctx = G.fcanvas.getContext('2d'); G.fctx.imageSmoothingEnabled = false;
}
const gradeFilter = (v) =>
  `saturate(${(0.18 + 0.82 * v).toFixed(3)}) sepia(${(0.55 * (1 - v)).toFixed(3)}) brightness(${(0.92 + 0.08 * v).toFixed(3)}) contrast(${(0.88 + 0.12 * v).toFixed(3)})`;

// Grade everything drawn into the chunk buffer so far (except the lush forest), then clear it.
function flushGraded() {
  const wc = G.wctx, b = G.buf, bc = G.bctx, tc = G.tctx;
  tc.clearRect(0, 0, 640, 480);
  tc.drawImage(b, 0, 0);
  tc.globalCompositeOperation = 'destination-in'; tc.drawImage(G.lushMask, 0, 0); tc.globalCompositeOperation = 'source-over';
  if (FILTER_OK) { wc.filter = gradeFilter(G.life); wc.drawImage(b, 0, 0); wc.filter = 'none'; }
  else {
    bc.globalCompositeOperation = 'source-atop';
    bc.fillStyle = `rgba(150,138,114,${(0.62 * (1 - G.life)).toFixed(3)})`; bc.fillRect(0, 0, 640, 480);
    bc.globalCompositeOperation = 'source-over';
    wc.drawImage(b, 0, 0);
  }
  wc.drawImage(G.tmp, 0, 0);
  bc.clearRect(0, 0, 640, 480);
}

// The farm has its own colour grade (G.farm, never below the village's), applied straight onto the world frame.
// The field and the crops are graded separately so the plants stay a little brighter than the soil around them.
function drawFarm(t) {
  const s = G.state, B = FARM_BOX, fc = G.fctx, wc = G.wctx;
  const F = Math.max(G.farm, G.life), plots = G.world.objects.filter(o => o.type === 'plot');
  const layer = (v, draw) => {
    fc.clearRect(0, 0, B.w, B.h);
    fc.save(); fc.translate(-B.x, -B.y); draw(fc); fc.restore();
    if (FILTER_OK && v < 0.995) wc.filter = gradeFilter(v);
    wc.drawImage(G.fcanvas, B.x, B.y); wc.filter = 'none';
  };
  layer(F, c => drawFarmField(c, F, t, plots));
  layer(Math.min(1, F + 0.3), c => {
    for (const o of plots) {
      const p = s.plots.find(x => x.id === o.id);
      drawCropPlot(c, o, { ...p, status: liveStatus(p) }, progress(p, s.growSeconds[p.cropType]), t);
    }
  });
}

// ---------------- drawing ----------------
function drawWorld() {
  const s = G.state, t = G.t, L = G.life, lvl = G.lifeLevel;
  const grade = L < 0.995;
  const wc = G.wctx, gc = grade ? G.bctx : wc;
  const objs = G.world.objects;
  gc.drawImage(G.terrain, 0, 0);
  drawForestWater(gc, G.world, t); // forest-ground.js: animated pond water
  if (grade) flushGraded();
  drawFarm(t);
  BEDS.forEach(([x, y], i) => R.drawFlowerBed(gc, x, y, lvl >= 4 ? 4 : Math.max(0, lvl - (i % 2)), t, L, i));

  const list = []; // [sortY, draw(ctx), graded]
  const add = (y, fn, graded = true) => list.push([y, fn, graded]);
  for (const o of objs) {
    switch (o.type) {
      case 'tree': { const p = s.trees.find(x => x.id === o.id); add(o.y, c => R.drawTree(c, o, liveStatus(p), progress(p, s.growSeconds.sapling), t, 0.35 + 0.65 * L)); break; }
      case 'stone': { const n = s.stones.find(x => x.id === o.id); add(o.y, c => R.drawStone(c, o, stoneAvailable(n))); break; }
      case 'flower': { const p = s.flowers.find(x => x.id === o.id); add(o.y, c => R.drawFlowerPatch(c, o, liveStatus(p), progress(p, s.growSeconds.flower), t, objs.indexOf(o), 0.35 + 0.65 * L)); break; }
      case 'house': add(o.bounds.y + o.bounds.h, c => R.drawBuilding(c, o, 'house', true, t)); break;
      case 'shop': add(o.bounds.y + o.bounds.h, c => R.drawBuilding(c, o, 'shop', true, t)); break;
      case 'building': add(o.bounds.y + o.bounds.h, c => R.drawBuilding(c, o, o.id, s.repairedBuildings.includes(o.id), t)); break;
      case 'heartwood': add(291, c => R.drawHeartwood(c, o, s.heartwoodStage, t, G.heartPulse, L)); break;
      case 'dairy':
        add(o.bounds.y + 8, c => drawChar(c, G.chars.joan, 'down', 0, o.x, o.bounds.y + 10));
        add(o.bounds.y + 24, c => R.drawStall(c, o, s.cat.unlocked, t));
        break;
    }
  }
  for (const d of forestDecorItems(G.world)) add(d.y, c => d.draw(c, t)); // forest-decor.js: depth-sorted scenery
  LAMPS.forEach(([lx, ly], i) => add(ly, c => R.drawLamp(c, lx, ly, t, lvl > i)));
  add(WELL[1], c => R.drawWell(c, WELL[0], WELL[1]));
  WELL_FLOWERS.forEach(([dx, dy], i) => add(WELL[1] + dy, c => R.drawWellFlower(c, WELL[0] + dx, WELL[1] + dy, i, lvl >= 1)));
  BUSHES.forEach(([x, y], i) => add(y, c => R.drawBush(c, x, y, lvl >= 4 ? 4 : Math.max(0, lvl - (i % 3 === 1 ? 1 : 0)), t, L, i)));
  for (const [x, y, i] of G.grass) add(y, c => R.drawTallGrass(c, x, y, t, L, i));
  G.cows.forEach((c0, i) => add(c0.y + 16, c => R.drawCow(c, c0.x, c0.y, c0.flip, t, !!c0.vx, i)));
  add(PEN_FRONT_Y, drawPenFront); // the pen's front rail stands in front of the cows
  // villagers: visitor in the shop doorway, restored NPCs by their buildings (always in full colour)
  if (s.pendingVisitor) {
    const shop = G.objById.shop;
    add(shop.y - 1, c => { drawChar(c, G.chars[s.pendingVisitor], 'down', 0, shop.x + 22, shop.y - 1); R.drawBubble(c, shop.x + 22, shop.y - 28, '!', '#c84a3a'); }, false);
  }
  for (const [b, npc] of Object.entries(NPC_OF)) {
    if (s.repairedBuildings.includes(b)) {
      const o = G.objById[b], bob = Math.floor(t * 1.5 + o.x) % 4 === 0 ? 1 : 0;
      add(o.y - 1, c => drawChar(c, G.chars[npc], 'down', 0, o.x + 24, o.y - 1 - bob), false);
    }
  }
  if (s.cat.unlocked) add(G.cat.y, c => { drawCatSprite(c); if (G.catBubble > 0) R.drawBubble(c, G.cat.x + 6, G.cat.y - 22, '!', '#c8643a'); }, false);
  const p = G.player;
  add(p.y, c => drawChar(c, G.chars.player, p.facing, p.moving ? 1 + (Math.floor(p.anim * 8) % 2) : 0, p.x, p.y), false);
  list.sort((a, b) => a[0] - b[0]);
  for (const [, fn, graded] of list) {
    if (!grade || graded) fn(gc);
    else { flushGraded(); fn(wc); }
  }
  if (grade) flushGraded();
  drawForestLife(wc, t, G); // forest-life.js: critters and sparkle, drawn over the world

  // timers near the player
  const near = (o) => Math.hypot(o.x - p.x, o.y - p.y) < 70;
  for (const o of objs) {
    let rec = null;
    if (o.type === 'plot') rec = s.plots.find(x => x.id === o.id);
    else if (o.type === 'tree') rec = s.trees.find(x => x.id === o.id);
    else if (o.type === 'flower') rec = s.flowers.find(x => x.id === o.id);
    if (rec && liveStatus(rec) === 'growing' && near(o)) R.drawBubble(wc, o.x, o.y - (o.type === 'tree' ? 30 : 24), R.fmtTime(remaining(rec)));
    if (rec && rec.status === 'planted' && near(o)) R.drawBubble(wc, o.x, o.y - 24, '!', '#3a6ab0');
    if (o.type === 'stone') {
      const n = s.stones.find(x => x.id === o.id);
      if (!stoneAvailable(n) && near(o)) R.drawBubble(wc, o.x, o.y - 20, R.fmtTime((Date.parse(n.availableAt) - serverNow()) / 1000));
    }
  }
  // yellow guide arrow over whatever the current task needs next (hidden once the player is in range of it)
  const gt = guideTarget();
  if (gt && G.target?.id !== gt.id) {
    const ax = Math.round(gt.x), ay = Math.round(gt.top) + Math.round(Math.sin(t * 4) * 3);
    wc.fillStyle = '#2b1d14'; wc.fillRect(ax - 6, ay - 1, 13, 5); wc.fillRect(ax - 4, ay + 4, 9, 2); wc.fillRect(ax - 2, ay + 6, 5, 2); wc.fillRect(ax - 1, ay + 8, 3, 1);
    wc.fillStyle = '#ffd77a'; wc.fillRect(ax - 5, ay, 11, 3); wc.fillRect(ax - 3, ay + 3, 7, 2); wc.fillRect(ax - 1, ay + 5, 3, 2);
    wc.fillStyle = '#fff1b8'; wc.fillRect(ax - 4, ay, 4, 1);
  }
  // target marker
  if (G.target && G.mode === 'play' && !G.modal) {
    const tg = G.target, bob = Math.round(Math.sin(t * 5) * 1.5);
    const top = tg.type === 'cat' ? G.cat.y - 14 : tg.type === 'tree' ? tg.y - 34 : tg.bounds && tg.type !== 'plot' && tg.type !== 'flower' && tg.type !== 'stone' ? tg.y - 34 : tg.y - 20;
    wc.fillStyle = '#2b1d14'; wc.fillRect(tg.x - 3, top + bob - 1, 7, 3); wc.fillRect(tg.x - 2, top + bob + 2, 5, 1); wc.fillRect(tg.x - 1, top + bob + 3, 3, 1);
    wc.fillStyle = '#ffd77a'; wc.fillRect(tg.x - 2, top + bob, 5, 2); wc.fillRect(tg.x - 1, top + bob + 2, 3, 1);
  }
}

// ---------------- task guide ----------------
// Where the yellow guide arrow points for the current task step: { id, x, top } (top = arrow tip height) or null.
// Mirrors the server's HintCatalog: the first unfinished step of the active quest decides the target, and when a step
// needs something the player lacks (a seed, produce, wood...) it points at where to get it instead.
const RESTORE = { restore_bakery: 'bakery', restore_museum: 'museum', restore_flower_shop: 'flower_shop' };
function arrowTop(o) {
  switch (o.type) {
    case 'heartwood': return 222;
    case 'tree': return o.y - 42;
    case 'plot': case 'stone': return o.y - 24;
    case 'flower': return o.y - 26;
    case 'cat': return o.y - 28;
    default: return (o.bounds ? o.bounds.y : o.y) - 14; // buildings, shop, dairy
  }
}
function guideTarget() {
  const s = G.state;
  if (!s || G.mode !== 'play' || G.modal || dialogueOpen() || s.mode === 'completed') return null;
  const at = (o) => o && { id: o.id, x: o.x, top: arrowTop(o) };
  if (heartwoodLocked()) return at(G.objById.heartwood);
  const P = G.player, objs = G.world.objects, inv = s.inventory, shop = G.objById.shop;
  const nearest = (type, rows, ok) => objs.filter(o => o.type === type && ok(rows.find(r => r.id === o.id)))
    .reduce((b, o) => (!b || dist(P, o) < dist(P, b) ? o : b), null);
  const plot = (...sts) => { for (const st of sts) { const o = nearest('plot', s.plots, p => liveStatus(p) === st); if (o) return o; } return null; };
  const tree = (...sts) => { for (const st of sts) { const o = nearest('tree', s.trees, p => liveStatus(p) === st); if (o) return o; } return null; };
  const flower = (...sts) => { for (const st of sts) { const o = nearest('flower', s.flowers, p => liveStatus(p) === st); if (o) return o; } return null; };
  const stone = () => nearest('stone', s.stones, n => stoneAvailable(n));
  const produce = inv.carrot + inv.strawberry;
  // where to get things
  const getProduce = () => plot('mature', 'planted', 'empty', 'growing');
  const getWood = () => tree('mature', 'planted') || (inv.treeSeed > 0 ? tree('empty') : null) || tree('growing');
  const getFlowers = () => flower('mature', 'planted') || (inv.flowerSeed > 0 ? flower('empty') : null) || flower('growing');
  const sellOrGrow = () => (produce > 0 ? shop : getProduce());

  const step = s.activeQuest?.steps?.find(x => !x.done)?.id;
  let o = null;
  if (s.activeQuestId === 'learn_the_land') {
    o = { plant: () => plot('empty'), water: () => plot('planted'), chop: () => tree('mature'), mine: stone,
      replant: () => tree('planted') || (inv.treeSeed > 0 ? tree('empty') : tree('mature')),
      harvest: () => plot('mature', 'planted', 'growing', 'empty'), sell: sellOrGrow }[step]?.() ?? null;
  } else if (RESTORE[s.activeQuestId]) {
    const b = RESTORE[s.activeQuestId], cost = s.repairs[b]?.cost ?? {};
    if (step === 'sell') o = sellOrGrow();
    else if (step === 'talk') o = shop;
    else if (step === 'gather') o = inv.wood < (cost.wood ?? 0) ? getWood() : inv.stone < (cost.stone ?? 0) ? stone()
      : inv.flower < (cost.flowers ?? 0) ? getFlowers() : s.coins < (cost.coins ?? 0) ? sellOrGrow() : G.objById[b];
    else if (step === 'repair') o = G.objById[b];
  }
  if (o) return at(o);
  // side quest: befriending the stray cat (only when the main story has nothing to point at)
  const side = s.sideQuest;
  if (side && (side.id === 'befriend_cat' || (side.id === 'cat_care' && !catFollowing()))) {
    if (inv.milk <= 0) return at(G.objById.dairy);
    return { id: 'cat', x: G.cat.x, top: G.cat.y - 28 };
  }
  return null;
}

function drawChar(c, set, facing, frame, x, y) {
  const spr = set[facing][frame];
  R.drawShadow(c, x, y, 10);
  c.drawImage(spr, Math.round(x - 6), Math.round(y - 16 + (frame ? -((frame % 2)) : 0)));
}

function drawCatSprite(c) {
  const k = G.cat;
  const frame = k.moving ? (Math.floor(k.anim * 6) % 2) : 0;
  R.drawShadow(c, k.x, k.y, 12);
  c.drawImage(G.catSprites[k.facing][frame], Math.round(k.x - 7), Math.round(k.y - 11)); // 14x12 sprite, feet on (x, y)
}

// butterflies (level 2+) and birds (level 3+)
const BUTTERFLY_COUNT = [0, 0, 3, 6, 10];
const BUTTERFLY_COLORS = [['#fff6e0', '#f7d35a'], ['#fff6e0', '#f7d35a', '#7ab8f0', '#f4a6c0'], ['#7ab8f0', '#f4a6c0', '#f7d35a', '#c89af0', '#fff6e0']];
function updateCritters(dt) {
  const lvl = G.lifeLevel;
  const want = BUTTERFLY_COUNT[lvl] || 0;
  if (G.butterflies.length < want && Math.random() < dt * 0.8) {
    const pal = BUTTERFLY_COLORS[Math.min(2, lvl - 2)];
    G.butterflies.push({ x: Math.random() * 640, y: 150 + Math.random() * 280, hx: 0, hy: 0, ph: Math.random() * 10, color: pal[Math.floor(Math.random() * pal.length)], a: Math.random() * 6 });
  }
  if (G.butterflies.length > want) G.butterflies.length = want;
  for (const b of G.butterflies) {
    b.a += (Math.random() - 0.5) * dt * 4;
    b.x += Math.cos(b.a) * 14 * dt; b.y += Math.sin(b.a) * 9 * dt + Math.sin(G.t * 6 + b.ph) * 0.3;
    if (b.x < 4 || b.x > 636) b.a = Math.PI - b.a;
    if (b.y < 130 || b.y > 470) b.a = -b.a;
    b.x = Math.min(636, Math.max(4, b.x)); b.y = Math.min(470, Math.max(130, b.y));
  }
  if (lvl >= 3 && Math.random() < dt * (lvl >= 4 ? 0.12 : 0.06)) {
    const ltr = Math.random() < 0.5, n = 1 + Math.floor(Math.random() * 3), y = 130 + Math.random() * 300;
    for (let i = 0; i < n; i++) G.birds.push({ x: ltr ? -10 - i * 12 : 650 + i * 12, y: y + i * 6, vx: (ltr ? 1 : -1) * (55 + Math.random() * 10), ph: Math.random() * 4, color: Math.random() < 0.5 ? '#4a6aa8' : '#5a4a3a' });
  }
  for (const b of G.birds) { b.x += b.vx * dt; b.y += Math.sin(G.t * 2 + b.ph) * 0.2; }
  G.birds = G.birds.filter(b => b.x > -60 && b.x < 700);
}

function updateParticles(dt) {
  for (const q of G.particles) {
    q.life -= dt;
    if (q.kind === 'leaf') { q.x += (q.vx + Math.sin(G.t * 2 + q.ph) * 6) * dt; q.y += q.vy * dt; if (q.y > (q.maxY ?? 490) || q.x > 650) q.life = 0; }
    else if (q.kind === 'smoke') { q.x += q.vx * dt; q.y += q.vy * dt; q.r += dt * 1.5; }
    else if (q.kind === 'mote') { q.x += (q.vx + Math.sin(G.t + q.ph) * 3) * dt; q.y += (q.vy + Math.cos(G.t * 0.7 + q.ph) * 2) * dt; }
    else { q.x += q.vx * dt; q.y += q.vy * dt; if (q.kind === 'spark') q.vy += 20 * dt; }
  }
  G.particles = G.particles.filter(q => q.life > 0);
  if (G.particles.length > 400) G.particles.splice(0, G.particles.length - 400);
  for (const u of G.popups) { u.life -= dt; u.y -= 14 * dt; }
  G.popups = G.popups.filter(u => u.life > 0);
  G.heartPulse = Math.max(0, G.heartPulse - dt * 0.4);
  updateCritters(dt);
}

function drawParticles() {
  const c = G.wctx, t = G.t;
  for (const q of G.particles) {
    if (q.kind === 'leaf') { c.fillStyle = q.color; c.fillRect(Math.round(q.x), Math.round(q.y), 2, 1); }
    else if (q.kind === 'smoke') { c.globalAlpha = Math.min(0.5, q.life / 3); R.blob(c, q.x, q.y, Math.round(q.r), '#e8e4dc'); c.globalAlpha = 1; }
    else if (q.kind === 'heart') { c.globalAlpha = Math.min(1, q.life); c.drawImage(ICONS.heart, Math.round(q.x - 4), Math.round(q.y - 3)); c.globalAlpha = 1; }
    else if (q.kind === 'mote') { c.globalAlpha = Math.min(q.alpha, q.life * 0.5); c.fillStyle = q.color; c.fillRect(Math.round(q.x), Math.round(q.y), 1, 1); c.globalAlpha = 1; }
    else { c.globalAlpha = Math.min(1, q.life * 1.5); c.fillStyle = q.color; c.fillRect(Math.round(q.x), Math.round(q.y), q.kind === 'drop' ? 1 : 2, 2); c.globalAlpha = 1; }
  }
  for (const b of G.butterflies) R.drawButterfly(c, b, t);
  for (const b of G.birds) R.drawBird(c, b, t);
  for (const u of G.popups) {
    c.globalAlpha = Math.min(1, u.life * 1.5);
    R.drawBubble(c, u.x + 5, u.y, u.text, '#3f7a2a');
    if (u.icon) c.drawImage(ICONS[u.icon], Math.round(u.x - 12 - u.text.length * 2), Math.round(u.y - 1));
    c.globalAlpha = 1;
  }
}

// ---------------- fixed full-map view (the whole village is always on screen) ----------------
const toScreen = (x, y) => [x, y];
function blitWorld() { ctx.drawImage(G.wcanvas, 0, 0); }

function updatePrompt() {
  $('#guide').classList.toggle('hidden', !(G.mode === 'play' && heartwoodLocked() && !G.modal && !dialogueOpen()));
  const el = $('#prompt');
  let text = '';
  if (G.mode === 'play' && G.target && !G.modal && !dialogueOpen()) text = `<b>E</b> &middot; ${describe(G.target)}`;
  if (text !== G.promptText) {
    G.promptText = text;
    el.innerHTML = text;
    el.classList.toggle('hidden', !text);
  }
  if (text) {
    // float the prompt just above the player's head, kept inside the screen
    const half = el.offsetWidth / 2;
    const [sx, sy] = toScreen(G.player.x, G.player.y - 19);
    el.style.left = `${Math.min(640 - half - 4, Math.max(half + 4, sx))}px`;
    el.style.top = `${Math.max(el.offsetHeight + 4, sy)}px`;
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  G.t += dt;
  if (G.mode === 'intro') {
    G.cinematic.update(dt);
    G.cinematic.draw();
  } else if (G.state && (G.mode === 'play' || G.mode === 'title')) {
    if (G.mode === 'play') { updatePlayer(dt); G.target = findTarget(); }
    updateLife(dt); updateCat(dt); updateCows(dt); ambient(dt); updateParticles(dt);
    drawWorld(); drawParticles(); blitWorld();
    if (G.mode === 'title') { ctx.fillStyle = 'rgba(20,14,10,0.25)'; ctx.fillRect(0, 0, 640, 480); }
    updatePrompt();
  } else if (G.terrain && G.mode === 'title') {
    ctx.drawImage(G.terrain, 0, 0);
  }
  requestAnimationFrame(frame);
}

// ---------------- flow ----------------
// One tip per visit to the home screen, cycling through the list (remembered across reloads, so it never repeats back-to-back).
const TITLE_TIPS = [
  'Move with <b>W A S D</b> or the arrow keys, and press <b>E</b> to interact with whatever is in front of you.',
  'Stuck? Press <b>H</b> for a hint about what to do next.',
  'Press <b>J</b> to open your journal and re-read everything the villagers have told you.',
  'Press <b>Q</b> or click the quest panel to see every step of your current objective.',
  'Strawberries sell for more than carrots at My Shop - but they take longer to grow.',
  'Seeds, saplings and crops will not start growing until you water them.',
  'Chop forest trees for wood, then replant the spot with a tree seed so it grows back.',
  'Mine the grey stones in the forest for stone - they regrow after a short wait.',
  'Click any item in your Satchel to see what it is used for.',
  'Customers sometimes visit My Shop after you sell produce - look for the <b>!</b> in the doorway.',
  'The stray cat near the bakery loves milk from the Dairy Farm. Feed it to win its trust.',
  'Every building you repair brings a little more colour and life back to Willowmere.',
  'Each repair stirs a new memory in the Heartwood - read them all again in your journal.',
  'Your progress is saved automatically. Press <b>Esc</b> any time to pause.',
  'Press <b>M</b> to mute or unmute the sound.',
];
function showTitleTip() {
  let i;
  try { i = (Number(localStorage.getItem('lh-tip')) + 1) % TITLE_TIPS.length || 0; localStorage.setItem('lh-tip', String(i)); }
  catch { i = Math.floor(Math.random() * TITLE_TIPS.length); }
  $('#title-tip').innerHTML = `&#10022; <b>Tip:</b> ${TITLE_TIPS[i]}`;
}

async function showTitle() {
  G.mode = 'title';
  $('#guide').classList.add('hidden');
  G.keys.clear(); G.dialogQueue = []; G.afterDialogue = []; $('#dialogue').classList.add('hidden'); $('#prompt').classList.add('hidden'); G.promptText = '';
  showHud(false);
  $('#stage').classList.remove('intro');
  showTitleTip();
  $('#title').classList.remove('hidden');
  const btns = $('#title-buttons');
  btns.innerHTML = '<p class="title-sub">Connecting to Willowmere...</p>';
  let latest = null;
  try { latest = await api.latest(); } catch (e) { if (!(e instanceof ApiError)) { btns.innerHTML = '<p class="title-sub">Cannot reach the game server.</p>'; return; } }
  if (latest) {
    if (!G.state) applyState(latest, true);
    btns.innerHTML = '<button class="primary" id="t-continue">Continue</button><button id="t-new">New Game</button>';
    $('#t-continue').onclick = () => { audio.ensure(); enterSession(latest); };
  } else {
    btns.innerHTML = '<button class="primary" id="t-new">New Game</button>';
  }
  $('#t-new').onclick = () => { audio.ensure(); newGame(); };
}

async function newGame() {
  try { enterSession(await api.create()); } catch (e) { toast('Could not start a new game: ' + e.message, 'warn'); }
}

function enterSession(s) {
  G.sessionId = s.sessionId;
  G.dialogQueue = []; $('#dialogue').classList.add('hidden');
  G.modal = null; $('#modal').classList.add('hidden');
  G.lifeLevel = -1; G.farm = -1; G.pendingLevelUp = 0; G.butterflies = []; G.birds = [];
  applyState(s, true);
  $('#title').classList.add('hidden');
  if (!s.introComplete) startIntro();
  else startPlay();
}

function startIntro() {
  G.mode = 'intro';
  // Starting a new game from the pause menu comes straight from play: clear the play-only overlays,
  // which are not refreshed during the intro and would otherwise stay on screen under the captions.
  $('#guide').classList.add('hidden'); $('#prompt').classList.add('hidden'); G.promptText = '';
  showHud(false);
  $('#stage').classList.add('intro');
  $('#btn-skip').classList.remove('hidden');
  G.cinematic = new Cinematic(ctx, G.chars, $('#caption'), async () => {
    $('#btn-skip').classList.add('hidden');
    await act({ type: 'INTRO_COMPLETE' }, { noPosition: true });
    applyState(G.state, true);
    startPlay();
  });
  G.cinematic.start(INTRO_SCENES);
}

function startPlay() {
  G.mode = 'play';
  showHud(true);
  renderHud();
  if (G.state.mode === 'completed') openEnding();
  else if (heartwoodLocked()) toast('Move with W A S D. Press E to interact.');
}

async function boot() {
  fit();
  initSprites();
  for (const [k, c] of Object.entries(ICONS)) ICON_URL[k] = c.toDataURL();
  G.chars = Object.fromEntries(Object.entries(PEOPLE).map(([k, v]) => [k, buildCharacter(v)]));
  G.catSprites = buildCat();
  $('#btn-mute').innerHTML = audio.muted ? '&#215;' : '&#9834;';
  requestAnimationFrame(frame);
  try { G.world = await api.world(); }
  catch { $('#title').classList.remove('hidden'); $('#title-buttons').innerHTML = '<p class="title-sub">Cannot reach the game server.</p>'; return; }
  G.terrain = R.renderTerrain(G.world);
  for (const o of G.world.objects) G.objById[o.id] = o;
  initBuffers(); buildDecor();
  G.cows = [{ x: 18, y: 268, min: 18, max: 84 }, { x: 48, y: 278, min: 18, max: 84 }, { x: 80, y: 271, min: 18, max: 84 }]
    .map(c => ({ ...c, vx: 0, wait: Math.random() * 3, flip: false }));
  // Every visit starts on the home screen (Continue resumes the latest save), even if the URL names a session.
  if (location.search) history.replaceState(null, '', location.pathname);
  showTitle();
}

boot();
