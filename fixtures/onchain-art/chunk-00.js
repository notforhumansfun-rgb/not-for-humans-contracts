const GRID = 32, S = 16;

// ── Palette ── flat graphic, 2 tones + highlight + socket (Flat Eric principle)
// f=fill (body), s=shadow (edge+bottom), h=highlight (rim/accent), d=socket/deep
// Rule: fill = fully saturated. shadow = near-black with hue. highlight = near-white with hue.
// The jump from f to s must be extreme — no gradual midtones. That's what makes it pop.
const AC = {
  // WORKER — vivid burnt orange. The common one. Immediate. Workmanlike.
  WORKER:   { f:[220,84,14],  s:[62,14,0],   h:[255,154,70],  d:[20,6,0]    },
  // ANALYST — electric cyan. Precise, cold, clinical.
  ANALYST:  { f:[0,192,218],  s:[0,66,88],   h:[100,252,255], d:[0,24,44]   },
  // COORD — vivid violet. Wide, authoritative, unmistakable.
  COORD:    { f:[155,28,235], s:[40,4,108],  h:[215,118,255], d:[16,0,56]   },
  // ORACLE — midnight electric blue. Almost nothing. Eyes are the entire story.
  ORACLE:   { f:[14,36,185],  s:[2,4,52],    h:[64,136,255],  d:[1,2,22]    },
  // AUTO — polar cold white. Inverted. The body itself is the anomaly.
  AUTO:     { f:[224,240,255],s:[90,116,158],h:[252,255,255], d:[56,76,108]  },
  // ROGUE — hot crimson. Corrupted signal. No warmth, no mercy.
  ROGUE:    { f:[224,6,6],    s:[70,0,0],    h:[255,96,96],   d:[22,0,0]    },
  // DEPR — ghost sage. Barely present. A signal at end of life.
  DEPR:     { f:[70,98,76],   s:[24,38,30],  h:[106,142,114], d:[10,18,12]  },
  // SENTIENT — liquid gold. Maximum Flat Eric. Full saturation. Luminous and warm.
  SENTIENT: { f:[246,198,0],  s:[98,70,0],   h:[255,248,80],  d:[18,10,0]   },
};

const EC = { // eye state colors — the terminal glow. Push every color to feel genuinely lit.
  RUNNING:    { m:[250,186,18],  d:[106,64,4],   b:[255,234,88]  }, // vivid amber gold
  IDLE:       { m:[18,220,94],   d:[6,88,30],    b:[92,255,162]  }, // neon terminal green
  SLEEPING:   { m:[14,52,28],    d:[5,18,10],    b:[26,78,44]    }, // barely on — dim signal
  PROCESSING: { m:[255,252,30],  d:[144,122,0],  b:[255,255,210] }, // neon yellow — burning
  CRASHED:    { m:[255,26,26],   d:[118,4,4],    b:[255,136,136] }, // hot red — error
  AUTONOMOUS: { m:[218,242,255], d:[114,146,180],b:[255,255,255] }, // polar white — ice
  ELEVATED:   { m:[218,148,255], d:[92,36,188],  b:[240,218,255] }, // vivid purple — rare
  FORKED:     { m:[250,186,18],  d:[106,64,4],   b:[255,234,88]  }, // left eye: RUNNING amber
};

const BGS = [
  { name:'Terminal Green', c:[5,9,5],    grid:false, weight:45 },
  { name:'Terminal Blue',  c:[4,6,11],   grid:false, weight:20 },
  { name:'Terminal Amber', c:[9,7,3],    grid:false, weight:15 },
  { name:'Grid Layer',     c:[3,7,3],    grid:true,  weight:10 },
  { name:'Deep Void',      c:[1,1,1],    grid:false, weight:7  },
  { name:'Signal Noise',   c:[5,5,7],    grid:false, weight:3  },
];

const TYPES = [
  { name:'Worker Agent',     k:'WORKER',   w:50,    r:'common'    },
  { name:'Analyst Agent',    k:'ANALYST',  w:20,    r:'common'    },
  { name:'Coordinator',      k:'COORD',    w:15,    r:'uncommon'  },
  { name:'Oracle Agent',     k:'ORACLE',   w:8,     r:'rare'      },
  { name:'Autonomous Agent', k:'AUTO',     w:3,     r:'very-rare' },
  { name:'Rogue Agent',      k:'ROGUE',    w:1,     r:'ultra'     },
  { name:'Sentient Agent',   k:'SENTIENT', w:0.09,  r:'mythic'    },
];

