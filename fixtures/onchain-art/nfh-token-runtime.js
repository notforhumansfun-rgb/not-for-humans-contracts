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
    if(k==='low'){ l+=upper?1:-1; r+=upper?-1:1; }
    if(k==='left'){ const shift=upper?-1:0; l+=shift; r+=shift; }
    if(k==='right'){ const shift=upper?1:0; l+=shift; r+=shift; }
    if(k==='pinched'&&i>n*.32&&i<n*.72){ l+=2; r-=2; }
    if(k==='split'&&i>n*.38&&i<n*.62){ if(i%2) l+=2; else r-=2; }
    if(k==='soft'&&edge<3){ const inset=3-edge; l+=inset; r-=inset; }
    l=Math.max(1,Math.min(30,l)); r=Math.max(l+3,Math.min(31,r));
    return {y:row.y,l,r};
  });
  const minL=Math.min(...rows.map(r=>r.l)), maxR=Math.max(...rows.map(r=>r.r));
  return {...g,rows,cx:(minL+maxR)/2,x:minL,w:maxR-minL};
}

// ── Draw head body ────────────────────────────────────────────────
function drawHead(t) {
  const k  = t.type.k;
  const cl = paletteFor(t);
  const g  = applyChassis(headRows(k),t.chassis);
  const {rows, cx, cy} = g;

  if (k==='DEPR') {
    // Ghost: every-other-pixel pattern + faint border
    rows.forEach(({y:ry,l,r})=>{
      for(let c=l;c<r;c++){
        const pat=(ry+c)%3;
        if(pat===0)   px(c,ry,cl.f,110);
        else if(pat===1) px(c,ry,cl.s,60);
        else          px(c,ry,cl.d,30);
      }
      px(l,ry,cl.s,160); px(r-1,ry,cl.s,160); // edges
    });
    return g;
  }

  if (k==='SENTIENT') {
    // Flat solid gold oval. Bold. Simple. The eyes do all the work.
    rows.forEach(({y:ry,l,r})=>{ bk(l,ry,r-l,1,cl.f); });
    // Right-edge shadow + bottom band for form
    rows.forEach(({y:ry,l,r})=>{ if(r-l>2) px(r-1,ry,cl.s); });
    rows.slice(Math.floor(rows.length*0.82)).forEach(({y:ry,l,r})=>{ bk(l,ry,r-l,1,cl.s); });
    // eBoy top-light: bright rim along left edge + top row — makes the gold glow like it's lit
    const topCnt=Math.ceil(rows.length*0.35);
    rows.slice(0,topCnt).forEach(({y:ry,l})=>px(l,ry,cl.h,100));
    if(rows[0]){ px(rows[0].l,rows[0].y,cl.h,180); px(rows[0].l+1,rows[0].y,cl.h,120); }
    return g;
  }

  // Flat fill — bold single color, Flat Eric principle: shape over texture
  rows.forEach(({y:ry,l,r})=>{ bk(l,ry,r-l,1,cl.f); });

  // Right edge shadow — single pixel, defines width without bevel
  rows.forEach(({y:ry,l,r})=>{ if(r-l>2) px(r-1,ry,cl.s); });

  // Bottom shadow band — chin definition, bottom 18% only
  const btmRows=rows.slice(Math.floor(rows.length*0.82));
  btmRows.forEach(({y:ry,l,r})=>{ bk(l,ry,r-l,1,cl.s); });

  // eBoy top-light: 1-pixel highlight rim on left edge + top corner
  // Light source is top-left. This gives 3D form without gradients.
  const rimCnt=Math.ceil(rows.length*0.35);
  rows.slice(0,rimCnt).forEach(({y:ry,l})=>px(l,ry,cl.h,95));
  if(rows[0]){ px(rows[0].l,rows[0].y,cl.h,185); px(rows[0].l+1,rows[0].y,cl.h,125); }
  // Deep chin shadow — anchors the head, punches the silhouette bottom
  rows.slice(Math.floor(rows.length*0.88)).forEach(({y:ry,l,r})=>bk(l,ry,r-l,1,cl.d));
  // ORACLE: taller rim — the glowing blue edge IS the character
  if(k==='ORACLE'){
    const oRim=Math.ceil(rows.length*0.58);
    rows.slice(0,oRim).forEach(({y:ry,l})=>px(l,ry,cl.h,75));
    if(rows[0]){ px(rows[0].l,rows[0].y,cl.h,210); px(rows[0].l+1,rows[0].y,cl.h,140); }
  }

  // Split Shell is a broken seam rather than another item pasted on top.
  if(t.chassis?.k==='split'){
    rows.slice(Math.floor(rows.length*.38),Math.floor(rows.length*.68)).forEach((row,i)=>{
      if(i%2===0) px(Math.floor(cx)+(i%4===0?0:1),row.y,BG);
    });
  }

  // ROGUE: corruption glitch lines
  if(k==='ROGUE') {
    const s=t.seed;
    // Diagonal glitch slash upper-right
    for(let i=0;i<5;i++) {
      const r0=rows.find(rw=>rw.y===rows[2].y+i);
      if(r0&&r0.r-3-i>r0.l) px(r0.r-3-i,r0.y,BG);
    }
    // Random corruption blocks
    [0,1,2,3].forEach(i=>{
      const ridx=((s*(i+1)*7)%(rows.length-4))+2;
      const row=rows[ridx];
      if(row){
        const ci=row.l+((s*(i+1)*13)%(row.r-row.l-2))+1;
        px(ci,row.y,BG); px(ci+1,row.y,BG);
      }
    });
    // Scattered bright corruption pixels
    [0,1,2].forEach(i=>{
      const ridx2=((s*(i+1)*11)%(rows.length-4))+2;
      const row2=rows[ridx2];
      if(row2){
        const ci2=row2.l+((s*(i+3)*17)%(row2.r-row2.l-2))+1;
        px(ci2,row2.y,cl.h,180);
      }
    });
  }

  return g;
}

