mans.fun/skills/nfh-protocol/SKILL.md and verify current release status before relying on any capability.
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
