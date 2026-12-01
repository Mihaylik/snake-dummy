"use client";

import { useEffect, useRef, useState } from "react";

const GRID = 20; // 50x50 blocks
const SPEED_MS = 100;
type Dir = "up" | "down" | "left" | "right";
type Point = { x: number; y: number };

const DIRS: Record<Dir, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITE: Record<Dir, Dir> = {
  up: "down",
  down: "up",
  left: "right",
  right: "left",
};

function initialSnake(): Point[] {
  const cy = Math.floor(GRID / 2);
  return [
    { x: 5, y: cy }, // head first
    { x: 4, y: cy },
    { x: 3, y: cy },
  ];
}

function randomFood(snake: Point[]): Point {
  const f = {
    x: Math.floor(Math.random() * GRID),
    y: Math.floor(Math.random() * GRID),
  };
  // Avoid landing on the snake; retry at most a few times, then just use it.
  for (let i = 0; i < 16 && snake.some((s) => s.x === f.x && s.y === f.y); i++) {
    f.x = Math.floor(Math.random() * GRID);
    f.y = Math.floor(Math.random() * GRID);
  }
  return f;
}

export default function Home() {
  // Refs are the source of truth for fast-changing game state (mutated only
  // inside effects/tick, never read during render). React state below mirrors
  // them once per tick purely to drive rendering.
  const snakeRef = useRef<Point[]>(initialSnake());
  const foodRef = useRef<Point>({ x: GRID - 5, y: Math.floor(GRID / 2) });
  const dirRef = useRef<Dir>("right");

  // Keeps the Enter handler's closure from going stale without re-subscribing:
  // always points at the latest startGame so a single mount-time effect works.
  const startGameRef = useRef<() => void>(() => {});

  // Buffered input queue: keydown pushes a direction; the tick consumes it. A
  // ref so both stay in sync without re-subscribing effects per keystroke and
  // so render never reads them.
  const queuedDirsRef = useRef<Dir[]>([]);

  const [started, setStarted] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [score, setScore] = useState(0);

  // Render-only mirrors (updated inside the tick and in startGame). The initial
  // values are deterministic constants (no refs) so render never touches a ref.
  const [viewSnake, setViewSnake] = useState<Point[]>(() => initialSnake());
  const [viewFood, setViewFood] = useState<Point>(() => ({ x: GRID - 5, y: Math.floor(GRID / 2) }));

  function startGame() {
    snakeRef.current = initialSnake();
    foodRef.current = randomFood(snakeRef.current);
    dirRef.current = "right";
    queuedDirsRef.current = [];
    setScore(0);
    setGameOver(false);
    setStarted(true);
    // Mirror into state immediately so the first paint shows the fresh game.
    setViewSnake([...snakeRef.current]);
    setViewFood({ ...foodRef.current });
  }

  // Sync the ref to the current startGame every render.
  useEffect(() => {
    startGameRef.current = startGame;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!started || gameOver) return;
      let dir: Dir | null = null;
      switch (e.key) {
        case "ArrowUp":
        case "w":
        case "W":
          dir = "up";
          break;
        case "ArrowDown":
        case "s":
        case "S":
          dir = "down";
          break;
        case "ArrowLeft":
        case "a":
        case "A":
          dir = "left";
          break;
        case "ArrowRight":
        case "d":
        case "D":
          dir = "right";
          break;
      }
      if (!dir) return;
      // Prevent 180° reversal against the last *applied* direction. The queue
      // may hold an unapplied turn, so check both it and the active direction.
      const buffered = queuedDirsRef.current[queuedDirsRef.current.length - 1];
      if (dir === OPPOSITE[dirRef.current] || dir === OPPOSITE[buffered]) return;
      queuedDirsRef.current.push(dir);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [started, gameOver]);

  useEffect(() => {
    const onEnter = (e: KeyboardEvent) => {
      if (e.key !== "Enter") return;
      startGameRef.current();
    };
    window.addEventListener("keydown", onEnter);
    return () => window.removeEventListener("keydown", onEnter);
  }, []);

  // Game loop.
  useEffect(() => {
    if (!started || gameOver) return;

    const intervalId = setInterval(() => {
      const queued = queuedDirsRef.current;
      const next = queued.shift();
      if (next) dirRef.current = next;

      const d = DIRS[dirRef.current];
      const head = snakeRef.current[0];
      let newHead: Point = { x: head.x + d.x, y: head.y + d.y };
      // Transparent borders: wrap around edges — walls never kill.
      newHead = {
        x: ((newHead.x % GRID) + GRID) % GRID,
        y: ((newHead.y % GRID) + GRID) % GRID,
      };

      const ateFood =
        newHead.x === foodRef.current.x && newHead.y === foodRef.current.y;

      // Death only on self-collision. The tail cell moves away this tick
      // (unless eating, which keeps it), so that slot is considered free.
      const snakeNow = snakeRef.current;
      const bodyToCheck = ateFood ? snakeNow : snakeNow.slice(0, -1);
      if (bodyToCheck.some((s) => s.x === newHead.x && s.y === newHead.y)) {
        setGameOver(true);
        return; // no movement recorded; loop stops via effect cleanup
      }

      const nextSnake: Point[] = [newHead, ...snakeNow];
      if (!ateFood) {
        nextSnake.pop(); // tail advances → length unchanged
      } else {
        setScore((s) => s + 1);
        foodRef.current = randomFood(nextSnake);
      }

      snakeRef.current = nextSnake;
      // Mirror to state for rendering.
      setViewSnake([...nextSnake]);
      if (ateFood) setViewFood({ ...foodRef.current });
    }, SPEED_MS);

    return () => clearInterval(intervalId);
  }, [started, gameOver]);

  // Build per-cell lookup sets from the render mirrors (state).
  const snakeSet = new Set(viewSnake.map((p) => p.y * GRID + p.x));
  const headKey = started && viewSnake.length > 0 ? viewSnake[0].y * GRID + viewSnake[0].x : -1;

  return (
    <main style={styles.root}>
      <h1 style={styles.title}>Snake</h1>
      <p style={styles.scoreLine}>Score: {score}</p>

      {/* Playfield — transparent borders (wrap-around, no walls). */}
      <div style={styles.board}>
        {Array.from({ length: GRID * GRID }, (_, i) => {
          let bg = "#18181b"; // empty cell
          if (snakeSet.has(i)) bg = "#22c55e";
          if (i === headKey) bg = "#4ade80";
          const fx = viewFood.x;
          const fy = viewFood.y;
          if (started && i % GRID === fx && Math.floor(i / GRID) === fy) bg = "#ef4444";
          return <div key={i} style={{ ...styles.cell, background: bg }} />;
        })}
      </div>

      {/* Start screen. */}
      {!started && (
        <Overlay title="Snake" text="Press Enter to start" />
      )}

      {/* End-of-game popup with score + restart hint. */}
      {gameOver && (
        <Overlay title="Game Over" text={`Score: ${score}`} hint="↵ Press Enter to restart" />
      )}
    </main>
  );
}