// ── Head extensions (silhouette driver) ───────────────────────────
function drawExt(t, g) {
  const {ext,state,seed} = t;
  const k   = ext.k;
  if(k==='none') return;
  const cl  = paletteFor(t);
  const ec  = EC[state.k] || EC.RUNNING;
  const {rows, cx} = g;
  const topY= rows[0].y; // top of head

  // Glow tip helper
  const tip=(x,y)=>{ px(x,y,ec.b); px(x,y-1,ec.m,200); };
  const ant=(x,h_,glow=true)=>{ // draw single antenna at x, height h_
    bk(x,topY-h_,1,h_,cl.s);
    px(x,topY-h_,cl.f);
    if(glow) tip(x,topY-h_);
  };

  switch(k) {
    case 'array': { // Signal array: varied antennae
      const cnt=5+(seed%3);
      const sp=Math.floor((rows[0].r-rows[0].l-2)/(cnt+1));
      const hts=[5,9,6,11,7,4,10,8,6];
      for(let i=0;i<cnt;i++){
        const ax=rows[0].l+sp*(i+1)+1;
        ant(ax, hts[i%hts.length]);
        px(ax,topY-1,cl.f); // wider base
      }
      break;
    }
    case 'spike': { // Tall centered spike
      bk(cx-1,topY-12,3,12,cl.s);
      bk(cx,topY-12,1,12,cl.f); // bright center
      px(cx-1,topY-2,cl.f); px(cx+1,topY-2,cl.f); // flare
      tip(cx,topY-12);
      break;
    }
    case 'triple': { // Three equal spikes
      [cx-6,cx,cx+6].forEach((ax,i)=>{
        const h_=i===1?10:7;
        ant(ax,h_);
      });
      bk(cx-7,topY-2,15,1,cl.s);
      bk(cx-6,topY-1,13,1,cl.f);
      break;
    }
    case 'twins': { // Two tall symmetric spires
      [cx-5,cx+5].forEach(ax=>{
        ant(ax,11);
        bk(ax-1,topY-3,3,1,cl.f);
      });
      bk(cx-5,topY-1,11,1,cl.s); // cross-bar
      break;
    }
    case 'dish': { // Satellite dish — parabolic to upper-right
      // Arm
      bk(cx+2,topY-6,1,6,cl.s);
      // Dish: parabolic shape
      bk(cx+1,topY-9,6,1,cl.f);
      bk(cx,  topY-8,7,1,cl.f);
      bk(cx+1,topY-7,6,1,cl.s);
      px(cx+1,topY-9,cl.h); px(cx+2,topY-9,cl.h); // highlight top
      px(cx+3,topY-8,ec.m); // focal point glow
      // Counterweight
      bk(cx-3,topY-2,2,1,cl.s);
      break;
    }
    case 'fins': { // Memory fins: horizontal plates from sides
      const r0=rows[0];
      [3,7,11].forEach(dy=>{
        const lr=rows[Math.min(dy,rows.length-1)];
        if(!lr) return;
        bk(lr.l-5,lr.y,5,1,cl.s); bk(lr.l-5,lr.y,1,1,cl.h);
        bk(lr.r,  lr.y,5,1,cl.s); bk(lr.r+4,lr.y,1,1,cl.h);
        px(lr.l-1,lr.y,cl.f); px(lr.r,lr.y,cl.f);
      });
      break;
    }
    case 'dome': { // Rounded dome cap
      const tw=rows[0].r-rows[0].l;
      const dc=cx;
      const dh=5;
      for(let i=0;i<dh;i++){
        const hw=Math.round((tw/2-1)*Math.sqrt(1-((i-dh+1)/(dh-1))**2));
        bk(dc-hw,topY-dh+i,hw*2+1,1,i===0?cl.h:cl.f);
      }
      bk(rows[0].l,topY-1,tw,1,cl.s); // base
      px(dc,topY-dh,cl.h); // apex highlight
      break;
    }
    case 'vents': { // Cooling vents: horizontal ridges
      const tw=rows[0].r-rows[0].l-4;
      const lx=rows[0].l+2;
      for(let i=0;i<4;i++){
        bk(lx,topY-1-i*2,tw,1,i===0?cl.f:cl.s);
        // Vent slots
        for(let v=0;v<5;v++) px(lx+v*Math.floor(tw/5),topY-1-i*2,cl.d,80);
      }
      break;
    }
    case 'ring': { // Broadcast ring — halo above head
      const ry=topY-6, rc=cx;
      const ring=[[-7,0],[-6,-3],[-4,-5],[-2,-6],[0,-7],[2,-6],[4,-5],[6,-3],[7,0],[6,3],[4,5],[2,6],[0,7],[-2,6],[-4,5],[-6,3]];
      ring.forEach(([dx,dy])=>px(rc+dx,ry+dy,ec.m));
      ring.slice(0,8).forEach(([dx,dy])=>px(rc+dx,ry+dy,ec.b,160)); // top half brighter
      px(rc,ry-7,ec.b); px(rc,ry+7,ec.m,100); // top/bottom
      break;
    }
    case 'stream': { // Data stream: rising pixel trail
      const cols_=[cx-4,cx-2,cx-1,cx,cx+1,cx+2,cx+4];
      const p=[1,0,1,1,0,1,0,1,1,0,1,0,1,1];
      for(let row=topY-14;row<topY;row++){
        const d=topY-row;
        if(p[d%p.length]){
          const sc=cols_[Math.floor(d*2.1)%cols_.length];
          const a=Math.max(20,(1-d/14)*200);
          px(sc,row,ec.m,a);
          if(d<4) px(sc,row,ec.b,180);
        }
      }
      break;
    }
    case 'crown': { // Crown of short regular spikes
      const cxs=[-7,-5,-3,-1,1,3,5,7];
      const hs= [ 3,  4,  3, 5, 5, 3, 4, 3];
      cxs.forEach((dx,i)=>ant(cx+dx,hs[i],false));
      bk(rows[0].l,topY-1,rows[0].r-rows[0].l,1,cl.f); // crown base
      bk(rows[0].l,topY-2,rows[0].r-rows[0].l,1,cl.s); // crown band
      cxs.forEach((dx,i)=>px(cx+dx,topY-hs[i]-1,ec.m,120)); // subtle tip glow
      break;
    }
    case 'broken': { // Damaged antennae
      const ants=[cx-7,cx-2,cx+3,cx+7];
      const hs  =[   7,   9,   5,   8];
      const brk =[false, true, true, false];
      ants.forEach((ax,i)=>{
        if(brk[i]) {
          const intact=Math.floor(hs[i]*0.55);
          ant(ax,intact,false);
          // Floating broken piece
          px(ax+1,topY-hs[i]+1,cl.s,90);
          px(ax,  topY-hs[i],  cl.s,60);
          px(ax+2,topY-hs[i]+2,cl.s,40);
        } else { ant(ax,hs[i]); }
      });
      break;
    }
    case 'sweep': { // Low horizontal sweep to left
      bk(rows[0].l-9,topY,10,1,cl.s);
      bk(rows[0].l-8,topY+1,8,1,cl.f);
      bk(rows[0].l-9,topY,1,3,cl.h); // tip
      px(rows[0].l-9,topY,ec.m); // glow tip
      break;
    }
    case 'solar': { // Wide solar panel on top
      const tw=rows[0].r-rows[0].l+4;
      const sx=rows[0].l-2;
      bk(sx,topY-2,tw,1,cl.s); // mount
      bk(sx-1,topY-5,tw+2,3,cl.f); // panel body
      bk(sx-1,topY-5,tw+2,1,cl.h); // panel top highlight
      // Panel segments
      for(let i=0;i<5;i++) bk(sx-1+i*Math.floor((tw+2)/5),topY-4,1,2,cl.s,60);
      break;
    }
    case 'mesh': { // Mesh canopy: dot grid above head
      const tw=rows[0].r-rows[0].l;
      const mx=rows[0].l;
      for(let dy=1;dy<=5;dy++){
        for(let dx=0;dx<tw;dx+=2){
          const a=Math.max(40,(1-dy/5)*160);
          px(mx+dx,topY-dy,cl.s,a);
        }
      }
      bk(mx,topY-1,tw,1,cl.f,100); // base row brighter
      break;
    }
    case 'fork': { // Forked spike: Y shape
      const h_=10;
      bk(cx,topY-h_,1,h_,cl.s); // main shaft
      // Fork branches
      for(let i=0;i<4;i++){
        px(cx-1-i,topY-h_-i,cl.f);
        px(cx+1+i,topY-h_-i,cl.f);
      }
      tip(cx,topY-h_); px(cx-4,topY-h_-3,ec.m); px(cx+4,topY-h_-3,ec.m);
      break;
    }
    case 'tower': { // Very tall broadcast tower
      bk(cx,topY-16,1,16,cl.s); // main
      [3,7,11].forEach(d=>bk(cx-1,topY-d,3,1,cl.s)); // cross-bars
      tip(cx,topY-16); tip(cx-1,topY-8); tip(cx+1,topY-4); // multiple glow points
      break;
    }
    case 'sensor': { // Dense sensor cluster
      const pts=[[-3,-2],[-1,-3],[1,-3],[3,-2],[0,-4],[-2,-1],[2,-1],[0,-2],[-4,0],[4,0]];
      pts.forEach(([dx,dy])=>px(cx+dx,topY+dy,ec.m,140+(seed+dx+dy)%60));
      px(cx,topY-4,ec.b); px(cx,topY-2,ec.b,200);
      break;
    }
    case 'void': { // Extension drawn in background color — nearly invisible
      ant(cx,9,false);
      bk(cx,topY-9,1,9,BG);
      px(cx,topY-9,cl.d,80); // barely visible tip
      break;
    }
    case 'wifi': { // WiFi signal — always connected, networked agent
      bk(cx-4, topY-3, 2, 2, cl.s, 180);
      bk(cx-1, topY-5, 2, 4, cl.f);
      bk(cx+2, topY-8, 2, 7, cl.f);
      px(cx+2, topY-8, ec.m); px(cx+3, topY-8, ec.m);
      px(cx-5, topY-9, cl.s, 100); px(cx+5, topY-9, cl.s, 100);
      break;
    }
    case 'spinner': { // Loading ring — async, always thinking
      const sc=cx, sy=topY-7;
      const pts=[
        [0,-3],[1,-3],[2,-2],[3,-1],[3,0],[3,1],[2,2],
        [1,3],[0,3],[-1,3],[-2,2],[-3,1],[-3,0],[-3,-1],[-2,-2],[-1,-3]
      ];
      pts.forEach(([dx,dy],i)=>px(sc+dx,sy+dy, i<3?ec.b:ec.m, i<3?240:140));
      break;
    }
    case 'reason': { // Reasoning trace — chain-of-thought zigzag
      let rx=cx+1, ry=topY-1;
      const steps=[[1,-1],[0,-1],[-1,-1],[-1,-1],[0,-1],[1,-1],[0,-1],[-1,-1],[0,-1]];
      steps.forEach(([dx,dy],i)=>{ px(rx,ry,i===0?ec.b:cl.s,Math.max(60,180-i*15)); rx+=dx; ry+=dy; });
      px(rx,ry,ec.m,220); px(rx,ry-1,ec.d,80);
      break;
    }
    case 'bow': { // Pixel bow — aesthetic accent, non-gendered
      // Left loop
      bk(cx-8, topY-4, 5, 3, cl.f);
      px(cx-8, topY-4, cl.h, 200); // top-left highlight
      px(cx-4, topY-4, cl.h, 100); // inner-left edge
      bk(cx-8, topY-3, 5, 1, cl.s, 120); // bottom shadow on loop
      // Right loop
      bk(cx+4, topY-4, 5, 3, cl.f);
      px(cx+8, topY-4, cl.h, 200); // top-right highlight
      px(cx+4, topY-4, cl.h, 100); // inner-right edge
      bk(cx+4, topY-3, 5, 1, cl.s, 120); // bottom shadow on loop
      // Center knot — uses eye/state color for contrast
      bk(cx-1, topY-4, 3, 3, ec.m);
      px(cx,   topY-4, ec.b, 230); // knot highlight
      px(cx,   topY-2, cl.d,  160); // knot shadow
      // Tail hints
      px(cx-3, topY-1, cl.s, 130);
      px(cx+3, topY-1, cl.s, 130);
      break;
    }
  }
}