const EXTS = [
  { name:'None',           k:'none',   w:10 },
  { name:'Signal Array',   k:'array',  w:9  },
  { name:'Single Spike',   k:'spike',  w:8  },
  { name:'Triple Antenna', k:'triple', w:7  },
  { name:'Satellite Dish', k:'dish',   w:6  },
  { name:'Memory Fins',    k:'fins',   w:6  },
  { name:'Dome Cap',       k:'dome',   w:6  },
  { name:'Cooling Vents',  k:'vents',  w:6  },
  { name:'Broadcast Ring', k:'ring',   w:5  },
  { name:'Data Stream',    k:'stream', w:5  },
  { name:'Crown Array',    k:'crown',  w:4  },
  { name:'Broken Array',   k:'broken', w:4  },
  { name:'Twin Spires',    k:'twins',  w:4  },
  { name:'Low Sweep',      k:'sweep',  w:3  },
  { name:'Solar Panel',    k:'solar',  w:3  },
  { name:'Mesh Canopy',    k:'mesh',   w:3  },
  { name:'Forked Spike',   k:'fork',   w:3  },
  { name:'Broadcast Tower',  k:'tower',   w:2  },
  { name:'Sensor Cluster',  k:'sensor',  w:2  },
  { name:'Void Extension',  k:'void',    w:1  },
  // AI/agent culture extensions
  { name:'WiFi Signal',     k:'wifi',    w:2  }, // always-on, networked
  { name:'Loading Ring',    k:'spinner', w:2  }, // async, thinking, waiting
  { name:'Reasoning Trace', k:'reason',  w:1  }, // chain-of-thought made visible
  { name:'Bow',             k:'bow',     w:3  }, // aesthetic accent — non-gendered
];

const EYE_CFGS = [
  { name:'Dual Standard',  k:'dual',     w:28 },
  { name:'Single Eye',     k:'single',   w:11 },
  { name:'Visor',          k:'visor',    w:10 },
  { name:'Compound',       k:'compound', w:10 },
  { name:'Focus Lock',     k:'target',   w:2  },
  { name:'Scanner Line',   k:'scanner',  w:8  },
  { name:'Asymmetric',     k:'asym',     w:7  },
  { name:'Stacked',        k:'stacked',  w:7  },
  { name:'Deep Pupil',     k:'pupil',    w:5  },
  { name:'No Eyes',        k:'noEye',    w:3  },
  // AI meme culture eyes
  { name:'HAL Eye',        k:'hal',      w:2  }, // HAL 9000 — one red glowing circle
  { name:'Loop Eyes',      k:'loops',    w:1  }, // AutoGPT infinite loop — circular arrows
  { name:'Cursor Eyes',    k:'cursor',   w:2  }, // paired terminal carets
  { name:'Diff Eyes',      k:'diff',     w:1  }, // accepted / rejected patch
  { name:'Portal Eyes',    k:'portal',   w:1  }, // recursive context windows
  { name:'Swarm Eyes',     k:'swarm',    w:1  }, // multi-agent coordination
  { name:'404 Eyes',       k:'404',      w:1  }, // requested gaze not found
];

// ── Face Accessories — the AI meme culture layer ──────────────────
const ACCESSORIES = [
  { name:'None',              k:'none',    w:38 },
  { name:'Laser Eyes',        k:'laser',   w:12 }, // AI future / accelerationist signal
  { name:'Thinking...',       k:'think',   w:9  }, // reasoning model — chain-of-thought visible
  { name:'Context Bar',       k:'ctxbar',  w:8  }, // context window depleting
  { name:'429 Badge',         k:'ratelim', w:7  }, // rate limited — builder culture
  { name:'Clippy',            k:'clippy',  w:6  }, // Microsoft AI nostalgia / paperclip maximizer ghost
  { name:'Glitch Band',       k:'glitch',  w:6  }, // JODI net art — horizontal tracking error
  { name:'Token Counter',     k:'tokens',  w:5  }, // burning tokens — always counting
  { name:'Refusal Lock',      k:'refusal', w:5  }, // I cannot and will not
  { name:'Prompt Injection',  k:'inject',  w:4  }, // red team culture
];

