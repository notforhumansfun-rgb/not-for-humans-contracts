rait.hasKill ? "Present" : "Absent"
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