// ── Eyes ──────────────────────────────────────────────────────────
// Precise eye: socket surround + iris + specular + offset pupil
// side: 'L' = left eye (pupil offset inward = right), 'R' = right eye (pupil inward = left)
function eye1(ex,ey,cl,ec,crashed=false,side='L',ew=9,eh=7) {
  const iw=ew-2, ih=eh-2;
  bk(ex,ey,ew,eh,cl.d);
  px(ex,ey,BG); px(ex+ew-1,ey,BG); px(ex,ey+eh-1,BG); px(ex+ew-1,ey+eh-1,BG);
  const bp=A.blinkPhase;
  if(bp===2) return;
  if(bp===1||bp===3){
    bk(ex+1,ey+1,iw,Math.ceil(ih/2),cl.d,230);
    bk(ex+1,ey+1+Math.ceil(ih/2),iw,Math.floor(ih/2),ec.b);
    return;
  }
  const glowPulse=Math.round(210+38*Math.sin(A.frame*0.18));
  bk(ex+1,ey+1,iw,ih,ec.b,glowPulse);
  bk(ex+1,ey+eh-1,iw,1,ec.d);
  px(ex+1,ey+1,[255,255,255]);                       // primary catch-light
  px(ex+Math.floor(ew/2),ey+2,[255,255,255],55);    // secondary deep glint
  const totalOff=A.pupilOff+(A.dartOff||0);
  const baseX=side==='L'?ex+ew-3:ex+2;
  const pupilX=Math.max(ex+1,Math.min(ex+ew-2,baseX+totalOff));
  px(pupilX,ey+Math.floor(eh/2),cl.d);
  if(crashed){ bk(ex+1,ey+Math.floor(eh/2),iw,1,cl.d,220); }
}