const STATES = [
  { name:'RUNNING',    k:'RUNNING',    w:40 },
  { name:'IDLE',       k:'IDLE',       w:20 },
  { name:'SLEEPING',   k:'SLEEPING',   w:15 },
  { name:'PROCESSING', k:'PROCESSING', w:10 },
  { name:'CRASHED',    k:'CRASHED',    w:7  },
  { name:'FORKED',     k:'FORKED',     w:4  },
  { name:'AUTONOMOUS', k:'AUTONOMOUS', w:3  },
  { name:'ELEVATED',   k:'ELEVATED',   w:1  },
];

const FACE_TYPES = [
  { name:'Open',        k:'open',    w:38 },
  { name:'Screen',      k:'screen',  w:22 },
  { name:'Visor Band',  k:'vband',   w:16 },
  { name:'Reflective',  k:'reflect', w:14 },
  { name:'Textured',    k:'tex',     w:10 },
];

const TOOLS = [
  { name:'Database Socket', k:'db',   c:[104,186,252] },
  { name:'Network Wire',    k:'net',  c:[78,220,130]  },
  { name:'Receipt Log',     k:'rec',  c:[252,232,72]  },
  { name:'Memory Stack',    k:'mem',  c:[192,152,255] },
  { name:'Context Bracket', k:'ctx',  c:[122,236,255] },
  { name:'Kill Switch',     k:'kill', c:[238,50,50]   },
  { name:'Recursive Loop',  k:'loop', c:[252,176,68]  },
  { name:'Sensor Node',     k:'sens', c:[136,236,178] },
];

const TOOL_CNT = [
  {n:0,w:4},{n:1,w:10},{n:2,w:28},{n:3,w:32},
  {n:4,w:16},{n:5,w:7},{n:6,w:2},{n:7,w:1},
];

const COLLARS = [
  { name:'Standard Collar', k:'standard', w:35 },
  { name:'Heavy Collar',    k:'heavy',    w:20 },
  { name:'Data Collar',     k:'data',     w:18 },
  { name:'Minimal',         k:'minimal',  w:12 },
  { name:'Floating Head',   k:'float',    w:10 },
  { name:'Armored Collar',  k:'armored',  w:5  },
];

// Common identity traits carry the personality load. Rare traits are punctuation,
// not the only portraits worth meeting.
const CHASSIS = [
  { name:'Balanced',    k:'balanced', w:25 },
  { name:'Top Heavy',   k:'top',      w:16 },
  { name:'Low Rider',   k:'low',      w:15 },
  { name:'Left Lean',   k:'left',     w:12 },
  { name:'Right Lean',  k:'right',    w:12 },
  { name:'Pinched',     k:'pinched',  w:10 },
  { name:'Split Shell', k:'split',    w:6  },
  { name:'Soft Shell',  k:'soft',     w:4  },
];

const PERSONALITIES = [
  { name:'Deadpan',  k:'deadpan',  w:24 },
  { name:'Curious',  k:'curious',  w:20 },
  { name:'Restless', k:'restless', w:16 },
  { name:'Cautious', k:'cautious', w:14 },
  { name:'Smug',     k:'smug',     w:12 },
  { name:'Dreamy',   k:'dreamy',   w:8  },
  { name:'Chaotic',  k:'chaotic',  w:4  },
  { name:'Zen',      k:'zen',      w:2  },
];

const COLORWAYS = [
  { name:'Native Signal', k:'native',     w:940 },
  { name:'Phosphor',      k:'phosphor',   w:15  },
  { name:'Ultraviolet',   k:'ultraviolet',w:15  },
  { name:'Thermal',       k:'thermal',    w:12  },
  { name:'Null Silver',   k:'silver',     w:10  },
  { name:'Golden Error',  k:'gold',       w:5   },
  { name:'Monochrome',    k:'mono',       w:3   },
];

const VOICES = [
  { name:'Soft Ping',      k:'ping',    w:24 },
  { name:'Terminal Tick',  k:'tick',    w:20 },
  { name:'Modem Chirp',    k:'modem',   w:16 },
  { name:'Wonky Square',   k:'wonky',   w:15 },
  { name:'Low Thrum',      k:'thrum',   w:12 },
  { name:'Error Stutter',  k:'stutter', w:8  },
  { name:'Choir Bits',     k:'choir',   w:3  },
  { name:'Silent Process', k:'silent',  w:2  },
];

