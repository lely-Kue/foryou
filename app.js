(() => {
  // Song configuration:
  // 1) Drop an MP3 file named "song.mp3" into this folder, OR paste a YouTube video ID below.
  // 2) Set startSeconds to the exact second where the most touching part begins (e.g. 65 for 1:05).
  const SONG_CONFIG = {
    artist: "Julian King",
    title: "Ndimi Matichengeta",
    audioFile: "song.mp3",
    youtubeId: "1UwmU7H69Lo",
    startSeconds: 79,
    targetVolume: 0.6,
    fadeInMs: 3000,
  };

  const params = new URLSearchParams(window.location.search);
  const friendName = (params.get("to") || "").trim();
  const senderName = (params.get("from") || "").trim();
  const personalNote = (params.get("note") || "").trim();
  const queryYt = (params.get("yt") || "").trim();
  const queryStart = Number(params.get("t"));

  const activeYoutubeId = queryYt || SONG_CONFIG.youtubeId;
  const activeStartSeconds =
    Number.isFinite(queryStart) && queryStart >= 0 ? queryStart : SONG_CONFIG.startSeconds;

  const coverTitle = document.getElementById("cover-title");
  const salutation = document.getElementById("letter-salutation");
  const signoffName = document.getElementById("signoff-name");
  const customPs = document.getElementById("custom-ps");

  if (friendName) {
    coverTitle.innerHTML = 'A quiet note for you, <span class="friend-highlight"></span>';
    coverTitle.querySelector(".friend-highlight").textContent = friendName;
    salutation.textContent = `Dear ${friendName},`;
    document.title = `A quiet note for ${friendName} — End of 2026`;
  }

  if (senderName) {
    signoffName.textContent = senderName;
  }

  if (personalNote) {
    customPs.textContent = `P.S. ${personalNote}`;
    customPs.hidden = false;
  }

  // Stage transition elements
  const coverStage = document.getElementById("cover-stage");
  const letterStage = document.getElementById("letter-stage");
  const openBtn = document.getElementById("open-note-btn");
  const yearPill = document.getElementById("year-pill");
  const revealLines = Array.from(document.querySelectorAll(".reveal-line"));

  const keepsakeBtn = document.getElementById("keepsake-trigger");
  const keepsakeCard = document.getElementById("keepsake-card");
  const replayBtn = document.getElementById("replay-btn");

  const soundBtn = document.getElementById("sound-btn");
  const soundLabel = document.getElementById("sound-label");
  const nowPlayingPill = document.getElementById("now-playing-pill");
  const nowPlayingText = document.getElementById("now-playing-text");
  const eqBars = document.getElementById("eq-bars");

  const bgSong = document.getElementById("bg-song");

  // Audio playback state: "none" | "file" | "youtube" | "ambient"
  let activeMode = "none";
  let musicPlaying = false;
  let userMuted = false;
  let fadeTimer = null;
  let songSeekApplied = false;

  // YouTube player state
  let ytPlayer = null;
  let ytApiLoaded = false;
  let pendingYtStart = false;

  // Ambient Web Audio fallback state
  let audioCtx = null;
  let masterGain = null;
  let chordTimer = null;
  let chordIndex = 0;

  const chords = [
    [174.61, 220.0, 261.63, 329.63],
    [130.81, 196.0, 246.94, 329.63],
    [146.83, 220.0, 261.63, 329.63],
    [116.54, 174.61, 220.0, 293.66],
  ];

  function updateSoundUI() {
    soundLabel.textContent = musicPlaying ? "Sound: On" : "Sound: Off";
    soundBtn.setAttribute("aria-pressed", String(musicPlaying));

    if (activeMode === "file" || activeMode === "youtube") {
      nowPlayingText.textContent = `${SONG_CONFIG.artist} — ${SONG_CONFIG.title}`;
      nowPlayingPill.hidden = false;
      eqBars.classList.toggle("paused", !musicPlaying);
    } else {
      nowPlayingPill.hidden = true;
    }
  }

  function fadeInHtmlAudio() {
    if (fadeTimer) clearInterval(fadeTimer);
    bgSong.volume = 0.02;
    const steps = 25;
    const stepTime = Math.max(40, Math.floor(SONG_CONFIG.fadeInMs / steps));
    const delta = (SONG_CONFIG.targetVolume - 0.02) / steps;

    fadeTimer = window.setInterval(() => {
      if (!musicPlaying || activeMode !== "file") {
        clearInterval(fadeTimer);
        fadeTimer = null;
        return;
      }
      const nextVol = Math.min(SONG_CONFIG.targetVolume, bgSong.volume + delta);
      bgSong.volume = nextVol;
      if (nextVol >= SONG_CONFIG.targetVolume) {
        clearInterval(fadeTimer);
        fadeTimer = null;
      }
    }, stepTime);
  }

  function seekAndPlaySongFile() {
    if (!SONG_CONFIG.audioFile) return Promise.reject(new Error("No audioFile configured"));

    if (!bgSong.getAttribute("src")) {
      bgSong.src = SONG_CONFIG.audioFile;
    }

    const applyStartTime = () => {
      if (!songSeekApplied && activeStartSeconds > 0 && bgSong.readyState >= 1) {
        try {
          bgSong.currentTime = activeStartSeconds;
          songSeekApplied = true;
        } catch {
          // Ignore seek errors before metadata is ready
        }
      }
    };

    if (!songSeekApplied && activeStartSeconds > 0) {
      bgSong.addEventListener("loadedmetadata", applyStartTime, { once: true });
      applyStartTime();
    }

    return bgSong.play().then(() => {
      applyStartTime();
      activeMode = "file";
      musicPlaying = true;
      fadeInHtmlAudio();
      updateSoundUI();
    });
  }

  function ensureYoutubePlayer(shouldPlay = true) {
    if (!activeYoutubeId) return false;
    pendingYtStart = shouldPlay;

    if (ytPlayer && typeof ytPlayer.playVideo === "function") {
      if (!shouldPlay) return true;
      try {
        if (activeStartSeconds > 0) {
          ytPlayer.seekTo(activeStartSeconds, true);
        }
        ytPlayer.setVolume(Math.round(SONG_CONFIG.targetVolume * 100));
        ytPlayer.playVideo();
        activeMode = "youtube";
        musicPlaying = true;
        pendingYtStart = false;
        updateSoundUI();
        return true;
      } catch {
        return false;
      }
    }

    if (!ytApiLoaded) {
      ytApiLoaded = true;
      window.onYouTubeIframeAPIReady = () => {
        if (!window.YT || !window.YT.Player) return;
        ytPlayer = new window.YT.Player("yt-player", {
          videoId: activeYoutubeId,
          playerVars: {
            autoplay: 0,
            controls: 0,
            loop: 1,
            playlist: activeYoutubeId,
            start: Math.floor(activeStartSeconds),
            playsinline: 1,
          },
          events: {
            onReady: (event) => {
              if (pendingYtStart && !userMuted) {
                event.target.setVolume(Math.round(SONG_CONFIG.targetVolume * 100));
                if (activeStartSeconds > 0) {
                  event.target.seekTo(activeStartSeconds, true);
                }
                event.target.playVideo();
                activeMode = "youtube";
                musicPlaying = true;
                pendingYtStart = false;
                updateSoundUI();
              }
            },
            onError: () => {
              pendingYtStart = false;
              startAmbientMusic();
            },
          },
        });
      };

      const tag = document.createElement("script");
      tag.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(tag);
    }

    return true;
  }

  function playWarmChord(freqs) {
    if (!audioCtx || !masterGain || !musicPlaying || activeMode !== "ambient") return;
    const now = audioCtx.currentTime;

    freqs.forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      const filter = audioCtx.createBiquadFilter();
      const noteGain = audioCtx.createGain();

      osc.type = idx === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq, now);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(620, now);

      noteGain.gain.setValueAtTime(0.0001, now);
      noteGain.gain.exponentialRampToValueAtTime(idx === 0 ? 0.22 : 0.12, now + 1.4);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 5.4);

      osc.connect(filter);
      filter.connect(noteGain);
      noteGain.connect(masterGain);

      osc.start(now + idx * 0.08);
      osc.stop(now + 5.6);
    });
  }

  function startAmbientMusic() {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;

      if (!audioCtx) {
        audioCtx = new AudioContextClass();
        masterGain = audioCtx.createGain();
        masterGain.gain.value = 0.055;
        masterGain.connect(audioCtx.destination);
      }

      if (audioCtx.state === "suspended") {
        audioCtx.resume();
      }

      if (musicPlaying && activeMode === "ambient") return;
      activeMode = "ambient";
      musicPlaying = true;
      updateSoundUI();

      const scheduleNext = () => {
        if (!musicPlaying || activeMode !== "ambient") return;
        playWarmChord(chords[chordIndex % chords.length]);
        chordIndex += 1;
        chordTimer = window.setTimeout(scheduleNext, 4600);
      };

      scheduleNext();
    } catch {
      musicPlaying = false;
      updateSoundUI();
    }
  }

  function startMusic() {
    if (activeYoutubeId) {
      ensureYoutubePlayer();
      return;
    }

    seekAndPlaySongFile().catch(() => {
      startAmbientMusic();
    });
  }

  function pauseMusic() {
    musicPlaying = false;
    pendingYtStart = false;
    if (fadeTimer) {
      clearInterval(fadeTimer);
      fadeTimer = null;
    }
    if (chordTimer) {
      clearTimeout(chordTimer);
      chordTimer = null;
    }
    if (activeMode === "file") {
      bgSong.pause();
    } else if (activeMode === "youtube" && ytPlayer && typeof ytPlayer.pauseVideo === "function") {
      ytPlayer.pauseVideo();
    }
    updateSoundUI();
  }

  soundBtn.addEventListener("click", () => {
    if (musicPlaying) {
      userMuted = true;
      pauseMusic();
    } else {
      userMuted = false;
      startMusic();
    }
  });

  function showLetter() {
    if (!userMuted) {
      startMusic();
    }

    coverStage.classList.add("fade-out");

    window.setTimeout(() => {
      coverStage.classList.add("hidden");
      coverStage.classList.remove("fade-out");
      letterStage.classList.remove("hidden");
      yearPill.classList.add("visible");
      window.scrollTo({ top: 0, behavior: "smooth" });

      revealLines.forEach((line, i) => {
        window.setTimeout(() => {
          line.classList.add("shown");
        }, 160 + i * 240);
      });
    }, 520);
  }

  openBtn.addEventListener("click", showLetter);

  keepsakeBtn.addEventListener("click", () => {
    keepsakeBtn.style.display = "none";
    keepsakeCard.classList.add("open");
    burstWarmSparkles();
  });

  replayBtn.addEventListener("click", () => {
    revealLines.forEach((line) => line.classList.remove("shown"));
    letterStage.classList.add("hidden");
    yearPill.classList.remove("visible");
    keepsakeCard.classList.remove("open");
    keepsakeBtn.style.display = "inline-block";
    coverStage.classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // Starlight & warm sparkle canvas
  const canvas = document.getElementById("sky-canvas");
  const ctx = canvas.getContext("2d");
  const particles = [];
  const bursts = [];

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function initParticles() {
    particles.length = 0;
    const count = Math.min(68, Math.max(28, Math.floor(window.innerWidth / 18)));
    for (let i = 0; i < count; i += 1) {
      particles.push({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        r: Math.random() * 1.8 + 0.5,
        vy: -(Math.random() * 0.22 + 0.06),
        vx: (Math.random() - 0.5) * 0.14,
        alpha: Math.random() * 0.55 + 0.2,
        twinkle: Math.random() * Math.PI * 2,
        warm: Math.random() > 0.35,
      });
    }
  }

  function burstWarmSparkles() {
    const cx = window.innerWidth / 2;
    const cy = Math.min(window.innerHeight * 0.72, window.innerHeight - 120);
    for (let i = 0; i < 42; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * 2.6 + 0.7;
      bursts.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.1,
        r: Math.random() * 2.4 + 1,
        life: 1,
        decay: Math.random() * 0.012 + 0.009,
      });
    }
  }

  function drawFrame() {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.twinkle += 0.018;

      if (p.y < -8) p.y = window.innerHeight + 8;
      if (p.x < -8) p.x = window.innerWidth + 8;
      if (p.x > window.innerWidth + 8) p.x = -8;

      const glow = p.alpha * (0.65 + 0.35 * Math.sin(p.twinkle));
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.warm
        ? `rgba(246, 212, 162, ${glow.toFixed(3)})`
        : `rgba(232, 236, 255, ${(glow * 0.75).toFixed(3)})`;
      ctx.fill();
    }

    for (let i = bursts.length - 1; i >= 0; i -= 1) {
      const b = bursts[i];
      b.x += b.vx;
      b.y += b.vy;
      b.vy += 0.025;
      b.life -= b.decay;

      if (b.life <= 0) {
        bursts.splice(i, 1);
        continue;
      }

      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(248, 217, 162, ${b.life.toFixed(3)})`;
      ctx.fill();
    }

    window.requestAnimationFrame(drawFrame);
  }

  resizeCanvas();
  initParticles();
  drawFrame();

  if (activeYoutubeId) {
    ensureYoutubePlayer(false);
  }

  window.addEventListener("resize", () => {
    resizeCanvas();
    initParticles();
  });
})();