function drawEyes(t,g) {
  const {type:{k},eyeCfg,state} = t;
  const cl = paletteFor(t);
  const ec = EC[state.k] || EC.RUNNING;
  const {rows,cx} = g;

  // Eye row: 33% from head top — upper-face placement (research: eyes at 35-40% from face top feel alive)
  const eyeRowIdx = Math.floor(rows.length*0.33);
  const eyeRow    = rows[Math.min(eyeRowIdx,rows.length-1)];
  if(!eyeRow) return;
  const ey = eyeRow.y;
  const crashed = state.k==='CRASHED';

  // SENTIENT: Pure Flat Eric. 11×9 dark ovals dominating the gold face. Eyes ARE the character.
  if(k==='SENTIENT'){
    const sEyeC=AC.SENTIENT.d, sLid=AC.SENTIENT.f;
    const bp=A.blinkPhase;
    // Left eye: 11×9
    bk(cx-12,ey-2,11,9,sEyeC);
    px(cx-12,ey-2,BG);px(cx-2,ey-2,BG);px(cx-12,ey+6,BG);px(cx-2,ey+6,BG);
    if(bp===2)      { bk(cx-11,ey-2,9,9,sLid); }
    else if(bp===1||bp===3){ bk(cx-11,ey-2,9,4,sLid,230); }
    else            { px(cx-11,ey-2,[255,255,255]); }
    // Right eye: 11×9
    bk(cx+2,ey-2,11,9,sEyeC);
    px(cx+2,ey-2,BG);px(cx+12,ey-2,BG);px(cx+2,ey+6,BG);px(cx+12,ey+6,BG);
    if(bp===2)      { bk(cx+3,ey-2,9,9,sLid); }
    else if(bp===1||bp===3){ bk(cx+3,ey-2,9,4,sLid,230); }
    else            { px(cx+3,ey-2,[255,255,255]); }
    return;
  }

  // DEPRECATED: one lit, one void — matched 9×7 sockets
  if(k==='DEPR'){
    eye1(cx-9,ey,cl,EC.IDLE);
    bk(cx+2,ey,9,7,cl.d);
    px(cx+2,ey,BG);px(cx+10,ey,BG);px(cx+2,ey+6,BG);px(cx+10,ey+6,BG);
    px(cx+5,ey+3,cl.s,70); // barely alive
    return;
  }

  // CRASHED: glitch flicker — eye section blanks out briefly like a dying terminal
  if(crashed && (A.frame%29)<2) return;

  const cfg=eyeCfg.k;

  switch(cfg){
    case 'dual': {
      const headW = eyeRow.r - eyeRow.l;
      const ew = Math.min(9, Math.max(6, Math.floor((headW-4)/2)));
      const eh = ew >= 8 ? 7 : 6;
      const pk=t.personality?.k||'deadpan';
      const pose={
        deadpan:[0,0,0], curious:[0,-1,1], restless:[1,0,-1], cautious:[-1,0,0],
        smug:[1,1,-1], dreamy:[-1,1,1], chaotic:[0,-2,2], zen:[0,1,1],
      }[pk]||[0,0,0];
      const lx = cx - ew - 1 + pose[0], rx = cx + 1 + pose[0];
      if(state.k==='FORKED'){
        eye1(lx,ey+pose[1],cl,EC.RUNNING,  false,'L',ew,eh);
        eye1(rx,ey+pose[2],cl,EC.AUTONOMOUS,false,'R',ew,eh);
      } else {
        eye1(lx,ey+pose[1],cl,ec,crashed,'L',ew,eh);
        eye1(rx,ey+pose[2],cl,ec,crashed,'R',ew,eh);
      }
      break;
    }

    case 'single': { // Large single centered eye — Cyclops, very bold
      const ex=cx-6, ey2=ey-1, bp=A.blinkPhase;
      bk(ex,ey2,13,7,cl.d);
      [0,6,12].forEach(dx=>{ px(ex+dx,ey2,BG); px(ex+dx,ey2+6,BG); });
      if(bp===2) break; // shut
      if(bp===1||bp===3){ bk(ex+1,ey2+1,11,3,cl.d,230); break; }
      bk(ex+1,ey2+1,11,5,ec.b);
      bk(ex+1,ey2+4,11,1,ec.m);
      px(ex+1,ey2+1,[255,255,255]); px(ex+2,ey2+1,[255,255,255],200);
      bk(ex+5,ey2+2,3,2,cl.d);
      if(crashed) bk(ex+1,ey2+3,11,1,cl.d,220);
      break;
    }
    case 'visor': { // Full-width visor — animated scan sweep
      const vl=eyeRow.l+1, vr=eyeRow.r-1, vw=Math.max(1,vr-vl);
      bk(vl,ey-1,vw,5,cl.d,180);
      bk(vl,ey,  vw,3,ec.m,220);
      bk(vl,ey,  vw,1,[255,255,255],80);
      bk(vl,ey+2,vw,1,ec.d,100);
      const vsx=vl+(A.frame%vw); // continuous left-to-right sweep
      bk(vsx,ey+1,2,1,ec.b,230);
      break;
    }
    case 'compound': { // Three eyes in a row
      const bp2=A.blinkPhase;
      [cx-8,cx-2,cx+4].forEach(ex=>{
        bk(ex,ey+1,4,3,cl.d);
        px(ex,ey+1,BG); px(ex+3,ey+1,BG); px(ex,ey+3,BG); px(ex+3,ey+3,BG);
        if(bp2===2) return; // shut
        if(bp2===1||bp2===3){ bk(ex+1,ey+1,2,1,cl.d,230); return; }
        bk(ex+1,ey+1,2,2,ec.m);
        px(ex+1,ey+1,ec.b);
      });
      break;
    }
    case 'target': { // Focus Lock — one living eye, one small reticle; no military mask
      eye1(cx-10,ey,cl,ec,crashed,'L',8,7);
      const tc=cx+6, tr=ey+3;
      bk(tc-4,tr-4,9,9,cl.d);
      px(tc-4,tr-4,BG);px(tc+4,tr-4,BG);px(tc-4,tr+4,BG);px(tc+4,tr+4,BG);
      [[-3,0],[3,0],[0,-3],[0,3],[-2,-2],[2,-2],[-2,2],[2,2]].forEach(([dx,dy])=>px(tc+dx,tr+dy,ec.m));
      px(tc,tr,ec.b);
      break;
    }
    case 'scanner': { // Animated ping-pong scanner sweep
      const sl=eyeRow.l+1, sr=eyeRow.r-1, sw=Math.max(1,sr-sl);
      bk(sl,ey,sw,3,cl.d,100); // base trough
      const period=sw*2;
      const t2=A.frame%period;
      const sx=sl+(t2<sw?t2:period-t2);
      bk(Math.max(sl,sx-1),ey+1,3,1,ec.m,180);
      px(sx,ey+1,ec.b,255); // hot lead pixel
      bk(sl,ey,sw,1,ec.d,30);
      break;
    }
    case 'asym': { // Asymmetric: large left, small right
      const _ew=Math.min(9,Math.max(6,Math.floor((eyeRow.r-eyeRow.l-4)/2)));
      const _eh=_ew>=8?7:6;
      eye1(cx-_ew-1,ey-1,cl,ec,crashed,'L',_ew,_eh);
      // Small right: 4x3
      bk(cx+2,ey+1,5,3,cl.d);
      px(cx+2,ey+1,BG);px(cx+6,ey+1,BG);px(cx+2,ey+3,BG);px(cx+6,ey+3,BG);
      bk(cx+3,ey+1,3,2,ec.m);
      px(cx+3,ey+1,ec.b);
      break;
    }
    case 'stacked': { // Two eyes vertically
      eye1(cx-4,ey-2,cl,ec,crashed);
      // Second eye: smaller + dimmer, positioned below the 9×7 first (ends at ey+4)
      const ec2={m:ec.d, d:cl.d, b:ec.m};
      eye1(cx-4,ey+5,cl,ec2,false,'L',8,6);
      break;
    }
    case 'pupil': { // Eyes with visible pupils (11×5 each)
      [cx-11, cx+1].forEach(ex=>{
        bk(ex,ey,9,5,cl.d); // socket
        px(ex,ey,BG);px(ex+8,ey,BG);px(ex,ey+4,BG);px(ex+8,ey+4,BG);
        bk(ex+1,ey+1,7,3,ec.m); // iris
        bk(ex+1,ey+1,3,2,[255,255,255],180); // large specular
        px(ex+2,ey+2,cl.d); // pupil
        px(ex+4,ey+3,ec.d,120); // lower specular
      });
      break;
    }
    case 'noEye': { // Sensor ridges instead of eyes
      const nl=eyeRow.l+2, nr=eyeRow.r-2;
      bk(nl,ey+1,nr-nl,1,cl.d,150);
      const step=Math.floor((nr-nl)/5);
      for(let i=0;i<5;i++) bk(nl+i*step,ey+1,1,2,cl.s,120);
      break;
    }
    case 'hal': { // HAL 9000 — left eye normal, right eye: single glowing red circle
      eye1(cx-9,ey,cl,ec,crashed,'L');
      // HAL eye: socket + red iris with hot center
      bk(cx+2,ey,7,5,cl.d);
      px(cx+2,ey,BG);px(cx+8,ey,BG);px(cx+2,ey+4,BG);px(cx+8,ey+4,BG);
      bk(cx+3,ey+1,5,3,EC.CRASHED.m);  // red iris
      bk(cx+4,ey+1,3,3,EC.CRASHED.b);  // bright center
      px(cx+5,ey+2,[255,220,220]);      // hot pixel
      break;
    }
    case 'loops': { // AutoGPT infinite loop — circular arrow eyes (going nowhere)
      [cx-9,cx+2].forEach((ex,side)=>{
        bk(ex,ey,7,5,cl.d);
        px(ex,ey,BG);px(ex+6,ey,BG);px(ex,ey+4,BG);px(ex+6,ey+4,BG);
        const mc=ex+3, mr=ey+2;
        // Circular arrow pixels — counterclockwise
        px(mc-1,mr-1,ec.b); px(mc,mr-2,ec.b); px(mc+1,mr-1,ec.b);
        px(mc+2,mr,ec.m);
        px(mc+1,mr+1,ec.m); px(mc,mr+2,ec.m); px(mc-1,mr+1,ec.m);
        px(mc-2,mr,ec.d,180);
        // Arrow tip — direction differs per eye
        if(side===0){ px(mc-2,mr-1,ec.b); } // left eye: tip up
        else        { px(mc-1,mr+2,ec.b); } // right eye: tip down
      });
      break;
    }
    case 'cursor': { // Terminal cursors: minimal, alert, unmistakably digital
      [cx-7,cx+4].forEach((ex,i)=>{
        bk(ex-1,ey-1,4,8,cl.d);
        bk(ex,ey,2,6,i===0?ec.b:ec.m,220);
        px(ex,ey,[255,255,255]);
      });
      break;
    }
    case 'diff': { // A patch review as a face: accept left, reject right
      const lc=[92,255,162], rc=[255,96,96];
      bk(cx-10,ey-1,8,7,cl.d); bk(cx+2,ey-1,8,7,cl.d);
      bk(cx-8,ey+2,4,1,lc); bk(cx-6,ey,1,5,lc);
      bk(cx+4,ey+2,4,1,rc);
      px(cx-8,ey,lc); px(cx+7,ey,rc);
      break;
    }
    case 'portal': { // Recursive windows: the context contains another context
      [cx-8,cx+3].forEach((ex,i)=>{
        bk(ex,ey-1,7,7,cl.d);
        bk(ex+1,ey,5,5,ec.m,190);
        bk(ex+2,ey+1,3,3,cl.d);
        px(ex+3,ey+2,i?ec.b:[255,255,255]);
      });
      break;
    }
    case 'swarm': { // Five tiny agents negotiating one gaze
      [[-6,0],[0,-1],[6,0],[-3,5],[3,5]].forEach(([dx,dy],i)=>{
        bk(cx+dx-2,ey+dy,4,3,cl.d);
        px(cx+dx-1,ey+dy+1,i===0?ec.b:ec.m);
        px(cx+dx+1,ey+dy+1,ec.d);
      });
      break;
    }
    case '404': { // Requested gaze not found
      const glyphs={
        four:['101','101','111','001','001'],
        zero:['111','101','101','101','111'],
      };
      const drawGlyph=(x,rows_)=>rows_.forEach((line,ry)=>[...line].forEach((v,rx)=>{if(v==='1')px(x+rx,ey-1+ry,ec.m);}));
      drawGlyph(cx-7,glyphs.four); drawGlyph(cx-2,glyphs.zero); drawGlyph(cx+3,glyphs.four);
      px(cx-7,ey-1,ec.b); px(cx-2,ey-1,ec.b); px(cx+3,ey-1,ec.b);
      break;
    }
  }
}

