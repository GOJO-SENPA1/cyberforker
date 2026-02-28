const { useEffect, useRef, useState } = React;

const LANES = [-220, 0, 220];
const STATE = { START: 'start', RUNNING: 'running', DEAD: 'dead' };

function App() {
  const canvasRef = useRef(null);
  const webcamCanvasRef = useRef(null);
  const videoRef = useRef(null);
  const particlesRef = useRef([]);
  const worldRef = useRef({
    lane: 1,
    targetLane: 1,
    laneX: 0,
    jump: 0,
    jumpVel: 0,
    speed: 360,
    score: 0,
    corruption: 0,
    obstacles: [],
    spawnTimer: 0,
    timeAlive: 0,
    hackCooldown: 0,
    flashFrame: 0,
    unlockedSkin: false,
    deathTimer: 0,
  });

  const [gameState, setGameState] = useState(STATE.START);
  const [score, setScore] = useState(0);
  const [speedUi, setSpeedUi] = useState('1.0x');
  const [corruption, setCorruption] = useState(0);
  const [unlockText, setUnlockText] = useState('');
  const [deathLines, setDeathLines] = useState([]);

  const handState = useRef({ lastX: null, lastY: null, hasHand: false, fist: false });
  const audioRef = useRef(null);

  const initAudio = async () => {
    if (audioRef.current) return;
    await Tone.start();
    const bass = new Tone.MonoSynth({
      oscillator: { type: 'sawtooth' },
      envelope: { attack: 0.02, decay: 0.2, sustain: 0.2, release: 0.8 },
      filterEnvelope: { attack: 0.02, decay: 0.4, sustain: 0.2, release: 1.2, baseFrequency: 90, octaves: 2 },
    }).toDestination();
    bass.volume.value = -9;

    const pulse = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'square' },
      envelope: { attack: 0.02, decay: 0.15, sustain: 0.1, release: 0.3 },
    }).toDestination();
    pulse.volume.value = -18;

    const jump = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.01, decay: 0.2, sustain: 0 },
    }).toDestination();

    const hack = new Tone.FMSynth({
      harmonicity: 5,
      modulationIndex: 12,
      envelope: { attack: 0.001, decay: 0.12, sustain: 0, release: 0.15 },
    }).toDestination();

    const death = new Tone.MembraneSynth({ pitchDecay: 0.06, octaves: 8 }).toDestination();

    const loop = new Tone.Loop((time) => {
      bass.triggerAttackRelease('C2', '8n', time);
      pulse.triggerAttackRelease(['C4', 'G4'], '16n', time + 0.1);
    }, '4n').start(0);

    Tone.Transport.bpm.value = 112;
    Tone.Transport.start();

    audioRef.current = { jump, hack, death, loop };
  };

  const resetGame = () => {
    worldRef.current = {
      lane: 1,
      targetLane: 1,
      laneX: 0,
      jump: 0,
      jumpVel: 0,
      speed: 360,
      score: 0,
      corruption: 0,
      obstacles: [],
      spawnTimer: 0,
      timeAlive: 0,
      hackCooldown: 0,
      flashFrame: 0,
      unlockedSkin: false,
      deathTimer: 0,
    };
    particlesRef.current = [];
    setScore(0);
    setSpeedUi('1.0x');
    setCorruption(0);
    setDeathLines([]);
  };

  const onJump = () => {
    const w = worldRef.current;
    if (w.jump <= 0.001) {
      w.jumpVel = 820;
      audioRef.current?.jump?.triggerAttackRelease('16n');
    }
  };

  const onHack = () => {
    const w = worldRef.current;
    if (w.hackCooldown > 0 || gameState !== STATE.RUNNING) return;
    w.hackCooldown = 0.45;
    const candidates = w.obstacles.filter((o) => o.z > 0.22).sort((a, b) => b.z - a.z);
    if (!candidates.length) return;
    const target = candidates[0];
    w.obstacles = w.obstacles.filter((o) => o !== target);
    for (let i = 0; i < 55; i += 1) {
      particlesRef.current.push({
        x: LANES[target.lane],
        y: 560 - target.z * 500,
        vx: (Math.random() - 0.5) * 420,
        vy: (Math.random() - 0.5) * 420,
        life: 0.55 + Math.random() * 0.4,
        color: i % 2 ? '#ff00ff' : '#00ffff',
        size: 2 + Math.random() * 3,
      });
    }
    w.corruption = Math.min(100, w.corruption + 20);
    w.flashFrame = 1;
    audioRef.current?.hack?.triggerAttackRelease('C5', '32n');
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    let frame;
    let last = performance.now();

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const drawWireRunner = (w, h, x, y, jump, kumari) => {
      const jy = y - jump * 0.35;
      ctx.save();
      ctx.translate(x, jy);
      ctx.strokeStyle = kumari ? '#00ff41' : '#00ffff';
      ctx.lineWidth = 2;
      ctx.shadowBlur = 12;
      ctx.shadowColor = kumari ? '#00ff41' : '#00ffff';
      ctx.beginPath();
      ctx.arc(0, -62, 13, 0, Math.PI * 2);
      ctx.moveTo(0, -49);
      ctx.lineTo(0, -12);
      ctx.lineTo(-18, 18);
      ctx.moveTo(0, -12);
      ctx.lineTo(18, 18);
      ctx.moveTo(0, -34);
      ctx.lineTo(-22, -18);
      ctx.moveTo(0, -34);
      ctx.lineTo(22, -18);
      ctx.stroke();
      if (kumari) {
        ctx.strokeStyle = '#ff00ff';
        ctx.beginPath();
        ctx.moveTo(-16, -72);
        ctx.lineTo(0, -90);
        ctx.lineTo(16, -72);
        ctx.stroke();
      }
      ctx.restore();
    };

    const loop = (t) => {
      const dt = Math.min((t - last) / 1000, 0.033);
      last = t;

      const w = worldRef.current;
      const cw = canvas.width;
      const ch = canvas.height;

      ctx.clearRect(0, 0, cw, ch);

      const centerX = cw / 2;
      const playerY = ch * 0.78;

      ctx.strokeStyle = 'rgba(0,255,255,0.25)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 24; i += 1) {
        const y = (i / 24) * ch;
        ctx.beginPath();
        ctx.moveTo(centerX - (i + 1) * 40, y);
        ctx.lineTo(centerX + (i + 1) * 40, y);
        ctx.stroke();
      }

      if (gameState === STATE.RUNNING) {
        w.timeAlive += dt;
        w.score += dt;
        w.speed = 360 + Math.floor(w.timeAlive / 15) * 40;
        w.spawnTimer -= dt;
        w.hackCooldown = Math.max(0, w.hackCooldown - dt);
        w.corruption = Math.max(0, w.corruption - dt * 4);

        if (w.spawnTimer <= 0) {
          w.spawnTimer = Math.max(0.35, 1.1 - w.timeAlive * 0.01) + Math.random() * 0.5;
          w.obstacles.push({ lane: Math.floor(Math.random() * 3), z: 0, type: Math.floor(Math.random() * 3) });
        }

        if (w.timeAlive > 60 && !w.unlockedSkin) {
          w.unlockedSkin = true;
          setUnlockText('SKIN UNLOCKED: DIGITAL KUMARI');
          setTimeout(() => setUnlockText(''), 2400);
        }
      }

      w.laneX += (LANES[w.targetLane] - w.laneX) * Math.min(1, dt * 12);
      w.lane = w.targetLane;
      w.jump += w.jumpVel * dt;
      w.jumpVel -= 1600 * dt;
      if (w.jump < 0) {
        w.jump = 0;
        w.jumpVel = 0;
      }

      w.obstacles.forEach((o) => {
        if (gameState === STATE.RUNNING) o.z += (w.speed * dt) / 900;
        const y = ch * 0.2 + o.z * ch * 0.68;
        const x = centerX + LANES[o.lane] * (0.2 + o.z * 0.6);
        const size = 16 + o.z * 44;
        ctx.save();
        ctx.translate(x, y);
        ctx.strokeStyle = '#ff00ff';
        ctx.shadowColor = '#ff00ff';
        ctx.shadowBlur = 14;
        ctx.lineWidth = 2;
        ctx.rotate(o.z * 5 + o.type);
        ctx.beginPath();
        if (o.type === 0) {
          ctx.rect(-size, -size, size * 2, size * 2);
        } else if (o.type === 1) {
          ctx.moveTo(0, -size);
          ctx.lineTo(size, 0);
          ctx.lineTo(0, size);
          ctx.lineTo(-size, 0);
          ctx.closePath();
        } else {
          ctx.arc(0, 0, size, 0, Math.PI * 2);
        }
        ctx.stroke();
        ctx.restore();
      });

      w.obstacles = w.obstacles.filter((o) => o.z < 1.1);
      if (gameState === STATE.RUNNING) {
        const hit = w.obstacles.some((o) => o.lane === w.lane && o.z > 0.92 && w.jump < 120);
        if (hit || w.corruption >= 100) {
          setGameState(STATE.DEAD);
          audioRef.current?.death?.triggerAttackRelease('C1', '2n');
        }
      }

      for (let i = 0; i < 4; i += 1) {
        particlesRef.current.push({
          x: centerX + w.laneX * 0.6 + (Math.random() - 0.5) * 16,
          y: playerY - 20,
          vx: (Math.random() - 0.5) * 20,
          vy: 70 + Math.random() * 80,
          life: 0.35,
          color: w.unlockedSkin ? '#00ff41' : '#00ffff',
          size: 2,
        });
      }

      particlesRef.current.forEach((p) => {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, p.life * 2);
        ctx.fillRect(p.x, p.y, p.size, p.size);
      });
      ctx.globalAlpha = 1;
      particlesRef.current = particlesRef.current.filter((p) => p.life > 0);

      drawWireRunner(cw, ch, centerX + w.laneX * 0.6, playerY, w.jump, w.unlockedSkin);

      if (w.flashFrame > 0) w.flashFrame -= 1;

      if (gameState === STATE.DEAD) {
        w.deathTimer += dt;
        const script = [
          '> SCANNING ROGUE PROCESS...',
          '> IDENTIFIED: AI_UNIT_07',
          '> INITIATING DELETION...',
          '> MEMORY WIPED.',
          '> GOODBYE.',
        ];
        const count = Math.min(script.length, Math.floor(w.deathTimer / 0.8));
        setDeathLines(script.slice(0, count));
      }

      setScore(Math.floor(w.score));
      setSpeedUi(`${(w.speed / 360).toFixed(1)}x`);
      setCorruption(Math.floor(w.corruption));

      frame = requestAnimationFrame(loop);
    };

    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, [gameState]);

  useEffect(() => {
    const webcamCanvas = webcamCanvasRef.current;
    const webcamCtx = webcamCanvas.getContext('2d');

    const hands = new Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });

    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.7,
      minTrackingConfidence: 0.6,
    });

    hands.onResults((results) => {
      webcamCtx.clearRect(0, 0, webcamCanvas.width, webcamCanvas.height);
      webcamCtx.drawImage(results.image, 0, 0, webcamCanvas.width, webcamCanvas.height);

      if (results.multiHandLandmarks?.length) {
        const lm = results.multiHandLandmarks[0];
        drawConnectors(webcamCtx, lm, HAND_CONNECTIONS, { color: '#00FFFF', lineWidth: 2 });
        drawLandmarks(webcamCtx, lm, { color: '#FF00FF', lineWidth: 1, radius: 2 });

        const palm = lm[0];
        const prev = handState.current;
        if (prev.lastX !== null && prev.lastY !== null && gameState === STATE.RUNNING) {
          const dx = palm.x - prev.lastX;
          const dy = palm.y - prev.lastY;
          if (dx > 0.05) worldRef.current.targetLane = Math.min(2, worldRef.current.targetLane + 1);
          if (dx < -0.05) worldRef.current.targetLane = Math.max(0, worldRef.current.targetLane - 1);
          if (dy < -0.06) onJump();
        }

        const tip = lm[8], pip = lm[6], middleTip = lm[12], middlePip = lm[10];
        const fist = Math.abs(tip.y - pip.y) < 0.06 && Math.abs(middleTip.y - middlePip.y) < 0.06;
        if (fist && !prev.fist) {
          if (gameState === STATE.RUNNING) onHack();
          if (gameState === STATE.DEAD) {
            resetGame();
            setGameState(STATE.RUNNING);
          }
        }

        prev.fist = fist;
        prev.lastX = palm.x;
        prev.lastY = palm.y;
        prev.hasHand = true;

        if (gameState === STATE.START) {
          resetGame();
          initAudio();
          setGameState(STATE.RUNNING);
        }
      }
    });

    const camera = new Camera(videoRef.current, {
      onFrame: async () => {
        await hands.send({ image: videoRef.current });
      },
      width: 220,
      height: 165,
    });

    camera.start();
    return () => {
      camera.stop();
      hands.close();
    };
  }, [gameState]);

  return (
    <div className={`game-shell ${corruption > 75 ? 'glitch-active' : ''}`}>
      <canvas className="game-canvas" ref={canvasRef} />
      <div className={`flash ${worldRef.current.flashFrame > 0 ? 'active' : ''}`} />
      <div
        className="crack-overlay"
        style={{ opacity: corruption > 90 ? 0.95 : corruption > 75 ? 0.55 : 0 }}
      />
      <div className="scanlines" />

      <div className="hud">
        <div className="score">SCORE {score}</div>
        <div className="speed">SPD {speedUi}</div>
        <div className="corruption-wrap">
          <div className="corruption-fill" style={{ height: `${corruption}%` }} />
        </div>
        {unlockText && <div className="unlock">{unlockText}</div>}
      </div>

      <canvas ref={webcamCanvasRef} width="220" height="165" className="webcam" />
      <video ref={videoRef} style={{ display: 'none' }} playsInline />

      {gameState === STATE.START && (
        <div className="overlay-screen">
          <div className="title">GLITCH RUNNER</div>
          <div className="prompt">RAISE YOUR HAND TO BEGIN</div>
        </div>
      )}

      {gameState === STATE.DEAD && (
        <div className="overlay-screen">
          <div className="terminal">
            {deathLines.map((line) => (
              <div key={line}>{line}</div>
            ))}
            <br />
            <div>FINAL SCORE: {score}</div>
            <div className="prompt">RAISE FIST TO RESTART</div>
          </div>
        </div>
      )}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