// ── Animation ─────────────────────────────────────────────────────
const FPS = 12;
let muted = false;
let audioReady = false;
let A = {
  frame:0,
  // blink
  blinkPhase:0, blinkNext:36, blinkTick:0,
  // think
  think:false, thinkStart:0, thinkDur:36, dotPhase:0, dotNext:0, pupilOff:0,
  // eye dart — quick involuntary glance, independent of think
  dartOff:0, dartEnd:0,
  // brow micro-expression — passing emotion, 3-8 frames
  browFlick:0, browFlickEnd:0,
};
let animationRandom=()=>0.5;

function createAnimationRng(hash){
  const clean=String(hash||'').replace(/^0x/,'').padEnd(64,'0');
  let state=0x9e3779b9;
  for(let i=0;i<clean.length;i+=8){
    state^=parseInt(clean.slice(i,i+8),16)>>>0;
    state=Math.imul(state^state>>>16,0x21f0aaad)>>>0;
  }
  if(state===0) state=0x6d2b79f5;
  return ()=>{
    state^=state<<13; state^=state>>>17; state^=state<<5;
    return (state>>>0)/0x100000000;
  };
}

let _ac=null;
let activePersonality=PERSONALITIES[0];
let activeVoice=VOICES[0];
function ac(){if(!_ac)_ac=new(window.AudioContext||window.webkitAudioContext)();if(_ac.state==='suspended')_ac.resume();return _ac;}
function unlockAudio(){audioReady=true;}
function tone(f,d,v=0.12,tp='square',t0=0){if(muted||!audioReady)return;try{const ctx=ac(),o=ctx.createOscillator(),g=ctx.createGain();o.connect(g);g.connect(ctx.destination);o.type=tp;o.frequency.value=f;const t=ctx.currentTime+t0;g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(0.001,t+d);o.start(t);o.stop(t+d+0.02);}catch(e){}}
function voiceBlip(event){
  const v=activeVoice?.k||'ping';
  if(v==='silent') return;
  const base={blink:1180,thinkOn:190,thinkOff:430,wake:260}[event]||320;
  const gain=event==='blink'?0.016:0.065;
  if(v==='ping'){
    tone(base,event==='blink'?0.018:0.07,gain,'sine');
    if(event==='wake'||event==='thinkOff') tone(base*1.5,0.08,gain*.75,'sine',0.06);
  } else if(v==='tick'){
    tone(base*1.7,0.018,gain,'square');
    if(event==='wake') tone(base*2.1,0.025,gain*.7,'square',0.045);
  } else if(v==='modem'){
    [1,1.32,.78].forEach((m,i)=>tone(base*m,0.045,gain*.72,'square',i*.045));
  } else if(v==='wonky'){
    tone(base*.91,0.085,gain,'sawtooth'); tone(base*1.07,0.055,gain*.55,'square',0.035);
  } else if(v==='thrum'){
    tone(Math.max(70,base*.42),0.16,gain*.9,'triangle');
    if(event==='wake') tone(base*.63,0.19,gain*.55,'sine',0.08);
  } else if(v==='stutter'){
    [0,.035,.07].forEach((d,i)=>tone(base*(i===2?.72:1),0.022,gain,'square',d));
  } else if(v==='choir'){
    [1,1.25,1.5].forEach((m,i)=>tone(base*m,0.17,gain*.38,'sine',i*.012));
  }
}
function sfxBlink()   { voiceBlip('blink'); }
function sfxThinkOn() { voiceBlip('thinkOn'); }
function sfxThinkOff(){ voiceBlip('thinkOff'); }
function sfxWake()    { voiceBlip('wake'); }