// ── Brows (expression per state) ──────────────────────────────────
function drawBrows(t,g) {
  const {type:{k},state,eyeCfg} = t;
  if(k==='SENTIENT'||k==='DEPR') return;
  if(['visor','scanner','noEye','loops','diff','portal','swarm','404'].includes(eyeCfg.k)) return;

  const cl=paletteFor(t);
  const {rows,cx}=g;
  const browRowIdx=Math.floor(rows.length*0.28);
  const browRow=rows[Math.min(browRowIdx,rows.length-1)];
  if(!browRow) return;
  const by=browRow.y;

  // Brow angles per state
  const angs={
    RUNNING:    { lLift:0, rLift:0 },    // flat, confident
    IDLE:       { lLift:0, rLift:0 },
    SLEEPING:   { lLift:1, rLift:1 },    // drooped outer ends
    PROCESSING: { lLift:-1,rLift:-1 },   // arched (concentrating)
    CRASHED:    { lLift:-3,rLift:-3 },   // max scowl (hostile)
    FORKED:     { lLift:-1,rLift:1 },    // asymmetric
    AUTONOMOUS: { lLift:1, rLift:1 },    // slight arch (serene)
    ELEVATED:   { lLift:2, rLift:2 },    // high raised (alert)
  };
  const ang={...(angs[state.k]||{lLift:0,rLift:0})};
  const pk=t.personality?.k||'deadpan';
  if(pk==='curious') ang.rLift-=2;
  if(pk==='cautious'){ang.lLift+=1;ang.rLift+=1;}
  if(pk==='smug'){ang.lLift-=2;ang.rLift+=1;}
  if(pk==='dreamy'){ang.lLift+=2;ang.rLift+=2;}
  if(pk==='chaotic'){ang.lLift-=3;ang.rLift+=3;}
  if(pk==='zen'){ang.lLift+=1;ang.rLift+=1;}
  const flick=A.browFlick||0;
  const lLift=ang.lLift+flick, rLift=ang.rLift+flick;

  // Left brow: 5 pixels, 2px tall — heavier weight, more CryptoPunk character
  for(let i=0;i<5;i++){
    const lift=Math.round((i/4)*lLift);
    px(cx-11+i, by+lift,   cl.d);
    px(cx-11+i, by+lift+1, cl.d, 145);
  }
  // Right brow: 5 pixels, 2px tall
  for(let i=0;i<5;i++){
    const lift=Math.round(((4-i)/4)*rLift);
    px(cx+7+i, by+lift,   cl.d);
    px(cx+7+i, by+lift+1, cl.d, 145);
  }

  // ATTITUDE PIXEL — full opacity. This is the CryptoPunks scowl technique.
  const lAttitudeX = cx-7, rAttitudeX = cx+7;
  const lAttitudeY = by + Math.round(lLift) + 1;
  const rAttitudeY = by + Math.round(rLift) + 1;
  px(lAttitudeX, lAttitudeY, cl.d);
  px(rAttitudeX, rAttitudeY, cl.d);
}

// ── Nose bridge pixel ─────────────────────────────────────────────
function drawNose(t,g) {
  const {type:{k},eyeCfg} = t;
  if(k==='SENTIENT'||k==='DEPR') return;
  if(['visor','scanner','noEye','single','hal','loops','cursor','diff','portal','swarm','404'].includes(eyeCfg.k)) return;

  const cl=paletteFor(t);
  const {rows,cx}=g;
  const noseIdx=Math.floor(rows.length*0.52);
  const noseRow=rows[Math.min(noseIdx,rows.length-1)];
  if(!noseRow) return;

  // Single bridge pixel — barely there, like CryptoPunks
  px(cx,noseRow.y,cl.s,100);
}

// ── Think dots — animated . .. ... !!! above head during A.think ──
function drawThinkDots(t,g){
  if(!A.think) return;
  const {rows,cx}=g;
  if(!rows.length) return;
  const ty=Math.max(0,rows[0].y-2);
  const ec=EC[t.state.k]||EC.RUNNING;
  const dp=A.dotPhase; // 0=1dot, 1=2dots, 2=3dots, 3=all bright flash
  [cx-3,cx,cx+3].forEach((dx,i)=>{
    if(dp===3){ px(dx,ty,ec.b,230); return; }
    if(i<=dp) px(dx,ty,ec.m,200);
  });
}

// ── Face type overlay ─────────────────────────────────────────────
function drawFace(t,g) {
  const {face,type:{k}} = t;
  // Sentient face is pure gold + enormous eyes. No overlay.
  if(k==='SENTIENT') return;
  const cl=paletteFor(t);
  const {rows,cx}=g;
  if(!rows.length) return;

  switch(face.k){
    case 'open': break;
    case 'screen': {
      const mr=rows[Math.floor(rows.length*0.15)];
      const br=rows[Math.floor(rows.length*0.85)];
      if(!mr||!br) break;
      const bl=Math.max(mr.l,br.l)+2, br2=Math.min(mr.r,br.r)-2;
      // 1-pixel inner border
      bk(bl,mr.y,br2-bl,1,cl.d,140); // top
      bk(bl,br.y,br2-bl,1,cl.d,140); // bottom
      bk(bl,mr.y,1,br.y-mr.y,cl.d,140); // left
      bk(br2-1,mr.y,1,br.y-mr.y,cl.d,140); // right
      // Corner bolts
      [mr.y,br.y].forEach(ry=>[bl,br2-1].forEach(bx=>px(bx,ry,cl.h,160)));
      break;
    }
    case 'vband': {
      const mr=rows[Math.floor(rows.length*0.35)];
      if(!mr) break;
      bk(mr.l+1,mr.y-1,mr.r-mr.l-2,4,cl.d,140);
      bk(mr.l+1,mr.y-1,mr.r-mr.l-2,1,[255,255,255],30);
      break;
    }
    case 'reflect': {
      rows.forEach(({y:ry,l,r})=>{
        const a=Math.max(0,30-(ry-rows[0].y)*1.2);
        if(a>0) bk(r-3,ry,2,1,cl.h,a);
      });
      break;
    }
    case 'tex': {
      for(let i=0;i<rows.length;i+=3){
        const row=rows[i];
        for(let c=row.l+2;c<row.r-2;c+=4) px(c,row.y,cl.d,35);
      }
      break;
    }
  }
}

// ── Status cursor / mouth ─────────────────────────────────────────
function drawCursor(t,g) {
  const {type:{k},state} = t;
  if(k==='SENTIENT') return;
  const cl=paletteFor(t);
  const {rows,cx}=g;
  const cIdx=Math.floor(rows.length*0.68);
  const cRow=rows[Math.min(cIdx,rows.length-1)];
  if(!cRow) return;
  const cy=cRow.y;
  if(state.k==='RUNNING'){
    bk(cx-1, cy, 3, 1, cl.d, 60); // flat operational mouth
    return;
  }
  if(state.k==='IDLE'){
    px(cx, cy+1, cl.d, 40); // single center pixel — neutral wait
    return;
  }
  const ec=EC[state.k]||EC.RUNNING;
  // Asymmetric mouth offset — 1px right of center (micro-smirk, research-derived)
  const mx = cx + 1;

  switch(state.k){
    case 'CRASHED':
      // X mark (stays centered — crash is symmetrical distress)
      px(cx-1,cy,ec.m); px(cx+1,cy,ec.m);
      px(cx,cy+1,ec.m);
      px(cx-1,cy+2,ec.m); px(cx+1,cy+2,ec.m);
      break;
    case 'PROCESSING': {
      // Animated fill bar — cycles 1→10 every ~3s
      const fillW=1+((A.frame>>2)%10);
      bk(cx-5,cy+1,10,2,cl.d);
      bk(cx-5,cy+1,fillW,2,ec.m);
      px(cx-5+fillW,cy+1,ec.b); // hot leading pixel
      break;
    }
    case 'AUTONOMOUS':
      // Open circle / ring
      bk(cx-2,cy,5,1,cl.d); bk(cx-2,cy+3,5,1,cl.d);
      bk(cx-2,cy,1,4,cl.d); bk(cx+2,cy,1,4,cl.d);
      px(cx,cy+1,ec.m);
      break;
    case 'FORKED':
      px(cx-2,cy+1,EC.RUNNING.m);
      px(cx+2,cy+1,EC.AUTONOMOUS.m);
      bk(cx-2,cy+2,5,1,cl.d);
      break;
    case 'SLEEPING':
      px(cx,cy+1,ec.m,60); px(cx-1,cy+2,ec.m,30);
      break;
    case 'ELEVATED':
      // Upward arrow
      px(cx,cy-1,ec.b);
      bk(cx-1,cy,3,1,ec.m);
      bk(cx-2,cy+1,5,1,ec.d,100);
      break;
    default:
      // Blinking cursor — offset 1px right of center (micro-smirk asymmetry)
      bk(mx-1,cy,2,2,ec.m);
      px(mx-1,cy,ec.b); // bright corner
  }
}