function Overlay({ title, text, hint }: { title: string; text?: string; hint?: string }) {
  return (
    <div style={styles.overlay}>
      <div style={styles.panel}>
        <h2 style={styles.overlayTitle}>{title}</h2>
        {text ? <p style={styles.overlayText}>{text}</p> : null}
        {hint ? <p style={styles.hint}>{hint}</p> : null}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  root: {
    position: "relative",
    minHeight: "100vh",
    background: "#0a0a0a",
    color: "#fff",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    padding: 24,
    userSelect: "none",
    overflow: "hidden",
  },
  title: { fontSize: 30, fontWeight: 700, letterSpacing: 1 },
  scoreLine: { fontSize: 18, fontFamily: "monospace" },
  board: { display: "grid", gridTemplateColumns: `repeat(${GRID}, minmax(0, 1fr))` },
  cell: { width: 10, height: 10, background: "#18181b" },
  overlay: {
    position: "absolute",
    inset: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "rgba(0,0,0,.7)",
  },
  panel: {
    background: "#18181b",
    border: "1px solid #404040",
    borderRadius: 10,
    padding: "24px 32px",
    textAlign: "center",
    display: "flex",
    flexDirection: "column",
    gap: 12,
    minWidth: "24rem",
    boxShadow: "0 10px 30px rgba(0,0,0,.5)",
  },
  overlayTitle: { fontSize: 36, fontWeight: 700 },
  overlayText: { fontSize: 20, fontFamily: "monospace" },
  hint: { fontSize: 18, opacity: 0.8 },
};