function behavior(){
  const k=activePersonality?.k||'deadpan';
  return {
    deadpan: {blinkMin:42,blinkSpan:70,think:.009,dart:.008,brow:.006,thinkMin:30,thinkSpan:36},
    curious: {blinkMin:24,blinkSpan:48,think:.022,dart:.032,brow:.022,thinkMin:42,thinkSpan:58},
    restless:{blinkMin:14,blinkSpan:34,think:.018,dart:.052,brow:.032,thinkMin:24,thinkSpan:36},
    cautious:{blinkMin:28,blinkSpan:55,think:.014,dart:.026,brow:.018,thinkMin:50,thinkSpan:56},
    smug:    {blinkMin:36,blinkSpan:68,think:.008,dart:.016,brow:.012,thinkMin:28,thinkSpan:40},
    dreamy:  {blinkMin:48,blinkSpan:86,think:.024,dart:.006,brow:.008,thinkMin:68,thinkSpan:70},
    chaotic: {blinkMin:10,blinkSpan:28,think:.032,dart:.075,brow:.055,thinkMin:18,thinkSpan:48},
    zen:     {blinkMin:70,blinkSpan:100,think:.006,dart:.002,brow:.003,thinkMin:72,thinkSpan:80},
  }[k];
}

function resetAnim(hash,traits=null){
  activePersonality=traits?.personality||PERSONALITIES[0];
  activeVoice=traits?.voice||VOICES[0];
  animationRandom=createAnimationRng(hash);
  const b=behavior();
  A.frame=0; A.blinkPhase=0; A.blinkNext=b.blinkMin+Math.floor(animationRandom()*b.blinkSpan); A.blinkTick=0;
  A.think=false; A.pupilOff=0; A.dotPhase=0; A.dotNext=60;
  A.dartOff=0; A.dartEnd=0; A.browFlick=0; A.browFlickEnd=0;
}

function tickAnim(){
  A.frame++;
  const b=behavior();

  // ── Blink — Flat Eric pace: 2 ticks per phase = deliberate, weighted
  if(A.blinkPhase===0){
    if(A.frame>=A.blinkNext){ A.blinkPhase=1; A.blinkTick=0; sfxBlink(); }
  } else {
    A.blinkTick++;
    if(A.blinkTick>=2){
      A.blinkTick=0;
      A.blinkPhase++;
      if(A.blinkPhase>3){ A.blinkPhase=0; A.blinkNext=A.frame+b.blinkMin+Math.floor(animationRandom()*b.blinkSpan); }
    }
  }

  // ── Think state — pupil drifts actively while thinking
  if(!A.think){
    if(A.frame%5===0&&animationRandom()<b.think){
      A.think=true; A.thinkStart=A.frame;
      A.thinkDur=b.thinkMin+Math.floor(animationRandom()*b.thinkSpan);
      A.pupilOff=animationRandom()<0.5?-1:1;
      A.dotPhase=0; A.dotNext=A.frame+8;
      sfxThinkOn();
    }
  } else {
    if(A.frame%6===0) A.pupilOff=animationRandom()<0.4?0:(animationRandom()<0.5?-1:1);
    if(A.frame>=A.dotNext){ A.dotPhase=(A.dotPhase+1)%4; A.dotNext=A.frame+8; }
    if(A.frame>=A.thinkStart+A.thinkDur){ A.think=false; A.pupilOff=0; sfxThinkOff(); }
  }

  // ── Eye dart — involuntary quick glance (only when open and not thinking)
  if(A.dartOff && A.frame>=A.dartEnd) A.dartOff=0;
  if(!A.dartOff&&!A.think&&A.blinkPhase===0&&A.frame%7===0&&animationRandom()<b.dart){
    A.dartOff=animationRandom()<0.5?-1:1;
    A.dartEnd=A.frame+3+Math.floor(animationRandom()*7);
  }

  // ── Brow micro-flick — passing expression, brief and involuntary
  if(A.browFlick && A.frame>=A.browFlickEnd) A.browFlick=0;
  if(!A.browFlick&&!A.think&&A.frame%11===0&&animationRandom()<b.brow){
    A.browFlick=animationRandom()<0.5?1:-1;
    A.browFlickEnd=A.frame+3+Math.floor(animationRandom()*5);
  }
}