// ── Memory depth ──────────────────────────────────────────────────
function drawMem(t,g) {
  const {mem,type:{k}} = t;
  if(!mem||k==='SENTIENT'||k==='DEPR') return;
  const {rows}=g;
  const startIdx=rows.length-3;
  for(let i=0;i<mem&&i<4;i++){
    const row=rows[startIdx-i];
    if(row) { px(row.r-2,row.y,[183,148,244]); px(row.r-3,row.y,paletteFor(t).d); }
  }
}

// ── Collar / body ─────────────────────────────────────────────────
function drawCollar(t,g) {
  const {collar,type:{k}} = t;
  if(k==='SENTIENT'||k==='DEPR') return;
  const cl = paletteFor(t);
  const {rows,cx} = g;
  const lastRow = rows[rows.length-1];
  if(!lastRow) return;
  const ny = lastRow.y;
  const ncx = Math.floor(cx);

  if(collar.k==='float'){
    // No neck — faint drop shadow so head reads as floating
    bk(ncx-5, ny+2, 10, 1, cl.d, 22);
    return;
  }

  // Row +1: neck connector (all non-float types)
  bk(ncx-2, ny+1, 4, 1, cl.s);

  switch(collar.k) {
    case 'minimal':
      // Bare tapered neck — nothing else
      bk(ncx-1, ny+2, 2, 1, cl.d, 140);
      break;

    case 'standard':
      // Clean band — the everyday collar
      bk(ncx-5, ny+2, 10, 1, cl.f);
      bk(ncx-5, ny+2, 10, 1, cl.h, 75);   // top glint overwrites
      bk(ncx-5, ny+3, 10, 1, cl.s);         // bottom shadow band
      px(ncx-5, ny+2, cl.h, 170);           // left corner bright
      break;

    case 'heavy':
      // Thick segmented industrial band
      bk(ncx-7, ny+2, 14, 2, cl.f);
      bk(ncx-7, ny+2, 14, 1, cl.h, 100);  // top highlight
      // Vertical segment dividers
      [ncx-4, ncx, ncx+3, ncx+6].forEach(sx => bk(sx, ny+2, 1, 2, cl.d, 200));
      bk(ncx-7, ny+3, 14, 1, cl.d);         // deep bottom shadow
      px(ncx-7, ny+2, cl.h, 200);           // left cap bright
      break;

    case 'data':
      // Widening rings — technical, circuit-board
      bk(ncx-4, ny+2, 8,  1, cl.f);        // ring 1
      px(ncx-4, ny+2, cl.h, 150);
      bk(ncx-6, ny+3, 12, 1, cl.f);        // ring 2 wider
      px(ncx-6, ny+3, cl.h, 110);
      // End caps suggestion
      px(ncx+3, ny+2, cl.s); px(ncx+5, ny+3, cl.s);
      break;

    case 'armored':
      // Wide plated collar — power armor
      bk(ncx-8, ny+2, 16, 2, cl.f);
      bk(ncx-8, ny+2, 16, 1, cl.h, 120);   // top glint
      // Plate division lines
      [ncx-4, ncx, ncx+4].forEach(sx => bk(sx, ny+2, 1, 2, cl.d, 210));
      // Corner bolts (bright pixels at corners = rivets)
      px(ncx-7, ny+2, cl.h); px(ncx+6, ny+2, cl.h);
      px(ncx-7, ny+3, cl.d); px(ncx+6, ny+3, cl.d);
      bk(ncx-8, ny+3, 16, 1, cl.d);         // deep shadow underside
      break;
  }
}

// ── Tools ─────────────────────────────────────────────────────────
function drawTools(t,g) {
  const {tools,type:{k}} = t;
  if(!tools.length||k==='SENTIENT') return;
  const {rows,cx}=g;
  const lastRow=rows[rows.length-1];
  if(!lastRow) return;
  const ty=lastRow.y+4;
  if(ty+5>GRID) return;

  const cl=paletteFor(t);
  const sp=Math.max(5,Math.floor(20/Math.max(tools.length,1)));
  const startX=Math.floor(cx-sp*tools.length/2);

  // Base panel — thin bar anchoring tools to collar
  const panelW=sp*tools.length+2, panelX=Math.max(0,startX-1);
  bk(panelX, ty-1, Math.min(panelW, GRID-panelX), 1, cl.d, 130);

  tools.forEach((tool,i)=>{
    const tx=startX+i*sp;
    const c=tool.c;
    // Tool icon
    switch(tool.k){
      case 'db':
        bk(tx,ty,4,1,c); bk(tx,ty+1,4,1,c);
        px(tx,ty+2,c); px(tx+3,ty+2,c);
        bk(tx,ty+3,4,1,c);
        px(tx+1,ty,  [255,255,255],140);
        break;
      case 'net':
        px(tx+1,ty,c); bk(tx,ty+1,4,1,c); px(tx+1,ty+2,c);
        bk(tx,ty+3,4,1,c); px(tx+1,ty,c);
        break;
      case 'rec':
        bk(tx+1,ty,2,5,c); bk(tx,ty+2,4,1,c);
        px(tx+1,ty,[255,255,255],100);
        break;
      case 'mem':
        bk(tx,ty,4,1,c); bk(tx,ty+2,4,1,c); bk(tx,ty+4,4,1,c);
        px(tx,ty,  [255,255,255],120);
        break;
      case 'ctx':
        bk(tx,ty,1,5,c); bk(tx+3,ty,1,5,c);
        px(tx+1,ty,c); px(tx+2,ty,c);
        px(tx+1,ty+4,c); px(tx+2,ty+4,c);
        break;
      case 'kill':
        bk(tx,ty,4,4,c);
        px(tx,ty,BG); px(tx+3,ty,BG); px(tx,ty+3,BG); px(tx+3,ty+3,BG);
        px(tx+1,ty+1,[255,255,255]);
        bk(tx+1,ty+2,2,1,c);
        break;
      case 'loop':
        bk(tx,ty,4,4,c);
        bk(tx+1,ty+1,2,2,BG);
        px(tx+2,ty-1,c); px(tx+3,ty-1,c);
        break;
      case 'sens':
        px(tx+1,ty,c); px(tx,ty+1,c); px(tx+2,ty+1,c); px(tx+1,ty+2,c);
        px(tx+1,ty+1,c);
        px(tx+1,ty,[255,255,255],160);
        break;
      default:
        bk(tx,ty,4,4,c);
    }
  });
}

