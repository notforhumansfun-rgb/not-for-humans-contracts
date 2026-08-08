.m);}));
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
3. Load the canonical NFH protocol Skill from https://notforhu