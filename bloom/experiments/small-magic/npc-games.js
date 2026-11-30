const CHOICES = ['rock', 'paper', 'scissors'];
const LABELS = { rock: '石头', paper: '布', scissors: '剪刀' };
const LANES = ['A', 'W', 'S', 'D'];
const LANE_NAMES = ['左步', '上挑', '下沉', '右步'];
const BPM = 112;
const SONG_LENGTH = 24;
const APPROACH = 2.1;
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function resolveGesture(player, opponent) {
  if (!CHOICES.includes(player) || !CHOICES.includes(opponent)) throw new Error('Unknown gesture');
  if (player === opponent) return 'tie';
  return (CHOICES.indexOf(player) - CHOICES.indexOf(opponent) + 3) % 3 === 1 ? 'win' : 'lose';
}

export function judgeDanceTiming(offset) {
  const error = Math.abs(offset);
  return error <= .085 ? 'perfect' : error <= .2 ? 'good' : 'miss';
}

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}

export function createDanceChart(seed = 31415, opponentSkill = .82) {
  const random = seededRandom(seed), beat = 60 / BPM, notes = [];
  let lastLane = -1;
  for (let i = 0; i < 37; i++) {
    let lane = Math.floor(random() * 4);
    if (lane === lastLane) lane = (lane + 1 + Math.floor(random() * 3)) % 4;
    const time = 2.25 + i * beat;
    const roll = random();
    notes.push({ id: notes.length, lane, time, opponentPoints: roll < opponentSkill * .52 ? 100 : roll < opponentSkill ? 65 : 0 });
    if (i > 7 && i % 6 === 0) notes.push({ id: notes.length, lane: (lane + 2) % 4, time: time + beat * .5, opponentPoints: random() < opponentSkill ? 65 : 0 });
    lastLane = lane;
  }
  return notes.sort((a, b) => a.time - b.time).map((n, id) => ({ ...n, id, judged: false, opponentJudged: false }));
}

function randomChoice() {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const n = new Uint32Array(1);
    do { crypto.getRandomValues(n); } while (n[0] >= 4294967295);
    return CHOICES[n[0] % 3];
  }
  return CHOICES[Math.floor(Math.random() * 3)];
}

const handIcon = choice => `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${{
  rock: '<path d="M18 53l-5-9-3-10v-8c0-5 7-5 8-1v-3c0-6 9-6 9 0v-2c0-6 9-6 9 0v2c0-6 9-6 9 0v7c3-3 9-1 9 4v8l-6 12H18Z"/><path d="M18 26v9M27 23v11M36 23v11M45 29v9M14 35h18c5 0 7 8 2 10H23"/>',
  paper: '<path d="M20 53c-5-5-8-12-11-19-3-7 3-9 7-4l7 8V15c0-6 7-6 7 0v-5c0-6 7-6 7 0v5c0-6 7-6 7 0v5c0-6 7-6 7 0v17c0 8-4 12-7 18H23Z"/><path d="M30 15v17M37 15v17M44 20v13"/>',
  scissors: '<path d="M19 53c-5-6-8-10-8-16 0-4 5-6 8-3l5 5-9-25c-2-6 5-9 8-3l9 21 6-23c2-6 9-4 8 2l-5 21c2-5 8-4 8 1v6c3-4 8-2 7 3-1 6-8 10-11 14H23Z"/><path d="M25 36c5 0 10 3 10 8M41 32v8M49 36v8"/>',
}[choice] || '<path d="M20 48c-4-4-7-8-7-13 0-3 4-5 6-2l4 3V20c0-5 7-5 7 0v-4c0-5 7-5 7 0v4c0-5 7-5 7 0v4c0-4 7-4 7 0v14c0 6-5 10-8 15H24Z"/>'}</svg>`;