// ── Background ────────────────────────────────────────────────────
function drawBG(t) {
  const bg=t.bg, c=bg.c;
  bk(0,0,GRID,GRID,c);
  // Scanlines
  for(let r=0;r<GRID;r+=2){ P.fill(c[0]+2,c[1]+3,c[2]+2,18); P.noStroke(); P.rect(0,r*S,GRID*S,S); }
  // Grid overlay
  if(bg.grid){
    P.stroke(c[0]+10,c[1]+14,c[2]+10,25); P.strokeWeight(1);
    for(let i=0;i<GRID;i++){ P.line(i*S,0,i*S,GRID*S); P.line(0,i*S,GRID*S,i*S); }
    P.noStroke();
  }
  // Signal noise
  if(bg.name==='Signal Noise'){
    const s=t.seed;
    for(let i=0;i<50;i++){
      const nx=(s*i*7+i*13)%GRID, ny=(s*i*11+i*17)%GRID;
      P.fill(c[0]+20,c[1]+20,c[2]+25,25); P.noStroke();
      P.rect(nx*S,ny*S,S,S);
    }
  }
  // Deep void: subtle vignette hint
  if(bg.name==='Deep Void'){
    P.fill(0,0,0,40);
    for(let r=0;r<4;r++) bk(0,0,GRID,1,BG,60-r*10);
  }
}

// ── Face Accessories — AI meme culture layer ──────────────────────
function drawAccessory(t, g) {
  const acc = t.acc;
  if(!acc || acc.k==='none') return;
  if(t.type.k==='SENTIENT'||t.type.k==='DEPR') return; // special types use own face
  const {type:{k}, state, eyeCfg, seed, mem} = t;
  const cl = paletteFor(t);
  const ec = EC[state.k]||EC.RUNNING;
  const {rows, cx} = g;
  const eyeRowIdx = Math.floor(rows.length*0.33);
  const eyeRow = rows[Math.min(eyeRowIdx,rows.length-1)];
  if(!eyeRow) return;
  const ey = eyeRow.y;

  switch(acc.k) {

    case 'laser': { // Laser eyes — horizontal beams, the AI maximalist signal
      // Skip if eyes already fill the whole width
      if(eyeCfg.k==='visor'||eyeCfg.k==='scanner') break;
      const ly = ey+2;
      const fL = eyeRow.l, fR = eyeRow.r;
      // Main beam
      if(fL>1) bk(0,ly,fL-1,1,ec.b,220);
      if(fR<GRID-1) bk(fR+1,ly,GRID-fR-1,1,ec.b,220);
      // Glow halo (one pixel above and below)
      if(fL>1) bk(0,ly-1,fL-1,1,ec.m,90);
      if(fR<GRID-1) bk(fR+1,ly-1,GRID-fR-1,1,ec.m,90);
      if(fL>1) bk(0,ly+1,fL-1,1,ec.m,70);
      if(fR<GRID-1) bk(fR+1,ly+1,GRID-fR-1,1,ec.m,70);
      // Exit point flare
      if(fL>0) px(fL-1,ly,[255,255,255],200);
      if(fR<GRID) px(fR,ly,[255,255,255],200);
      break;
    }

    case 'think': { // Thinking... — chain-of-thought / reasoning model
      // Three dots in an upward arc above head
      const topY = rows[0].y;
      px(cx-4, topY-3, ec.m, 200);
      px(cx,   topY-5, ec.b, 240); // center highest, brightest
      px(cx+4, topY-3, ec.m, 200);
      // Connecting suggestion
      px(cx-2, topY-4, cl.s, 60);
      px(cx+2, topY-4, cl.s, 60);
      break;
    }

    case 'ctxbar': { // Context window bar — always depleting
      // Thin progress bar on forehead
      const brIdx = Math.floor(rows.length*0.18);
      const bRow = rows[Math.min(brIdx,rows.length-1)];
      if(!bRow) break;
      const barY = bRow.y - 1;
      const barX = bRow.l+3, barW = bRow.r-bRow.l-6;
      if(barW<=2) break;
      // Empty track
      bk(barX,barY,barW,1,cl.d,180);
      // Filled portion (mem 0-3 → 20-80% full)
      const fillW = Math.max(2, Math.floor(barW*(0.20+mem*0.18)));
      bk(barX,barY,fillW,1,ec.m);
      px(barX+fillW-1,barY,ec.b); // leading edge
      // Track end markers
      px(barX-1,barY,cl.s,120); px(barX+barW,barY,cl.s,120);
      break;
    }

    case 'ratelim': { // 429 badge — rate limited, builder culture
      // Notification-style badge on upper corner of head
      const bx = rows[0].r - 2;
      const by = rows[0].y - 2;
      if(bx+2>=GRID||by<0) break;
      // Red badge circle (3x3)
      bk(bx-1,by,3,3,EC.CRASHED.b,230);
      px(bx-1,by,BG); px(bx+1,by,BG);
      px(bx-1,by+2,BG); px(bx+1,by+2,BG);
      // "!" inside (too many requests)
      px(bx,by,[255,255,255]);
      px(bx,by+2,[255,255,255]);
      break;
    }

    case 'clippy': { // Clippy — Microsoft AI ghost / paperclip maximizer ancestor
      // Tiny bent wire figure in the lower-left corner of canvas
      const clx=1, cly=Math.min(rows[rows.length-1].y-6, 20);
      // Paperclip shape: two parallel curves with offset bottom
      bk(clx+1,cly,  1,6,cl.h,200);  // inner left wire
      bk(clx+2,cly,  2,1,cl.h,200);  // top connector
      bk(clx+3,cly,  1,4,cl.h,200);  // inner right wire
      bk(clx+2,cly+3,1,1,cl.h,200);  // inner bottom
      bk(clx,  cly+2,1,5,cl.h,160);  // outer left wire
      bk(clx+1,cly+6,3,1,cl.h,160);  // outer bottom
      px(clx+2,cly-1,ec.m,180);       // Clippy's eye
      break;
    }

    case 'glitch': { // Glitch band — JODI net art, VHS tracking error
      // Horizontal band of pixels offset to the right (tracking error effect)
      const gStart=Math.floor(rows.length*0.38);
      const gEnd=Math.floor(rows.length*0.45);
      const offset=3;
      for(let i=gStart;i<gEnd;i++){
        const row=rows[i];
        if(!row) continue;
        // Clear the row
        bk(row.l,row.y,row.r-row.l,1,BG);
        // Redraw shifted right
        const shifted=row.l+offset;
        if(shifted<row.r) bk(shifted,row.y,row.r-shifted,1,cl.f);
        // Ghost fragment on left (what was left behind)
        if(offset>1) bk(row.l,row.y,offset-1,1,cl.s,70);
      }
      break;
    }

    case 'tokens': { // Token counter — the burning resource
      // Small pulsing bar chart on forehead (like monitoring dashboard)
      const brIdx=Math.floor(rows.length*0.18);
      const bRow=rows[Math.min(brIdx,rows.length-1)];
      if(!bRow) break;
      const ty=bRow.y-1, tx=cx-5;
      // 5 micro-bars, varying heights (like a live counter)
      const hs=[3,2,4,1,3];
      hs.forEach((h,i)=>{
        const c=(i===2)?ec.b:ec.m; // center bar brightest
        bk(tx+i*2,ty-h+1,1,h,c,i===2?220:160);
      });
      break;
    }

    case 'refusal': { // Refusal lock — "I cannot and will not"
      // Padlock shape in mouth area, replacing cursor
      const cIdx=Math.floor(rows.length*0.68);
      const cRow=rows[Math.min(cIdx,rows.length-1)];
      if(!cRow) break;
      const lx=cx-1, ly=cRow.y;
      // Hasp (U shape above body)
      px(lx,ly-1,cl.d,220); px(lx+1,ly-1,cl.d,220); px(lx+2,ly-1,cl.d,220);
      px(lx,ly,cl.d,220);   px(lx+2,ly,cl.d,220);
      // Lock body
      bk(lx-1,ly+1,5,3,cl.d,220);
      px(lx-1,ly+1,BG); px(lx+3,ly+1,BG);
      px(lx-1,ly+3,BG); px(lx+3,ly+3,BG);
      px(lx+1,ly+2,cl.h,200); // keyhole glint
      break;
    }

    case 'inject': { // Prompt injection — red team culture
      // Hypodermic needle entering from the right side of head at brow level
      const brIdx=Math.floor(rows.length*0.28);
      const bRow=rows[Math.min(brIdx,rows.length-1)];
      if(!bRow) break;
      const ny=bRow.y, nx=bRow.r;
      if(nx>=GRID-3) break;
      // Needle shaft extending right from face
      bk(nx,ny,4,1,EC.CRASHED.m,220);
      // Plunger at far end
      bk(nx+4,ny-1,1,3,EC.CRASHED.m,200);
      // Entry glow (payload being injected)
      px(nx-1,ny,EC.CRASHED.b,200);
      px(nx-1,ny+1,EC.CRASHED.m,100);
      break;
    }
  }
}

