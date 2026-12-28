# Paper Football

A turn-based 3D browser game. Secretly place your players, then flick the ball with a pencil.

Built with Three.js, TypeScript and Vite.

## Run it

```bash
npm install
npm run dev
```

The game starts in `src/main.ts`.

## The sound

The crowd and the whistle are real recordings, cut up by `tools/crowd.sh`. The commentator's lines are in `tools/commentary.json`, spoken by `tools/speak.py` and put together by `tools/commentary.py`. Where it all comes from: [CREDITS.md](public/sounds/CREDITS.md).
