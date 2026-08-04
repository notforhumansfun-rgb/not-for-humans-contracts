==='low'){ l+=upper?1:-1; r+=upper?-1:1; }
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
      const drawGlyph=(x,rows_)=>rows_.forEach((line,ry)=>[...line].forEach((v,rx)=>{if(v==='1')px(x+rx,ey-1+ry,ec