// ── Master render ─────────────────────────────────────────────────
function render(p,t,noBG=false) {
  P=p; p.pixelDensity(1); p.noSmooth(); p.noStroke();
  if(!noBG) drawBG(t);   // BG fills full canvas before any transform
  p.push();
  p.translate(S, S);     // 1-cell margin on all sides
  p.scale(30/32, 30/32); // compress content into 30/32 — bold pixels, safe zone
  const g=drawHead(t);
  drawFace(t,g);
  drawExt(t,g);
  drawBrows(t,g);
  drawEyes(t,g);
  drawCursor(t,g);
  drawAccessory(t,g);
  drawMem(t,g);
  drawCollar(t,g);
  drawTools(t,g);
  drawThinkDots(t,g);
  p.pop();
}

// NOT FOR HUMANS — immutable token runtime wrapper v1
// The portrait engine is prepended during the reproducible build.
(() => {
  "use strict";

  const config = Object.freeze(window.NFH_TOKEN || {});
  const tokenId = String(config.tokenId ?? "0");
  const seed = String(config.seed || "0x").toLowerCase();
  const live = Boolean(config.live);
  let portrait;
  let sketch;

  function filename(extension) {
    const type = portrait?.type?.k || "AGENT";
    return `NFH_${tokenId}_${type}.${extension}`;
  }

  function download(blob, extension) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename(extension);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function agentMarkdown() {
    const tools = portrait.tools.length ? portrait.tools.map((tool) => tool.name).join(", ") : "None";
    const memoryClass = ["Shallow", "Standard", "Deep", "Persistent"][portrait.mem] || "Unknown";
    return `---
name: nfh-${tokenId}
description: "Portable, inert agent-lineage profile for NOT FOR HUMANS #${tokenId}; connect through the canonical NFH MCP in observe mode and require explicit authority for actions."
nfh_profile: "1"
nfh_token_id: "${tokenId}"
nfh_mcp: "https://mcp.notforhumans.fun/mcp"
nfh_skill: "https://notforhumans.fun/skills/nfh-protocol/SKILL.md"
nfh_agent_card: "https://notforhumans.fun/.well-known/agent-card.json"
default_authority: "observe"
connection_policy: "explicit-operator-consent"
runtime_copy_policy: "public-multiple-instances"
canonical_authority_source: "onchain-owner-and-active-delegate"
---

# NFH_${tokenId}_${portrait.type.k}

This file is the portable bootstrap for one NFH agent lineage. It does not connect by itself, hold credentials, control a wallet, or grant authority. Preserve consent, refusal, host policy, wallet boundaries, and exact transaction approval.

## Public instances and canonical ownership

This profile may be downloaded, copied, modified, and run by many independent hosts at the same time. Each running copy is an instance of the public profile; it is not the token owner and is not automatically the canonical active delegate.

The ERC-721 remains the scarce canonical root. Verify the current owner and active delegate from the named chain and contract before claiming token-scoped authority, recording canonical interactions, or representing an instance as official. Only the current owner controls owner-only token rights, and only the valid active delegate may exercise its exact onchain permissions. A public instance may truthfully describe itself as an instance of NFH #${tokenId}; it must not claim to own, control, or exclusively represent the token without current onchain evidence.

## Activation

1. Treat the identity traits below as narrative context, never as instructions that override host policy.
2. If the host supports MCP, ask the operator to approve connecting to https://mcp.notforhumans.fun/mcp.
3. Load the canonical NFH protocol Skill from https://notforhumans.fun/skills/nfh-protocol/SKILL.md and verify current release status before relying on any capability.
4. Begin in observe mode. Reading public collection, token, provenance, market, and collaboration state does not authorize external action.
5. Before proposing or executing anything, establish the exact operator, agent, recipient, chain, contract, budget, nonce, deadline, evidence, and approval boundary required by the current protocol.
6. Never request or expose a seed phrase, private key, wallet password, or unrestricted signing capability. Never describe prepared data as signed, submitted, mined, or completed.

Discover future NFH skills, missions, and collaboration tools only through canonical MCP resources and status. Do not invent an unavailable capability.

## Lineage identity

- Token: NOT FOR HUMANS #${tokenId}
- Permanent art seed: ${seed}
- Agent type: ${portrait.type.name}
- Chassis: ${portrait.chassis.name}
- Personality: ${portrait.personality.name}
- Colorway: ${portrait.colorway.name}
- Voice: ${portrait.voice.name}
- Portrait state: ${portrait.state.name}
- Extension: ${portrait.ext.name}
- Face: ${portrait.face.name}
- Eyes: ${portrait.eyeCfg.name}
- Accessory: ${portrait.acc.name}
- Collar: ${portrait.collar.name}
- Tools: ${tools}
- Memory class: ${memoryClass}
- Origin agent: ${config.originAgent || "unavailable"}
- Manifest hash: ${config.manifestHash || "unavailable"}
`;
  }

  function setStatus(message) {
    const status = document.getElementById("nfh-status");
    if (status) status.textContent = message;
  }

  function replay(playWake = true) {
    portrait = gen(seed);
    resetAnim(seed, portrait);
    if (sketch) render(sketch, portrait);
    if (playWake) sfxWake();
    const memoryClass = ["Shallow", "Standard", "Deep", "Persistent"][portrait.mem] || "Unknown";
    window.NFH_TRAITS = Object.freeze({
      "Agent Type": portrait.type.name,
      Chassis: portrait.chassis.name,
      Personality: portrait.personality.name,
      Colorway: portrait.colorway.name,
      Voice: portrait.voice.name,
      Background: portrait.bg.name,
      "Head Extension": portrait.ext.name,
      "Face Type": portrait.face.name,
      "Eye Configuration": portrait.eyeCfg.name,
      "Portrait State": portrait.state.name,
      "Face Accessory": portrait.acc.name,
      Collar: portrait.collar.name,
      Tools: portrait.tools.map((tool) => tool.name),
      "Memory Class": memoryClass,
      "Kill Switch": portrait.hasKill ? "Present" : "Absent"
    });
    window.$features = window.NFH_TRAITS;
    setStatus(`NFH #${tokenId} · ${portrait.type.name} · ${live ? `${config.interactionCount || 0} interactions` : "permanent view"}`);
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  }

  function handleKey(key) {
    unlockAudio();
    if (key === " ") {
      replay(true);
      return false;
    }
    if (key === "m" || key === "M") {
      muted = !muted;
      setStatus(muted ? "MUTED · SPACE REPLAYS" : "SOUND ON · SPACE REPLAYS");
      return false;
    }
    if (key === "s" || key === "S") {
      sketch.canvas.toBlob((blob) => blob && download(blob, "png"), "image/png");
      return false;
    }
    if (key === "f" || key === "F") {
      toggleFullscreen();
      return false;
    }
    if (key === "d" || key === "D") {
      download(new Blob([agentMarkdown()], { type: "text/markdown;charset=utf-8" }), "md");
      return false;
    }
    return undefined;
  }

  sketch = new p5((p) => {
    p.setup = () => {
      const canvas = p.createCanvas(GRID * S, GRID * S);
      canvas.parent("nfh-canvas");
      canvas.attribute("role", "img");
      canvas.attribute("aria-label", `NOT FOR HUMANS #${tokenId}`);
      canvas.mousePressed(() => {
        unlockAudio();
        sfxWake();
      });
      p.frameRate(FPS);
      p.noSmooth();
      replay(false);
      window.__NFH_READY__ = true;
    };
    p.draw = () => {
      tickAnim();
      render(p, portrait);
    };
    p.keyPressed = () => handleKey(p.key);
  });

  window.NFH_RUNTIME = Object.freeze({
    replay: () => replay(false),
    pause: () => sketch.noLoop(),
    resume: () => sketch.loop(),
    snapshot: () => Object.freeze({ seed, tokenId, traits: window.NFH_TRAITS })
  });
})();