// ── RNG ──────────────────────────────────────────────────────────
class RNG {
  constructor(h) {
    const s = h.replace('0x','');
    const v = [];
    for (let i=0; i<s.length; i+=8)
      v.push(parseInt(s.slice(i,i+8).padEnd(8,'0'),16)>>>0);
    this.a=(v[0]^v[4])>>>0; this.b=(v[1]^v[5])>>>0;
    this.c=(v[2]^v[6])>>>0; this.d=(v[3]^v[7])>>>0;
    if((this.a|this.b|this.c|this.d)===0) this.d=0x9e3779b9;
  }
  word()   { const rot=(x,k)=>((x<<k)|(x>>>(32-k)))>>>0;
             const out=Math.imul(rot(Math.imul(this.b,5)>>>0,7),9)>>>0;
             const t=(this.b<<9)>>>0;
             this.c=(this.c^this.a)>>>0; this.d=(this.d^this.b)>>>0;
             this.b=(this.b^this.c)>>>0; this.a=(this.a^this.d)>>>0;
             this.c=(this.c^t)>>>0; this.d=rot(this.d,11); return out; }
  next()   { return this.word()/0x100000000; }
  int(m)   { return Math.floor(this.word()*m/0x100000000); }
  bool(p)  { return this.word()*100 < 0x100000000*p*100; }
  wt(opts) { const scale=opts.some(o=>!Number.isInteger(o.w||o.weight||0))?100:1;
              const weights=opts.map(o=>Math.round((o.w||o.weight||0)*scale));
              const total=weights.reduce((sum,w)=>sum+w,0), target=this.word()*total;
              let cumulative=0;
              for(let i=0;i<opts.length;i++){cumulative+=weights[i];if(target<=cumulative*0x100000000)return opts[i];}
              return opts[opts.length-1]; }
}

function shuffled(items,rng){
  const out=[...items];
  for(let i=out.length-1;i>0;i--){
    const j=rng.int(i+1);
    [out[i],out[j]]=[out[j],out[i]];
  }
  return out;
}

function gen(hash) {
  const r = new RNG(hash);
  const type   = r.wt(TYPES);
  const bg     = r.wt(BGS);
  const ext    = r.wt(EXTS);
  const face   = r.wt(FACE_TYPES);
  const eyeCfg = r.wt(EYE_CFGS);
  const state  = r.wt(STATES);
  const tcnt   = r.wt(TOOL_CNT).n;
  const mem    = r.int(4);
  const noKill = type.k==='AUTO'||type.k==='SENTIENT';
  const hasKill= noKill ? false : r.bool(0.85);
  const sh     = shuffled(TOOLS,r);
  const tools  = sh.slice(0, tcnt);
  const acc    = r.wt(ACCESSORIES);
  const collar = r.wt(COLLARS);
  const seed   = r.int(10000);
  // Appended after the v0.3 serial draw so every pre-existing trait remains stable.
  const chassis     = r.wt(CHASSIS);
  const personality = r.wt(PERSONALITIES);
  const colorway    = r.wt(COLORWAYS);
  const voice       = r.wt(VOICES);
  return { type, bg, ext, face, eyeCfg, state, tools, mem, hasKill, acc, collar, seed, chassis, personality, colorway, voice, hash };
}

// ── Drawing engine ────────────────────────────────────────────────
let P;
const BG = [3,5,3];
const RARE_PALETTES = {
  phosphor:    {f:[84,238,126], s:[8,58,24],   h:[194,255,210],d:[2,18,8]},
  ultraviolet: {f:[218,38,246], s:[54,3,92],   h:[255,166,255],d:[18,0,34]},
  thermal:     {f:[255,118,12], s:[102,14,0],  h:[255,242,118],d:[34,3,0]},
  silver:      {f:[158,178,194],s:[35,47,58],  h:[244,250,255],d:[10,14,18]},
  gold:        {f:[246,198,0],  s:[98,70,0],   h:[255,248,80], d:[18,10,0]},
  mono:        {f:[188,188,180],s:[48,48,44],  h:[250,250,238],d:[12,12,10]},
};

function paletteFor(t){
  if(t.type.k==='SENTIENT'||t.type.k==='DEPR'||!t.colorway||t.colorway.k==='native') return AC[t.type.k];
  return RARE_PALETTES[t.colorway.k]||AC[t.type.k];
}

function fc(c,a=255){ P.fill(c[0],c[1],c[2],a); P.noStroke(); }
function px(x,y,c,a=255){ fc(c,a); P.rect(x*S,y*S,S,S); }
function bk(x,y,w,h,c,a=255){ if(w<=0||h<=0)return; fc(c,a); P.rect(x*S,y*S,w*S,h*S); }