const CSS = `
dialog.npc-dialog{position:fixed;inset:0;margin:0;padding:0;width:100vw;height:100dvh;max-width:none;max-height:none;border:0;border-radius:0;background:transparent;box-shadow:none;overflow:hidden;pointer-events:none;backdrop-filter:none;color:#334733;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif}
dialog.npc-dialog::backdrop{background:#1d35221c;backdrop-filter:none}
.npc-dialog *{box-sizing:border-box}.npc-dialog button{font:inherit;cursor:pointer}.npc-dialog button:focus-visible{outline:2px solid #ab8c51;outline-offset:4px}.npc-dialog button:disabled{opacity:.45;cursor:default}.npc-dialog button svg{width:22px;height:22px}.npc-dialog [hidden]{display:none!important}
.npc-panel{pointer-events:auto;position:absolute;right:30px;top:112px;width:365px;max-height:calc(100dvh - 140px);overflow-y:auto;padding:27px;background:linear-gradient(140deg,#fbfaeff2,#f0f3e6eb);border:1px solid #ffffffbd;box-shadow:0 18px 70px #1a331b24;border-radius:20px;backdrop-filter:blur(18px);animation:npc-enter .3s ease-out}
.npc-topline{display:flex;gap:12px;align-items:center;padding-right:25px}.npc-avatar{width:47px;height:47px;display:grid;place-items:center;flex-shrink:0;border-radius:50%;background:#dce7cb;border:1px solid #ffffffb3;color:#657e4b;font:24px 'Noto Serif SC','Songti SC',serif}.npc-avatar.noface{border-radius:44%;background:#36443e;color:#f3efdf;font-size:27px}.npc-name{margin:0 0 5px;font-family:'Noto Serif SC','Songti SC',serif;font-size:21px;font-weight:500;letter-spacing:2px}.npc-role{font-size:11px;letter-spacing:1px;color:#889275}.npc-close{position:absolute;right:16px;top:16px;background:#e6ebdb;border:0;border-radius:50%;width:31px;height:31px;display:grid;place-items:center;color:#69795a;font-size:23px;font-weight:300;line-height:1}.npc-label{margin:26px 0 10px;font-size:10px;letter-spacing:3px;color:#929d7e}.npc-speech{font-family:'Noto Serif SC','Songti SC',serif;font-size:16px;line-height:1.9;margin:13px 0 24px;color:#516348;min-height:60px}.npc-speech:before{content:'“';font-family:Georgia,serif;color:#b3bc9e;font-size:35px;display:block;height:20px;margin-left:-4px}.npc-actions{display:grid;grid-template-columns:1fr 1fr;gap:9px}.npc-action,.npc-primary,.npc-secondary{display:flex;gap:9px;align-items:center;justify-content:center;border-radius:9px;padding:13px 12px;font-size:13px!important;letter-spacing:.6px;border:1px solid #d7dec9;background:#ffffff57;color:#5a6c4d;transition:background .18s,transform .18s}.npc-action:hover,.npc-secondary:hover{background:#fff;transform:translateY(-2px)}.npc-primary{background:#3c543d;border-color:#3c543d;color:#f9f6e6}.npc-primary:hover{background:#4d6549;transform:translateY(-1px)}.npc-secondary{background:#e8eddf}.npc-footer{margin:18px 0 0;color:#8d977e;font-size:11px;line-height:1.8}.npc-inline-actions{display:flex;gap:9px;margin-top:20px}.npc-inline-actions>*{flex:1}.npc-mini-heading{font-family:'Noto Serif SC','Songti SC',serif;font-size:23px;font-weight:400;margin:23px 0 10px;letter-spacing:2px}.npc-scoreline{display:flex;justify-content:center;gap:24px;align-items:center;margin:19px 0;color:#8a9678;font-size:12px}.npc-scoreline b{font:30px Georgia,serif;color:#4a6144;letter-spacing:5px}.npc-hands{display:flex;justify-content:center;gap:27px;align-items:center;margin:20px 0}.npc-hand{display:flex;flex-direction:column;align-items:center;gap:8px;color:#798a65;font-size:11px;min-width:80px}.npc-hand svg{height:64px;width:64px}.npc-vs{font:italic 17px Georgia,serif;color:#a9ad95}.npc-countdown{font:44px Georgia,serif;letter-spacing:4px;color:#aa8c53;min-height:52px;text-align:center;margin:12px 0}.npc-rps-options{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.npc-rps-choice{display:flex;flex-direction:column;gap:8px;align-items:center;justify-content:center;padding:14px 5px;background:#ffffff70;border:1px solid #d7dec9;border-radius:11px;color:#6f805a;font-size:12px!important}.npc-rps-choice svg{width:40px!important;height:40px!important}.npc-rps-choice:hover{background:#f8efcf;border-color:#c6ae72;transform:translateY(-3px)}.npc-gesture-result{font-family:'Noto Serif SC','Songti SC',serif;font-size:20px;line-height:1.5;min-height:30px;text-align:center;color:#917239}.npc-small{text-align:center;font-size:12px;color:#869276;line-height:1.8}.npc-count-shake svg{animation:npc-shake .36s infinite alternate}.npc-game-description{font-size:13px;line-height:1.9;color:#7a886a;margin:15px 0}.npc-dance-instructions{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:20px 0}.npc-dance-instructions span{background:#eef1e4;border:1px solid #d6dec8;border-radius:9px;text-align:center;padding:11px 2px;font-size:11px;color:#899579}.npc-dance-instructions b{display:block;font:20px Georgia,serif;color:#506746;margin-bottom:6px}.npc-rhythm{pointer-events:auto;position:absolute;bottom:150px;left:50%;transform:translateX(-50%);width:min(520px,calc(100% - 28px));padding:0 15px 12px;border:1px solid #ffffff80;border-radius:17px;background:linear-gradient(180deg,#e7eee120,#ecf1e2ce 70%);box-shadow:0 10px 40px #22381e1c;backdrop-filter:blur(9px);overflow:hidden}.npc-lanes{height:200px;position:relative;display:grid;grid-template-columns:repeat(4,1fr);gap:8px;overflow:hidden;mask-image:linear-gradient(180deg,transparent,#000 13%,#000 100%)}.npc-lane{position:relative;border-left:1px solid #ffffff35;border-right:1px solid #ffffff35;background:linear-gradient(180deg,#8a9d6e05,#8a9d6e0d)}.npc-target{position:absolute;left:6%;right:6%;bottom:31px;height:3px;border-radius:8px;background:#a9ba8a;box-shadow:0 0 12px #c7d6af}.npc-note{position:absolute;top:0;left:12%;width:76%;height:17px;border-radius:7px;background:linear-gradient(90deg,#c5b482,#f0dda6,#c4b180);border:1px solid #fff6;box-shadow:0 2px 6px #74653b24;will-change:transform;pointer-events:none}.npc-note.npc-note-hit{background:#c8dfac;box-shadow:0 0 20px #d8ecc9}.npc-lane.npc-lane-flash{background:linear-gradient(180deg,transparent,#d6e3b56b)}.npc-lane-buttons{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:3px}.npc-lane-button{min-height:46px;border:1px solid #b8c5a7;background:#f7f8e9cc;color:#5d7650;border-radius:9px;touch-action:none;user-select:none;display:grid;place-items:center;font-size:15px!important}.npc-lane-button span{font-size:9px;color:#93a083;margin-top:-7px}.npc-lane-button.npc-pressed{background:#d5dfbc;transform:translateY(2px);box-shadow:0 0 0 2px #e8efda}.npc-dance-readout{display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#7d8d6d;padding:12px 2px 0}.npc-dance-readout b{font:17px Georgia,serif;color:#5b714b}.npc-judge{position:absolute;left:50%;top:29px;transform:translateX(-50%);text-align:center;font:19px Georgia,serif;letter-spacing:3px;color:#8a713b;text-shadow:0 0 15px #ffffef;pointer-events:none;opacity:0}.npc-judge.npc-judge-show{opacity:1;animation:npc-judgment .4s ease-out}.npc-combo{font-family:Georgia,serif;font-size:27px;letter-spacing:2px;color:#617948;text-align:center;margin:20px 0 8px}.npc-scoreboard{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:17px 0}.npc-score-box{background:#ffffff50;border:1px solid #d8dfcb;border-radius:10px;padding:12px;text-align:center;font-size:11px;color:#889574}.npc-score-box b{display:block;font:27px Georgia,serif;color:#526b44;letter-spacing:1px;margin-top:7px}.npc-song-progress{height:3px;background:#dce4ce;margin-top:17px;border-radius:3px;overflow:hidden}.npc-song-progress i{height:100%;background:#95ac74;width:0;display:block}.npc-song-time{font-size:10px;color:#929e80;display:flex;justify-content:space-between;margin-top:8px}.npc-badge{display:inline-block;background:#e5ecd8;color:#6a8053;border-radius:30px;padding:5px 10px;font-size:11px;letter-spacing:.4px}.npc-result-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin:20px 0}.npc-result-stats div{text-align:center;border-radius:8px;background:#e9eedf;padding:12px 3px;font-size:10px;color:#8c987b}.npc-result-stats b{display:block;font:22px Georgia,serif;color:#627b4e;margin-bottom:6px}.npc-result-heading{font-size:29px;line-height:1.6;font-weight:400;font-family:'Noto Serif SC','Songti SC',serif;color:#556e46;margin:17px 0}.npc-precount{font:38px Georgia,serif;color:#a18a52;min-height:45px;text-align:center;margin:22px 0}.npc-sound-control{background:transparent;border:0;text-decoration:underline;text-underline-offset:4px;font-size:11px!important;color:#879474;padding:5px 0;margin-top:14px}.npc-dance-panel{width:310px}.npc-dance-panel .npc-topline{gap:10px}.npc-dance-panel .npc-avatar{width:39px;height:39px;font-size:20px}.npc-dance-panel .npc-name{font-size:18px}.npc-dance-panel .npc-role{font-size:10px}
@keyframes npc-enter{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}@keyframes npc-shake{to{transform:translateY(-7px) rotate(-10deg)}}@keyframes npc-judgment{from{transform:translate(-50%,8px) scale(.85)}50%{transform:translate(-50%,-2px) scale(1.1)}to{transform:translate(-50%,-7px) scale(1)}}
@media(max-width:1050px){.npc-panel{right:20px;top:105px;width:330px}.npc-dance-panel{width:260px;padding:20px}.npc-rhythm{left:35%;width:430px}}@media(max-width:760px){.npc-panel{top:auto;bottom:145px;right:14px;left:14px;width:auto;padding:23px;max-height:calc(100dvh - 180px);overflow-y:auto}.npc-speech{font-size:16px;min-height:0;margin-bottom:19px}.npc-dance-panel{top:145px;left:auto;right:12px;bottom:auto;width:210px;padding:14px}.npc-dance-panel .npc-topline{display:none}.npc-dance-panel .npc-label{margin:2px 0 8px;font-size:9px}.npc-dance-panel .npc-scoreboard{margin:8px 0;gap:7px}.npc-dance-panel .npc-score-box{padding:8px;font-size:9px}.npc-dance-panel .npc-score-box b{font-size:21px}.npc-dance-panel .npc-combo{font-size:20px;margin:9px 0 2px}.npc-dance-panel .npc-small{font-size:10px}.npc-dance-panel .npc-song-progress{margin-top:10px}.npc-dance-panel .npc-song-time{font-size:9px}.npc-dance-panel .npc-sound-control{font-size:10px!important;margin-top:7px}.npc-dance-panel .npc-close{right:7px;top:5px;width:25px;height:25px;font-size:19px}.npc-rhythm{left:50%;width:calc(100% - 24px);bottom:145px;padding:0 10px 9px}.npc-lanes{height:175px;gap:6px}.npc-lane-buttons{gap:6px}.npc-lane-button{min-height:43px}.npc-dance-readout{padding-top:8px;font-size:10px}.npc-rps-choice{padding:13px 4px}.npc-hands{margin:18px 0}.npc-result-stats{margin:16px 0}.npc-result-heading{font-size:26px}.npc-gesture-result{font-size:20px}}
@media(prefers-reduced-motion:reduce){.npc-dialog *{animation:none!important;transition:none!important}}
`;

