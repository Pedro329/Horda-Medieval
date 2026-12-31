/* Horda Medieval - beta mobile-first roguelike */
(() => {
  'use strict';

  // ---------- Utils ----------
  const rand = (a, b) => Math.random() * (b - a) + a;
  const randi = (a, b) => Math.floor(rand(a, b + 1));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const lerp = (a,b,t)=>a+(b-a)*t;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const shuffle = (arr) => { const a = arr.slice(); for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); const t=a[i]; a[i]=a[j]; a[j]=t; } return a; };
  const now = () => performance.now();
  const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); const m = Math.floor(s/60); const ss = s%60; return `${String(m).padStart(1,'0')}:${String(ss).padStart(2,'0')}`; };

  // ---------- Canvas ----------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let W = 360, H = 640, DPR = 1;
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.floor(window.innerWidth);
    H = Math.floor(window.innerHeight);
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    ctx.setTransform(DPR,0,0,DPR,0,0);
    ctx.imageSmoothingEnabled = false;
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------- Input (touch joystick) ----------
  const input = { moveX:0, moveY:0, active:false, id:null, startX:0, startY:0, dashCd:0, dashTime:0, dashDx:0, dashDy:0 };
  const joyZone = document.getElementById('joystickZone');
  const joyBase = document.getElementById('joyBase');
  const joyStick = document.getElementById('joyStick');
  function setJoy(dx,dy,active){
    const maxR = 42;
    const len = Math.hypot(dx,dy);
    let nx=dx, ny=dy;
    if (len > maxR) { nx = dx/len*maxR; ny = dy/len*maxR; }
    joyStick.style.transform = `translate(${nx}px, ${ny}px)`;
    if (!active) { input.moveX=0; input.moveY=0; return; }
    const dl = Math.hypot(nx,ny);
    if (dl < 6) { input.moveX=0; input.moveY=0; return; }
    input.moveX = nx / maxR;
    input.moveY = ny / maxR;
  }
  function joyPos(e){
    const r = joyBase.getBoundingClientRect();
    return { x: r.left + r.width/2, y: r.top + r.height/2 };
  }
  joyZone.addEventListener('pointerdown', (e)=>{
    e.preventDefault();
    input.active = true; input.id = e.pointerId;
    joyZone.setPointerCapture(e.pointerId);
    const c = joyPos();
    setJoy(e.clientX - c.x, e.clientY - c.y, true);
  });
  joyZone.addEventListener('pointermove', (e)=>{
    if (!input.active || e.pointerId !== input.id) return;
    const c = joyPos();
    setJoy(e.clientX - c.x, e.clientY - c.y, true);
  });
  function joyEnd(e){
    if (e.pointerId !== input.id) return;
    input.active=false; input.id=null; setJoy(0,0,false);
  }
  joyZone.addEventListener('pointerup', joyEnd);
  joyZone.addEventListener('pointercancel', joyEnd);
  joyZone.addEventListener('pointerleave', (e)=>{ if(input.active && e.pointerId===input.id) joyEnd(e); });

  function triggerDash(){
    if (state!=='playing' || !game || input.dashCd > 0) return;
    let dx = input.moveX, dy = input.moveY;
    const mag = Math.hypot(dx,dy);
    if (mag < 0.05){ dx = game.player.facing; dy = 0; }
    else { dx /= mag; dy /= mag; }
    input.dashDx = dx; input.dashDy = dy;
    input.dashTime = 0.18; input.dashCd = 2.6;
    game.player.iframes = Math.max(game.player.iframes, 0.32);
    if (typeof addRing === 'function') addRing(game.player.x, game.player.y, 46, '#ffe8a0', 0.3);
    if (typeof addParticle === 'function') addParticle(game.player.x, game.player.y, '#ffe8a0', 10, 110, 3, 0.3);
    AudioSys.sfx('shoot');
  }

  // Prevent scroll/zoom gestures no jogo, mas permite rolar os painéis dos menus
  document.addEventListener('touchmove', (e)=>{
    if (e.target && e.target.closest && e.target.closest('.panel')) return;
    e.preventDefault();
  }, {passive:false});

  // ---------- Audio ----------
  const AudioSys = {
    ctx: null, master: null, musicTimer: null, musicOn: true, sfxOn: true, inited:false,
    init() {
      if (this.inited) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      this.inited = true;
    },
    resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(()=>{}); },
    beep({freq=440, dur=0.1, type='square', vol=0.12, slide=0, attack=0.005, release=0.05, pan=0}) {
      if (!this.sfxOn || !this.ctx) return;
      const t0 = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
      o.type = type;
      o.frequency.setValueAtTime(freq, t0);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq+slide), t0+dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0+attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0+dur);
      o.connect(g);
      if (p) { p.pan.value = pan; g.connect(p); p.connect(this.master); } else { g.connect(this.master); }
      o.start(t0);
      o.stop(t0+dur+0.02);
    },
    noise({dur=0.12, vol=0.08}) {
      if (!this.sfxOn || !this.ctx) return;
      const t0=this.ctx.currentTime;
      const bufferSize = Math.floor(this.ctx.sampleRate*dur);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i=0;i<bufferSize;i++) data[i]=Math.random()*2-1;
      const n = this.ctx.createBufferSource(); n.buffer=buffer;
      const g = this.ctx.createGain(); g.gain.setValueAtTime(vol,t0); g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
      n.connect(g); g.connect(this.master); n.start(t0); n.stop(t0+dur);
    },
    sfx(name) {
      if (!this.sfxOn) return;
      switch(name){
        case 'hit': this.beep({freq:180,dur:0.07,type:'square',vol:0.08,slide:-60}); this.noise({dur:0.05,vol:0.04}); break;
        case 'shoot': this.beep({freq:520,dur:0.06,type:'triangle',vol:0.05,slide:-120}); break;
        case 'xp': this.beep({freq:760,dur:0.06,type:'sine',vol:0.05,slide:300}); break;
        case 'level': [0,0.08,0.16,0.24].forEach((d,i)=>setTimeout(()=>this.beep({freq:440+i*110,dur:0.12,type:'triangle',vol:0.07,slide:80}), d*1000)); break;
        case 'hurt': this.beep({freq:120,dur:0.18,type:'sawtooth',vol:0.08,slide:-40}); break;
        case 'dead': this.beep({freq:220,dur:0.12,type:'square',vol:0.06,slide:-120}); break;
        case 'buy': this.beep({freq:660,dur:0.08,type:'triangle',vol:0.07,slide:120}); break;
        case 'click': this.beep({freq:320,dur:0.04,type:'square',vol:0.04}); break;
        case 'boss': this.beep({freq:90,dur:0.35,type:'sawtooth',vol:0.08,slide:-20}); break;
      }
    },
    startMusic() {
      if (!this.ctx || this.musicTimer) return;
      if (!this.musicOn) return;
      const notes = [196,247,294,247, 220,262,330,262, 174,220,262,220, 196,247,294,392];
      let i=0;
      this.musicTimer = setInterval(()=>{
        if (!this.musicOn || !this.ctx) return;
        const f = notes[i % notes.length];
        const t0 = this.ctx.currentTime;
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type='triangle'; o.frequency.setValueAtTime(f, t0);
        g.gain.setValueAtTime(0.0001,t0);
        g.gain.exponentialRampToValueAtTime(0.028,t0+0.02);
        g.gain.exponentialRampToValueAtTime(0.0001,t0+0.32);
        o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0+0.34);
        // soft bass every 4
        if (i%4===0){
          const o2=this.ctx.createOscillator(), g2=this.ctx.createGain();
          o2.type='sine'; o2.frequency.setValueAtTime(f/2,t0);
          g2.gain.setValueAtTime(0.0001,t0); g2.gain.exponentialRampToValueAtTime(0.035,t0+0.02); g2.gain.exponentialRampToValueAtTime(0.0001,t0+0.3);
          o2.connect(g2); g2.connect(this.master); o2.start(t0); o2.stop(t0+0.32);
        }
        i++;
      }, 340);
    },
    stopMusic(){ if (this.musicTimer){ clearInterval(this.musicTimer); this.musicTimer=null; } },
    setMusic(on){ this.musicOn=on; if(on) this.startMusic(); else this.stopMusic(); saveOptions(); },
    setSfx(on){ this.sfxOn=on; saveOptions(); }
  };
  // ---------- Supabase (ranking global + conta opcional) ----------
  // Usa a chave PUBLIC/ANON (publishable). Segurança real = RLS no Supabase.
  const SUPABASE_URL = 'https://rwkruuzoydfybziedijj.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable__fomJ1irNNbkwnbs6EXkrA_55u7Ajk_';
  const supa = (window.supabase && window.supabase.createClient)
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null;
  let currentUser = null;

  async function refreshSession(){
    if(!supa) return null;
    const { data } = await supa.auth.getSession();
    currentUser = data && data.session ? data.session.user : null;
    return currentUser;
  }
  async function signInMagic(email){
    if(!supa) throw new Error('Supabase não carregou (sem internet?)');
    const redirectTo = location.origin + location.pathname;
    const { error } = await supa.auth.signInWithOtp({ email, options:{ emailRedirectTo: redirectTo } });
    if (error) throw error;
  }
  async function signOut(){
    if(!supa) return;
    await supa.auth.signOut();
    currentUser = null;
  }

  // ---------- Sync de progresso na nuvem (conta) ----------
  function buildCloudSave(){
    // só progresso (nada de segredo). versão pra compatibilidade futura.
    return {
      v: 2,
      gold: save.gold, bestTime: save.bestTime, totalKills: save.totalKills, runs: save.runs,
      upgrades: save.upgrades,
      unlockedHeroes: save.unlockedHeroes, unlockedWeapons: save.unlockedWeapons,
      selectedHero: save.selectedHero, selectedWeapon: save.selectedWeapon, selectedClass: save.selectedClass,
      unlockedClasses: save.unlockedClasses, rouletteDone: save.rouletteDone, rouletteV2: save.rouletteV2,
      level: save.level, xp: save.xp, skillLevels: save.skillLevels,
      selectedPet: save.selectedPet, unlockedPets: save.unlockedPets, petLevels: save.petLevels,
      options: save.options,
      updatedAt: Date.now(),
    };
  }
  function isBetterCloudSave(cloud, local){
    if(!cloud) return false;
    const score = (s)=> ( (s.level||1)*100000 ) + ((s.totalKills||0)*10) + ((s.bestTime||0)) + ((s.gold||0)*0.01) + ((s.runs||0)*5);
    return score(cloud) > score(local);
  }
  function applyCloudSave(cloud){
    if(!cloud || typeof cloud !== 'object') return;
    const base = defaultSave();
    const merged = Object.assign(base, cloud);
    merged.upgrades = Object.assign(base.upgrades, cloud.upgrades||{});
    merged.options = Object.assign(base.options, cloud.options||{});
    merged.unlockedPets = Object.assign({none:true}, cloud.unlockedPets||{});
    merged.petLevels = cloud.petLevels || {};
    merged.skillLevels = cloud.skillLevels || {};
    merged.unlockedClasses = Array.isArray(cloud.unlockedClasses) ? cloud.unlockedClasses : base.unlockedClasses;
    // mantém campos locais de conta
    merged.account = save.account || {name:''};
    // normaliza flags
    merged.level = Math.max(1, merged.level|0 || 1);
    merged.xp = Math.max(0, merged.xp|0);
    // aplica
    for(const k of Object.keys(merged)) save[k]=merged[k];
    persist();
  }
  let _lastCloudPush = 0;
  async function pushCloudSave(force=false){
    if(!supa) return;
    try{
      await refreshSession();
      if(!currentUser) return;
      const now = Date.now();
      if(!force && now - _lastCloudPush < 15000) return; // evita spam
      _lastCloudPush = now;
      const row = { user_id: currentUser.id, save: buildCloudSave(), updated_at: new Date().toISOString() };
      await supa.from('saves').upsert(row, { onConflict: 'user_id' });
    }catch(err){ console.warn('cloud push failed', err); }
  }
  async function pullCloudSave(){
    if(!supa) return {status:'no-supa'};
    try{
      await refreshSession();
      if(!currentUser) return {status:'no-user'};
      const { data, error } = await supa.from('saves').select('save,updated_at').eq('user_id', currentUser.id).maybeSingle();
      if(error) throw error;
      const cloud = data && data.save ? data.save : null;
      if(!cloud) return {status:'empty'};
      if(isBetterCloudSave(cloud, save)){
        applyCloudSave(cloud);
        return {status:'pulled'};
      } else {
        // local é melhor/igual -> sobe o local
        await pushCloudSave(true);
        return {status:'pushed'};
      }
    }catch(err){ console.warn('cloud pull failed', err); return {status:'error', err}; }
  }
  function syncCloud(){ pushCloudSave(false).catch(()=>{}); }
  function isBetterScore(a, b){
    if (!b) return true;
    const at = Math.floor(a.time_sec||0), bt = Math.floor(b.time_sec||0);
    if (at !== bt) return at > bt;
    const ak = Math.floor(a.kills||0), bk = Math.floor(b.kills||0);
    if (ak !== bk) return ak > bk;
    return Math.floor(a.level||1) > Math.floor(b.level||1);
  }
  async function submitScore(run){
    // envia só se logado; nunca bloqueia o jogo.
    // Regra: CADA JOGADOR tem UM único registro no ranking = o seu MAIOR recorde.
    if(!supa) return;
    try{
      await refreshSession();
      if(!currentUser) return;
      const name = (save.account && save.account.name ? save.account.name : (currentUser.email||'Jogador')).slice(0,18);
      const row = {
        user_id: currentUser.id,
        name,
        time_sec: Math.floor(run.time||0),
        kills: Math.floor(run.kills||0),
        level: Math.floor(run.level||1),
        class_id: run.classId || 'guerreiro',
        created_at: new Date().toISOString(),
      };
      // busca o recorde atual do jogador (o melhor, caso ainda existam duplicatas antigas)
      const { data: mine, error: selErr } = await supa
        .from('scores')
        .select('time_sec,kills,level')
        .eq('user_id', currentUser.id)
        .order('time_sec', { ascending:false })
        .order('kills', { ascending:false })
        .limit(1);
      if (selErr) throw selErr;
      const current = (mine && mine.length) ? mine[0] : null;
      if (!isBetterScore(row, current)) return; // não bateu o recorde: não mexe no ranking
      // substitui o recorde antigo pelo novo (uma linha por user_id)
      const { error: upErr } = await supa
        .from('scores')
        .upsert(row, { onConflict: 'user_id' });
      if (upErr) throw upErr;
    }catch(err){ console.warn('score submit failed', err); }
  }
  async function fetchRanking(limit=30){
    if(!supa) throw new Error('Supabase indisponível');
    const { data, error } = await supa
      .from('scores')
      .select('user_id,name,time_sec,kills,level,class_id,created_at')
      .order('time_sec', { ascending:false })
      .order('kills', { ascending:false })
      .limit(Math.max(limit*3, limit));
    if (error) throw error;
    // Garantia extra: no máximo 1 linha por pessoa (a melhor) mesmo se o banco ainda tiver duplicatas antigas.
    const bestByUser = new Map();
    for (const r of (data||[])){
      const key = r.user_id || ('nome:' + r.name);
      const prev = bestByUser.get(key);
      if (!prev || isBetterScore(r, prev)) bestByUser.set(key, r);
    }
    return Array.from(bestByUser.values())
      .sort((a,b)=> (b.time_sec-a.time_sec) || (b.kills-a.kills) || (b.level-a.level))
      .slice(0, limit);
  }

  // ---------- Save / meta ----------
  const SAVE_KEY = 'horda_medieval_save_v1';
  const defaultSave = () => ({
    gold: 0, bestTime: 0, totalKills: 0, runs: 0,
    upgrades: { hp:0, dmg:0, speed:0, xp:0, armor:0, regen:0 },
    unlockedHeroes: ['cavaleiro'],
    unlockedWeapons: ['espada'],
    selectedHero: 'cavaleiro',
    selectedWeapon: 'espada',
    selectedClass: 'guerreiro',
    unlockedClasses: [],      // vazio = precisa roletar personagem inicial
    rouletteDone: false,
    level: 1, xp: 0,
    skillLevels: {},
    selectedPet: 'none',
    unlockedPets: { none:true },
    petLevels: {},
    account: { name:'' },
    options: { music:true, sfx:true, fullscreen:true }
  });
  function loadSave(){
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return defaultSave();
      const s = Object.assign(defaultSave(), JSON.parse(raw));
      s.upgrades = Object.assign(defaultSave().upgrades, s.upgrades||{});
      const _oldOpts = s.options || {};
      s.options = Object.assign(defaultSave().options, _oldOpts);
      if (_oldOpts.fullscreen === undefined) s.options.fullscreen = true; // novo ajuste começa ativo por padrão
      s.level = Math.max(1, s.level|0 || 1);
      s.xp = Math.max(0, s.xp|0);
      s.skillLevels = s.skillLevels || {};
      s.unlockedPets = Object.assign({none:true}, s.unlockedPets||{});
      s.selectedPet = s.selectedPet || 'none';
      s.petLevels = s.petLevels || {};
      s.account = Object.assign({name:''}, s.account||{});
      // migração de classes/roleta
      s.unlockedClasses = Array.isArray(s.unlockedClasses) ? s.unlockedClasses : [];
      // v2: roleta deve aparecer PARA TODO MUNDO (inclusive quem já jogou antes), uma vez.
      // Quem já tinha progresso mantém as classes desbloqueadas (não perde nada); a roleta só é exibida.
      if (s.rouletteV2 === undefined) {
        const hadProgress = (s.runs>0 || s.totalKills>0 || s.gold>0 || s.level>1 || (s.bestTime||0)>0);
        if (hadProgress && s.unlockedClasses.length===0) {
          // save antigo antes do sistema de classes: libera todas (não pune)
          s.unlockedClasses = ['guerreiro','mago','arqueiro','ladino'];
        }
        // força mostrar a roleta uma vez para todos que ainda não viram a v2
        s.rouletteDone = false;
        s.rouletteV2 = false;
      } else {
        s.rouletteV2 = !!s.rouletteV2;
        s.rouletteDone = !!s.rouletteDone;
      }
      // se por algum motivo não tem classe selecionada válida
      if (s.unlockedClasses.length>0 && !s.unlockedClasses.includes(s.selectedClass)) s.selectedClass = s.unlockedClasses[0];
      return s;
    } catch { return defaultSave(); }
  }
  function persist(){ localStorage.setItem(SAVE_KEY, JSON.stringify(save)); }
  // Nível GERAL do menu: XP por tempo sobrevivido + bônus por vitória
  function xpForNextLevel(level){ return 100 + (level-1)*120; }
  function awardXp(amount){
    save.xp += Math.max(0, Math.round(amount));
    let levels = 0;
    while (save.xp >= xpForNextLevel(save.level)){
      save.xp -= xpForNextLevel(save.level);
      save.level++;
      levels++;
    }
    persist();
    return levels;
  }
  function survivalXpBreakdown(seconds, win, kills){
    const t = Math.floor(seconds);
    const tempo = Math.floor(t * 1.5);
    const marcos = [60,120,180,240].filter(m => t >= m).reduce((a,m) => a + (m/2 + 10), 0);
    const vitoria = win ? 150 : 0;
    const abates = Math.floor(kills / 30);
    return { tempo, marcos, vitoria, abates, total: tempo + marcos + vitoria + abates };
  }
  function unlockedCountAt(level){ return UPGRADE_DEFS.filter(d => (d.reqLv||1) <= level).length; }
  // Ouro investido faz a habilidade vir já evoluída quando você a pega na partida
  const skillBonusMax = def => Math.max(0, Math.min(def.max - 1, 4));
  const skillBonus = def => Math.min(save.skillLevels[def.id]||0, skillBonusMax(def));
  const skillCost = (def, bonus) => Math.round(80 + (def.reqLv||1)*40 + bonus*(110 + (def.reqLv||1)*30));
  function stepsFor(def, g){
    return Math.min(1 + skillBonus(def), Math.max(0, def.max - (g.upgradesTaken[def.id]||0)));
  }
  function previewEffect(def, g, steps){
    if (steps <= 1) return def.effect ? def.effect((g.upgradesTaken[def.id]||0)+1, g) : def.desc;
    const clone = { stats:Object.assign({},g.stats), player:Object.assign({},g.player), weapons:{}, upgradesTaken:Object.assign({},g.upgradesTaken) };
    for(const k of Object.keys(g.weapons)) clone.weapons[k] = Object.assign({}, g.weapons[k]);
    for(let k=0;k<steps;k++) def.apply(clone);
    return def.effect ? def.effect((g.upgradesTaken[def.id]||0)+steps, clone) : def.desc;
  }
  function saveOptions(){ save.options.music = AudioSys.musicOn; save.options.sfx = AudioSys.sfxOn; persist(); }

  // ---------- Meta definitions ----------
  const META_UPGRADES = [
    { id:'hp',    name:'Vitalidade',  desc:'+10% vida máxima inicial', icon:'❤', base:60,  step:40, max:8 },
    { id:'dmg',   name:'Força',       desc:'+8% dano',               icon:'⚔', base:70,  step:50, max:8 },
    { id:'speed', name:'Agilidade',   desc:'+5% velocidade',         icon:'👟', base:60,  step:45, max:6 },
    { id:'xp',    name:'Sabedoria',   desc:'+10% ganho de XP',       icon:'📘', base:50,  step:35, max:8 },
    { id:'armor', name:'Armadura',    desc:'-5% dano recebido',      icon:'🛡', base:80,  step:60, max:6 },
    { id:'regen', name:'Regeneração', desc:'+0.15 HP/s',             icon:'✚', base:90,  step:70, max:5 },
  ];
  const metaCost = (def) => def.base + def.step * (save.upgrades[def.id]||0);
  function metaBonus(){
    const u = save.upgrades;
    return {
      hpMult: 1 + u.hp*0.10,
      dmgMult: 1 + u.dmg*0.08,
      speedMult: 1 + u.speed*0.05,
      xpMult: 1 + u.xp*0.10,
      armor: u.armor*0.05,
      regen: u.regen*0.15,
    };
  }

  const HEROES = [
    { id:'cavaleiro', name:'Cavaleiro', icon:'🛡', desc:'Equilibrado. Começa com espada.', cost:0, hp:110, speed:78, weapon:'espada', color:'#6ea0ff' },
    { id:'arqueira',  name:'Arqueira',  icon:'🏹', desc:'Rápida, menos vida. Começa com arco.', cost:350, hp:85, speed:96, weapon:'arco', color:'#7fd07a' },
    { id:'mago',      name:'Mago',      icon:'🔮', desc:'Frágil, dano mágico alto. Começa com cajado.', cost:500, hp:75, speed:84, weapon:'cajado', color:'#b98aff' },
    { id:'ladino',    name:'Ladino',    icon:'🗡️', desc:'Ágil e furtivo. Começa com machado.', cost:600, hp:90, speed:100, weapon:'machado', color:'#8fa0b0' },
  ];
  const CLASSES = [
    { id:'guerreiro', name:'Guerreiro', icon:'⚔️', hero:'cavaleiro', weapon:'espada',
      desc:'Especialista em combate corpo a corpo.',
      buffs:['+30% dano físico', '+20% vida máxima'],
      nerfs:['-20% dano mágico'],
      mods:{ hpMult:1.2, speedMult:1.0, melee:1.3, ranged:1.0, magic:0.8, area:1.15 } },
    { id:'mago', name:'Mago', icon:'🔮', hero:'mago', weapon:'cajado',
      desc:'Domina magias devastadoras, mas é fraco no físico.',
      buffs:['+30% dano mágico', '+10% XP'],
      nerfs:['-50% dano físico'],
      mods:{ hpMult:0.9, speedMult:1.0, melee:0.5, ranged:0.8, magic:1.3, xpMult:1.1 } },
    { id:'arqueiro', name:'Arqueiro', icon:'🏹', hero:'arqueira', weapon:'arco',
      desc:'Mestre em ataques à distância.',
      buffs:['+30% dano à distância', '+10% velocidade'],
      nerfs:['-50% dano físico e mágico'],
      mods:{ hpMult:0.95, speedMult:1.1, melee:0.5, ranged:1.3, magic:0.5 } },
    { id:'ladino', name:'Ladino', icon:'🗡️', hero:'ladino', weapon:'machado',
      desc:'Ágil, com ataques rápidos e críticos.',
      buffs:['+15% velocidade', '+15% cadência'],
      nerfs:['-15% vida máxima'],
      mods:{ hpMult:0.85, speedMult:1.15, melee:1.1, ranged:1.1, magic:0.9, cdr:0.85, crit:0.08 } },
  ];
  let save = loadSave();

  const WEAPONS_META = [
    { id:'espada', name:'Espada', icon:'🗡', desc:'Golpe em arco perto do herói.', cost:0 },
    { id:'arco',   name:'Arco',   icon:'🏹', desc:'Flechas rápidas em inimigos próximos.', cost:200 },
    { id:'cajado', name:'Cajado Arcano', icon:'🪄', desc:'Bolas mágicas que perfuram.', cost:300 },
    { id:'machado',name:'Machado Giratório', icon:'🪓', desc:'Machado que orbita o herói.', cost:450 },
    { id:'lanca',  name:'Lança Sagrada', icon:'🔱', desc:'Estocada longa de luz.', cost:600 },
  ];

  // ---------- Sprite generation (procedural pixel art) ----------
  function makeCanvas(w,h){ const c=document.createElement('canvas'); c.width=w; c.height=h; const x=c.getContext('2d'); x.imageSmoothingEnabled=false; return {c,x}; }
  function px(x,ctx,x0,y0,s,color){ ctx.fillStyle=color; ctx.fillRect(x0,y0,s,s); }
  function drawSprite(map, palette, size=2){
    const h = map.length, w = map[0].length;
    const {c,x} = makeCanvas(w*size, h*size);
    for(let y=0;y<h;y++){
      for(let i=0;i<w;i++){
        const ch = map[y][i];
        if (ch==='.' || !palette[ch]) continue;
        x.fillStyle = palette[ch];
        x.fillRect(i*size, y*size, size, size);
      }
    }
    return c;
  }
  // 3 frames: parado, passo esquerdo, passo direito (pernas animadas, sem "bug" de deslocar o corpo todo)
  function makeHeroFrames(map, palette, size=2){
    const h = map.length, w = 16;
    const frames = [];
    for(let f=0; f<3; f++){
      const rows = map.map(r => (r + '................').slice(0,w).split(''));
      const bob = f===2 ? 1 : 0;
      if (f>0){
        // mexe só as duas últimas linhas das pernas
        const shift = f===1 ? -1 : 1;
        const base = rows.slice(0, h-2);
        const legs = rows.slice(h-2).map(row=>{
          const out = row.slice();
          for(let i=0;i<w;i++){
            if (row[i]!=='.'){
              const ni = i+shift;
              if (ni>=0 && ni<w){ out[i]='.'; out[ni]=row[i]; }
            }
          }
          return out;
        });
        rows.splice(0, rows.length, ...base, ...legs);
      }
      const {c,x} = makeCanvas(w*size, (h+2)*size);
      for(let y=0;y<h;y++){
        for(let i=0;i<w;i++){
          const ch = rows[y][i];
          if (ch==='.' || !palette[ch]) continue;
          x.fillStyle = palette[ch];
          x.fillRect(i*size, (y+bob)*size, size, size);
        }
      }
      frames.push(c);
    }
    return frames;
  }

  const PAL = {
    kO:'#1b1614', ks:'#f2cda3', kS:'#d9a97a', kh:'#7a4a28', kH:'#b06a3a', km:'#b8c4da', kM:'#7a859c', kL:'#e3ebf7',
    kb:'#4a72c8', kB:'#2f4f96', kD:'#7ea2e8', kg:'#f2cc55', kG:'#c79a2e', kl:'#a0663a', kK:'#6a4022', kr:'#d45a54', kR:'#8f2e32',
  };

  function heroMap(heroId){
    // 16x16 stylized chibi knight / archer / mage / rogue
    if (heroId==='arqueira') return [
      ".....rr.........",
      "....rRRr........",
      "...OgggO........",
      "..OhHHHhO.......",
      "..OhhHhhO.......",
      "..OshHHhsO......",
      "..OskekesO......",
      "...OssesO.......",
      "..OBbbbbBO......",
      ".OBDDbbDDBO.Jw..",
      ".OBDDbbDDBO.Jw..",
      "..OBbllbBO..Jw..",
      "..OlKllKlO..Jw..",
      "..OlK..KlO...w..",
      "..OO....OO......",
      "................",
    ];
    if (heroId==='mago') return [
      "......DD........",
      ".....DBBD.......",
      "....DBBBBD......",
      "...OgggggO......",
      "..OhHhhhHhO.....",
      "..OhhhhhhO......",
      "..OshHHhsO......",
      "..OskekesO..g...",
      "...OssesO..Og...",
      "..ODbbbbDO.OgO..",
      ".ODDDbbDDDOgD...",
      ".ODDDbbDDDO.....",
      "..ODbbbbDO......",
      "..OlK..KlO......",
      "..OO....OO......",
      "................",
    ];
    if (heroId==='ladino') return [
      ".....OO.........",
      "....OhhO........",
      "...OhHHhO.......",
      "..OhHHHHhO......",
      "..OhHssHhO......",
      "..OshHHhsO......",
      "..OskekesO......",
      "...OssesO.......",
      "..OBbbbbBO......",
      ".wOBDDbbDDBOw...",
      ".mOBDDbbDDBOm...",
      "..OBbllbBO......",
      "..OlKllKlO......",
      "..OlK..KlO......",
      "..OO....OO......",
      "................",
    ];
    // cavaleiro
    return [
      ".....rr.........",
      "....rRRr........",
      "...OgggO........",
      "..OmMMMMmO......",
      "..OmLLLmO.......",
      "..OmMMMMmO......",
      "..OshHHhsO......",
      "..OskekesO......",
      "...OssesO.......",
      "..OBbbbbBO......",
      ".OBDDbbDDBO.mO..",
      ".OBDDbbDDDOmLO..",
      "..OBbllbBO.mO...",
      "..OlK..KlO..O...",
      "..OO....OO......",
      "................",
    ];
  }
  
  function heroPalette(heroId){
    const base = {
      '.':null,'O':'#1b1614','k':'#f7f2ef','s':'#f2cda3','S':'#d9a97a','e':'#1b1614','w':'#f7f2ef',
      'h':'#7a4a28','H':'#b06a3a','g':'#f2cc55','G':'#c79a2e',
      'l':'#a0663a','K':'#6a4022','r':'#d45a54','R':'#8f2e32','m':'#c9d4e8','L':'#eef4ff','J':'#a07a4a'
    };
    if (heroId==='arqueira'){
      return Object.assign(base,{b:'#4f8a4a',B:'#2f5f31',D:'#7fc06f'});
    }
    if (heroId==='mago'){
      return Object.assign(base,{b:'#7a58c8',B:'#4e348f',D:'#a989ef',h:'#8a6a9a',H:'#c9a7df',k:'#e6dcff',e:'#241438'});
    }
    if (heroId==='ladino'){
      return Object.assign(base,{b:'#4a5a6a',B:'#2d3844',D:'#708596',h:'#3c3a4a',H:'#5f5b72',l:'#6a4a34',K:'#423022',m:'#b8c4da',w:'#eef4ff'});
    }
    return Object.assign(base,{b:'#4a72c8',B:'#2f4f96',D:'#7ea2e8',m:'#b8c4da',M:'#7a859c',L:'#e3ebf7'});
  }

  const ENEMY_DEFS = {
    slime: { name:'Slime', hp:22, speed:34, dmg:8, xp:6, gold:1, size:10, color:'#6fd06f', dark:'#2f7a3a' },
    rato:  { name:'Rato',  hp:14, speed:72, dmg:6, xp:5, gold:1, size:9,  color:'#9a7a5a', dark:'#5a3f2a' },
    goblin:{ name:'Goblin',hp:28, speed:52, dmg:10,xp:8, gold:2, size:11, color:'#7fb05a', dark:'#3f6a2f' },
    esqueleto:{name:'Esqueleto',hp:34,speed:46,dmg:12,xp:10,gold:2,size:11,color:'#e8e2d2',dark:'#8e887b'},
    morcego:{name:'Morcego',hp:16,speed:95,dmg:7,xp:7,gold:1,size:9,color:'#7a6a8f',dark:'#3f3450'},
    mago:{name:'Mago Sombrio',hp:30,speed:40,dmg:10,xp:12,gold:3,size:11,color:'#8a6ad8',dark:'#4a2f88',ranged:true},
    orc:{name:'Orc',hp:80,speed:34,dmg:18,xp:20,gold:5,size:15,color:'#6d8f4a',dark:'#3a5226'},
    lobo:{name:'Lobo',hp:26,speed:105,dmg:9,xp:9,gold:2,size:10,color:'#9aa0a8',dark:'#5a6068'},
    aranha:{name:'Aranha',hp:20,speed:88,dmg:8,xp:8,gold:1,size:9,color:'#6b4a6b',dark:'#3a2840'},
    fantasma:{name:'Fantasma',hp:32,speed:58,dmg:14,xp:13,gold:3,size:12,color:'#a8d8ff',dark:'#5a88b8',ghost:true},
    golem:{name:'Golem',hp:140,speed:28,dmg:22,xp:28,gold:6,size:18,color:'#8a7a6a',dark:'#5a4a3a',slam:true,knockResist:0.2},
    boss:{name:'Lorde das Hordas',hp:950,speed:42,dmg:30,xp:140,gold:45,size:24,color:'#a04a5a',dark:'#5a2230',slam:true,boss:true,knockResist:0.1},
  };
  for (const k of Object.keys(ENEMY_DEFS)) {
    const d = ENEMY_DEFS[k];
    if (k==='lobo' || k==='morcego') d.dash = true;
    if (k==='aranha' || k==='morcego') d.weave = true;
  }

  function makeEnemySprite(type){
    const s=2, {c,x}=makeCanvas(16*s,16*s);
    const d=ENEMY_DEFS[type];
    const O='#1b1614', C=d.color, D=d.dark, W='#f5efe6', R='#d85a4a';
    const pix=(px,py,col)=>{ x.fillStyle=col; x.fillRect(px*s,py*s,s,s); };
    const box=(px,py,w,h,col)=>{ x.fillStyle=col; x.fillRect(px*s,py*s,w*s,h*s); };
    x.clearRect(0,0,c.width,c.height);
    if(type==='slime'){
      box(4,8,8,4,C); box(3,9,10,3,C); box(5,7,6,1,C);
      [[3,10,O],[12,10,O],[4,12,O],[11,12,O],[5,13,O],[10,13,O]].forEach(p=>pix(p[0],p[1],p[2]));
      pix(5,9,O); pix(10,9,O); pix(5,10,W); pix(10,10,W); box(6,11,4,1,D);
      pix(4,8,D); pix(11,8,D);
    } else if(type==='rato'){
      box(5,7,6,5,C); box(4,8,8,4,C); pix(3,7,D); pix(12,7,D); pix(4,6,D); pix(11,6,D);
      pix(6,9,O); pix(9,9,O); pix(8,10,'#f2a3a3'); box(13,10,2,1,'#d8a0a0'); pix(5,11,D); pix(10,11,D);
      box(6,12,1,2,D); box(9,12,1,2,D);
    } else if(type==='goblin'){
      box(6,4,4,4,C); box(5,5,6,3,C); pix(4,6,C); pix(11,6,C);
      pix(6,6,O); pix(9,6,O); pix(7,7,R); box(5,8,6,4,'#6a5a3a'); box(6,9,4,3,D);
      box(5,12,2,2,'#7a5a3a'); box(9,12,2,2,'#7a5a3a'); pix(11,8,'#b8c4da'); pix(11,7,'#b8c4da');
    } else if(type==='esqueleto'){
      box(6,3,4,4,W); box(5,4,6,3,W); pix(6,5,O); pix(9,5,O); box(7,6,2,1,O);
      box(7,7,2,2,W); box(5,9,6,3,W); pix(6,9,O); pix(8,9,O); pix(10,9,O);
      box(6,12,1,2,W); box(9,12,1,2,W); pix(4,9,W); pix(11,9,W);
    } else if(type==='morcego'){
      box(6,6,4,4,D); box(4,7,8,2,D); box(2,6,2,2,C); box(12,6,2,2,C); box(3,8,2,1,C); box(11,8,2,1,C);
      pix(6,7,R); pix(9,7,R); pix(7,8,W); pix(8,8,W);
    } else if(type==='mago'){
      box(6,3,4,4,'#d8c8f0'); box(5,4,6,3,'#d8c8f0'); pix(6,5,R); pix(9,5,R);
      box(7,2,2,1,'#6a4ab8'); pix(7,1,'#6a4ab8');
      box(5,7,6,5,'#5a3a9a'); box(4,8,8,4,'#6a4ab8'); box(6,12,1,2,'#3a2a5a'); box(9,12,1,2,'#3a2a5a');
      pix(12,6,'#f2cc55'); pix(12,5,'#f2cc55'); pix(12,4,'#8fd3ff');
    } else if(type==='orc'){
      box(5,3,6,5,'#7a9a55'); box(4,4,8,4,'#7a9a55'); pix(4,6,'#e8e2d2'); pix(11,6,'#e8e2d2');
      pix(6,5,O); pix(9,5,O); box(7,6,2,1,'#5a3a2a');
      box(4,8,8,5,'#5a4a32'); box(5,9,6,4,'#6a5a3a'); box(5,13,2,2,'#6a4a2a'); box(9,13,2,2,'#6a4a2a');
      pix(12,8,'#b8c4da'); pix(12,7,'#b8c4da'); pix(12,6,'#8a6a3a');
    } else if(type==='lobo'){
      box(4,7,8,4,C); box(3,8,10,3,C); pix(3,6,D); pix(12,6,D); box(5,6,6,3,C);
      pix(6,8,O); pix(10,8,O); pix(8,9,W); pix(8,10,O); box(2,9,2,1,D); box(12,9,2,1,D);
      box(5,11,1,2,D); box(7,11,1,2,D); box(9,11,1,2,D); box(11,11,1,2,D);
    } else if(type==='aranha'){
      box(6,7,4,3,C); box(5,8,6,2,C); pix(6,8,R); pix(9,8,R);
      pix(3,7,D); pix(2,8,D); pix(3,10,D); pix(2,11,D); pix(12,7,D); pix(13,8,D); pix(12,10,D); pix(13,11,D);
      pix(4,9,D); pix(11,9,D);
    } else if(type==='fantasma'){
      box(5,4,6,7,C); box(4,6,8,5,C); pix(6,6,'#2a3a4a'); pix(9,6,'#2a3a4a'); box(6,9,4,1,'#7aa0c8');
      pix(4,11,C); pix(6,12,C); pix(8,11,C); pix(10,12,C); pix(11,11,C);
    } else if(type==='golem'){
      box(4,3,8,5,C); box(3,5,10,5,C); box(5,10,2,3,D); box(9,10,2,3,D);
      pix(6,5,'#d8d0a0'); pix(9,5,'#d8d0a0'); box(6,7,4,1,D); box(2,7,2,4,D); box(12,7,2,4,D);
    } else if(type==='boss'){
      box(3,1,10,4,'#5a2230'); box(2,2,2,3,'#d8c8a0'); box(12,2,2,3,'#d8c8a0');
      box(4,3,8,5,C); box(3,4,10,4,C); pix(5,5,'#ffd060'); pix(10,5,'#ffd060'); box(6,7,4,2,D);
      box(3,8,10,5,D); box(4,9,8,4,C); box(2,8,2,4,'#7a4a28'); box(12,8,2,4,'#7a4a28');
      box(5,13,2,2,D); box(9,13,2,2,D);
    }
    return c;
  }

  function makeProjectileSprite(kind){
    if (kind==='arrow'){ const {c,x}=makeCanvas(10,4); x.fillStyle='#d8c8a0'; x.fillRect(0,1,7,2); x.fillStyle='#b8c4da'; x.fillRect(7,0,3,4); x.fillStyle='#8a6a3a'; x.fillRect(0,0,2,4); return c; }
    if (kind==='bolt'){ const {c,x}=makeCanvas(10,10); x.fillStyle='#9fd7ff'; x.fillRect(2,2,6,6); x.fillStyle='#e8f7ff'; x.fillRect(4,4,2,2); return c; }
    if (kind==='fire'){ const {c,x}=makeCanvas(10,10); x.fillStyle='#ff8a3a'; x.fillRect(2,2,6,6); x.fillStyle='#ffd06a'; x.fillRect(4,3,3,3); x.fillStyle='#fff2b0'; x.fillRect(5,4,2,2); return c; }
    if (kind==='orb'){ const {c,x}=makeCanvas(8,8); x.fillStyle='#7fd3ff'; x.fillRect(2,1,4,6); x.fillRect(1,2,6,4); x.fillStyle='#e8fbff'; x.fillRect(3,2,2,2); return c; }
    if (kind==='enemy'){ const {c,x}=makeCanvas(8,8); x.fillStyle='#b06aff'; x.fillRect(2,1,4,6); x.fillRect(1,2,6,4); x.fillStyle='#f0d0ff'; x.fillRect(3,3,2,2); return c; }
    const {c,x}=makeCanvas(6,6); x.fillStyle='#fff'; x.fillRect(1,1,4,4); return c;
  }

  function makeXpOrbSprite(){
    const {c,x}=makeCanvas(10,10);
    x.fillStyle='#3aa7ff'; x.fillRect(2,1,6,8); x.fillRect(1,2,8,6);
    x.fillStyle='#9fe0ff'; x.fillRect(3,2,3,3);
    return c;
  }
  function makeCoinSprite(){
    const {c,x}=makeCanvas(8,8);
    x.fillStyle='#d89a2a'; x.fillRect(2,0,4,8); x.fillRect(1,1,6,6); x.fillRect(0,2,8,4);
    x.fillStyle='#ffd86a'; x.fillRect(2,2,3,3);
    return c;
  }
  function makeMagnetSprite(){
    const {c,x}=makeCanvas(12,12);
    const O='#1b1614';
    x.fillStyle=O; x.fillRect(1,1,10,7); x.fillRect(2,7,3,4); x.fillRect(7,7,3,4);
    x.fillRect(2,7,1,3); x.fillRect(9,7,1,3);
    x.fillStyle='#d85a4a'; x.fillRect(2,2,3,6); x.fillRect(2,8,3,2);
    x.fillStyle='#6fb7ff'; x.fillRect(7,2,3,6); x.fillRect(7,8,3,2);
    x.fillStyle='#ffe8a0'; x.fillRect(2,8,3,1); x.fillRect(7,8,3,1);
    x.fillStyle='#f5efe6'; x.fillRect(4,4,4,2);
    return c;
  }

  function makeGroundTile(){
    const {c,x}=makeCanvas(64,64);
    x.fillStyle='#4f7a3a'; x.fillRect(0,0,64,64);
    for(let i=0;i<120;i++){
      x.fillStyle = Math.random()<0.5 ? '#5a8a43' : '#446a33';
      x.fillRect((Math.random()*64)|0,(Math.random()*64)|0,2,2);
    }
    for(let i=0;i<10;i++){
      x.fillStyle = '#6a9650';
      x.fillRect((Math.random()*60)|0,(Math.random()*60)|0,2,4);
    }
    // subtle dirt patches
    for(let i=0;i<3;i++){
      const px=(Math.random()*40)|0, py=(Math.random()*40)|0;
      x.fillStyle='#7a6242'; x.fillRect(px,py,18,10);
      x.fillStyle='#8a7252'; x.fillRect(px+2,py+2,12,5);
    }
    return c;
  }

  // Prebuild assets
  const SPRITES = {
    heroes: {
      cavaleiro: makeHeroFrames(heroMap('cavaleiro'), heroPalette('cavaleiro'), 2),
      arqueira:  makeHeroFrames(heroMap('arqueira'), heroPalette('arqueira'), 2),
      mago:      makeHeroFrames(heroMap('mago'), heroPalette('mago'), 2),
      ladino:    makeHeroFrames(heroMap('ladino'), heroPalette('ladino'), 2),
    },
    enemies: {},
    proj: {
      arrow: makeProjectileSprite('arrow'),
      bolt: makeProjectileSprite('bolt'),
      fire: makeProjectileSprite('fire'),
      orb: makeProjectileSprite('orb'),
      enemy: makeProjectileSprite('enemy'),
    },
    xp: makeXpOrbSprite(),
    coin: makeCoinSprite(),
    magnet: makeMagnetSprite(),
    ground: makeGroundTile(),
  };
  for (const k of Object.keys(ENEMY_DEFS)) SPRITES.enemies[k] = makeEnemySprite(k);
  // ---------- Game data ----------
  const WORLD = { w: 2400, h: 2400 };
  const VIEW = {
    zoom: 0.85,        // menos zoom: vê mais do cenário
    charScale: 1.75,   // herói bem legível em tela pequena
    enemyScale: 1.42,
    projScale: 1.5,
    pickupScale: 1.3,
  };
  const RUN_SECONDS = 300; // 5 min target, can survive longer
  const BRANCHES = {
    magia:   { name:'Magia',   color:'#7aa7ff' },
    fisico:  { name:'Físico',  color:'#f0a05a' },
    corporal:{ name:'Corporal',color:'#7ed08a' },
    arma:    { name:'Arma',    color:'#e6d06a' },
  };

  // Mascotes: cada um dá um efeito diferente (1 equipado por vez). Têm NÍVEL (evoluem bem).
  const PET_MAX = 5;
  const PETS = [
    { id:'none', name:'Sem Mascote', icon:'⭕', cost:0, reqLv:1, desc:'Nenhum efeito.', effect:(lv)=>'Sem bônus.' },
    { id:'dragao', name:'Dragãozinho', icon:'🐲', cost:1500, reqLv:2, desc:'Cospe brasas que queimam inimigos próximos.',
      effect:(lv)=>`Aura de fogo: ${4+lv*2} dano/s por 2s a cada ${(1.4-lv*0.1).toFixed(1)}s (raio ${80+lv*10}) [Nv ${lv}/${PET_MAX}]`,
      apply(g,lv){ g.petState.auraDmg=4+lv*2; g.petState.auraR=80+lv*10; g.petState.auraCd=0; g.petState.auraEvery=Math.max(0.6,1.4-lv*0.1); g.petState.burn=2; } },
    { id:'lobo', name:'Lobo', icon:'🐺', cost:1800, reqLv:3, desc:'Morde o inimigo mais próximo.',
      effect:(lv)=>`Mordida: ${12+lv*6} dano a cada ${(1.3-lv*0.1).toFixed(1)}s (raio ${110+lv*10}) [Nv ${lv}/${PET_MAX}]`,
      apply(g,lv){ g.petState.biteDmg=12+lv*6; g.petState.biteCd=0; g.petState.biteEvery=Math.max(0.6,1.3-lv*0.1); g.petState.biteR=110+lv*10; } },
    { id:'fada', name:'Fada', icon:'🧚', cost:2000, reqLv:4, desc:'Cura você com luz mágica.',
      effect:(lv)=>`Cura +${1+Math.floor(lv/2)} HP a cada ${Math.max(3,8-lv)}s [Nv ${lv}/${PET_MAX}]`,
      apply(g,lv){ g.petState.heal=1+Math.floor(lv/2); g.petState.healCd=Math.max(3,8-lv); g.petState.healEvery=Math.max(3,8-lv); } },
    { id:'coruja', name:'Coruja', icon:'🦉', cost:1200, reqLv:2, desc:'Encontra XP e amplia sua coleta.',
      effect:(lv)=>`+${20+lv*10}% alcance de coleta e +${8+lv*4}% XP [Nv ${lv}/${PET_MAX}]`,
      apply(g,lv){ g.stats.pickup *= (1 + 0.20 + lv*0.10); g.stats.xpMult *= (1 + 0.08 + lv*0.04); } },
    { id:'morcego', name:'Morcego', icon:'🦇', cost:2600, reqLv:5, desc:'Drena a vida dos inimigos.',
      effect:(lv)=>`+${3+lv*2}% do dano causado vira vida (limite 2 HP/s) [Nv ${lv}/${PET_MAX}]`,
      apply(g,lv){ g.stats.lifeStealPct += (0.03 + lv*0.02); } },
    { id:'tartaruga', name:'Tartaruga', icon:'🐢', cost:2200, reqLv:4, desc:'Protege você com casco duro.',
      effect:(lv)=>`+${8+lv*4}% redução de dano recebido [Nv ${lv}/${PET_MAX}]`,
      apply(g,lv){ g.stats.armor = Math.min(0.7, (g.stats.armor||0) + 0.08 + lv*0.04); } },
  ];
  function petLevel(id){ return Math.max(1, Math.min(PET_MAX, (save.petLevels && save.petLevels[id])||1)); }
  function petUpCost(pet, lv){ return Math.round(pet.cost * (0.9 + lv*0.6)); } // caro de upar
  function getPet(){ return PETS.find(p=>p.id===save.selectedPet) || PETS[0]; }
  let selectedClassId = save.selectedClass || 'guerreiro';

  const pct = v => Math.round(v*100)+'%';
  const cdSec = v => v.toFixed(2)+'s';
  const wLv = (g,k) => (g && g.weapons && g.weapons[k] ? g.weapons[k].level : 0) + 1;
  const stVal = (g,k,d=0) => (g && g.stats ? (g.stats[k] ?? d) : d);
  const cdrOf = g => stVal(g,'cdr',1);
  const cAt = (lv,tab) => tab[Math.min(Math.max(0,lv-1),tab.length-1)] || 1;

  // Fórmulas únicas de armas: usadas tanto no combate quanto nos números mostrados nos cards
  const W_SHOTS = { arrow:[1,2,2,3,3,4], bolt:[1,1,2,2,3,3], fire:[1,1,2,2,3,3], dagger:[3,4,6,7,9,10], spear:[1,1,2,2,3,3] };
  function weaponInfo(g, key, lv){
    const cdr=cdrOf(g), area=stVal(g,'areaMult',1), extra=stVal(g,'extraProj')||0;
    if (key==='arrow')     return {baseShots:cAt(lv,W_SHOTS.arrow), shots:cAt(lv,W_SHOTS.arrow)+extra, dmg:14+lv*7,  cd:Math.max(.16,(.95-lv*.12)*cdr), type:'ranged'};
    if (key==='bolt')      return {baseShots:cAt(lv,W_SHOTS.bolt),  shots:cAt(lv,W_SHOTS.bolt)+extra,  dmg:18+lv*8,  cd:Math.max(.22,(1.05-lv*.13)*cdr), type:'magic'};
    if (key==='fire')      return {baseShots:cAt(lv,W_SHOTS.fire),  shots:cAt(lv,W_SHOTS.fire)+extra,  dmg:26+lv*11, cd:Math.max(.55,(1.95-lv*.26)*cdr), aoe:(45+lv*10)*area, type:'magic'};
    if (key==='dagger')    return {baseShots:cAt(lv,W_SHOTS.dagger),shots:cAt(lv,W_SHOTS.dagger)+extra,dmg:10+lv*5,  cd:Math.max(.15,(.72-lv*.10)*cdr), type:'ranged'};
    if (key==='spear')     return {baseShots:cAt(lv,W_SHOTS.spear), shots:cAt(lv,W_SHOTS.spear)+extra, dmg:22+lv*10, cd:Math.max(.30,(1.25-lv*.16)*cdr), type:'melee', pierce:2+lv+stVal(g,'pierce')};
    if (key==='sword')     return {dmg:20+lv*9,  cd:Math.max(.28,(1.15-lv*.14)*cdr), range:(58+lv*10)*area, type:'melee'};
    if (key==='hammer')    return {dmg:30+lv*14, cd:Math.max(.60,(2.1-lv*.28)*cdr),  range:(70+lv*14)*area, type:'melee'};
    if (key==='nova')      return {dmg:15+lv*8,  cd:Math.max(.75,(2.7-lv*.32)*cdr),  range:(75+lv*16)*area, type:'magic'};
    if (key==='axe')       return {shots:1+lv, dmg:15+lv*8, radius:(42+lv*8)*area, spin:1.8+lv*.3, type:'melee'};
    if (key==='boomerang') return {baseShots:1+Math.floor(lv/2), shots:1+Math.floor(lv/2)+extra, dmg:16+lv*9, cd:Math.max(.55,(1.6-lv*.22)*cdr), type:'melee'};
    if (key==='meteor')    return {shots:2+lv, dmg:28+lv*14, radius:(48+lv*10)*area, cd:Math.max(1.8,(4.2-lv*.5)*cdr), type:'magic'};
    if (key==='lightning') return {shots:1+lv, dmg:22+lv*11, cd:Math.max(.8,(2.6-lv*.35)*cdr), type:'magic'};
    return {dmg:0, type:'physical'};
  }
  function typeMult(g,type){
    let m = stVal(g,'dmgMult',1);
    if(type==='melee')  m *= stVal(g,'meleeMult',1);
    if(type==='ranged') m *= stVal(g,'rangedMult',1);
    if(type==='magic')  m *= stVal(g,'magicMult',1);
    return m;
  }
  function effDmg(g, base, type){ return Math.round(base * typeMult(g,type)); }
  const W_LABEL = { arrow:['flecha','flechas'], bolt:['raio','raios'], fire:['bola de fogo','bolas de fogo'], dagger:['adaga','adagas'], spear:['estocada','estocadas'], axe:['machado orbital','machados orbitais'], boomerang:['bumerangue','bumerangues'], meteor:['meteoro','meteoros'], lightning:['raio','raios'] };
  const NEUTRAL_GAME = {
    stats:{ dmgMult:1, cdr:1, areaMult:1, projSpeed:1, meleeMult:1, rangedMult:1, magicMult:1, critMult:2, extraProj:0, magicPierce:0, pierce:0 },
    player:{ hp:100, maxHp:100 }, weapons:{}
  };
  function wEffect(g, key, lv){
    g = g || NEUTRAL_GAME;
    const i = weaponInfo(g,key,lv);
    const dmg = effDmg(g,i.dmg,i.type);
    const bonus = (i.baseShots!==undefined) ? (i.shots - i.baseShots) : 0;
    let s = 'Nv '+lv+': ';
    if (i.shots !== undefined){
      const lbl = W_LABEL[key] || ['disparo','disparos'];
      s += i.shots + ' ' + (i.shots>1 ? lbl[1] : lbl[0]) + (bonus>0 ? ' ('+(i.shots-bonus)+'+'+bonus+' bônus)' : '') + ' • ';
    }
    s += dmg + (i.shots>1 ? ' dano/un' : ' dano');
    if (i.range)  s += ' • alcance '+Math.round(i.range);
    if (i.radius) s += ' • raio '+Math.round(i.radius);
    if (i.aoe)    s += ' • área '+Math.round(i.aoe);
    if (i.cd)     s += ' • '+cdSec(i.cd)+' recarga';
    if (i.spin)   s += ' • giro '+i.spin.toFixed(1)+' rad/s';
    if (i.pierce) s += ' • '+i.pierce+' perfurações';
    return s;
  }

  // Upgrade tree (runtime per-run). id, branch, name, desc, max, prereq, apply(), effect()
  const UPGRADE_DEFS = [
    // Magia
    { id:'magia_bolt', branch:'magia', name:'Raio Arcano', desc:'Dispara um raio mágico no inimigo próximo.', max:5, prereq:null, icon:'⚡',
      apply(g){ g.weapons.bolt.level = (g.weapons.bolt.level||0)+1; }, effect(t,g){ return wEffect(g,'bolt', t); } },
    { id:'magia_fire', branch:'magia', name:'Bola de Fogo', desc:'Explode em área causando dano alto.', max:4, prereq:'magia_bolt', icon:'🔥',
      apply(g){ g.weapons.fire.level = (g.weapons.fire.level||0)+1; }, effect(t,g){ return wEffect(g,'fire', t); } },
    { id:'magia_slow', branch:'magia', name:'Geada', desc:'Seus projéteis desaceleram inimigos.', max:3, prereq:'magia_bolt', icon:'❄',
      apply(g){ g.stats.slowOnHit += 0.18; }, effect(t,g){ return '+18% de lentidão nos projéteis ('+pct(stVal(g,'slowOnHit'))+' → '+pct(Math.min(.75,stVal(g,'slowOnHit')+.18))+', por 1,2s, máx 75%)'; } },
    { id:'magia_chain', branch:'magia', name:'Cadeia Elétrica', desc:'Raio acerta alvos extras.', max:3, prereq:'magia_fire', icon:'🔗',
      apply(g){ g.stats.chain += 1; }, effect(t,g){ return '+1 alvo extra na cadeia elétrica ('+stVal(g,'chain')+' → '+(stVal(g,'chain')+1)+')'; } },
    { id:'magia_nova', branch:'magia', name:'Nova Arcana', desc:'Libera ondas mágicas ao seu redor.', max:4, prereq:'magia_fire', icon:'💫',
      apply(g){ g.weapons.nova.level = (g.weapons.nova.level||0)+1; }, effect(t,g){ return wEffect(g,'nova', t); } },
    { id:'magia_burn', branch:'magia', name:'Chama Eterna', desc:'Ataques mágicos incendeiam inimigos (dano por segundo).', max:3, prereq:'magia_fire', icon:'🔥',
      apply(g){ g.stats.burn += 7; }, effect(t,g){ return '+7 dano/s de queima por 2s ('+stVal(g,'burn')+' → '+(stVal(g,'burn')+7)+')'; } },
    { id:'magia_echo', branch:'magia', name:'Eco Arcano', desc:'Raio e Nova têm chance de disparar uma segunda vez.', max:3, prereq:'magia_nova', icon:'🔮',
      apply(g){ g.stats.echo += 0.20; }, effect(t,g){ return '+20% chance de repetir Raio/Nova ('+pct(stVal(g,'echo'))+' → '+pct(stVal(g,'echo')+.2)+')'; } },
    { id:'magia_meteor', branch:'magia', name:'Chuva de Meteoros', desc:'Meteoros caem sobre grupos de inimigos.', max:4, prereq:'magia_fire', icon:'☄️',
      apply(g){ g.weapons.meteor.level = (g.weapons.meteor.level||0)+1; }, effect(t,g){ return wEffect(g,'meteor', t); } },
    { id:'magia_amp', branch:'magia', name:'Amplificação', desc:'+25% dano mágico e +1 perfuração mágica.', max:4, prereq:'magia_chain', icon:'🌀',
      apply(g){ g.stats.magicMult *= 1.25; g.stats.magicPierce += 1; }, effect(t,g){ return '+25% dano mágico (x'+stVal(g,'magicMult',1).toFixed(2)+' → x'+(stVal(g,'magicMult',1)*1.25).toFixed(2)+') • +1 perfuração mágica'; } },
    { id:'magia_lightning', branch:'magia', name:'Trovão Celeste', desc:'Relâmpagos atingem inimigos aleatórios da tela.', max:4, prereq:'magia_meteor', icon:'🌩',
      apply(g){ g.weapons.lightning.level = (g.weapons.lightning.level||0)+1; }, effect(t,g){ return wEffect(g,'lightning', t); } },

    // Fisico
    { id:'fis_dmg', branch:'fisico', name:'Golpe Forte', desc:'+15% dano de todas as armas.', max:5, prereq:null, icon:'💥',
      apply(g){ g.stats.dmgMult *= 1.15; }, effect(t,g){ return '+15% dano de todas as armas (x'+stVal(g,'dmgMult',1).toFixed(2)+' → x'+(stVal(g,'dmgMult',1)*1.15).toFixed(2)+')'; } },
    { id:'fis_cdr', branch:'fisico', name:'Mãos Rápidas', desc:'-10% tempo de recarga.', max:5, prereq:'fis_dmg', icon:'⏱',
      apply(g){ g.stats.cdr *= 0.90; }, effect(t,g){ return '-10% tempo de recarga (x'+cdrOf(g).toFixed(2)+' → x'+(cdrOf(g)*.9).toFixed(2)+')'; } },
    { id:'fis_area', branch:'fisico', name:'Impacto Amplo', desc:'+15% área/alcance dos ataques.', max:4, prereq:'fis_dmg', icon:'🌀',
      apply(g){ g.stats.areaMult *= 1.15; }, effect(t,g){ return '+15% área e alcance (x'+stVal(g,'areaMult',1).toFixed(2)+' → x'+(stVal(g,'areaMult',1)*1.15).toFixed(2)+')'; } },
    { id:'fis_pierce', branch:'fisico', name:'Perfuração', desc:'Projéteis atravessam +1 inimigo.', max:3, prereq:'fis_cdr', icon:'🎯',
      apply(g){ g.stats.pierce += 1; }, effect(t,g){ return '+1 inimigo atravessado ('+stVal(g,'pierce')+' → '+(stVal(g,'pierce')+1)+')'; } },
    { id:'fis_crit', branch:'fisico', name:'Golpe Crítico', desc:'+10% chance de crítico (2x).', max:3, prereq:'fis_area', icon:'✨',
      apply(g){ g.stats.crit += 0.10; }, effect(t,g){ return '+10% chance de crítico ('+pct(stVal(g,'crit'))+' → '+pct(stVal(g,'crit')+.1)+')'; } },
    { id:'fis_critdmg', branch:'fisico', name:'Ponto Fraco', desc:'+50% dano dos críticos.', max:3, prereq:'fis_crit', icon:'💎',
      apply(g){ g.stats.critMult += 0.5; }, effect(t,g){ return '+50% dano dos críticos (x'+stVal(g,'critMult',2).toFixed(1)+' → x'+(stVal(g,'critMult',2)+.5).toFixed(1)+')'; } },
    { id:'fis_proj', branch:'fisico', name:'Rajada Extra', desc:'+1 projétil em todas as armas de disparo.', max:3, prereq:'fis_pierce', icon:'➕',
      apply(g){ g.stats.extraProj += 1; }, effect(t,g){ return '+1 disparo em todas as armas de projétil ('+stVal(g,'extraProj')+' → '+(stVal(g,'extraProj')+1)+')'; } },
    { id:'fis_vel', branch:'fisico', name:'Projéteis Velozes', desc:'+25% velocidade dos projéteis e +25% alcance.', max:3, prereq:'fis_cdr', icon:'💨',
      apply(g){ g.stats.projSpeed += 0.25; }, effect(t,g){ return '+25% velocidade e alcance dos projéteis (x'+stVal(g,'projSpeed',1).toFixed(2)+' → x'+(stVal(g,'projSpeed',1)+.25).toFixed(2)+')'; } },
    { id:'fis_exec', branch:'fisico', name:'Golpe Final', desc:'Chance de executar inimigos com pouca vida.', max:3, prereq:'fis_crit', icon:'⚔️',
      apply(g){ g.stats.execute += 0.06; }, effect(t,g){ return '+6% chance de executar inimigos comuns com <35% de vida ('+pct(stVal(g,'execute'))+' → '+pct(stVal(g,'execute')+.06)+')'; } },
    { id:'fis_explode', branch:'fisico', name:'Explosão Mortal', desc:'Inimigos mortos explodem em área.', max:3, prereq:'fis_area', icon:'💣',
      apply(g){ g.stats.explodeOnKill += 1; }, effect(t,g){ const e=stVal(g,'explodeOnKill')+1; return 'Explosão ao matar: raio '+(55+e*16)+' • '+effDmg(g,12+e*10,'physical')+' dano em área (antes: raio '+(55+e*16-16)+' • '+effDmg(g,12+(e-1)*10,'physical')+')'; } },

    // Corporal
    { id:'corp_hp', branch:'corporal', name:'Vida Máxima', desc:'+20 vida máxima e cura 20.', max:5, prereq:null, icon:'❤',
      apply(g){ g.player.maxHp += 20; g.player.hp = Math.min(g.player.maxHp, g.player.hp+20); }, effect(t,g){ return '+20 vida máxima e cura 20'+(g ? ' ('+Math.ceil(g.player.hp)+'/'+g.player.maxHp+' → '+Math.ceil(Math.min(g.player.maxHp,g.player.hp+20))+'/'+(g.player.maxHp+20)+')' : ''); } },
    { id:'corp_regen', branch:'corporal', name:'Regeneração', desc:'+0.6 HP por segundo.', max:4, prereq:'corp_hp', icon:'✚',
      apply(g){ g.stats.regen += 0.6; }, effect(t,g){ return '+0.6 HP por segundo ('+stVal(g,'regen').toFixed(1)+' → '+(stVal(g,'regen')+.6).toFixed(1)+')'; } },
    { id:'corp_speed', branch:'corporal', name:'Passos Leves', desc:'+10% velocidade de movimento.', max:4, prereq:'corp_hp', icon:'👟',
      apply(g){ g.stats.speedMult *= 1.10; }, effect(t,g){ return '+10% velocidade de movimento (x'+stVal(g,'speedMult',1).toFixed(2)+' → x'+(stVal(g,'speedMult',1)*1.1).toFixed(2)+')'; } },
    { id:'corp_armor', branch:'corporal', name:'Pele de Aço', desc:'Reduz dano recebido em 8%.', max:4, prereq:'corp_regen', icon:'🛡',
      apply(g){ g.stats.armor = Math.min(0.7, g.stats.armor + 0.08); }, effect(t,g){ return '-8% dano recebido ('+pct(stVal(g,'armor'))+' → '+pct(Math.min(.7,stVal(g,'armor')+.08))+', máx 70%)'; } },
    { id:'corp_vamp', branch:'corporal', name:'Sede de Sangue', desc:'Recupera 1 HP ao matar (chance).', max:3, prereq:'corp_regen', icon:'🩸',
      apply(g){ g.stats.lifesteal += 0.25; }, effect(t,g){ return '+25% chance de curar 1 HP ao matar ('+pct(stVal(g,'lifesteal'))+' → '+pct(stVal(g,'lifesteal')+.25)+')'; } },
    { id:'corp_lifesteal', branch:'corporal', name:'Vampirismo', desc:'Roubo de vida: cura parte do dano causado.', max:3, prereq:'corp_vamp', icon:'🧛',
      apply(g){ g.stats.lifeStealPct += 0.04; }, effect(t,g){ return '+4% do dano causado vira vida ('+pct(stVal(g,'lifeStealPct'))+' → '+pct(stVal(g,'lifeStealPct')+.04)+', limite 2 HP/s)'; } },
    { id:'corp_dodge', branch:'corporal', name:'Esquiva Natural', desc:'+10% chance de ignorar dano.', max:3, prereq:'corp_speed', icon:'🌀',
      apply(g){ g.stats.dodge += 0.10; }, effect(t,g){ return '+10% chance de ignorar dano ('+pct(stVal(g,'dodge'))+' → '+pct(stVal(g,'dodge')+.1)+')'; } },
    { id:'corp_thorns', branch:'corporal', name:'Espinhos', desc:'Devolve dano a quem tocar em você.', max:3, prereq:'corp_armor', icon:'🌵',
      apply(g){ g.stats.thorns += 10; }, effect(t,g){ return '+10 dano de espinhos a quem tocar em você ('+stVal(g,'thorns')+' → '+(stVal(g,'thorns')+10)+')'; } },
    { id:'corp_magnet', branch:'corporal', name:'Atração', desc:'+40% alcance na coleta de XP e moedas.', max:3, prereq:'corp_speed', icon:'🧲',
      apply(g){ g.stats.pickup *= 1.40; }, effect(t,g){ return '+40% alcance de coleta de XP e moedas ('+Math.round(stVal(g,'pickup',115))+' → '+Math.round(stVal(g,'pickup',115)*1.4)+')'; } },
    { id:'corp_gold', branch:'corporal', name:'Sorte', desc:'+35% moedas e +25% XP.', max:3, prereq:'corp_vamp', icon:'🍀',
      apply(g){ g.stats.goldMult += 0.35; g.stats.xpMult *= 1.25; }, effect(t,g){ return '+35% moedas (x'+stVal(g,'goldMult',1).toFixed(2)+' → x'+(stVal(g,'goldMult',1)+.35).toFixed(2)+') • +25% XP'; } },
    { id:'corp_revive', branch:'corporal', name:'Segunda Chance', desc:'Renasce uma vez por run com metade da vida.', max:1, prereq:'corp_armor', icon:'🕊️',
      apply(g){ g.stats.revive += 1; }, effect(t,g){ return '1 renascimento por run com 50% da vida máxima'; } },

    // Arma
    { id:'arma_sword', branch:'arma', name:'Espada Sagrada', desc:'Desbloqueia/melhora golpe de espada ao redor.', max:5, prereq:null, icon:'🗡',
      apply(g){ g.weapons.sword.level = (g.weapons.sword.level||0)+1; }, effect(t,g){ return wEffect(g,'sword', t); } },
    { id:'arma_bow', branch:'arma', name:'Arco Élfico', desc:'Dispara flechas no inimigo mais próximo.', max:5, prereq:null, icon:'🏹',
      apply(g){ g.weapons.arrow.level = (g.weapons.arrow.level||0)+1; }, effect(t,g){ return wEffect(g,'arrow', t); } },
    { id:'arma_axe', branch:'arma', name:'Machado Orbital', desc:'Machados giram ao redor de você.', max:4, prereq:'arma_sword', icon:'🪓',
      apply(g){ g.weapons.axe.level = (g.weapons.axe.level||0)+1; }, effect(t,g){ return wEffect(g,'axe', t); } },
    { id:'arma_dagger', branch:'arma', name:'Adagas Rápidas', desc:'Dispara adagas rápidas em leque.', max:4, prereq:'arma_bow', icon:'🔪',
      apply(g){ g.weapons.dagger.level = (g.weapons.dagger.level||0)+1; }, effect(t,g){ return wEffect(g,'dagger', t); } },
    { id:'arma_spear', branch:'arma', name:'Lança de Luz', desc:'Estocada perfurante em linha.', max:4, prereq:'arma_sword', icon:'🔱',
      apply(g){ g.weapons.spear.level = (g.weapons.spear.level||0)+1; }, effect(t,g){ return wEffect(g,'spear', t); } },
    { id:'arma_hammer', branch:'arma', name:'Martelo Sagrado', desc:'Golpe lento em área pesada.', max:4, prereq:'arma_axe', icon:'🔨',
      apply(g){ g.weapons.hammer.level = (g.weapons.hammer.level||0)+1; }, effect(t,g){ return wEffect(g,'hammer', t); } },
    { id:'arma_boomerang', branch:'arma', name:'Bumerangue', desc:'Arremessa lâminas que voltam atravessando inimigos.', max:4, prereq:'arma_bow', icon:'🪃',
      apply(g){ g.weapons.boomerang.level = (g.weapons.boomerang.level||0)+1; }, effect(t,g){ return wEffect(g,'boomerang', t); } },
    { id:'arma_fury', branch:'arma', name:'Fúria de Batalha', desc:'Abates aumentam dano e velocidade por 4s.', max:3, prereq:'arma_sword', icon:'😤',
      apply(g){ g.stats.killFury += 1; }, effect(t,g){ const k=stVal(g,'killFury')+1; return 'Fúria por abate: +'+(8+4*k)+'% dano e +'+(2+2*k)+'% velocidade por abate (até 8 stacks, 4s)'; } },
    { id:'arma_multishot', branch:'arma', name:'Mãos Duplas', desc:'+20% cadência para todas as armas.', max:3, prereq:'arma_dagger', icon:'🤹',
      apply(g){ g.stats.cdr *= 0.80; }, effect(t,g){ return '-20% tempo de recarga geral (x'+cdrOf(g).toFixed(2)+' → x'+(cdrOf(g)*.8).toFixed(2)+')'; } },
    { id:'arma_blade', branch:'arma', name:'Lâminas Afiaadas', desc:'+20% dano corpo a corpo e +10% dano geral.', max:3, prereq:'arma_axe', icon:'⚔️',
      apply(g){ g.stats.meleeMult *= 1.20; g.stats.dmgMult *= 1.10; }, effect(t,g){ return '+20% dano corpo a corpo (x'+stVal(g,'meleeMult',1).toFixed(2)+' → x'+(stVal(g,'meleeMult',1)*1.2).toFixed(2)+') • +10% dano geral'; } },
    { id:'arma_reach', branch:'arma', name:'Alcance Total', desc:'+20% área/alcance e +1 perfuração.', max:3, prereq:'arma_spear', icon:'🎯',
      apply(g){ g.stats.areaMult *= 1.20; g.stats.pierce += 1; }, effect(t,g){ return '+20% área/alcance (x'+stVal(g,'areaMult',1).toFixed(2)+' → x'+(stVal(g,'areaMult',1)*1.2).toFixed(2)+') • +1 perfuração ('+stVal(g,'pierce')+' → '+(stVal(g,'pierce')+1)+')'; } },
  ];

  // Desbloqueio progressivo por nível permanente da classe (1 → 5)
  for(const d of UPGRADE_DEFS){
    let depth=0, p=d.prereq;
    while(p && depth<10){
      const pd = UPGRADE_DEFS.find(x=>x.id===p);
      if (!pd) break;
      depth++; p = pd.prereq;
    }
    d.reqLv = Math.min(4, Math.max(1, depth));
  }
  for(const id of ['magia_burn','fis_explode','corp_dodge','arma_fury']) UPGRADE_DEFS.find(d=>d.id===id).reqLv = 3;
  for(const id of ['magia_echo','fis_critdmg','corp_thorns','arma_hammer']) UPGRADE_DEFS.find(d=>d.id===id).reqLv = 4;
  for(const id of ['magia_lightning','fis_exec','corp_revive','arma_reach']) UPGRADE_DEFS.find(d=>d.id===id).reqLv = 5;

  // ---------- State ----------
  let state = 'menu'; // menu, playing, paused, levelup, gameover
  let game = null;
  let lastT = 0;
  let acc = 0;
  const STEP = 1/60;
  let cam = {x:0,y:0};

  // ---------- UI refs ----------
  const $ = (id)=>document.getElementById(id);
  const hud = $('hud');
  const touchLayer = $('touchLayer');
  const menuEl = $('menu');
  const classScreen = $('classScreen');
  const upgradesScreen = $('upgradesScreen');
  const skillScreen = $('skillScreen');
  const petsScreen = $('petsScreen');
  const rankScreen = $('rankScreen');
  const heroesScreen = $('heroesScreen');
  const optionsScreen = $('optionsScreen');
  const levelUpEl = $('levelUp');
  const pauseScreen = $('pauseScreen');
  const gameOverEl = $('gameOver');

  const treeScreen = $('treeScreen');
  const hurtOverlay = $('hurtOverlay');
  const dashBtn = $('dashBtn');
  const dashCdEl = $('dashCd');
  function showOverlay(el){ [menuEl,classScreen,upgradesScreen,skillScreen,petsScreen,rankScreen,heroesScreen,optionsScreen,levelUpEl,pauseScreen,gameOverEl,treeScreen].forEach(x=>x.classList.add('hidden')); if(el) el.classList.remove('hidden'); }
  function hideAllOverlays(){ [menuEl,classScreen,upgradesScreen,skillScreen,petsScreen,rankScreen,heroesScreen,optionsScreen,levelUpEl,pauseScreen,gameOverEl,treeScreen].forEach(x=>x.classList.add('hidden')); }

  function syncMenuStats(){
    $('menuGold').textContent = save.gold;
    $('menuBest').textContent = fmtTime(save.bestTime);
    $('menuKills').textContent = save.totalKills;
    $('upgGold').textContent = save.gold;
    $('heroGold').textContent = save.gold;
    $('skillGold').textContent = save.gold;
    const need = xpForNextLevel(save.level);
    $('menuLevel').textContent = save.level;
    $('menuLevelXp').textContent = `${save.xp}/${need} XP`;
    $('menuLevelBar').style.width = Math.min(100, save.xp/need*100)+'%';
    const next = UPGRADE_DEFS.filter(d=>d.reqLv === save.level+1).length;
    $('menuLevelNext').textContent = next ? `Nv ${save.level+1} libera +${next} habilidades` : 'Todas as habilidades liberadas';
  }

  function renderUpgradesScreen(){
    syncMenuStats();
    const list = $('upgradesList'); list.innerHTML='';
    for(const def of META_UPGRADES){
      const lvl = save.upgrades[def.id]||0;
      const maxed = lvl >= def.max;
      const cost = metaCost(def);
      const can = !maxed && save.gold >= cost;
      const card = document.createElement('div'); card.className='card';
      card.innerHTML = `
        <div class="card-icon">${def.icon}</div>
        <div class="card-body">
          <div class="card-title">${def.name} <span style="color:#f0d48a;font-size:12px">Nv ${lvl}/${def.max}</span></div>
          <div class="card-desc">${def.desc}</div>
          <div class="card-meta">${maxed ? 'Máximo' : 'Custo: 🪙 '+cost}</div>
        </div>
        <button class="buy-btn" ${(!can && !maxed)?'disabled':''}>${maxed?'MAX':('Comprar')}</button>`;
      const btn = card.querySelector('button');
      btn.addEventListener('click', ()=>{
        if (maxed) return;
        if (save.gold < cost) return;
        save.gold -= cost; save.upgrades[def.id] = lvl+1; persist(); syncCloud(); AudioSys.sfx('buy'); renderUpgradesScreen();
      });
      list.appendChild(card);
    }
  }

  function renderSkillScreen(){
    syncMenuStats();
    const box = $('skillList'); box.innerHTML='';
    const intro = document.createElement('div'); intro.className='tree-info';
    intro.innerHTML = `<div>🔱 <b>Habilidades Pré-Evoluídas</b></div>
      <div style="font-size:11px;color:#d8cab0;margin-top:3px">Invista ouro para que, ao pegar uma habilidade na partida, ela já venha com níveis extras. Ex.: Adagas +3 → entra em Nv 4 de uma vez.</div>`;
    box.appendChild(intro);
    for(const bKey of ['magia','fisico','corporal','arma']){
      const b = BRANCHES[bKey];
      const title = document.createElement('div'); title.className='section-title';
      title.style.color = b.color; title.textContent = b.name;
      box.appendChild(title);
      for(const def of UPGRADE_DEFS.filter(d=>d.branch===bKey)){
        const bonus = skillBonus(def), maxB = skillBonusMax(def);
        const maxedB = bonus >= maxB;
        const locked = (def.reqLv||1) > save.level;
        const cost = skillCost(def, bonus);
        const can = !locked && !maxedB && save.gold >= cost;
        const card = document.createElement('div'); card.className='card skill-card';
        // preview com estado neutro: mostra como entra na partida se comprar o próximo nível
        const neutral = {stats:{dmgMult:1,cdr:1,areaMult:1,projSpeed:1,meleeMult:1,rangedMult:1,magicMult:1,critMult:2,extraProj:0,magicPierce:0,pierce:0,pickup:115,goldMult:1,slowOnHit:0,chain:0,burn:0,echo:0,regen:0,armor:0,speedMult:1,lifesteal:0,lifeStealPct:0,dodge:0,thorns:0,execute:0,explodeOnKill:0,killFury:1}, player:{hp:100,maxHp:100}, weapons:{}, upgradesTaken:{}};
        for(const k of ['sword','arrow','bolt','fire','axe','dagger','spear','hammer','nova','meteor','boomerang','lightning']) neutral.weapons[k]={level:0,cd:0};
        const nextBonus = Math.min(maxB, bonus + 1);
        const effNow = bonus>0 ? previewEffect(def, neutral, 1+bonus) : (def.effect ? def.effect(1,null) : def.desc);
        const effNext = !maxedB ? previewEffect(def, neutral, 1+nextBonus) : '';
        card.innerHTML = `
          <div class="card-icon">${def.icon||'✦'}</div>
          <div class="card-body">
            <div class="card-title">${def.name} <span style="color:#f0d48a;font-size:12px">Inicial: Nv ${1+bonus}${maxB?` / ${1+maxB}`:''}</span></div>
            <div class="card-desc">${def.desc}</div>
            <div class="card-meta teffect">▶ ${effNow}${(!locked && !maxedB) ? `<br><span style="color:#9fe3a1">Próx. compra: ${effNext} (🪙 ${cost})</span>` : ''}${locked ? `<br>🔒 Requer nível geral ${def.reqLv}` : ''}${maxedB ? '<br>Pré-evolução máxima' : ''}</div>
          </div>
          <button class="buy-btn" ${(!can)?'disabled':''}>${locked?'🔒':(maxedB?'MAX':`🪙 ${cost}`)}</button>`;
        card.querySelector('button').addEventListener('click', ()=>{
          if (!can) return;
          save.gold -= cost;
          save.skillLevels[def.id] = bonus + 1;
          persist(); syncCloud(); AudioSys.sfx('buy'); renderSkillScreen();
        });
        box.appendChild(card);
      }
    }
  }

  function renderPetsScreen(){
    syncMenuStats();
    $('petsGold').textContent = save.gold;
    const box = $('petList'); box.innerHTML='';
    for(const pet of PETS){
      const owned = !!save.unlockedPets[pet.id];
      const equipped = save.selectedPet === pet.id;
      const locked = (pet.reqLv||1) > save.level;
      const canBuy = !owned && !locked && save.gold >= pet.cost;
      const lv = petLevel(pet.id);
      const maxed = lv >= PET_MAX;
      const upCost = petUpCost(pet, lv);
      const canUp = owned && !maxed && save.gold >= upCost && pet.id !== 'none';
      const card = document.createElement('div'); card.className='card';
      const eff = (typeof pet.effect==='function') ? pet.effect(owned?lv:1) : pet.effect;
      const nextEff = (typeof pet.effect==='function' && owned && !maxed) ? pet.effect(lv+1) : '';
      card.innerHTML = `
        <div class="card-icon" style="font-size:28px">${pet.icon}</div>
        <div class="card-body">
          <div class="card-title">${pet.name} ${equipped?'<span style="color:#9fe3a1;font-size:12px">(equipado)</span>':''} ${owned && pet.id!=='none'?`<span style="color:#f0d48a;font-size:12px">Nv ${lv}/${PET_MAX}</span>`:''}</div>
          <div class="card-desc">${pet.desc}</div>
          <div class="card-meta teffect">▶ ${eff}${nextEff?`<br><span style="color:#9fe3a1">Próx. nível: ${nextEff}</span>`:''}${(!owned && pet.cost>0)?`<br>${locked?`🔒 Requer nível geral ${pet.reqLv}`:`Custo: 🪙 ${pet.cost}`}`:''}${(owned && !maxed && pet.id!=='none')?`<br>Upar: 🪙 ${upCost}`:''}${maxed && pet.id!=='none'?'<br>Nível máximo':''}</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px">
          <button class="buy-btn act-main" ${(!owned && !canBuy)?'disabled':''}>${owned ? (equipped?'Equipado':'Equipar') : (locked?'🔒':'🪙 '+pet.cost)}</button>
          ${(owned && pet.id!=='none' && !maxed)?`<button class="buy-btn act-up" ${(!canUp)?'disabled':''}>Upar 🪙 ${upCost}</button>`:''}
        </div>`;
      card.querySelector('.act-main').addEventListener('click', ()=>{
        if(!owned){
          if(locked || save.gold < pet.cost) return;
          save.gold -= pet.cost; save.unlockedPets[pet.id]=true; save.petLevels[pet.id]=1; AudioSys.sfx('buy');
        }
        save.selectedPet = pet.id; persist(); syncCloud(); renderPetsScreen(); syncMenuStats();
      });
      const upBtn = card.querySelector('.act-up');
      if (upBtn) upBtn.addEventListener('click', ()=>{
        if(!canUp) return;
        save.gold -= upCost; save.petLevels[pet.id]=lv+1; persist(); syncCloud(); AudioSys.sfx('buy'); renderPetsScreen(); syncMenuStats();
      });
      box.appendChild(card);
    }
  }

  function fmtTimeSec(s){ s=Math.max(0,Math.floor(s||0)); const m=Math.floor(s/60); const ss=String(s%60).padStart(2,'0'); return m+':'+ss; }
  function refreshAccountMenu(){
    const el = $('accountTopStatus');
    const btn = $('accountTopBtn');
    if(currentUser){
      const txt = '☁️ Logado: ' + (currentUser.email||'conta') + ' • progresso na nuvem';
      if(el){ el.textContent = txt; el.style.color='#9fe3a1'; }
      if(btn) btn.textContent = '☁️ Minha Conta';
      const old = $('accountMenuStatus');
      if(old) old.textContent = txt;
    } else {
      const txt = 'Entre para salvar seu progresso na nuvem e jogar em outro celular';
      if(el){ el.textContent = txt; el.style.color='#d8cab0'; }
      if(btn) btn.textContent = '☁️ Entrar / Conta';
      const old = $('accountMenuStatus');
      if(old) old.textContent = txt;
    }
  }
  let rankReturnEl = null;
  function openRank(fromEl){
    rankReturnEl = fromEl || null;
    renderRankScreen();
    showOverlay(rankScreen);
    setTimeout(()=>{ const e=$('accountEmail'); if(e && !currentUser) e.focus(); }, 150);
  }

  async function renderRankScreen(){
    syncMenuStats();
    $('accountName').value = (save.account && save.account.name) || '';
    const status = $('accountStatus');
    const msg = $('rankMsg'); msg.textContent='';
    try{ await refreshSession(); }catch(e){}
    if(currentUser){
      status.textContent = 'Logado: ' + (currentUser.email||currentUser.id) + ' • progresso e pontuação sincronizam nesta conta';
      $('logoutBtn').style.display='';
      $('loginBtn').textContent='Reenviar link';
    } else {
      status.textContent = 'Não logado • entre com e-mail para salvar seu progresso e usar em outro celular';
      $('logoutBtn').style.display='none';
      $('loginBtn').textContent='Entrar / Registrar';
    }
    refreshAccountMenu();
    const box = $('rankList'); box.innerHTML='';
    // topo local
    const local = document.createElement('div'); local.className='card';
    local.innerHTML = `<div class="card-icon">📱</div><div class="card-body"><div class="card-title">Seu melhor (neste aparelho)</div>
      <div class="card-desc">Tempo: ${fmtTimeSec(save.bestTime)} • Abates: ${save.totalKills} • Nível geral: ${save.level}</div>
      <div class="card-meta">Esse não depende de internet.</div></div>`;
    box.appendChild(local);

    const loading = document.createElement('div'); loading.className='small'; loading.style.padding='8px 4px'; loading.textContent = 'Carregando ranking global...';
    box.appendChild(loading);
    try{
      const rows = await fetchRanking(30);
      loading.remove();
      if(!rows.length){
        const empty = document.createElement('div'); empty.className='small'; empty.style.padding='8px 4px'; empty.textContent='Ainda sem pontuações globais. Jogue uma run logado para ser o primeiro!';
        box.appendChild(empty); return;
      }
      rows.forEach((r,i)=>{
        const mine = currentUser && r.user_id === currentUser.id; // may not be selected; safe
        const row = document.createElement('div'); row.className='card';
        const medal = i===0?'🥇':i===1?'🥈':i===2?'🥉':('#'+(i+1));
        row.innerHTML = `<div class="card-icon" style="font-size:20px">${medal}</div>
          <div class="card-body">
            <div class="card-title">${(r.name||'Jogador').toString().slice(0,18)} <span style="color:#bcd8ff;font-size:11px">${(r.class_id||'').toString()}</span></div>
            <div class="card-desc">⏱ ${fmtTimeSec(r.time_sec)} • 💀 ${r.kills||0} abates • Nv ${r.level||1}</div>
          </div>`;
        box.appendChild(row);
      });
    }catch(err){
      loading.textContent = 'Não deu para carregar o ranking global (sem internet ou Supabase não configurado).';
      console.warn(err);
    }
  }

  function renderHeroesScreen(){
    syncMenuStats();
    const hl = $('heroesList'); hl.innerHTML='';
    for(const h of HEROES){
      const unlocked = save.unlockedHeroes.includes(h.id);
      const selected = save.selectedHero===h.id;
      const card = document.createElement('div'); card.className='card';
      card.innerHTML = `
        <div class="card-icon">${h.icon}</div>
        <div class="card-body">
          <div class="card-title">${h.name}</div>
          <div class="card-desc">${h.desc}</div>
          <div class="card-meta">${unlocked ? (selected?'Selecionado':'Desbloqueado') : 'Custo: 🪙 '+h.cost}</div>
        </div>
        <button class="buy-btn ${selected?'equipped':''}" ${(!unlocked && save.gold < h.cost)?'disabled':''}>${selected?'Equipado':(unlocked?'Escolher':'Desbloquear')}</button>`;
      card.querySelector('button').addEventListener('click', ()=>{
        if (!unlocked){
          if (save.gold < h.cost) return;
          save.gold -= h.cost; save.unlockedHeroes.push(h.id); save.selectedHero=h.id; save.selectedWeapon=h.weapon;
          if(!save.unlockedWeapons.includes(h.weapon)) save.unlockedWeapons.push(h.weapon);
          AudioSys.sfx('buy');
        } else {
          save.selectedHero=h.id; if(!save.unlockedWeapons.includes(h.weapon)) save.unlockedWeapons.push(h.weapon); save.selectedWeapon=h.weapon; AudioSys.sfx('click');
        }
        persist(); renderHeroesScreen();
      });
      hl.appendChild(card);
    }
    const wl = $('weaponsList'); wl.innerHTML='';
    for(const w of WEAPONS_META){
      const unlocked = save.unlockedWeapons.includes(w.id);
      const selected = save.selectedWeapon===w.id;
      const card = document.createElement('div'); card.className='card';
      card.innerHTML = `
        <div class="card-icon">${w.icon}</div>
        <div class="card-body">
          <div class="card-title">${w.name}</div>
          <div class="card-desc">${w.desc}</div>
          <div class="card-meta">${unlocked ? (selected?'Arma inicial selecionada':'Desbloqueada') : 'Custo: 🪙 '+w.cost}</div>
        </div>
        <button class="buy-btn ${selected?'equipped':''}" ${(!unlocked && save.gold < w.cost)?'disabled':''}>${selected?'Equipada':(unlocked?'Equipar':'Desbloquear')}</button>`;
      card.querySelector('button').addEventListener('click', ()=>{
        if (!unlocked){ if (save.gold < w.cost) return; save.gold -= w.cost; save.unlockedWeapons.push(w.id); save.selectedWeapon=w.id; AudioSys.sfx('buy'); }
        else { save.selectedWeapon=w.id; AudioSys.sfx('click'); }
        persist(); renderHeroesScreen();
      });
      wl.appendChild(card);
    }
  }

  function isFullscreen(){
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }
  function fullscreenAvailable(){
    const el = document.documentElement;
    return !!(el.requestFullscreen || el.webkitRequestFullscreen);
  }
  function enterFullscreen(){
    if (!fullscreenAvailable() || isFullscreen()) return;
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return;
    try {
      const p = req.call(el);
      if (p && p.then) p.then(()=>{ renderOptions(); setTimeout(resize, 120); }).catch(()=>{});
      else { renderOptions(); setTimeout(resize, 120); }
    } catch(e){ console.warn('fullscreen', e); }
  }
  function exitFullscreen(){
    if (!isFullscreen()) return;
    try {
      const fn = document.exitFullscreen || document.webkitExitFullscreen;
      if (!fn) return;
      const p = fn.call(document);
      if (p && p.then) p.then(()=>{ renderOptions(); setTimeout(resize, 120); }).catch(()=>{});
      else { renderOptions(); setTimeout(resize, 120); }
    } catch(e){ console.warn('fullscreen', e); }
  }
  function renderOptions(){
    $('toggleSfx').classList.toggle('on', AudioSys.sfxOn);
    $('toggleSfx').textContent = AudioSys.sfxOn ? 'ON':'OFF';
    $('toggleMusic').classList.toggle('on', AudioSys.musicOn);
    $('toggleMusic').textContent = AudioSys.musicOn ? 'ON':'OFF';
    const fsBtn = $('toggleFullscreen');
    const fsDesc = $('fullscreenDesc');
    if (fsBtn){
      const on = save.options.fullscreen !== false;
      fsBtn.classList.toggle('on', on);
      fsBtn.textContent = on ? 'ON' : 'OFF';
      if (fsDesc){
        if (!fullscreenAvailable() && !isFullscreen()) fsDesc.textContent = 'No iPhone/iPad: Compartilhar → Adicionar à Tela de Início';
        else if (on) fsDesc.textContent = isFullscreen() ? 'Tela cheia ativa' : 'Ativa ao tocar em Jogar';
        else fsDesc.textContent = 'Jogando em janela';
      }
    }
  }

  function renderTree(){
    if (!game) return;
    const box = $('treeContent'); box.innerHTML='';
    const cl = save.level;
    const head = document.createElement('div'); head.className='tree-info';
    head.innerHTML = `<div>⭐ <b>Nível Geral ${cl}</b> • ${unlockedCountAt(cl)}/${UPGRADE_DEFS.length} melhorias liberadas</div>
      <div style="font-size:11px;color:#d8cab0;margin-top:3px">Ganhe XP sobrevivendo no menu; cada nível libera mais habilidades.</div>`;
    box.appendChild(head);
    for(const bKey of ['magia','fisico','corporal','arma']){
      const b = BRANCHES[bKey];
      const defs = UPGRADE_DEFS.filter(d=>d.branch===bKey);
      const wrap = document.createElement('div'); wrap.className='tree-branch';
      wrap.innerHTML = `<div class="tree-head" style="color:${b.color}">${b.name}</div><div class="tree-nodes"></div>`;
      const nodes = wrap.querySelector('.tree-nodes');
      for(const d of defs){
        const got = game.upgradesTaken[d.id]||0;
        const maxed = got >= d.max;
        const req = d.prereq ? (game.upgradesTaken[d.prereq]||0)>0 : true;
        const lockedLv = (d.reqLv||1) > cl;
        const locked = lockedLv || !req;
        const el = document.createElement('div');
        el.className = 'tnode' + (got>0 ? ' got' : '') + (locked ? ' locked' : '');
        const steps = maxed ? 0 : stepsFor(d, game);
        const eff = maxed ? 'Máximo nesta partida' : '▶ ' + previewEffect(d, game, steps) + (steps>1 ? ` (${steps} níveis de uma vez!)` : '');
        const b = skillBonus(d);
        const badge = got>0 ? `Nv ${got}/${d.max}${b?' • ⚒+'+b:''}` : (lockedLv ? `🔒 Nv ${d.reqLv} no menu` : (req ? (b?`Disponível • ⚒ +${b}`:'Disponível') : '🔒 Requer anterior'));
        el.innerHTML = `<div class="ti">${d.icon||'✦'}</div><div class="tn">${d.name}<div style="font-weight:400;font-size:11px;color:#d8cab0">${d.desc}</div><div class="teffect">${eff}</div></div>` +
          `<div class="tl">${badge}</div>`;
        nodes.appendChild(el);
      }
      box.appendChild(wrap);
    }
  }

  const CLASS_UNLOCK = { guerreiro:{cost:0, reqLv:1}, mago:{cost:1200, reqLv:2}, arqueiro:{cost:1200, reqLv:2}, ladino:{cost:1800, reqLv:3} };
  function isClassUnlocked(id){ return (save.unlockedClasses||[]).includes(id); }

  function renderClassSelect(){
    // roleta inicial (aparece uma vez para todo mundo; não remove progresso de quem já jogava)
    if (!save.rouletteDone){
      renderRoulette(); return;
    }
    const list = $('classList'); list.innerHTML='';
    const next = UPGRADE_DEFS.filter(d=>d.reqLv===save.level+1).length;
    const info = document.createElement('div'); info.className='tree-info';
    info.innerHTML = `<b>Seus personagens</b> <span style="color:#d8cab0;font-size:11px">• comece com 1 e desbloqueie os outros com 🪙 + nível</span>
      <div class="card-meta lvl-meta">⭐ Nível geral ${save.level} • ${unlockedCountAt(save.level)}/${UPGRADE_DEFS.length} habilidades${next?` • próximo nível libera +${next}`:''}</div>`;
    list.appendChild(info);
    for(const c of CLASSES){
      const owned = isClassUnlocked(c.id);
      const u = CLASS_UNLOCK[c.id] || {cost:1500,reqLv:2};
      const locked = save.level < (u.reqLv||1);
      const canBuy = !owned && !locked && save.gold >= u.cost;
      const card = document.createElement('div'); card.className='card';
      card.innerHTML = `
        <div class="card-icon">${c.icon}</div>
        <div class="card-body">
          <div class="card-title">${c.name} ${owned?'<span style="color:#9fe3a1;font-size:12px">(desbloqueado)</span>':''}</div>
          <div class="card-desc">${c.desc}</div>
          <div class="card-meta" style="color:#9be59b">Bônus: ${c.buffs.join(' • ')}</div>
          <div class="card-meta" style="color:#ffb3a8">Fraqueza: ${c.nerfs.join(' • ')}</div>
          <div class="card-meta" style="color:#f0d48a">${(HEROES.find(h=>h.id===c.hero)?.icon||'')} ${(HEROES.find(h=>h.id===c.hero)?.name||'')} • ${(WEAPONS_META.find(w=>w.id===c.weapon)?.icon||'')} ${(WEAPONS_META.find(w=>w.id===c.weapon)?.name||'')}</div>
          ${(!owned)?`<div class="card-meta">${locked?`🔒 Requer nível geral ${u.reqLv}`:`🔓 Desbloquear: 🪙 ${u.cost}`}</div>`:''}
        </div>
        <button class="buy-btn" ${(!owned && !canBuy)?'disabled':''}>${owned?'Jogar':(locked?'🔒':`🪙 ${u.cost}`)}</button>`;
      card.querySelector('button').addEventListener('click', ()=>{
        if(!owned){
          if(locked || save.gold < u.cost) return;
          save.gold -= u.cost; save.unlockedClasses.push(c.id); persist(); syncCloud(); AudioSys.sfx('buy'); renderClassSelect(); syncMenuStats(); return;
        }
        selectedClassId = c.id;
        save.selectedClass = c.id;
        persist();
        syncCloud();
        AudioSys.sfx('click');
        startRun();
      });
      list.appendChild(card);
    }
  }

  function renderRoulette(){
    const list = $('classList'); list.innerHTML='';
    const box = document.createElement('div'); box.className='card'; box.style.flexDirection='column'; box.style.alignItems='stretch';
    box.innerHTML = `
      <div class="card-body" style="text-align:center">
        <div class="card-title" style="font-size:20px">🎰 Roleta de Personagem</div>
        <div class="card-desc">Gire para ganhar seu PRIMEIRO personagem grátis. Os outros você desbloqueia com nível e bastante ouro.</div>
        <div id="rouletteShow" style="font-size:54px;margin:16px 0">❓</div>
        <div id="rouletteName" style="font-size:16px;color:#f0d48a;min-height:22px">Pronto para girar?</div>
        <div class="card-meta" style="margin-top:8px">Personagens: ${CLASSES.map(c=>c.icon+' '+c.name).join(' • ')}</div>
      </div>
      <button id="spinBtn" class="buy-btn" style="width:100%;font-size:16px;padding:12px">GIRAR!</button>`;
    list.appendChild(box);
    const show = box.querySelector('#rouletteShow');
    const name = box.querySelector('#rouletteName');
    const spinBtn = box.querySelector('#spinBtn');
    let spinning=false;
    spinBtn.addEventListener('click', ()=>{
      if(spinning) return; spinning=true; spinBtn.disabled=true; AudioSys.sfx('click');
      let ticks=0; const total=26 + Math.floor(Math.random()*10);
      const timer = setInterval(()=>{
        const c = CLASSES[ticks % CLASSES.length];
        show.textContent = c.icon; name.textContent = c.name;
        AudioSys.sfx('click');
        ticks++;
        if(ticks >= total){
          clearInterval(timer);
          const chosen = CLASSES[Math.floor(Math.random()*CLASSES.length)];
          show.textContent = chosen.icon; name.textContent = 'Você ganhou: ' + chosen.name + '!';
          // dá o personagem sorteado (não apaga os que já tinha)
          if (!Array.isArray(save.unlockedClasses)) save.unlockedClasses = [];
          if (!save.unlockedClasses.includes(chosen.id)) save.unlockedClasses.push(chosen.id);
          save.selectedClass = chosen.id; selectedClassId = chosen.id;
          save.rouletteDone = true;
          save.rouletteV2 = true;
          persist(); syncMenuStats(); syncCloud(); AudioSys.sfx('level');
          spinBtn.textContent = 'Jogar com ' + chosen.name;
          spinBtn.disabled=false;
          spinBtn.onclick = ()=>{ AudioSys.sfx('click'); startRun(); };
        }
      }, 90);
    });
  }

  // ---------- Background image (user-provided) ----------
  const bgImage = new Image();
  let bgReady = false;
  const obstacles = []; // collision rects {x,y,w,h}
  function tryLoadBg(){
    // Novo fundo enviado tem prioridade; desenho UMA vez, sem repetir e sem espelhar.
    const candidates = ['assets/novo fundo.png','assets/fundo novo.png','assets/351565.png','assets/351565.jpg','assets/fundo.jpg','assets/fundo.png','assets/fundo.jpeg'];
    let i=0;
    const next = ()=>{
      if (i>=candidates.length){ bgReady=false; obstacles.length=0; return; }
      bgImage.onload = ()=>{ bgReady = true; buildObstaclesFromImage(bgImage); };
      bgImage.onerror = ()=>{ i++; next(); };
      bgImage.src = encodeURI(candidates[i]) + '?v=' + Date.now();
    };
    next();
  }
  function buildObstaclesFromImage(img){
    // Colisão de pedras desativada (ficou ruim). Mantém só o fundo visual.
    obstacles.length = 0;
    return;
  }
  /* bg load handled by tryLoadBg() */

  // ---------- Game creation ----------
  function newGame(){
    // garante que só joga com classe desbloqueada
    if (!isClassUnlocked(selectedClassId)){
      selectedClassId = (save.unlockedClasses && save.unlockedClasses[0]) || 'guerreiro';
      save.selectedClass = selectedClassId;
    }
    const cls = CLASSES.find(c=>c.id===selectedClassId) || CLASSES[0];
    const hero = HEROES.find(h=>h.id===cls.hero) || HEROES[0];
    const mb = metaBonus();
    const hpMult = mb.hpMult * (cls.mods.hpMult||1);
    const speedMult = mb.speedMult * (cls.mods.speedMult||1);
    const p = {
      x: WORLD.w/2, y: WORLD.h/2, r: 16,
      hp: Math.floor(hero.hp * hpMult),
      maxHp: Math.floor(hero.hp * hpMult),
      speed: hero.speed * speedMult,
      facing: 1, anim:0, iframes:0, hurtFlash:0,
    };
    const g = {
      time:0, duration:RUN_SECONDS, spawnTimer:0, spawnAcc:0, bossDone:false,
      player: p,
      enemies:[], projs:[], enemyProjs:[], orbs:[], coins:[], magnets:[], particles:[], texts:[], rings:[], axes:[],
      magnetTimer: rand(60, 120), magnetActive: 0,
      pendingMeteors: [], bolts: [], delayed: [], furyTimer: 0, furyStacks: 0,
      chests: [], chestTimer: 18,
      kills:0, goldRun:0, level:1, xp:0, xpNext:25,
      weapons: { sword:{level:0,cd:0}, arrow:{level:0,cd:0}, bolt:{level:0,cd:0}, fire:{level:0,cd:0}, axe:{level:0,cd:0}, dagger:{level:0,cd:0}, spear:{level:0,cd:0}, hammer:{level:0,cd:0}, nova:{level:0,cd:0}, meteor:{level:0,cd:0}, boomerang:{level:0,cd:0}, lightning:{level:0,cd:0} },
      metaLevel: save.level,
      stats: { dmgMult:mb.dmgMult, cdr:(cls.mods.cdr||1), areaMult:(cls.mods.area||1), speedMult:1, armor:mb.armor, regen:mb.regen, pierce:0, slowOnHit:0, chain:0, pickup:115, xpMult:mb.xpMult*(cls.mods.xpMult||1),
        meleeMult:(cls.mods.melee||1), rangedMult:(cls.mods.ranged||1), magicMult:(cls.mods.magic||1), crit:0.05+(cls.mods.crit||0), lifesteal:0, lifeStealPct:0,
        burn:0, magicArea:1, echo:0, magicPierce:0, projSpeed:1, critMult:2, execute:0, explodeOnKill:0, extraProj:0,
        dodge:0, thorns:0, goldMult:1, revive:0, killFury:0 },
      upgradesTaken: {},
      heroId: hero.id,
      classId: cls.id,
      startedWeapon: cls.weapon || 'espada',
      petId: save.selectedPet || 'none',
      petState: { auraCd:0, biteCd:0, healCd:7, anim:0, x:WORLD.w/2, y:WORLD.h/2 },
    };
    // starting weapon (aplica pré-evolução comprada com ouro no menu)
    const sw = g.startedWeapon;
    const map = {espada:'sword', arco:'arrow', cajado:'bolt', machado:'axe', lanca:'spear'};
    const wid = map[sw] || 'sword';
    const startDefId = {sword:'arma_sword', arrow:'arma_bow', bolt:'magia_bolt', axe:'arma_axe', spear:'arma_spear'}[wid];
    const startDef = UPGRADE_DEFS.find(d => d.id === startDefId);
    if (startDef){
      const steps = Math.min(startDef.max, 1 + skillBonus(startDef));
      for(let k=0;k<steps;k++) startDef.apply(g);
      g.upgradesTaken[startDef.id] = steps;
    } else {
      g.weapons[wid].level = 1;
      g.upgradesTaken['start_'+wid] = 1;
    }
    // aplica efeito do mascote equipado
    const pet = PETS.find(p=>p.id===g.petId) || PETS[0];
    if (pet && pet.apply) pet.apply(g, petLevel(pet.id));
    return g;
  }

  function spawnEnemy(type, x, y, elite=false){
    const def = ENEMY_DEFS[type];
    const scale = 1 + game.time/240; // grows over time
    const e = {
      type, x,y,
      r: def.size * (elite?1.35:1),
      hp: def.hp * scale * (elite?2.2:1),
      maxHp: def.hp * scale * (elite?2.2:1),
      speed: def.speed * (elite?1.1:1) * (0.95 + Math.random()*0.1),
      dmg: def.dmg * (1 + game.time/420) * (elite?1.5:1),
      xp: Math.round(def.xp * (elite?2.5:1)),
      gold: def.gold * (elite?3:1),
      ranged: !!def.ranged,
      ghost: !!def.ghost,
      dash: !!def.dash,
      weave: !!def.weave,
      slam: !!def.slam,
      boss: !!def.boss,
      knockResist: def.knockResist ?? 1,
      shootCd: rand(0.5,2),
      aiTimer: rand(1.0,2.6),
      dashTime: 0, dashVx: 0, dashVy: 0,
      slow:0, hitFlash:0, elite,
      anim: rand(0,10),
    };
    game.enemies.push(e);
    return e;
  }

  function spawnOffscreen(type, elite=false){
    const a = rand(0, Math.PI*2);
    const d = Math.max(W,H)/2 / VIEW.zoom + 100 + rand(0,140);
    const x = clamp(game.player.x + Math.cos(a)*d, 40, WORLD.w-40);
    const y = clamp(game.player.y + Math.sin(a)*d, 40, WORLD.h-40);
    spawnEnemy(type,x,y,elite);
  }

  function spawnWave(dt){
    game.spawnAcc += dt;
    const t = game.time;
    const interval = Math.max(0.18, 1.0 - t*0.0028);
    while (game.spawnAcc >= interval){
      game.spawnAcc -= interval;
      const pool = ['slime','rato','goblin','aranha'];
      if (t > 25) pool.push('esqueleto','lobo','rato');
      if (t > 60) pool.push('morcego','goblin','aranha');
      if (t > 90) pool.push('mago','esqueleto','fantasma');
      if (t > 140) pool.push('orc','lobo');
      if (t > 200) pool.push('golem','fantasma');
      const n = t > 210 ? 3 : (t > 120 ? 2 : 1);
      for(let i=0;i<n;i++){ if (game.enemies.length < 160) spawnOffscreen(pick(pool), false); }
    }
    // boss once at 2:50
    if (t >= 170 && !game._bossDone){
      game._bossDone = true;
      spawnOffscreen('boss', false);
      addText(game.player.x, game.player.y-60, '⚠ LORD DAS HORDAS!', '#ff9a8a');
      AudioSys.sfx('boss');
    }
    // elites occasionally
    if (Math.floor(t)%35===0 && game._lastEliteSec !== Math.floor(t)) {
      game._lastEliteSec = Math.floor(t);
      if (t>20) { spawnOffscreen(t>180?'golem':(t>100?'orc':'esqueleto'), true); AudioSys.sfx('boss'); }
    }
  }

  function addParticle(x,y,color,count=6,spd=60,size=3,life=0.4){
    for(let i=0;i<count;i++){
      const a=rand(0,Math.PI*2), v=rand(spd*0.2,spd);
      game.particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:rand(life*0.5,life),max:life,color,size:rand(size*0.5,size)});
    }
  }
  function addText(x,y,text,color='#fff'){
    game.texts.push({x,y,text,color,life:0.8,vy:-28});
  }
  function addRing(x,y,r,color='#ffd070',life=0.35){
    game.rings.push({x,y,r,maxR:r,color,life,max:life});
  }

  function nearestEnemy(x,y,maxR=9999){
    let best=null, bd=maxR*maxR;
    for(const e of game.enemies){ if(e.dead) continue; const d=dist2(x,y,e.x,e.y); if(d<bd){ bd=d; best=e; } }
    return best;
  }

  // ---------- Combat ----------
  function countAt(lv, table){ return table[Math.min(Math.max(0, lv-1), table.length-1)] || 1; }
  function shootVolley(x,y,tx,ty,count,opts,spread=0){
    const st = game.stats;
    count = count + (st.extraProj||0);
    const base = Math.atan2(ty-y,tx-x);
    const mid = (count-1)/2;
    const sp = (opts.speed||220) * (st.projSpeed||1);
    for(let i=0;i<count;i++){
      const a = base + (i-mid)*spread;
      const dmg = dealDamage(opts.base, opts.type);
      game.projs.push({
        x,y, vx:Math.cos(a)*sp, vy:Math.sin(a)*sp,
        r:opts.r||5, dmg, type:opts.type, life:(opts.life||1.4) * (st.projSpeed||1),
        pierce:(opts.pierce||0) + (opts.type==='magic' ? (st.magicPierce||0) : 0),
        kind:opts.kind||'orb', slow:opts.slow||0, chain:opts.chain||0, aoe:(opts.aoe||0)*st.areaMult,
        burn:st.burn||0, hitSet:new Set()
      });
    }
  }

  function swingSword(){
    const w = game.weapons.sword; if(!w.level) return;
    const p = game.player;
    const lv = w.level;
    const info = weaponInfo(game,'sword',lv);
    const range = info.range;
    const arc = Math.PI * (0.72 + lv*0.08);
    const dmg = dealDamage(info.dmg, 'melee');
    const ne = nearestEnemy(p.x,p.y,280);
    const dir = ne ? Math.atan2(ne.y-p.y, ne.x-p.x) : (p.facing>0?0:Math.PI);
    p.swing = {dir, range, arc, t:0.18};
    let hits=0;
    for(const e of game.enemies){
      const d = dist(p.x,p.y,e.x,e.y);
      if (d > range + e.r) continue;
      const a = Math.atan2(e.y-p.y, e.x-p.x);
      let da = Math.atan2(Math.sin(a-dir), Math.cos(a-dir));
      if (Math.abs(da) <= arc/2){
        hitEnemy(e, dmg, 160, dir, 'melee');
        hits++;
      }
    }
    if (hits>0) AudioSys.sfx('hit'); else AudioSys.sfx('shoot');
    addParticle(p.x+Math.cos(dir)*range*0.5, p.y+Math.sin(dir)*range*0.5, '#f5e6b0', 8, 80, 3, 0.25);
  }

  function updateWeapons(dt){
    const p = game.player;
    const ne = nearestEnemy(p.x,p.y, 500);
    const aim = ne ? {x:ne.x,y:ne.y} : {x:p.x+p.facing*100,y:p.y};
    const st = game.stats;

    // Arco
    if (game.weapons.arrow.level>0){
      const w=game.weapons.arrow; w.cd -= dt;
      if (w.cd <= 0 && ne){
        const i=weaponInfo(game,'arrow',w.level);
        shootVolley(p.x,p.y,aim.x,aim.y,i.baseShots,
          {base:i.dmg, type:i.type, speed:330, life:1.25, r:4, kind:'arrow',
           pierce: st.pierce + (w.level>=4?1:0), slow: st.slowOnHit}, 0.16);
        w.cd = i.cd;
        AudioSys.sfx('shoot');
      }
    }
    // Raio Arcano
    if (game.weapons.bolt.level>0){
      const w=game.weapons.bolt; w.cd -= dt;
      if (w.cd <= 0 && ne){
        const i=weaponInfo(game,'bolt',w.level);
        const opts = {base:i.dmg, type:i.type, speed:270, life:1.4, r:5, kind:'bolt',
          pierce: st.pierce + (w.level>=3?1:0), slow: st.slowOnHit, chain: st.chain};
        shootVolley(p.x,p.y,aim.x,aim.y,i.baseShots,opts,0.13);
        if (Math.random() < (st.echo||0)){
          game.delayed.push({t:0.18, fn:()=>shootVolley(p.x,p.y,aim.x,aim.y,i.baseShots,opts,0.13)});
        }
        w.cd = i.cd;
        AudioSys.sfx('shoot');
      }
    }
    // Bola de Fogo
    if (game.weapons.fire.level>0){
      const w=game.weapons.fire; w.cd -= dt;
      if (w.cd <= 0 && ne){
        const i=weaponInfo(game,'fire',w.level);
        shootVolley(p.x,p.y,aim.x,aim.y,i.baseShots,
          {base:i.dmg, type:i.type, speed:190, life:1.6, r:7, kind:'fire',
           pierce:0, slow: st.slowOnHit, aoe:i.aoe}, 0.22);
        w.cd = i.cd;
        AudioSys.sfx('shoot');
      }
    }
    // Adagas
    if (game.weapons.dagger.level>0){
      const w=game.weapons.dagger; w.cd -= dt;
      if (w.cd <= 0 && ne){
        const i=weaponInfo(game,'dagger',w.level);
        shootVolley(p.x,p.y,aim.x,aim.y,i.baseShots,
          {base:i.dmg, type:i.type, speed:370, life:0.75, r:3, kind:'arrow',
           pierce:0, slow: st.slowOnHit}, 0.14);
        w.cd = i.cd;
        AudioSys.sfx('shoot');
      }
    }
    // Lança de Luz
    if (game.weapons.spear && game.weapons.spear.level>0){
      const w=game.weapons.spear; w.cd -= dt;
      if (w.cd <= 0 && ne){
        const i=weaponInfo(game,'spear',w.level);
        shootVolley(p.x,p.y,aim.x,aim.y,i.baseShots,
          {base:i.dmg, type:i.type, speed:350, life:0.6, r:6, kind:'orb',
           pierce:i.pierce, slow: st.slowOnHit}, 0.11);
        w.cd = i.cd;
        AudioSys.sfx('shoot');
      }
    }
    // Martelo Sagrado
    if (game.weapons.hammer && game.weapons.hammer.level>0){
      const w=game.weapons.hammer; w.cd -= dt;
      if (w.cd <= 0){
        const i=weaponInfo(game,'hammer',w.level);
        const dmg = dealDamage(i.dmg,i.type);
        for(const e of game.enemies){ if(e.dead) continue; const d=dist(p.x,p.y,e.x,e.y); if(d < i.range+e.r){ hitEnemy(e,dmg,120,Math.atan2(e.y-p.y,e.x-p.x),'melee'); } }
        addParticle(p.x,p.y,'#f0d080',14,120,4,0.35);
        addRing(p.x,p.y,i.range,'#f0d080',0.35);
        w.cd = i.cd;
        AudioSys.sfx('hit');
      }
    }
    // Nova Arcana
    if (game.weapons.nova && game.weapons.nova.level>0){
      const w=game.weapons.nova; w.cd -= dt;
      if (w.cd <= 0){
        const i=weaponInfo(game,'nova',w.level);
        const dmg = dealDamage(i.dmg,i.type);
        for(const e of game.enemies){ if(e.dead) continue; const d=dist(p.x,p.y,e.x,e.y); if(d < i.range+e.r){ hitEnemy(e,dmg,70,Math.atan2(e.y-p.y,e.x-p.x),'magic'); e.slow=Math.max(e.slow,1.2); e.slowMul=Math.max(e.slowMul||0, st.slowOnHit); } }
        addParticle(p.x,p.y,'#9fd7ff',16,120,3,0.3);
        addRing(p.x,p.y,i.range,'#9fd7ff',0.4);
        if (Math.random() < (st.echo||0)){
          game.delayed.push({t:0.22, fn:()=>{
            addRing(p.x,p.y,i.range*0.85,'#b8a0ff',0.3);
            for(const e of game.enemies){ if(e.dead) continue; const dd=dist(p.x,p.y,e.x,e.y); if(dd<i.range+e.r){ hitEnemy(e,dealDamage(12+w.level*6,'magic'),40,Math.atan2(e.y-p.y,e.x-p.x),'magic',st.burn||0); } }
          }});
        }
        w.cd = i.cd;
        AudioSys.sfx('shoot');
      }
    }
    // Espada Sagrada
    if (game.weapons.sword.level>0){
      const w=game.weapons.sword; w.cd -= dt;
      if (w.cd <= 0){
        swingSword();
        w.cd = weaponInfo(game,'sword',w.level).cd;
      }
    }
    // Bumerangue
    if (game.weapons.boomerang && game.weapons.boomerang.level>0){
      const w=game.weapons.boomerang; w.cd -= dt;
      if (w.cd <= 0 && ne){
        const i=weaponInfo(game,'boomerang',w.level);
        for(let k=0;k<i.shots;k++){
          const a = Math.atan2(aim.y-p.y,aim.x-p.x) + (k-(i.shots-1)/2)*0.28;
          const sp = (280 + w.level*25) * (st.projSpeed||1);
          game.projs.push({
            x:p.x, y:p.y, vx:Math.cos(a)*sp, vy:Math.sin(a)*sp,
            r:7, dmg:dealDamage(i.dmg,i.type), type:i.type, life:1.7,
            pierce:99, kind:'boomerang', slow:st.slowOnHit, chain:0, aoe:0, burn:0,
            boomerang:true, turnAt:0.38, age:0, hitSet:new Set()
          });
        }
        w.cd = i.cd;
        AudioSys.sfx('shoot');
      }
    }
    // Chuva de Meteoros
    if (game.weapons.meteor && game.weapons.meteor.level>0){
      const w=game.weapons.meteor; w.cd -= dt;
      if (w.cd <= 0){
        const i=weaponInfo(game,'meteor',w.level);
        const targets = game.enemies.filter(e=>!e.dead && dist(p.x,p.y,e.x,e.y)<480);
        const n = Math.min(i.shots, Math.max(1, targets.length));
        for(let k=0;k<n;k++){
          const src = targets.length ? pick(targets) : {x:p.x+rand(-160,160), y:p.y+rand(-160,160)};
          const x = clamp(src.x+rand(-45,45), 20, WORLD.w-20);
          const y = clamp(src.y+rand(-45,45), 20, WORLD.h-20);
          game.pendingMeteors.push({x, y, r:i.radius, t:0.4+k*0.18, dmg:dealDamage(i.dmg,i.type), burn:st.burn||0});
        }
        w.cd = i.cd;
      }
    }
    // Trovão Celeste
    if (game.weapons.lightning && game.weapons.lightning.level>0){
      const w=game.weapons.lightning; w.cd -= dt;
      if (w.cd <= 0){
        const i=weaponInfo(game,'lightning',w.level);
        const targets = shuffle(game.enemies.filter(e=>!e.dead && dist(p.x,p.y,e.x,e.y)<520)).slice(0, i.shots);
        for(const e of targets){
          game.bolts.push({x1:e.x+rand(-18,18), y1:e.y-240, x2:e.x, y2:e.y, life:0.2, max:0.2});
          hitEnemy(e, dealDamage(i.dmg,i.type), 0, 0, 'magic', st.burn||0);
        }
        if (targets.length) AudioSys.sfx('shoot');
        w.cd = i.cd;
      }
    }
    // Fúria por abate
    if (game.furyTimer > 0){
      game.furyTimer = Math.max(0, game.furyTimer - dt);
      if (game.furyTimer === 0) game.furyStacks = 0;
    }
  }

  function ensureAxes(){
    const lv = game.weapons.axe.level||0;
    game.axes = game.axes || [];
    const want = lv>0 ? (1 + lv) : 0;
    while(game.axes.length < want) game.axes.push({angle: (game.axes.length/want)*Math.PI*2, hit:{}}); 
    if (game.axes.length > want) game.axes.length = want;
  }

  function dealDamage(base, type){
    let mult = game.stats.dmgMult || 1;
    if (type==='melee') mult *= (game.stats.meleeMult||1);
    if (type==='ranged') mult *= (game.stats.rangedMult||1);
    if (type==='magic') mult *= (game.stats.magicMult||1);
    let dmg = base * mult;
    if (game.furyTimer > 0) dmg *= 1 + game.furyStacks * (0.08 + 0.04 * (game.stats.killFury||1));
    const crit = (game.stats.crit||0);
    let wasCrit = false;
    if (Math.random() < crit){ dmg *= (game.stats.critMult||2); wasCrit = true; }
    return {dmg, wasCrit};
  }
  function hitEnemy(e, dmg, knock=0, dir=0, type='physical', burnAmt=0){
    if (e.dead) return;
    const out = (typeof dmg === 'object') ? dmg : {dmg, wasCrit:false};
    let final = out.dmg;
    // Golpe Final: executa inimigos feridos
    const exec = game.stats.execute||0;
    if (exec > 0 && Math.random() < exec && e.hp < e.maxHp * 0.35 && !e.boss){
      final = Math.max(final, e.hp + 1);
      addText(e.x, e.y-14, 'EXECUÇÃO!', '#ff9a8a');
    }
    e.hp -= final;
    e.hitFlash = 0.1;
    // Vampirismo real: % do dano causado vira vida (limite por segundo)
    const lsPct = game.stats.lifeStealPct || 0;
    if (lsPct > 0 && final > 0 && game.player.hp < game.player.maxHp){
      game._lsBank = (game._lsBank||0) + final * lsPct;
      const cap = 2 * (game.dt||0.016); // até ~2 HP/s
      const heal = Math.min(game._lsBank, cap);
      if (heal > 0.02){ game.player.hp = Math.min(game.player.maxHp, game.player.hp + heal); game._lsBank -= heal; }
    }
    if (burnAmt > 0){ e.burn = Math.max(e.burn||0, 2.0); e.burnDps = Math.max(e.burnDps||0, burnAmt); }
    if (knock>0){ const kr = e.knockResist ?? 1; e.x += Math.cos(dir)*knock*0.04*kr; e.y += Math.sin(dir)*knock*0.04*kr; }
    addParticle(e.x, e.y, out.wasCrit ? '#fff0a0' : '#ffdca0', out.wasCrit?6:4, 50, out.wasCrit?3:2, 0.25);
    if (out.wasCrit) addText(e.x, e.y-10, 'CRIT!', '#fff08a');
    if (e.hp <= 0 && !e.dead){
      e.dead = true;
      game.kills++;
      spawnDrops(e);
      addParticle(e.x,e.y, '#c9f0a0', 8, 90, 3, 0.4);
      AudioSys.sfx('dead');
      if (game.stats.lifesteal>0 && Math.random() < game.stats.lifesteal){
        game.player.hp = Math.min(game.player.maxHp, game.player.hp + 1);
      }
      if (game.stats.killFury>0){
        game.furyStacks = Math.min(8, game.furyStacks + 1);
        game.furyTimer = 4.0;
      }
      // Explosão Mortal
      const exp = game.stats.explodeOnKill||0;
      if (exp > 0 && !e._noChain){
        const rad = 55 + exp*16;
        const bd = dealDamage(12 + exp*10, 'physical');
        addRing(e.x, e.y, rad, '#ffaa55', 0.3);
        addParticle(e.x, e.y, '#ffaa55', 8, 100, 3, 0.3);
        for(const e2 of game.enemies){
          if (e2.dead || e2===e) continue;
          if (dist2(e.x,e.y,e2.x,e2.y) <= (rad+e2.r)*(rad+e2.r)){
            e2._noChain = true;
            hitEnemy(e2, bd, 50, Math.atan2(e2.y-e.y,e2.x-e.x), 'physical');
          }
        }
      }
    }
  }

  function spawnDrops(e){
    // xp orb (bicho mais forte = mais XP; escala leve com tempo de partida)
    const timeBonus = 1 + Math.min(0.6, (game.time||0) / 600); // até +60% em runs longas
    const xpVal = Math.max(1, Math.round(e.xp * timeBonus));
    game.orbs.push({x:e.x+rand(-4,4), y:e.y+rand(-4,4), r:6, xp:xpVal, vx:rand(-20,20), vy:rand(-20,20)});
    // coin chance
    if (Math.random() < 0.45) game.coins.push({x:e.x+rand(-6,6), y:e.y+rand(-6,6), r:5, gold:Math.max(1, Math.round(e.gold * (game.stats.goldMult||1))), vx:rand(-20,20), vy:rand(-20,20)});
  }

  function spawnMagnet(){
    const p = game.player;
    const a = rand(0, Math.PI*2);
    const d = rand(220, 460);
    const x = clamp(p.x + Math.cos(a)*d, 40, WORLD.w-40);
    const y = clamp(p.y + Math.sin(a)*d, 40, WORLD.h-40);
    game.magnets.push({x, y, r:12, life:55, anim:0});
    addRing(x,y,44,'#8fd7ff',0.5);
    addText(p.x, p.y-50, '🧲 ÍMÃ NO MAPA!', '#8fd7ff');
    AudioSys.sfx('level');
  }
  function collectMagnet(m){
    m.dead = true;
    game.magnetActive = 1.8;
    addRing(game.player.x, game.player.y, 120, '#8fd7ff', 0.5);
    addText(game.player.x, game.player.y-45, '🧲 XP TODO!', '#b8f0ff');
    AudioSys.sfx('level');
  }

  function gainXp(amount){
    game.xp += amount * game.stats.xpMult * 1.25;
    checkLevelUp();
  }
  function checkLevelUp(){
    if (state !== 'playing' || !game) return;
    if (game.xp < game.xpNext) return;
    game.xp -= game.xpNext;
    game.level++;
    game.xpNext = Math.floor(game.xpNext * 1.22 + 10);
    AudioSys.sfx('level');
    addRing(game.player.x, game.player.y, 95, '#ffe08a', 0.55);
    openLevelUp();
  }

  function updateProjectiles(dt){
    for (let i=game.projs.length-1;i>=0;i--){
      const p = game.projs[i];
      p.life -= dt;
      if (p.boomerang){
        p.age = (p.age||0) + dt;
        if (p.age > p.turnAt){
          const dx = game.player.x - p.x, dy = game.player.y - p.y;
          const dd = Math.hypot(dx,dy) || 1;
          const sp = Math.hypot(p.vx,p.vy);
          p.vx += (dx/dd*sp - p.vx) * Math.min(1, dt*6);
          p.vy += (dy/dd*sp - p.vy) * Math.min(1, dt*6);
          if (dd < 22 && p.age > p.turnAt + 0.2){ game.projs.splice(i,1); continue; }
          if (p.hitSet.size > 3) p.hitSet.clear();
        }
      }
      p.x += p.vx*dt; p.y += p.vy*dt;
      if (p.life<=0 || p.x<-80||p.y<-80||p.x>WORLD.w+80||p.y>WORLD.h+80){ game.projs.splice(i,1); continue; }
      let hitSomething=false;
      for (let j=game.enemies.length-1;j>=0;j--){
        const e = game.enemies[j]; if (e.dead) continue;
        if (p.hitSet.has(e)) continue;
        const rr = p.r + e.r;
        if (dist2(p.x,p.y,e.x,e.y) <= rr*rr){
          p.hitSet.add(e);
          hitSomething=true;
          if (p.slow){ e.slow = Math.max(e.slow, 1.2); e.slowMul = Math.max(e.slowMul||0, p.slow); }
          if (p.aoe){
            addParticle(p.x,p.y,'#ffb060',10,90,4,0.35);
            addRing(p.x,p.y,p.aoe,'#ffb060',0.3);
            for(const e2 of game.enemies){
              if (e2.dead) continue;
              if (dist2(p.x,p.y,e2.x,e2.y) <= (p.aoe+p.r+e2.r)*(p.aoe+p.r+e2.r)) {
                hitEnemy(e2, p.dmg, 60, Math.atan2(e2.y-p.y,e2.x-p.x), p.type, p.burn||0);
                if (p.slow){ e2.slow = Math.max(e2.slow, 1.2); e2.slowMul = Math.max(e2.slowMul||0, p.slow); }
              }
            }
            game.projs.splice(i,1);
            break;
          } else {
            hitEnemy(e, p.dmg, 40, Math.atan2(e.y-p.y,e.x-p.x), p.type, p.type==='magic' ? (p.burn||0) : 0);
            // chain
            if (p.chain && p.chain>0){
              const next = nearestEnemy(e.x,e.y,180);
              if (next && next!==e && !p.hitSet.has(next)){
                // redirect toward next
                const a=Math.atan2(next.y-e.y,next.x-e.x); const sp=Math.hypot(p.vx,p.vy);
                p.vx=Math.cos(a)*sp; p.vy=Math.sin(a)*sp; p.chain -= 1; p.pierce = Math.max(p.pierce,0);
                continue;
              }
            }
            if (p.pierce>0){ p.pierce--; } else { game.projs.splice(i,1); break; }
          }
        }
      }
      if (hitSomething) { /* particles already */ }
    }
  }

  function updateEnemyProjectiles(dt){
    const p = game.player;
    for(let i=game.enemyProjs.length-1;i>=0;i--){
      const b=game.enemyProjs[i];
      b.life-=dt; b.x+=b.vx*dt; b.y+=b.vy*dt;
      if (b.life<=0){ game.enemyProjs.splice(i,1); continue; }
      if (dist2(b.x,b.y,p.x,p.y) <= (b.r+p.r)*(b.r+p.r)){
        damagePlayer(b.dmg); game.enemyProjs.splice(i,1);
      }
    }
  }

  function damagePlayer(dmg){
    if (game.player.iframes>0) return;
    if (Math.random() < (game.stats.dodge||0)){
      addText(game.player.x, game.player.y-20, 'ESQUIVOU!', '#b8f0ff');
      game.player.iframes = 0.3;
      return;
    }
    const final = Math.max(1, dmg * (1 - game.stats.armor));
    game.player.hp -= final;
    game.player.iframes = 0.6;
    game.player.hurtFlash = 0.2;
    AudioSys.sfx('hurt');
    hurtOverlay.classList.add('hit');
    setTimeout(()=>hurtOverlay.classList.remove('hit'), 140);
    addText(game.player.x, game.player.y-20, '-'+Math.round(final), '#ff9a8a');
    if (game.player.hp <= 0){
      if ((game.stats.revive||0) > 0){
        game.stats.revive -= 1;
        game.player.hp = Math.max(1, game.player.maxHp * 0.5);
        game.player.iframes = 2.0;
        addRing(game.player.x, game.player.y, 140, '#ffe8a0', 0.6);
        addText(game.player.x, game.player.y-40, 'SEGUNDA CHANCE!', '#ffe8a0');
        AudioSys.sfx('level');
        return;
      }
      game.player.hp = 0;
      endRun(false);
    }
  }

  function updateEnemies(dt){
    const p = game.player;
    for(let i=game.enemies.length-1;i>=0;i--){
      const e = game.enemies[i];
      if (e.dead){ game.enemies.splice(i,1); continue; }
      e.anim += dt;
      e.hitFlash = Math.max(0, e.hitFlash-dt);
      if (e.burn > 0){
        e.burn -= dt;
        e.burnTick = (e.burnTick||0) - dt;
        if (e.burnTick <= 0){
          e.burnTick = 0.5;
          addParticle(e.x,e.y,'#ff8a40',2,35,2,0.2);
          hitEnemy(e, {dmg:(e.burnDps||5)*0.5, wasCrit:false}, 0,0,'magic');
          if (e.dead){ game.enemies.splice(i,1); continue; }
        }
      }
      const slowMul = e.slow>0 ? (1 - Math.min(0.75, e.slowMul||0.18)) : 1;
      e.slow = Math.max(0, e.slow - dt);
      const dx = p.x - e.x, dy = p.y - e.y;
      const d = Math.hypot(dx,dy) || 1;
      // special AI timer
      e.aiTimer -= dt;
      if (e.aiTimer <= 0){
        if (e.dash && d < 340){
          e.dashTime = 0.32; e.dashVx = dx/d; e.dashVy = dy/d;
          addParticle(e.x,e.y,'#d8c8a0',4,40,2,0.2);
          e.aiTimer = rand(2.2,3.6);
        } else if (e.slam && d < (e.boss ? 160 : 105)){
          const sr = e.boss ? 120 : 68;
          addRing(e.x,e.y,sr,e.boss?'#ff8060':'#d8b080',0.4);
          addParticle(e.x,e.y,e.boss?'#ff9a70':'#c9b08a',12,110,3,0.35);
          AudioSys.sfx('hit');
          if (d < sr + p.r) damagePlayer(e.dmg * 1.15);
          e.aiTimer = rand(2.8,4.2);
        } else {
          e.aiTimer = rand(1.6,2.8);
        }
      }
      // behavior
      let move = true;
      if (e.ranged){
        if (d < 160) move = false; // keep distance
        if (d < 110) { e.x -= (dx/d)*e.speed*slowMul*dt; e.y -= (dy/d)*e.speed*slowMul*dt; move=false; }
        e.shootCd -= dt;
        if (e.shootCd <= 0 && d < 420){
          const a = Math.atan2(dy,dx); const sp=170;
          game.enemyProjs.push({x:e.x,y:e.y,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,r:4,dmg:e.dmg*0.7,life:2.2});
          e.shootCd = rand(1.6,2.6);
        }
      }
      if (e.dashTime > 0){
        e.dashTime -= dt;
        e.x += e.dashVx * e.speed * 2.3 * slowMul * dt;
        e.y += e.dashVy * e.speed * 2.3 * slowMul * dt;
      } else if (move){
        e.x += (dx/d) * e.speed * slowMul * dt;
        e.y += (dy/d) * e.speed * slowMul * dt;
        if (e.weave){
          const w = Math.sin(e.anim*7)*0.4;
          e.x += (-dy/d) * e.speed * w * slowMul * dt;
          e.y += ( dx/d) * e.speed * w * slowMul * dt;
        }
      }
      if (!e.ghost) resolveCollisions(e);
      // collide with player
      if (dist2(e.x,e.y,p.x,p.y) < (e.r+p.r)*(e.r+p.r)){
        e.touchCd = (e.touchCd||0) - dt;
        if (e.touchCd <= 0){
          damagePlayer(e.dmg);
          if (game.stats.thorns > 0) hitEnemy(e, {dmg:game.stats.thorns, wasCrit:false}, 60, Math.atan2(e.y-p.y,e.x-p.x), 'melee');
          e.touchCd = 0.6;
        }
        // small pushback
        e.x -= (dx/d)*12; e.y -= (dy/d)*12;
        if (!e.ghost) resolveCollisions(e);
      }
      // bounds
      e.x = clamp(e.x, 20, WORLD.w-20);
      e.y = clamp(e.y, 20, WORLD.h-20);
    }
  }

  // Baú no mapa: abre e dá uma melhoria instantânea
  function spawnChest(){
    const p = game.player;
    const a = rand(0, Math.PI*2);
    const d = rand(160, 420);
    const x = clamp(p.x + Math.cos(a)*d, 60, WORLD.w-60);
    const y = clamp(p.y + Math.sin(a)*d, 60, WORLD.h-60);
    game.chests.push({x,y,r:16,anim:0});
    addRing(x,y,36,'#f0d080',0.4);
    addText(p.x,p.y-52,'📦 BAÚ NO MAPA!','#f0d080');
    AudioSys.sfx('level');
  }
  function openChest(ch){
    ch.dead = true;
    const pool = getAvailableUpgrades();
    const pick = pool[Math.floor(Math.random()*pool.length)];
    if (!pick) return;
    // melhoria instantânea (1 nível)
    pick.apply(game);
    game.upgradesTaken[pick.id] = (game.upgradesTaken[pick.id]||0) + 1;
    addRing(ch.x,ch.y,70,'#ffe28a',0.5);
    addParticle(ch.x,ch.y,'#ffe28a',18,110,4,0.5);
    addParticle(ch.x,ch.y,'#ffffff',8,80,3,0.4);
    addText(ch.x, ch.y-26, 'BAÚ!', '#ffe28a');
    addText(game.player.x, game.player.y-56, '✨ '+pick.name, '#ffe8a0');
    AudioSys.sfx('level');
    ensureAxes();
  }
  function updateChests(dt){
    game.chestTimer -= dt;
    if (game.chestTimer <= 0 && game.chests.length < 2){
      spawnChest();
      game.chestTimer = rand(35, 55);
    }
    for(const ch of game.chests){ ch.anim = (ch.anim||0)+dt; }
    const p = game.player;
    for(const ch of game.chests){
      if (ch.dead) continue;
      if (dist2(p.x,p.y,ch.x,ch.y) <= (p.r+ch.r+6)*(p.r+ch.r+6)) openChest(ch);
    }
    game.chests = game.chests.filter(c=>!c.dead);
  }
  function drawChests(){
    for(const ch of game.chests){
      const s = worldToScreen(ch.x,ch.y + Math.sin(ch.anim*3)*2);
      const sc = Math.max(2, VIEW.pickupScale*VIEW.zoom);
      ctx.save(); ctx.translate(s.x,s.y);
      ctx.fillStyle='rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(0,10*sc/3,8*sc/3,3*sc/3,0,0,Math.PI*2); ctx.fill();
      const P=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(Math.round(x*sc/3),Math.round(y*sc/3),Math.ceil(w*sc/3),Math.ceil(h*sc/3));};
      P(-8,-6,16,10,'#8a5a2a');
      P(-8,-10,16,5,'#a06a36');
      P(-8,-6,16,1,'#5a3416');
      P(-1,-5,2,4,'#f0c850');
      P(-9,-10,1,10,'#5a3416'); P(8,-10,1,10,'#5a3416');
      P(-8,-11,16,1,'#c88a4a');
      ctx.globalAlpha = 0.6 + Math.sin(ch.anim*4)*0.2;
      ctx.fillStyle='#ffe8a0'; ctx.fillRect(-2*sc/3, -14*sc/3, 4*sc/3, 2*sc/3);
      ctx.restore();
    }
  }

  function updatePickups(dt){
    const p = game.player;
    // ímã a cada 60s
    game.magnetTimer -= dt;
    if (game.magnetTimer <= 0){
      game.magnetTimer = rand(60, 120);
      spawnMagnet();
    }
    game.magnetActive = Math.max(0, game.magnetActive - dt);
    for(let i=game.magnets.length-1;i>=0;i--){
      const m=game.magnets[i];
      m.life -= dt; m.anim += dt;
      if (m.dead || m.life <= 0){ game.magnets.splice(i,1); continue; }
      if (dist2(p.x,p.y,m.x,m.y) < (p.r+m.r+8)*(p.r+m.r+8)){
        collectMagnet(m); game.magnets.splice(i,1);
      }
    }
    updateChests(dt);
    for(let i=game.orbs.length-1;i>=0;i--){
      const o=game.orbs[i];
      if (game.magnetActive > 0){
        const k = Math.min(1, dt * 7.5);
        o.x += (p.x-o.x)*k; o.y += (p.y-o.y)*k;
      } else {
        o.x+=o.vx*dt; o.y+=o.vy*dt; o.vx*=0.9; o.vy*=0.9;
        const d=dist(p.x,p.y,o.x,o.y);
        const pr = game.stats.pickup;
        if (d < pr){ o.x += (p.x-o.x)*dt*8; o.y += (p.y-o.y)*dt*8; }
      }
      const d=dist(p.x,p.y,o.x,o.y);
      if (d < p.r+o.r+6){ gainXp(o.xp); AudioSys.sfx('xp'); game.orbs.splice(i,1); }
    }
    for(let i=game.coins.length-1;i>=0;i--){
      const c=game.coins[i];
      c.x+=c.vx*dt; c.y+=c.vy*dt; c.vx*=0.9; c.vy*=0.9;
      const d=dist(p.x,p.y,c.x,c.y);
      if (d < game.stats.pickup){ c.x += (p.x-c.x)*dt*8; c.y += (p.y-c.y)*dt*8; }
      if (d < p.r+c.r+4){ game.goldRun += c.gold; AudioSys.sfx('xp'); game.coins.splice(i,1); }
    }
  }

  function updateAxes(dt){
    ensureAxes();
    const p = game.player;
    const lv = game.weapons.axe.level||0;
    const info = weaponInfo(game,'axe',lv);
    const radius = info.radius;
    const dmg = dealDamage(info.dmg, 'melee');
    for(let i=0;i<game.axes.length;i++){
      const ax = game.axes[i];
      ax.angle += dt * info.spin;
      ax.x = p.x + Math.cos(ax.angle)*radius;
      ax.y = p.y + Math.sin(ax.angle)*radius;
      for(const e of game.enemies){
        if (e.dead) continue;
        if (dist2(ax.x,ax.y,e.x,e.y) < (10+e.r)*(10+e.r)){
          if (!e._hid) e._hid = Math.random().toString(36).slice(2);
          ax.hit[e._hid] = (ax.hit[e._hid]||0) - dt;
          if (ax.hit[e._hid] <= 0){
            hitEnemy(e, dmg, 30, Math.atan2(e.y-p.y,e.x-p.x), 'melee');
            ax.hit[e._hid] = Math.max(0.18, 0.38 - lv*0.04);
          }
        }
      }
    }
  }

  function updateParticles(dt){
    for(let i=game.particles.length-1;i>=0;i--){
      const p=game.particles[i]; p.life-=dt; p.x+=p.vx*dt; p.y+=p.vy*dt; p.vx*=0.92; p.vy*=0.92;
      if(p.life<=0) game.particles.splice(i,1);
    }
    for(let i=game.texts.length-1;i>=0;i--){
      const t=game.texts[i]; t.life-=dt; t.y += t.vy*dt; if(t.life<=0) game.texts.splice(i,1);
    }
    for(let i=game.rings.length-1;i>=0;i--){
      const r=game.rings[i]; r.life-=dt; if(r.life<=0) game.rings.splice(i,1);
    }
  }

  // ---------- Level up ----------
  function getAvailableUpgrades(){
    const out = [];
    const cl = save.level;
    for(const def of UPGRADE_DEFS){
      const taken = game.upgradesTaken[def.id] || 0;
      if (taken >= def.max) continue;
      if ((def.reqLv||1) > cl) continue;
      if (def.prereq && !(game.upgradesTaken[def.prereq] > 0)) continue;
      out.push(def);
    }
    // fallback generic stat boosts if exhausted
    if (out.length === 0) {
      return [
        {id:'g_hp', branch:'corporal', name:'Banquete', desc:'+25 vida máxima e cura total.', max:999, reqLv:1, icon:'🍖', apply(g){ g.player.maxHp+=25; g.player.hp=g.player.maxHp; }, effect(){ return '+25 vida máxima e cura total'; }},
        {id:'g_dmg', branch:'fisico', name:'Fúria', desc:'+10% dano.', max:999, reqLv:1, icon:'💥', apply(g){ g.stats.dmgMult*=1.10; }, effect(g){ return '+10% dano de todas as armas'; }},
        {id:'g_spd', branch:'corporal', name:'Vento', desc:'+8% velocidade.', max:999, reqLv:1, icon:'💨', apply(g){ g.stats.speedMult*=1.08; }, effect(){ return '+8% velocidade de movimento'; }},
      ];
    }
    return out;
  }

  function openLevelUp(){
    state = 'levelup';
    const pool = getAvailableUpgrades();
    let picks = [];
    // Sorteia ramos e opções de verdade, evitando repetir a mesma sequência do nível anterior
    for(let attempt=0; attempt<12; attempt++){
      const byBranch = {};
      for(const u of shuffle(pool)){ (byBranch[u.branch] = byBranch[u.branch] || []).push(u); }
      const branches = shuffle(Object.keys(byBranch));
      const chosen = [];
      for(const b of branches){ if(chosen.length>=3) break; chosen.push(byBranch[b][0]); }
      for(const u of shuffle(pool)){ if(chosen.length>=3) break; if(!chosen.includes(u)) chosen.push(u); }
      picks = shuffle(chosen.slice(0,3));
      const repeat = picks.filter(u => (game.lastChoiceIds||[]).includes(u.id)).length;
      if (repeat < 2) break;
    }
    game.lastChoiceIds = picks.map(u=>u.id);
    const choices = $('choices'); choices.innerHTML='';
    $('levelUpTitle').textContent = `Nível ${game.level}`;
    picks.slice(0,3).forEach(def=>{
      const taken = game.upgradesTaken[def.id]||0;
      const steps = stepsFor(def, game);
      const bonus = skillBonus(def);
      const btn = document.createElement('button');
      btn.className = `choice ${def.branch}`;
      const isNew = taken === 0 && steps > 1;
      btn.innerHTML = `
        <div class="cicon">${def.icon||'✦'}</div>
        <div style="flex:1">
          <div class="badge">${BRANCHES[def.branch]?.name||'Geral'} • Nv ${taken+1}${steps>1?' → '+(taken+steps):''}/${def.max===999?'∞':def.max}${bonus?` • ⚒ pré +${bonus}`:''}</div>
          <div class="ctitle">${def.name}</div>
          <div class="cdesc">${def.desc}</div>
          <div class="ceffect">▶ ${previewEffect(def, game, steps)}${isNew?` <span style="color:#9fe3a1">(já vem evoluída!)</span>`:''}${(!isNew && steps>1)?' ('+steps+' níveis de uma vez!)':''}</div>
        </div>`;
      btn.addEventListener('click', ()=>{
        for(let k=0;k<steps;k++) def.apply(game);
        game.upgradesTaken[def.id] = taken + steps;
        AudioSys.sfx('click');
        state='playing'; hideAllOverlays();
        checkLevelUp();
      });
      choices.appendChild(btn);
    });
    const cl = save.level;
    const nextUnlocks = UPGRADE_DEFS.filter(d=>d.reqLv === cl+1).length;
    const need = xpForNextLevel(cl);
    const hint = $('levelUpHint');
    if (hint) hint.textContent = nextUnlocks
      ? `⭐ Nível geral ${cl+1} (XP ${save.xp}/${need} no menu) libera +${nextUnlocks} melhorias na árvore`
      : '';
    showOverlay(levelUpEl);
  }

  function endRun(win){
    state='gameover';
    const t = Math.floor(game.time);
    if (!game.savedRun){
      game.savedRun = true;
      save.gold += Math.floor(game.goldRun);
      save.totalKills += game.kills;
      save.runs += 1;
      if (t > save.bestTime) save.bestTime = t;
      persist();
    }
    syncMenuStats();
    // XP permanente GERAL baseado no tempo sobrevivido e bônus de vitória
    const xpB = survivalXpBreakdown(game.time, win, game.kills);
    const xpEarned = Math.max(0, xpB.total - (game.xpAwarded||0));
    game.xpAwarded = (game.xpAwarded||0) + xpEarned;
    const prevLevel = save.level;
    const gainedLevels = awardXp(xpEarned);
    const newUnlocks = UPGRADE_DEFS.filter(d => d.reqLv > prevLevel && d.reqLv <= save.level).length;
    // publica no ranking global se estiver logado (não bloqueia) + salva progresso na nuvem
    submitScore({ time: game.time, kills: game.kills, level: game.level, classId: game.classId }).catch(()=>{});
    syncCloud();
    const eb = $('endlessBtn');
    document.querySelector('#gameOver .eyebrow').textContent = win ? 'VITÓRIA' : 'FIM DA RUN';
    document.querySelector('#gameOver .eyebrow').classList.toggle('bad', !win);
    eb.classList.toggle('hidden', !win);
    $('goTitle').textContent = win ? 'Você sobreviveu!' : 'Você caiu!';
    $('goSub').textContent = gainedLevels
      ? `⭐ Subiu para o Nível ${save.level}! +${newUnlocks} habilidades desbloqueadas no menu.`
      : (win ? '5 minutos de horda resistidos! Quer continuar no modo infinito?' : `Você sobreviveu ${fmtTime(t)} e ganhou XP para o nível do menu.`);
    const stats = [
      ['Tempo', fmtTime(t)],
      ['Nível da run', String(game.level)],
      ['Abates', String(game.kills)],
      ['Ouro ganho', '🪙 '+Math.floor(game.goldRun)],
      ['XP por tempo', `+${xpB.tempo} XP`],
      ['Bônus de marcos', `+${xpB.marcos} XP`],
      ...(xpB.vitoria ? [['Bônus de vitória', `+${xpB.vitoria} XP`]] : []),
      ['⭐ Nível do menu', `Nv ${save.level} • ${save.xp}/${xpForNextLevel(save.level)} XP${gainedLevels ? ' (SUBIU!)' : ''}`],
    ];
    const gs = $('goStats'); gs.innerHTML='';
    stats.forEach(([k,v])=>{ const d=document.createElement('div'); d.className='go-stat'; d.innerHTML=`<div class="k">${k}</div><div class="v">${v}</div>`; gs.appendChild(d); });
    showOverlay(gameOverEl);
    hud.classList.add('hidden'); touchLayer.classList.add('hidden');
    AudioSys.sfx(win?'level':'dead');
  }

  function startRun(){
    if (save.options.fullscreen !== false) enterFullscreen();
    AudioSys.init(); AudioSys.resume(); AudioSys.startMusic();
    input.active=false; input.id=null; input.moveX=0; input.moveY=0;
    input.dashCd=0; input.dashTime=0;
    setJoy(0,0,false);
    game = newGame();
    const vw = W / VIEW.zoom, vh = H / VIEW.zoom;
    cam.x = clamp(game.player.x - vw/2, 0, Math.max(0, WORLD.w - vw));
    cam.y = clamp(game.player.y - vh/2, 0, Math.max(0, WORLD.h - vh));
    state = 'playing';
    hideAllOverlays();
    hud.classList.remove('hidden');
    touchLayer.classList.remove('hidden');
    updateHud();
  }
  function startEndless(){
    if (state!=='gameover' || !game) return;
    game.endless = true;
    state='playing'; hideAllOverlays();
    hud.classList.remove('hidden'); touchLayer.classList.remove('hidden');
    addText(game.player.x, game.player.y-40, 'MODO INFINITO!', '#ffe08a');
  }

  function pauseGame(){
    if (state!=='playing') return;
    state='paused';
    const ps=$('pauseStats'); ps.innerHTML='';
    [['Tempo',fmtTime(game.time)],['Nível',game.level],['Abates',game.kills],['Ouro', '🪙 '+Math.floor(game.goldRun)]].forEach(([k,v])=>{
      const d=document.createElement('div'); d.className='go-stat'; d.innerHTML=`<div class="k">${k}</div><div class="v">${v}</div>`; ps.appendChild(d);
    });
    showOverlay(pauseScreen);
  }
  function resumeGame(){ if(state!=='paused') return; state='playing'; hideAllOverlays(); }
  function quitToMenu(){ state='menu'; game=null; hideAllOverlays(); showOverlay(menuEl); hud.classList.add('hidden'); touchLayer.classList.add('hidden'); syncMenuStats(); }

  // ---------- Update ----------
  function updatePet(dt){
    const p = game.player; const ps = game.petState; if(!ps) return;
    ps.anim = (ps.anim||0) + dt;
    const tx = p.x - p.dir*18 - 10; const ty = p.y - 18;
    ps.x += (tx - (ps.x||p.x)) * Math.min(1, dt*4);
    ps.y += (ty - (ps.y||p.y)) * Math.min(1, dt*4);
    if (ps.healEvery){
      ps.healCd -= dt;
      if (ps.healCd <= 0){ ps.healCd = ps.healEvery; if (p.hp < p.maxHp){ p.hp = Math.min(p.maxHp, p.hp + (ps.heal||1)); addText(p.x,p.y-28,'+'+(ps.heal||1)+'❤','#8ff0a8'); addParticle(ps.x,ps.y,'#8ff0a8',5,30,2,0.4); } }
    }
    if (ps.auraEvery){
      ps.auraCd -= dt;
      if (ps.auraCd <= 0){ ps.auraCd = ps.auraEvery;
        const R = ps.auraR||90; addRing(ps.x,ps.y,R,'#ff8a4a',0.25); addParticle(ps.x,ps.y,'#ffb060',8,60,3,0.3);
        for(const e of game.enemies){ if(e.dead) continue; if(dist2(ps.x,ps.y,e.x,e.y) <= (R+e.r)*(R+e.r)){ e.burn=Math.max(e.burn||0, ps.burn||2); e.burnDps=Math.max(e.burnDps||0, ps.auraDmg||6); hitEnemy(e, dealDamage(ps.auraDmg||6,'magic'), 10, Math.atan2(e.y-ps.y,e.x-ps.x), 'magic', ps.auraDmg||6); } }
      }
    }
    if (ps.biteEvery){
      ps.biteCd -= dt;
      if (ps.biteCd <= 0){
        const target = nearestEnemy(ps.x,ps.y); const R = ps.biteR||120;
        if (target && dist2(ps.x,ps.y,target.x,target.y) <= (R+target.r)*(R+target.r)){
          ps.biteCd = ps.biteEvery;
          hitEnemy(target, dealDamage(ps.biteDmg||18,'physical'), 90, Math.atan2(target.y-ps.y,target.x-ps.x), 'physical');
          addParticle(target.x,target.y,'#d8d0c8',6,50,2,0.25); addText(target.x,target.y-14,'MORDIDA!','#f0e0c8');
        } else { ps.biteCd = 0.2; }
      }
    }
  }

  function update(dt){
    if (state!=='playing' || !game) return;
    const p = game.player;
    game.dt = dt;
    game.time += dt;
    p.anim += dt;
    p.iframes = Math.max(0, p.iframes-dt);
    p.hurtFlash = Math.max(0, p.hurtFlash-dt);
    if (p.swing) { p.swing.t -= dt; if (p.swing.t<=0) p.swing=null; }

    // dash timers
    input.dashCd = Math.max(0, input.dashCd - dt);
    input.dashTime = Math.max(0, input.dashTime - dt);
    dashBtn.classList.toggle('cooling', input.dashCd > 0);
    dashCdEl.textContent = input.dashCd > 0 ? (input.dashCd.toFixed(1) + 's') : 'PRONTO';

    // movement
    const mx = input.dashTime > 0 ? input.dashDx : input.moveX;
    const my = input.dashTime > 0 ? input.dashDy : input.moveY;
    const mag = Math.hypot(mx,my);
    if (mag > 0.01){
      const furySp = game.furyTimer > 0 ? (1 + game.furyStacks * (0.02 + 0.02 * (game.stats.killFury||1))) : 1;
      const sp = p.speed * game.stats.speedMult * furySp * (input.dashTime > 0 ? 3.4 : 1);
      const nx = p.x + (mx/mag) * sp * dt;
      const ny = p.y + (my/mag) * sp * dt;
      p.x = nx; resolveCollisions(p);
      p.y = ny; resolveCollisions(p);
      if (Math.abs(mx) > 0.01) p.facing = mx < 0 ? -1 : 1;
      if (input.dashTime > 0 || Math.random() < 0.16) addParticle(p.x, p.y+p.r*0.7, '#e8d8a0', input.dashTime>0?2:1, 25, 2, 0.22);
    }
    p.x = clamp(p.x, 20, WORLD.w-20);
    p.y = clamp(p.y, 20, WORLD.h-20);

    // regen
    if (game.stats.regen > 0 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + game.stats.regen*dt);

    // Efeitos agendados (eco, meteoros)
    for(let i=game.delayed.length-1;i>=0;i--){
      const d=game.delayed[i]; d.t -= dt;
      if (d.t<=0){ game.delayed.splice(i,1); d.fn(); }
    }
    for(let i=game.pendingMeteors.length-1;i>=0;i--){
      const m=game.pendingMeteors[i]; m.t -= dt;
      if (m.t <= 0){
        game.pendingMeteors.splice(i,1);
        addRing(m.x,m.y,m.r,'#ff8840',0.35);
        addParticle(m.x,m.y,'#ff9a40',16,140,4,0.45);
        AudioSys.sfx('hit');
        for(const e of game.enemies){
          if (e.dead) continue;
          if (dist2(m.x,m.y,e.x,e.y) <= (m.r+e.r)*(m.r+e.r)) hitEnemy(e, m.dmg, 80, Math.atan2(e.y-m.y,e.x-m.x), 'magic', m.burn);
        }
      }
    }
    for(let i=game.bolts.length-1;i>=0;i--){ game.bolts[i].life -= dt; if(game.bolts[i].life<=0) game.bolts.splice(i,1); }
    spawnWave(dt);
    updateWeapons(dt);
    ensureAxes();
    updateAxes(dt);
    updateProjectiles(dt);
    updateEnemyProjectiles(dt);
    updateEnemies(dt);
    updatePet(dt);
    updatePickups(dt);
    updateParticles(dt);
    checkLevelUp();

    // camera
    const vw = W / VIEW.zoom, vh = H / VIEW.zoom;
    cam.x = clamp(p.x - vw/2, 0, Math.max(0, WORLD.w - vw));
    cam.y = clamp(p.y - vh/2, 0, Math.max(0, WORLD.h - vh));

    // victory at 5:00 (or continue into endless)
    if (!game.endless && game.time >= game.duration){ endRun(true); return; }
    updateHud();
  }

  function updateHud(){
    if (!game) return;
    const p = game.player;
    $('hpFill').style.width = (p.hp/p.maxHp*100)+'%';
    $('hpText').textContent = `${Math.ceil(p.hp)}/${p.maxHp}`;
    const xpPct = Math.min(1, game.xp / game.xpNext)*100;
    $('xpFill').style.width = xpPct+'%';
    $('xpText').textContent = `Nv ${game.level}`;
    const remain = Math.max(0, game.duration - Math.floor(game.time));
    $('timeText').textContent = game.endless ? ('♾ ' + fmtTime(Math.floor(game.time))) : ('⏱ ' + fmtTime(remain === 0 ? Math.floor(game.time) : remain));
    $('killText').textContent = '💀 ' + game.kills;
    $('goldText').textContent = '🪙 ' + Math.floor(game.goldRun);
    const cls = CLASSES.find(c=>c.id===game.classId) || CLASSES[0];
    $('classPill').textContent = `${cls.icon} ${cls.name} • Nv ${game.level}`;
    const names = {sword:'🗡',arrow:'🏹',bolt:'⚡',fire:'🔥',axe:'🪓',dagger:'🔪',spear:'🔱',hammer:'🔨',nova:'💫',meteor:'☄️',boomerang:'🪃',lightning:'🌩'};
    const chips = Object.keys(game.weapons).filter(k=>game.weapons[k].level>0).map(k=>`<span class="wchip">${names[k]||'✦'}${game.weapons[k].level}</span>`).join('');
    if ($('weaponChips').dataset.cache !== chips){ $('weaponChips').dataset.cache = chips; $('weaponChips').innerHTML = chips; }
  }

  // ---------- Render ----------
  function clear(){ ctx.fillStyle='#2d4a26'; ctx.fillRect(0,0,W,H); }

  function drawBackground(){
    ctx.imageSmoothingEnabled = true;
    if (bgReady){
      // Fundo ÚNICO: uma única imagem cobre o mapa, SEM repetir e SEM espelhar.
      const scale = Math.max(WORLD.w / bgImage.width, WORLD.h / bgImage.height);
      const iw = bgImage.width * scale;
      const ih = bgImage.height * scale;
      const ox = (WORLD.w - iw) / 2;
      const oy = (WORLD.h - ih) / 2;
      const s = worldToScreen(ox, oy);
      ctx.drawImage(bgImage, s.x, s.y, iw * VIEW.zoom, ih * VIEW.zoom);
    } else {
      const t = SPRITES.ground;
      const s = 64 * VIEW.zoom;
      const ox = -((cam.x*VIEW.zoom) % s);
      const oy = -((cam.y*VIEW.zoom) % s);
      ctx.imageSmoothingEnabled = false;
      for(let x=ox-s; x<W+s; x+=s){
        for(let y=oy-s; y<H+s; y+=s){
          ctx.drawImage(t, x, y, s, s);
        }
      }
    }
    // world bounds hint
    ctx.strokeStyle='rgba(255,230,150,0.18)';
    ctx.lineWidth=2;
    ctx.strokeRect(-cam.x*VIEW.zoom, -cam.y*VIEW.zoom, WORLD.w*VIEW.zoom, WORLD.h*VIEW.zoom);
    ctx.imageSmoothingEnabled = false;
  }

  function worldToScreen(x,y){ return {x:(x-cam.x)*VIEW.zoom, y:(y-cam.y)*VIEW.zoom}; }

  function circleRectResolve(ent, o){
    const r = ent.r || 12;
    const cx = clamp(ent.x, o.x, o.x+o.w);
    const cy = clamp(ent.y, o.y, o.y+o.h);
    const dx = ent.x - cx, dy = ent.y - cy;
    const d2 = dx*dx + dy*dy;
    if (d2 < r*r){
      let d = Math.sqrt(d2) || 0.0001;
      let nx = dx/d, ny = dy/d;
      if (d === 0.0001){
        // center inside rect; push out shortest axis
        const left = Math.abs(ent.x - o.x), right=Math.abs(o.x+o.w-ent.x);
        const top=Math.abs(ent.y-o.y), bottom=Math.abs(o.y+o.h-ent.y);
        const m = Math.min(left,right,top,bottom);
        if (m===left){ nx=-1; ny=0; d=r-left; }
        else if(m===right){ nx=1; ny=0; d=r-right; }
        else if(m===top){ nx=0; ny=-1; d=r-top; }
        else { nx=0; ny=1; d=r-bottom; }
      }
      const push = (r - d);
      ent.x += nx*push;
      ent.y += ny*push;
      return true;
    }
    return false;
  }
  function resolveCollisions(ent){
    for(const o of obstacles){ circleRectResolve(ent,o); }
  }

  function drawShadow(x,y,r){
    ctx.fillStyle='rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(x, y+r*0.6, r*0.9, r*0.45, 0, 0, Math.PI*2); ctx.fill();
  }

  function drawPet(){
    const p = game.player; const ps = game.petState; if(!ps || !game.petId || game.petId==='none') return;
    const bob = Math.sin((ps.anim||0)*4)*2;
    const s = worldToScreen(ps.x, ps.y + bob);
    const sc = Math.max(2, VIEW.charScale*VIEW.zoom*0.65);
    ctx.save(); ctx.translate(s.x,s.y);
    ctx.fillStyle='rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(0,10*sc/3,6*sc/3,3*sc/3,0,0,Math.PI*2); ctx.fill();
    const id = game.petId;
    const P = (x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(Math.round(x*sc/3),Math.round(y*sc/3),Math.ceil(w*sc/3),Math.ceil(h*sc/3));};
    const pal = {
      dragao:{b:'#5ab85a',d:'#2f7a35',B:'#f0a040'}, lobo:{b:'#9aa0a8',d:'#5a6068',B:'#eef0f4'},
      fada:{b:'#d8a8f0',d:'#8a58b8',B:'#fff4a8'}, coruja:{b:'#a07a50',d:'#6a4a2a',B:'#f4e8c8'},
      morcego:{b:'#7a5a8a',d:'#4a2f5a',B:'#d8a0a0'}, tartaruga:{b:'#6a9a5a',d:'#3a6a35',B:'#8a6a4a'},
    }[id] || {b:'#aaa',d:'#666',B:'#fff'};
    if(id==='dragao'){ P(-4,-6,8,6,pal.b); P(-3,-9,6,4,pal.b); P(-2,-8,2,1,'#fff'); P(2,-8,2,1,'#fff'); P(-2,-8,1,1,'#1b1614'); P(3,-8,1,1,'#1b1614'); P(-6,-4,2,2,pal.B); P(4,-4,2,2,pal.B); P(-1,-3,2,2,pal.d); P(-8,-8,3,2,pal.B); P(5,-8,3,2,pal.B); }
    else if(id==='lobo'){ P(-5,-5,10,6,pal.b); P(-4,-8,8,4,pal.b); P(-5,-10,2,3,pal.b); P(3,-10,2,3,pal.b); P(-3,-7,2,1,'#fff'); P(2,-7,2,1,'#fff'); P(-2,-7,1,1,'#1b1614'); P(3,-7,1,1,'#1b1614'); P(-1,-5,2,1,'#1b1614'); P(-6,0,2,3,pal.d); P(4,0,2,3,pal.d); }
    else if(id==='fada'){ P(-3,-7,6,6,'#f2d0c8'); P(-2,-9,4,3,'#f0d060'); P(-1,-8,1,1,'#1b1614'); P(2,-8,1,1,'#1b1614'); P(-6,-6,3,4,pal.b); P(3,-6,3,4,pal.b); P(-5,-5,2,2,pal.B); P(3,-5,2,2,pal.B); P(0,-3,1,2,'#f2d0c8'); }
    else if(id==='coruja'){ P(-4,-7,8,8,pal.b); P(-3,-9,6,3,pal.b); P(-3,-7,2,2,'#fff'); P(1,-7,2,2,'#fff'); P(-2,-6,1,1,'#1b1614'); P(2,-6,1,1,'#1b1614'); P(-1,-5,2,2,'#f0c050'); P(-6,-4,2,4,pal.d); P(4,-4,2,4,pal.d); }
    else if(id==='morcego'){ P(-4,-5,8,5,pal.b); P(-3,-8,6,4,pal.b); P(-2,-7,1,1,'#ff8080'); P(2,-7,1,1,'#ff8080'); P(-9,-6,5,3,pal.d); P(4,-6,5,3,pal.d); P(-1,-4,1,2,'#f0d0d0'); P(1,-4,1,2,'#f0d0d0'); }
    else if(id==='tartaruga'){ P(-5,-4,10,6,pal.B); P(-4,-6,8,3,pal.B); P(-6,-2,2,2,pal.b); P(4,-2,2,2,pal.b); P(-4,-8,3,3,pal.b); P(-3,-7,1,1,'#1b1614'); }
    ctx.restore();
  }

  function drawPlayer(){
    const p = game.player;
    const s = worldToScreen(p.x,p.y);
    const sc = VIEW.charScale * VIEW.zoom;
    const moving = Math.hypot(input.moveX,input.moveY) > 0.05;
    const frame = moving ? (1 + (Math.floor(p.anim*8) % 2)) : 0;
    const spr = (SPRITES.heroes[game.heroId] || SPRITES.heroes.cavaleiro)[frame] || SPRITES.heroes.cavaleiro[0];
    const w = spr.width, h = spr.height;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.fillStyle='rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(0, 12*sc, 13*sc, 5*sc, 0, 0, Math.PI*2); ctx.fill();
    if (p.hurtFlash>0 && Math.floor(p.anim*30)%2===0) ctx.globalAlpha = 0.45;
    ctx.scale(p.facing*sc, sc);
    ctx.drawImage(spr, -w/2, -h/2 - 6);
    ctx.restore();

    if (p.swing){
      const sw = p.swing;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.scale(VIEW.zoom, VIEW.zoom);
      ctx.strokeStyle='rgba(255,220,120,0.32)';
      ctx.lineWidth=12;
      ctx.beginPath(); ctx.arc(0,0, sw.range*0.62, sw.dir - sw.arc/2, sw.dir + sw.arc/2); ctx.stroke();
      ctx.strokeStyle='rgba(255,248,215,0.9)';
      ctx.lineWidth=4;
      ctx.beginPath(); ctx.arc(0,0, sw.range*0.84, sw.dir - sw.arc/2, sw.dir + sw.arc/2); ctx.stroke();
      ctx.restore();
    }
  }

  function drawEnemies(){
    const zs = VIEW.enemyScale * VIEW.zoom;
    for(const e of game.enemies){
      const s = worldToScreen(e.x,e.y);
      const size = e.r*2.4*zs;
      if (s.x < -size || s.y<-size || s.x>W+size || s.y>H+size) continue;
      const spr = SPRITES.enemies[e.type];
      ctx.save();
      ctx.translate(s.x,s.y);
      ctx.fillStyle='rgba(0,0,0,0.22)';
      ctx.beginPath(); ctx.ellipse(0, e.r*0.8*zs, e.r*0.95*zs, e.r*0.42*zs, 0,0,Math.PI*2); ctx.fill();
      const bob = Math.sin(e.anim*7 + e.x*0.01)*1.5*VIEW.zoom;
      if (e.elite) { ctx.shadowColor='#ffd060'; ctx.shadowBlur=10; }
      if (spr) ctx.drawImage(spr, -size/2, -size/2 - 4*zs + bob, size, size);
      else { ctx.fillStyle = ENEMY_DEFS[e.type].color; ctx.beginPath(); ctx.arc(0,0,e.r*zs,0,Math.PI*2); ctx.fill(); }
      if (e.hitFlash>0){
        ctx.shadowBlur=0;
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = '#fff4d0';
        ctx.beginPath(); ctx.arc(0,0,e.r*zs*0.95,0,Math.PI*2); ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (e.burn>0){
        ctx.shadowBlur=0;
        ctx.globalAlpha = 0.45 + Math.sin(e.anim*20)*0.15;
        ctx.fillStyle = '#ff7830';
        ctx.beginPath(); ctx.arc(0,0,e.r*zs*0.9,0,Math.PI*2); ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      if (e.elite || e.hp < e.maxHp){
        const bw = size*0.9;
        const by = s.y - size*0.62 - 6;
        ctx.fillStyle='#2a1a18'; ctx.fillRect(s.x-bw/2, by, bw, 5);
        ctx.fillStyle='#e85a4a'; ctx.fillRect(s.x-bw/2, by, bw*clamp(e.hp/e.maxHp,0,1), 5);
        if (e.elite){ ctx.strokeStyle='#ffd060'; ctx.lineWidth=1; ctx.strokeRect(s.x-bw/2, by, bw, 5); }
      }
    }
  }

  function drawProjectiles(){
    const ps = VIEW.projScale * VIEW.zoom;
    for(const p of game.projs){
      const s = worldToScreen(p.x,p.y);
      if (s.x<-30||s.y<-30||s.x>W+30||s.y>H+30) continue;
      const spr = SPRITES.proj[p.kind] || SPRITES.proj.orb;
      ctx.save();
      ctx.translate(s.x,s.y);
      ctx.rotate(Math.atan2(p.vy,p.vx));
      ctx.scale(ps, ps);
      if (p.kind==='boomerang'){
        ctx.rotate((p.age||0)*18);
        ctx.fillStyle='#f0e0a0'; ctx.shadowColor='#ffd060'; ctx.shadowBlur=6;
        ctx.beginPath(); ctx.moveTo(-10,-2); ctx.lineTo(2,-6); ctx.lineTo(10,0); ctx.lineTo(2,6); ctx.lineTo(-10,2); ctx.lineTo(-3,0); ctx.closePath(); ctx.fill();
        ctx.fillStyle='#8a6a3a'; ctx.fillRect(-3,-2,4,4);
      } else {
        if (p.kind==='fire' || p.kind==='bolt' || p.kind==='orb'){
          ctx.shadowColor = p.kind==='fire' ? '#ff9030' : '#8fd7ff';
          ctx.shadowBlur = 5;
        }
        ctx.drawImage(spr, -spr.width/2, -spr.height/2);
      }
      ctx.restore();
    }
    for(const b of game.enemyProjs){
      const s = worldToScreen(b.x,b.y);
      const spr = SPRITES.proj.enemy;
      const w=spr.width*ps, h=spr.height*ps;
      ctx.drawImage(spr, s.x-w/2, s.y-h/2, w, h);
    }
  }

  function drawAxes(){
    if (!game.axes) return;
    const sc = VIEW.zoom;
    for(const ax of game.axes){
      const s = worldToScreen(ax.x,ax.y);
      ctx.save(); ctx.translate(s.x,s.y); ctx.rotate(ax.angle*2); ctx.scale(sc,sc);
      ctx.fillStyle='#8a6a3a'; ctx.fillRect(-2,-9,4,18);
      ctx.fillStyle='#b8c4da'; ctx.fillRect(-9,-4,18,8);
      ctx.fillStyle='#e8eef8'; ctx.fillRect(-12,-6,6,12);
      ctx.restore();
    }
  }

  function drawMagnets(){
    const sc = VIEW.pickupScale * 1.2 * VIEW.zoom;
    for(const m of game.magnets){
      const s = worldToScreen(m.x,m.y);
      const spr = SPRITES.magnet;
      const w=spr.width*sc, h=spr.height*sc;
      const bob = Math.sin(m.anim*5)*3*VIEW.zoom;
      ctx.save();
      ctx.shadowColor='#8fd7ff'; ctx.shadowBlur=12;
      ctx.drawImage(spr, s.x-w/2, s.y-h/2+bob, w, h);
      ctx.restore();
      ctx.globalAlpha = 0.5 + Math.sin(m.anim*6)*0.2;
      ctx.strokeStyle='#8fd7ff'; ctx.lineWidth=2;
      ctx.beginPath(); ctx.arc(s.x,s.y+bob, w*0.85, 0, Math.PI*2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  function drawSpellFX(){
    const sc = VIEW.zoom;
    // Telegrafia dos meteoros
    for(const m of game.pendingMeteors){
      const s = worldToScreen(m.x,m.y);
      const r = m.r * sc;
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = '#ff7030';
      ctx.beginPath(); ctx.arc(s.x,s.y,r*(0.4 + 0.6*(1-Math.max(0,m.t)/0.6)),0,Math.PI*2); ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = '#ffd070'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(s.x,s.y,r,0,Math.PI*2); ctx.stroke();
      ctx.restore();
    }
    // Raios
    for(const b of game.bolts){
      const a = worldToScreen(b.x1,b.y1), c = worldToScreen(b.x2,b.y2);
      ctx.save();
      ctx.globalAlpha = Math.max(0, b.life/b.max);
      ctx.strokeStyle = '#b8e8ff'; ctx.shadowColor='#6cc8ff'; ctx.shadowBlur=10; ctx.lineWidth=3;
      ctx.beginPath(); ctx.moveTo(a.x,a.y);
      const segs=5;
      for(let i=1;i<segs;i++){
        const t=i/segs;
        ctx.lineTo(a.x+(c.x-a.x)*t + rand(-9,9)*sc, a.y+(c.y-a.y)*t);
      }
      ctx.lineTo(c.x,c.y); ctx.stroke();
      ctx.restore();
    }
  }

  function drawMagnetArrow(){
    if (!game.magnets.length) return;
    const m = game.magnets[0];
    const s = worldToScreen(m.x,m.y);
    const margin = 30;
    const inside = s.x>margin && s.x<W-margin && s.y>margin && s.y<H-margin;
    let ax, ay, ang;
    if (inside){
      ax = s.x; ay = s.y - 34 + Math.sin(m.anim*6)*3; ang = Math.PI/2; // aponta para baixo, pro ímã
    } else {
      const cx=W/2, cy=H/2;
      const dx=s.x-cx, dy=s.y-cy;
      ang = Math.atan2(dy,dx);
      const maxX = W/2 - margin, maxY = H/2 - margin;
      const tx = Math.abs(dx)>0.001 ? maxX/Math.abs(dx) : Infinity;
      const ty = Math.abs(dy)>0.001 ? maxY/Math.abs(dy) : Infinity;
      const t = Math.min(tx,ty);
      ax = cx + dx*t; ay = cy + dy*t;
    }
    ctx.save();
    ctx.translate(ax,ay);
    ctx.rotate(ang);
    ctx.fillStyle='#8fd7ff'; ctx.shadowColor='#8fd7ff'; ctx.shadowBlur=8;
    ctx.beginPath(); ctx.moveTo(11,0); ctx.lineTo(-7,-7); ctx.lineTo(-3,0); ctx.lineTo(-7,7); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.font='bold 10px Georgia'; ctx.textAlign='center';
    ctx.fillStyle='#b8f0ff';
    ctx.fillText('ÍMÃ', ax, ay + (inside ? -14 : -14));
  }

  function drawPickups(){
    const sc = VIEW.pickupScale * VIEW.zoom;
    const iw = SPRITES.xp.width*sc, ih = SPRITES.xp.height*sc;
    for(const o of game.orbs){
      const s = worldToScreen(o.x,o.y);
      const bob = Math.sin(game.time*6 + o.x)*2*VIEW.zoom;
      ctx.drawImage(SPRITES.xp, s.x-iw/2, s.y-ih/2+bob, iw, ih);
    }
    const cw = SPRITES.coin.width*sc, ch = SPRITES.coin.height*sc;
    for(const c of game.coins){
      const s = worldToScreen(c.x,c.y);
      const bob = Math.sin(game.time*6 + c.x)*2*VIEW.zoom;
      ctx.drawImage(SPRITES.coin, s.x-cw/2, s.y-ch/2+bob, cw, ch);
    }
    drawChests();
  }

  function drawRings(){
    for(const r of game.rings){
      const s = worldToScreen(r.x,r.y);
      const t = 1 - r.life/r.max;
      const rad = r.maxR * (0.25 + 0.75*t) * VIEW.zoom;
      ctx.globalAlpha = Math.max(0, r.life/r.max) * 0.75;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3 * VIEW.zoom;
      ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, Math.PI*2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawBossBar(){
    const boss = game.enemies.find(e=>e.boss && !e.dead);
    if (!boss) return;
    const bw = Math.min(W-70, 260), x = (W-bw)/2, y = 118;
    ctx.fillStyle='rgba(20,12,12,0.72)'; ctx.fillRect(x-2,y-2,bw+4,18);
    ctx.fillStyle='#4a2028'; ctx.fillRect(x,y,bw,14);
    ctx.fillStyle='#e85a4a'; ctx.fillRect(x,y,bw*clamp(boss.hp/boss.maxHp,0,1),14);
    ctx.strokeStyle='#f0c060'; ctx.lineWidth=1.5; ctx.strokeRect(x-2,y-2,bw+4,18);
    ctx.font='bold 11px Georgia'; ctx.textAlign='center'; ctx.fillStyle='#ffe8c0';
    ctx.fillText('LORDE DAS HORDAS', W/2, y-6);
  }

  function drawParticles(){
    const sc = VIEW.zoom;
    for(const p of game.particles){
      const s = worldToScreen(p.x,p.y);
      ctx.globalAlpha = Math.max(0, p.life/p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(s.x, s.y, Math.max(1,p.size*sc), Math.max(1,p.size*sc));
    }
    ctx.globalAlpha = 1;
    ctx.font = 'bold 15px Georgia';
    ctx.textAlign='center';
    for(const t of game.texts){
      const s = worldToScreen(t.x,t.y);
      ctx.globalAlpha = Math.max(0, t.life/0.8);
      ctx.lineWidth=3; ctx.strokeStyle='rgba(0,0,0,0.65)';
      ctx.strokeText(t.text, s.x, s.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, s.x, s.y);
    }
    ctx.globalAlpha = 1;
  }

  function render(){
    clear();
    if (!game) {
      // menu background
      if (bgReady) {
        ctx.imageSmoothingEnabled = true;
        const scale = Math.max(W/bgImage.width, H/bgImage.height)*1.05;
        const iw=bgImage.width*scale, ih=bgImage.height*scale;
        ctx.drawImage(bgImage,(W-iw)/2,(H-ih)/2,iw,ih);
        ctx.fillStyle='rgba(16,24,12,0.42)'; ctx.fillRect(0,0,W,H);
        ctx.imageSmoothingEnabled = false;
      }
      return;
    }
    drawBackground();
    drawPickups();
    drawMagnets();
    drawRings();
    drawAxes();
    drawEnemies();
    drawPet();
    drawPlayer();
    drawProjectiles();
    drawSpellFX();
    drawParticles();
    drawBossBar();
    drawMagnetArrow();

    // vignette suave
    const g = ctx.createRadialGradient(W/2,H/2, Math.min(W,H)*0.22, W/2,H/2, Math.max(W,H)*0.72);
    g.addColorStop(0,'rgba(0,0,0,0)');
    g.addColorStop(1,'rgba(0,0,0,0.28)');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
  }

  // ---------- Main loop / wiring ----------
  function loop(t){
    requestAnimationFrame(loop);
    if (!lastT) { lastT=t; render(); return; }
    const dt = Math.min(0.05, (t-lastT)/1000);
    lastT = t;
    // fixed-ish step for stability
    acc += dt;
    let steps=0;
    while(acc >= STEP && steps < 5){ update(STEP); acc -= STEP; steps++; }
    if (steps===0 && state==='playing') { /* small frame */ }
    render();
  }

  function bindUI(){
    // prevent context menu
    window.addEventListener('contextmenu', e=>e.preventDefault());
    const clickSfx = ()=>{ AudioSys.init(); AudioSys.resume(); AudioSys.sfx('click'); };
    $('playBtn').addEventListener('click', ()=>{
      clickSfx();
      // clique é gesto do usuário: navegador libera a tela cheia sem bloquear
      if (save.options.fullscreen !== false) enterFullscreen();
      renderClassSelect(); showOverlay(classScreen);
    });
    $('upgradesBtn').addEventListener('click', ()=>{ clickSfx(); renderUpgradesScreen(); showOverlay(upgradesScreen); });
    $('skillsBtn').addEventListener('click', ()=>{ clickSfx(); renderSkillScreen(); showOverlay(skillScreen); });
    $('petsBtn').addEventListener('click', ()=>{ clickSfx(); renderPetsScreen(); showOverlay(petsScreen); });
    $('heroesBtn').addEventListener('click', ()=>{ clickSfx(); renderHeroesScreen(); showOverlay(heroesScreen); });
    $('rankBtn').addEventListener('click', ()=>{ clickSfx(); openRank(menuEl); });
    $('accountTopBtn').addEventListener('click', ()=>{ clickSfx(); openRank(menuEl); });
    $('pauseAccountBtn').addEventListener('click', ()=>{ clickSfx(); openRank(pauseScreen); });
    $('goAccountBtn').addEventListener('click', ()=>{ clickSfx(); openRank(gameOverEl); });
    $('optionsBtn').addEventListener('click', ()=>{ clickSfx(); renderOptions(); showOverlay(optionsScreen); });
    $('loginBtn').addEventListener('click', async ()=>{
      clickSfx();
      const email = ($('accountEmail').value||'').trim();
      const name = ($('accountName').value||'').trim().slice(0,18);
      save.account.name = name; persist();
      if(!email){ $('rankMsg').textContent = 'Digite seu e-mail para receber o link mágico de login.'; return; }
      $('rankMsg').textContent = 'Enviando link mágico...';
      try{ await signInMagic(email); $('rankMsg').textContent = 'Link enviado! Abra seu e-mail neste celular e clique para entrar. Depois volte aqui que o progresso sincroniza.'; }
      catch(e){ $('rankMsg').textContent = 'Falha no login: ' + (e.message||e); }
    });
    $('logoutBtn').addEventListener('click', async ()=>{ clickSfx(); await signOut(); $('rankMsg').textContent='Você saiu.'; refreshAccountMenu(); renderRankScreen(); });
    $('refreshRankBtn').addEventListener('click', ()=>{ clickSfx(); renderRankScreen(); });
    $('accountName').addEventListener('change', ()=>{ save.account.name = ($('accountName').value||'').trim().slice(0,18); persist(); syncCloud(); });
    document.querySelectorAll('.back-btn').forEach(b=>b.addEventListener('click', ()=>{
      clickSfx();
      if(b.id==='rankBackBtn' && rankReturnEl){ const back = rankReturnEl; rankReturnEl=null; showOverlay(back); syncMenuStats(); return; }
      rankReturnEl = null;
      showOverlay(menuEl); syncMenuStats();
    }));
    dashBtn.addEventListener('pointerdown', (e)=>{ e.preventDefault(); e.stopPropagation(); triggerDash(); });
    $('pauseBtn').addEventListener('click', ()=>{ clickSfx(); pauseGame(); });
    $('resumeBtn').addEventListener('click', ()=>{ clickSfx(); resumeGame(); });
    $('treeBtn').addEventListener('click', ()=>{ clickSfx(); renderTree(); showOverlay(treeScreen); });
    $('treeBack').addEventListener('click', ()=>{ clickSfx(); showOverlay(pauseScreen); });
    $('quitBtn').addEventListener('click', ()=>{ clickSfx(); quitToMenu(); });
    $('retryBtn').addEventListener('click', ()=>{ clickSfx(); if (save.options.fullscreen !== false) enterFullscreen(); renderClassSelect(); showOverlay(classScreen); });
    $('goMenuBtn').addEventListener('click', ()=>{ clickSfx(); quitToMenu(); });
    $('endlessBtn').addEventListener('click', ()=>{ clickSfx(); startEndless(); });

    $('toggleSfx').addEventListener('click', ()=>{ AudioSys.init(); AudioSys.resume(); AudioSys.setSfx(!AudioSys.sfxOn); renderOptions(); AudioSys.sfx('click'); });
    $('toggleMusic').addEventListener('click', ()=>{ AudioSys.init(); AudioSys.resume(); AudioSys.setMusic(!AudioSys.musicOn); renderOptions(); AudioSys.sfx('click'); });
    $('toggleFullscreen').addEventListener('click', ()=>{
      clickSfx();
      save.options.fullscreen = save.options.fullscreen === false;
      persist(); syncCloud(); renderOptions();
      if (save.options.fullscreen) enterFullscreen(); else exitFullscreen();
    });
    document.addEventListener('fullscreenchange', ()=>{ renderOptions(); setTimeout(resize, 120); });
    document.addEventListener('webkitfullscreenchange', ()=>{ renderOptions(); setTimeout(resize, 120); });
    $('resetSave').addEventListener('click', ()=>{
      if (confirm('Apagar todo o progresso?')){ localStorage.removeItem(SAVE_KEY); save = loadSave(); AudioSys.sfx('click'); renderOptions(); syncMenuStats(); renderUpgradesScreen(); renderSkillScreen(); renderPetsScreen(); renderHeroesScreen(); syncCloud(); }
    });

    // unlock audio no primeiro toque
    const unlock = ()=>{
      AudioSys.init(); AudioSys.resume();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('touchstart', unlock);
      window.removeEventListener('click', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('touchstart', unlock);
    window.addEventListener('click', unlock);
  }

  async function initAccount(){
    try{
      await refreshSession();
      refreshAccountMenu();
      if(currentUser){
        const res = await pullCloudSave();
        refreshAccountMenu();
        syncMenuStats();
        // se puxou progresso da nuvem, reflete na tela
        if(res && res.status==='pulled'){ console.log('Progresso restaurado da nuvem'); }
      }
      // se voltou pelo link mágico, o Supabase atualiza a sessão
      if(supa && supa.auth && supa.auth.onAuthStateChange){
        supa.auth.onAuthStateChange(async (_ev, session)=>{
          currentUser = session ? session.user : null;
          refreshAccountMenu();
          if(currentUser){ await pullCloudSave(); syncMenuStats(); refreshAccountMenu(); renderPetsScreen(); renderUpgradesScreen(); renderHeroesScreen(); }
        });
      }
    }catch(e){ console.warn('initAccount', e); }
  }

  function init(){
    // load options
    AudioSys.sfxOn = !!save.options.sfx;
    AudioSys.musicOn = !!save.options.music;
    tryLoadBg();
    bindUI();
    syncMenuStats();
    renderOptions();
    showOverlay(menuEl);
    initAccount();
    requestAnimationFrame(loop);
  }

  init();
})();