// ── Head shapes (row-by-row for precision) ────────────────────────
function headRows(k) {
  // Returns array indexed by row offset from head top: {l, r} absolute grid coords
  switch(k) {
    case 'WORKER': {
      // Octagonal, solid, chunky. 24w × 20h. x=4,y=3
      const x=4,y=3,w=24,h=20;
      const rows=[];
      for(let i=0;i<h;i++){
        const b=Math.max(0,3-Math.min(i,h-1-i));
        rows.push({y:y+i, l:x+b, r:x+w-b});
      }
      return {rows, cx:x+w/2, cy:y+h/2, x,y,w,h};
    }
    case 'ANALYST': {
      // Taller rectangle, slight taper — narrower at top (analytical, precise)
      const x=6,y=2,w=20,h=22;
      const rows=[];
      for(let i=0;i<h;i++){
        const taper=i<4 ? (4-i) : 0;
        const b=Math.max(0,1-Math.min(i,h-1-i));
        rows.push({y:y+i, l:x+taper+b, r:x+w-taper-b});
      }
      return {rows, cx:x+w/2, cy:y+h/2, x,y,w,h};
    }
    case 'COORD': {
      // Very wide, flat. 28w × 16h. Commanding.
      const x=2,y=5,w=28,h=16;
      const rows=[];
      for(let i=0;i<h;i++){
        const b=Math.max(0,2-Math.min(i,h-1-i));
        rows.push({y:y+i, l:x+b, r:x+w-b});
      }
      return {rows, cx:x+w/2, cy:y+h/2, x,y,w,h};
    }
    case 'ORACLE': {
      // Tall narrow, pointed top. 12w × 26h. Mysterious.
      const x=10,y=0,w=12,h=26;
      const rows=[];
      for(let i=0;i<h;i++){
        const taper=i<6 ? Math.floor((6-i)*0.7) : 0;
        rows.push({y:y+i, l:x+taper, r:x+w-taper});
      }
      return {rows, cx:x+w/2, cy:y+h/2, x,y,w,h};
    }
    case 'AUTO': {
      // True circle approximation. Large. r=12, center at (16,14)
      const cx=16, cy=14, r=12;
      const rows=[];
      for(let row=cy-r; row<=cy+r; row++){
        const dy=row-cy;
        const hw=Math.round(Math.sqrt(r*r - dy*dy));
        if(hw>0) rows.push({y:row, l:cx-hw, r:cx+hw});
      }
      return {rows, cx, cy, x:cx-r,y:cy-r,w:r*2,h:r*2};
    }
    case 'ROGUE': {
      // Same base as WORKER but corrupted (handled in drawHead)
      const x=4,y=3,w=24,h=20;
      const rows=[];
      for(let i=0;i<h;i++){
        const b=Math.max(0,3-Math.min(i,h-1-i));
        rows.push({y:y+i, l:x+b, r:x+w-b});
      }
      return {rows, cx:x+w/2, cy:y+h/2, x,y,w,h};
    }
    case 'DEPR': {
      // Normal shape, ghost-rendered
      const x=5,y=3,w=22,h=20;
      const rows=[];
      for(let i=0;i<h;i++){
        const b=Math.max(0,2-Math.min(i,h-1-i));
        rows.push({y:y+i, l:x+b, r:x+w-b});
      }
      return {rows, cx:x+w/2, cy:y+h/2, x,y,w,h};
    }
    case 'SENTIENT': {
      // Soft oval, gold — larger than Auto
      const cx=16, cy=13, rx=13, ry=12;
      const rows=[];
      for(let row=cy-ry; row<=cy+ry; row++){
        const dy=(row-cy)/ry;
        const hw=Math.round(rx*Math.sqrt(Math.max(0,1-dy*dy)));
        if(hw>0) rows.push({y:row, l:cx-hw, r:cx+hw});
      }
      return {rows, cx, cy, x:cx-rx,y:cy-ry,w:rx*2,h:ry*2};
    }
    default: return headRows('WORKER');
  }
}

function applyChassis(g,chassis){
  const k=chassis?.k||'balanced';
  if(k==='balanced'||g.rows.length<8) return g;
  const n=g.rows.length;
  const rows=g.rows.map((row,i)=>{
    let l=row.l, r=row.r;
    const upper=i<n*.48, edge=Math.min(i,n-1-i);
    if(k==='top'){ l+=upper?-1:1; r+=upper?1:-1; }
    if(k