export function createNPCGames({ onDance = () => {}, onGesture = () => {}, onFinished = () => {}, onStateChange = () => {}, onSoundRequest = () => {}, icons = {}, isSoundEnabled = () => true, getVolume = () => .4 } = {}) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const dialog = document.createElement('dialog'); dialog.className = 'npc-dialog'; dialog.setAttribute('aria-label', '城市朋友互动'); document.body.append(dialog);
  let npc = null, stage = 'closed', previousFocus = null, disposed = false, chatIndex = 0;
  let rps = null, dance = null, audio = null, master = null, audioSources = new Set(), muted = false, soundOverride = null, gameSerial = 0;
  const scores = { po: { gestureWins: 0, danceBest: 0 }, noface: { gestureWins: 0, danceBest: 0 } };
  try { const saved = JSON.parse(localStorage.getItem('small-magic-friends') || '{}'); for (const id of Object.keys(scores)) { scores[id].gestureWins = Math.max(0, Number(saved[id]?.gestureWins) || 0); scores[id].danceBest = Math.max(0, Number(saved[id]?.danceBest) || 0); } } catch {}
  const find = selector => dialog.querySelector(selector);
  const speak = text => `<p class="npc-speech">${escapeHTML(text)}</p>`;
  const saveScores = () => { try { localStorage.setItem('small-magic-friends', JSON.stringify(scores)); } catch {} };
  const npcScore = () => scores[npc.id] || (scores[npc.id] = { gestureWins: 0, danceBest: 0 });
  const soundAllowed = () => !muted && (soundOverride ?? isSoundEnabled());

  function head() { return `<div class="npc-topline"><span class="npc-avatar ${npc.id === 'noface' ? 'noface' : ''}" aria-hidden="true">${npc.id === 'noface' ? '○' : '波'}</span><div><h2 class="npc-name">${escapeHTML(npc.name)}</h2><div class="npc-role">${escapeHTML(npc.role || (npc.id === 'noface' ? '安静的城市旅人' : '爱跳舞的广场朋友'))}</div></div></div>`; }
  function closeButton() { return '<button class="npc-close" data-npc-action="leave" aria-label="结束互动">×</button>'; }
  function panel(content, extraClass = '') { return `<section class="npc-panel ${extraClass}">${closeButton()}${head()}${content}</section>`; }
  function render(markup) { dialog.innerHTML = markup; }
  function focusAction(action) { find(`[data-npc-action="${action}"]`)?.focus({ preventScroll: true }); }
  function setStage(next) { stage = next; }

  function home() {
    stopAudio(); dance = null; rps = null; onDance({ active: false, time: 0, beat: 0, combo: 0, quality: 'idle', score: 0, opponentScore: 0 });
    onGesture({ phase: 'idle', playerChoice: null, npcChoice: null, result: null });
    setStage('home');
    const greeting = npc.id === 'noface' ? '……你好。城市的风把我带到这里。你愿意，陪我玩一会儿吗？' : '你好呀！我是小波。广场上的音乐刚刚响起，特别适合玩游戏、跳一小段舞！';
    render(panel(`<div class="npc-label">A FRIEND IN THE CITY</div>${speak(greeting)}<div class="npc-actions"><button class="npc-action" data-npc-action="chat">${icons.help || ''}聊聊天</button><button class="npc-action" data-npc-action="rps">${handIcon('scissors')}石头剪刀布</button><button class="npc-primary" data-npc-action="dance">${icons.spark || ''}街舞 PK</button><button class="npc-action" data-npc-action="leave">下次见</button></div><p class="npc-footer">${escapeHTML(npc.description || '来一场轻松的广场小游戏。')}<br>猜拳胜场 ${npcScore().gestureWins} · 街舞最高 ${npcScore().danceBest} 分</p>`));
    focusAction('chat');
  }

  function chat() {
    setStage('chat');
    const lines = npc.id === 'noface' ? ['大家总觉得沉默是寂寞。其实我在听，城市的灯光与鞋底轻轻说话。', '我没有很多话，可是我记得每一位愿意停下来的朋友。', '这座广场的节拍很漂亮。如果把脚步也交给它，会不会更漂亮？'] : ['我最喜欢红色，也喜欢这里每一种颜色！你看，霓虹一亮，整座城市都在偷偷跳舞。', '天线收到一条新消息：今天适合认识一个新朋友。就是你呀！', '跳舞的时候不用担心别人怎么看，跟着拍子，开心就好。要不要一起试试？'];
    const line = lines[chatIndex % lines.length]; chatIndex++;
    render(panel(`<div class="npc-label">A LITTLE CONVERSATION</div>${speak(line)}<div class="npc-inline-actions"><button class="npc-primary" data-npc-action="chat">再聊一句</button><button class="npc-secondary" data-npc-action="home">一起玩吧</button></div>`));
    focusAction('chat'); onGesture({ phase: 'talk', playerChoice: null, npcChoice: null, result: null });
  }

  function startRPS() {
    rps = { playerWins: 0, npcWins: 0, round: 1, phase: 'choose', elapsed: 0, playerChoice: null, npcChoice: null, result: null, lastCount: 3 };
    setStage('rps'); renderRPS(); focusAction('pick-rock');
  }
  function renderRPS() {
    const choosing = rps.phase === 'choose', reveal = rps.phase === 'reveal', finished = rps.playerWins >= 2 || rps.npcWins >= 2;
    const text = choosing ? (npc.id === 'noface' ? '……这次，我不会偷看。' : '石头、剪刀、布！你先选一个吧。') : rps.phase === 'countdown' ? '准备好了吗？一起出手。' : finished ? (rps.playerWins >= 2 ? '这场你赢啦，下次再切磋。' : '这次我先赢一局。再来一次？') : rps.result === 'tie' ? '一样的手势！这回合不计分。' : rps.result === 'win' ? '漂亮！这一回合你赢了。' : '这一回合，对方领先。';
    render(panel(`<div class="npc-label">ROCK · PAPER · SCISSORS</div><div class="npc-scoreline"><span>你</span><b>${rps.playerWins} : ${rps.npcWins}</b><span>${escapeHTML(npc.name)}</span></div><p class="npc-small">三局两胜 · 第 ${rps.round} 回合</p><div class="npc-hands ${rps.phase === 'countdown' ? 'npc-count-shake' : ''}"><div class="npc-hand">${handIcon(reveal ? rps.playerChoice : 'rock')}<span>你${reveal ? ` · ${LABELS[rps.playerChoice]}` : ''}</span></div><span class="npc-vs">vs.</span><div class="npc-hand">${handIcon(reveal ? rps.npcChoice : 'rock')}<span>${escapeHTML(npc.name)}${reveal ? ` · ${LABELS[rps.npcChoice]}` : ''}</span></div></div><p class="npc-small">${text}</p>${choosing ? `<div class="npc-rps-options">${CHOICES.map(c => `<button class="npc-rps-choice" data-npc-action="pick-${c}">${handIcon(c)}<span>${LABELS[c]}</span></button>`).join('')}</div>` : rps.phase === 'countdown' ? '<div class="npc-countdown" data-npc-count>3</div>' : `<div class="npc-gesture-result">${finished ? rps.playerWins >= 2 ? '赢下这场友谊赛' : '下次换你赢' : rps.result === 'tie' ? '心有灵犀 · 平局' : rps.result === 'win' ? '你赢了这一手' : '再来一手'}</div><div class="npc-inline-actions"><button class="npc-primary" data-npc-action="${finished ? 'rps' : 'rps-next'}">${finished ? '再玩一场' : '下一回合'}</button><button class="npc-secondary" data-npc-action="home">回到聊天</button></div>`}`));
  }
  function pickGesture(choice) {
    if (stage !== 'rps' || rps.phase !== 'choose' || !CHOICES.includes(choice)) return;
    rps.playerChoice = choice; rps.npcChoice = randomChoice(); rps.phase = 'countdown'; rps.elapsed = 0; rps.lastCount = 3;
    renderRPS(); onGesture({ phase: 'countdown', count: 3, playerChoice: null, npcChoice: null, result: null });
  }
  function revealGesture() {
    rps.result = resolveGesture(rps.playerChoice, rps.npcChoice); rps.phase = 'reveal';
    if (rps.result === 'win') rps.playerWins++; else if (rps.result === 'lose') rps.npcWins++;
    onGesture({ phase: 'reveal', playerChoice: rps.playerChoice, npcChoice: rps.npcChoice, result: rps.result });
    renderRPS();
    const finished = rps.playerWins >= 2 || rps.npcWins >= 2;
    if (finished) {
      const won = rps.playerWins >= 2;
      if (won) { npcScore().gestureWins++; saveScores(); }
      onFinished({ game: 'gesture', npcId: npc.id, result: won ? 'win' : 'lose', score: rps.playerWins, opponentScore: rps.npcWins });
    }
    focusAction(finished ? 'rps' : 'rps-next');
  }

  function danceReady() {
    stopAudio(); setStage('dance-ready'); dance = null;
    render(panel(`<div class="npc-label">CITY STREET DANCE</div><h3 class="npc-mini-heading">把脚步，交给节拍。</h3><p class="npc-game-description">跟 ${escapeHTML(npc.name)} 来一场 24 秒的街舞 PK。音符落到横线时，按下对应方向。越准，得分越高。</p><div class="npc-dance-instructions">${LANES.map((key, i) => `<span><b>${key}</b>${LANE_NAMES[i]}</span>`).join('')}</div><p class="npc-small">WASD / 方向键 · 手机上直接点按<br><span class="npc-badge">PERFECT ±85ms · GOOD ±200ms</span></p><div class="npc-inline-actions"><button class="npc-primary" data-npc-action="dance-start">开启节拍，开始</button><button class="npc-secondary" data-npc-action="home">回到聊天</button></div><p class="npc-footer">${npc.id === 'noface' ? '无脸人轻轻点头。他的脚步，似乎很有把握。' : '小波已经开始左右摇摆，等你一起加入。'}<br>按下开始后会播放原创合成节拍。</p>`));
    focusAction('dance-start'); onDance({ active: false, time: 0, beat: 0, combo: 0, quality: 'ready', score: 0, opponentScore: 0 });
  }

  function danceStart() {
    const seed = npc.id === 'noface' ? 83003 : 50291;
    dance = { phase: 'countdown', countdown: 3, lastCountdown: 4, time: 0, notes: createDanceChart(seed, npc.id === 'noface' ? .84 : .76), score: 0, opponentScore: 0, combo: 0, maxCombo: 0, perfect: 0, good: 0, miss: 0, lastBeat: -1, quality: 'ready', judgeTimer: 0, flashes: [0,0,0,0], lastInput: [-1,-1,-1,-1], serial: ++gameSerial };
    setStage('dance'); onSoundRequest();
    onDance({active:false,time:0,beat:0,combo:0,quality:'prepare',score:0,opponentScore:0});
    prepareAudio(); renderDance();
  }
  function renderDance() {
    const panelMarkup = panel(`<div class="npc-label">STREET DANCE · 112 BPM</div><div class="npc-scoreboard"><div class="npc-score-box">你<b data-npc-player-score>0</b></div><div class="npc-score-box">${escapeHTML(npc.name)}<b data-npc-opponent-score>0</b></div></div><div class="npc-combo"><span data-npc-combo>0</span> <small style="font-size:11px;letter-spacing:1px">COMBO</small></div><p class="npc-small" data-npc-dance-tip>跟着脚步，别着急。</p><div class="npc-song-progress"><i data-npc-song-progress></i></div><div class="npc-song-time"><span data-npc-time>00:00</span><span>00:24</span></div><button class="npc-sound-control" data-npc-action="mute">${soundAllowed() ? '关闭节拍声音' : '开启节拍声音'}</button>`, 'npc-dance-panel');
    render(`${panelMarkup}<section class="npc-rhythm" aria-label="街舞节奏轨道"><div class="npc-lanes">${LANES.map((_, lane) => `<div class="npc-lane" data-npc-lane="${lane}"><span class="npc-target"></span>${dance.notes.filter(n => n.lane === lane).map(n => `<i class="npc-note" data-npc-note="${n.id}" hidden></i>`).join('')}</div>`).join('')}<div class="npc-judge" role="status" aria-live="polite" data-npc-judge>3</div></div><div class="npc-lane-buttons">${LANES.map((key, i) => `<button class="npc-lane-button" data-npc-hit="${i}" aria-label="${LANE_NAMES[i]} · ${key}"><b>${key}</b><span>${LANE_NAMES[i]}</span></button>`).join('')}</div><div class="npc-dance-readout"><span>音符碰到横线时按下</span><b data-npc-live-judgment>准备</b><span>WASD / 方向键</span></div></section>`);
    dance.noteElements = dance.notes.map(n => find(`[data-npc-note="${n.id}"]`));
    dance.laneElements = LANES.map((_,i) => find(`[data-npc-lane="${i}"]`));
    dance.buttonElements = LANES.map((_,i) => find(`[data-npc-hit="${i}"]`));
    dance.refs = { player: find('[data-npc-player-score]'), opponent: find('[data-npc-opponent-score]'), combo: find('[data-npc-combo]'), tip: find('[data-npc-dance-tip]'), progress: find('[data-npc-song-progress]'), time: find('[data-npc-time]'), judge: find('[data-npc-judge]'), judgment: find('[data-npc-live-judgment]') };
    dance.buttonElements[0].focus({ preventScroll: true });
  }
  function hitLane(lane) {
    if (stage !== 'dance' || dance.phase !== 'running' || lane < 0 || lane > 3) return;
    if (dance.time - dance.lastInput[lane] < .09) return;
    dance.lastInput[lane] = dance.time; dance.flashes[lane] = .16;
    const note = dance.notes.filter(n => n.lane === lane && !n.judged && Math.abs(n.time - dance.time) <= .2).sort((a,b) => Math.abs(a.time-dance.time)-Math.abs(b.time-dance.time))[0];
    if (!note) { registerJudgment('miss'); return; }
    const quality = judgeDanceTiming(dance.time - note.time); note.judged = true; note.quality = quality;
    registerJudgment(quality); if (quality !== 'miss') hitTone(lane);
  }
  function registerJudgment(quality) {
    dance.quality = quality; dance.judgeTimer = .45;
    if (quality === 'perfect') { dance.perfect++; dance.score += 100; dance.combo++; }
    else if (quality === 'good') { dance.good++; dance.score += 65; dance.combo++; }
    else { dance.miss++; dance.combo = 0; }
    dance.maxCombo = Math.max(dance.maxCombo, dance.combo);
    dance.refs.judge.textContent = quality.toUpperCase(); dance.refs.judgment.textContent = quality.toUpperCase();
    dance.refs.judge.classList.remove('npc-judge-show'); void dance.refs.judge.offsetWidth; dance.refs.judge.classList.add('npc-judge-show');
    dance.refs.tip.textContent = quality === 'perfect' ? '漂亮！这一下正好。' : quality === 'good' ? '跟上了，保持节奏。' : '没关系，听下一拍。';
    dance.refs.player.textContent = dance.score; dance.refs.combo.textContent = dance.combo;
  }
  function finishDance() {
    if (!dance || dance.phase === 'result') return;
    dance.phase = 'result'; stopAudio();
    const result = dance.score > dance.opponentScore ? 'win' : dance.score < dance.opponentScore ? 'lose' : 'tie';
    npcScore().danceBest = Math.max(npcScore().danceBest, dance.score); saveScores();
    onDance({ active: false, time: dance.time, beat: dance.time / (60 / BPM), combo: dance.combo, quality: 'end', score: dance.score, opponentScore: dance.opponentScore });
    onFinished({ game: 'dance', npcId: npc.id, result, score: dance.score, opponentScore: dance.opponentScore, perfect: dance.perfect, good: dance.good, miss: dance.miss, maxCombo: dance.maxCombo });
    setStage('dance-result');
    render(panel(`<div class="npc-label">THE CITY HAS A RHYTHM</div><h3 class="npc-result-heading">${result === 'win' ? '整座广场，为你喝彩。' : result === 'tie' ? '同一个节拍，同样精彩。' : '下一个节拍，再来。'}</h3><p class="npc-small">${result === 'win' ? '你赢下了这场街舞 PK！' : result === 'tie' ? '分数一样，今天的默契满分。' : `${escapeHTML(npc.name)}赢下了这一次，练习一下就会更好。`}</p><div class="npc-scoreboard"><div class="npc-score-box">你<b>${dance.score}</b></div><div class="npc-score-box">${escapeHTML(npc.name)}<b>${dance.opponentScore}</b></div></div><div class="npc-result-stats"><div><b>${dance.perfect}</b>PERFECT</div><div><b>${dance.good}</b>GOOD</div><div><b>${dance.maxCombo}</b>最高连击</div></div><p class="npc-small">个人最佳 ${npcScore().danceBest} 分 · ${dance.miss} 次 MISS</p><div class="npc-inline-actions"><button class="npc-primary" data-npc-action="dance-start">再跳一场</button><button class="npc-secondary" data-npc-action="home">回到聊天</button></div>`));
    focusAction('dance-start');
  }

  function prepareAudio() {
    try {
      if (!audio) { audio = new (window.AudioContext || window.webkitAudioContext)(); master = audio.createGain(); master.connect(audio.destination); }
      if (audio.state === 'suspended') audio.resume(); syncAudio();
    } catch {}
  }
  function syncAudio() { if (audio && master) master.gain.setTargetAtTime(soundAllowed() ? Math.min(.7, Math.max(0, getVolume())) * .65 : 0, audio.currentTime, .025); }
  function sound(freq, duration, level, type = 'sine', end = freq, offset = 0) {
    if (!audio || !master || !soundAllowed()) return;
    try {
      const oscillator = audio.createOscillator(), gain = audio.createGain(), now = audio.currentTime + offset;
      oscillator.type = type; oscillator.frequency.setValueAtTime(freq, now); oscillator.frequency.exponentialRampToValueAtTime(Math.max(25,end), now+duration);
      gain.gain.setValueAtTime(.0001, now); gain.gain.exponentialRampToValueAtTime(Math.max(.0002, level), now+.008); gain.gain.exponentialRampToValueAtTime(.0001, now+duration);
      oscillator.connect(gain); gain.connect(master); audioSources.add(oscillator);
      oscillator.onended = () => { audioSources.delete(oscillator); oscillator.disconnect(); gain.disconnect(); };
      oscillator.start(now); oscillator.stop(now+duration+.01);
    } catch {}
  }
  function beatSound(beat) {
    syncAudio(); const measure = beat % 4;
    sound(125, .17, .32, 'sine', 39); // Short kick with a bass envelope.
    if (measure === 1 || measure === 3) { sound(230, .1, .09, 'triangle', 75); sound(950, .06, .06, 'square', 500); }
    sound(4600, .032, .025, 'square', 2500);
    sound([130.81,146.83,164.81,110][Math.floor(beat/4)%4], .18, .1, 'triangle', [130.81,146.83,164.81,110][Math.floor(beat/4)%4]);
    if (beat % 2 === 0) sound([261.63,329.63,392,293.66][Math.floor(beat/2)%4], .22, .045, 'sine', [261.63,329.63,392,293.66][Math.floor(beat/2)%4]);
  }
  function hitTone(lane) { sound([523.25,659.25,783.99,987.77][lane], .08, .045, 'sine'); }
  function stopAudio() {
    for (const source of audioSources) { try { source.stop(); } catch {} }
    audioSources.clear();
    if (master && audio) master.gain.setTargetAtTime(0, audio.currentTime, .02);
  }

  function update(dt) {
    if (disposed || !dialog.open || !(dt > 0)) return;
    dt = Math.min(dt,.1);
    if (stage === 'rps' && rps.phase === 'countdown') {
      rps.elapsed += dt; const count = Math.max(1, 3 - Math.floor(rps.elapsed/.48));
      if (count !== rps.lastCount) { rps.lastCount = count; const label = find('[data-npc-count]'); if (label) label.textContent = count; onGesture({ phase:'countdown', count, playerChoice:null, npcChoice:null, result:null }); }
      if (rps.elapsed >= 1.44) revealGesture();
    }
    if (stage !== 'dance' || !dance) return;
    const d = dance;
    if (d.phase === 'countdown') {
      d.countdown -= dt; const count = Math.max(1,Math.ceil(d.countdown));
      if (count !== d.lastCountdown) { d.lastCountdown = count; d.refs.judge.textContent = count; d.refs.judge.classList.add('npc-judge-show'); sound(440,.08,.1,'sine'); }
      if (d.countdown <= 0) { d.phase='running';d.refs.judge.textContent='GO';d.judgeTimer=.5;d.refs.tip.textContent='跟着横线上的节奏，开始吧。';sound(880,.15,.1,'sine'); }
      onDance({ active:false,time:0,beat:0,combo:0,quality:'ready',score:0,opponentScore:0 }); return;
    }
    if (d.phase !== 'running') return;
    d.time += dt;
    const beat = Math.floor(d.time/(60/BPM));
    if (beat !== d.lastBeat) { d.lastBeat=beat;beatSound(beat); }
    const laneHeight=d.laneElements[0].clientHeight || 200,targetY=laneHeight-39;
    d.notes.forEach((n,i)=>{
      if (!n.opponentJudged && d.time >= n.time+.2) { n.opponentJudged=true;d.opponentScore+=n.opponentPoints;d.refs.opponent.textContent=d.opponentScore; }
      if (!n.judged && d.time > n.time+.2) { n.judged=true;n.quality='miss';registerJudgment('miss'); }
      const delta=n.time-d.time,el=d.noteElements[i],show=!n.judged&&delta<=APPROACH&&delta>=-.2;
      el.hidden=!show;if(show)el.style.transform=`translateY(${targetY-delta/APPROACH*(targetY+20)}px)`;
    });
    d.judgeTimer=Math.max(0,d.judgeTimer-dt);if(d.judgeTimer<=0)d.refs.judge.classList.remove('npc-judge-show');
    d.flashes.forEach((v,i)=>{d.flashes[i]=Math.max(0,v-dt);d.laneElements[i].classList.toggle('npc-lane-flash',d.flashes[i]>0);d.buttonElements[i].classList.toggle('npc-pressed',d.flashes[i]>0);});
    d.refs.progress.style.width=`${Math.min(100,d.time/SONG_LENGTH*100)}%`;d.refs.time.textContent=`00:${String(Math.floor(d.time)).padStart(2,'0')}`;
    onDance({ active:true,time:d.time,beat:d.time/(60/BPM),combo:d.combo,quality:d.judgeTimer>0?d.quality:'idle',score:d.score,opponentScore:d.opponentScore });
    if(d.time>=SONG_LENGTH)finishDance();
  }

  function open(nextNPC) {
    if (disposed || !nextNPC) return;
    const alreadyOpen=dialog.open;if(!alreadyOpen)previousFocus=document.activeElement;
    npc={id:'po',name:'小波',...nextNPC};chatIndex=0;home();
    if(!alreadyOpen){dialog.showModal();onStateChange(true);focusAction('chat');}
  }
  function close() {
    if(!dialog.open)return;
    stopAudio();setStage('closed');dance=null;rps=null;
    onDance({active:false,time:0,beat:0,combo:0,quality:'idle',score:0,opponentScore:0});
    onGesture({phase:'idle',playerChoice:null,npcChoice:null,result:null});
    dialog.close();onStateChange(false);
    if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});
  }
  function click(event) {
    const button=event.target.closest('button');if(!button||!dialog.contains(button))return;
    const action=button.dataset.npcAction;
    if(button.dataset.npcHit!==undefined){if(event.detail===0)hitLane(Number(button.dataset.npcHit));return;}
    if(action?.startsWith('pick-')){pickGesture(action.slice(5));return;}
    switch(action){
      case 'leave':close();break;case 'home':home();break;case 'chat':chat();break;case 'rps':startRPS();break;
      case 'rps-next':if(rps){rps.phase='choose';rps.round++;renderRPS();focusAction('pick-rock');}break;
      case 'dance':danceReady();break;case 'dance-start':danceStart();break;
      case 'mute':{const wasAllowed=soundAllowed();muted=wasAllowed;soundOverride=!wasAllowed;syncAudio();button.textContent=soundAllowed()?'关闭节拍声音':'开启节拍声音';}break;
    }
  }
  function pointerDown(event) {
    const button=event.target.closest('[data-npc-hit]');if(!button)return;
    event.preventDefault();event.stopPropagation();hitLane(Number(button.dataset.npcHit));
  }
  function keydown(event) {
    if(!dialog.open)return;
    if(event.code==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
    const map={KeyA:0,ArrowLeft:0,KeyW:1,ArrowUp:1,KeyS:2,ArrowDown:2,KeyD:3,ArrowRight:3};
    if(stage==='dance'&&dance?.phase==='running'&&map[event.code]!==undefined){event.preventDefault();event.stopImmediatePropagation();if(!event.repeat)hitLane(map[event.code]);}
    else event.stopPropagation();
  }
  const cancel=event=>{event.preventDefault();close();};
  dialog.addEventListener('click',click);dialog.addEventListener('pointerdown',pointerDown);dialog.addEventListener('cancel',cancel);document.addEventListener('keydown',keydown,true);
  function dispose(){if(disposed)return;close();disposed=true;dialog.removeEventListener('click',click);dialog.removeEventListener('pointerdown',pointerDown);dialog.removeEventListener('cancel',cancel);document.removeEventListener('keydown',keydown,true);dialog.remove();style.remove();stopAudio();if(audio)audio.close().catch(()=>{});audio=null;master=null;}
  return{open,close,update,isOpen:()=>dialog.open,dispose,scores};
}
