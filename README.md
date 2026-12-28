# Paper Football

The football game you played in the back of a school notebook, in 3D. Play a friend with one mouse, or the computer (easy, challenging or impossible). First to 5 goals.

**[Play it here](https://paper-football-eta.vercel.app)** (on a computer, with the sound on)

![A hand pressing on a pencil, about to flick the ball at an open goal drawn on ruled paper](docs/chance.jpg)

| | | |
| --- | --- | --- |
| ![A ruler shows where the shot is going](docs/shot.jpg) | ![Taking a corner next to a paper flag](docs/corner.jpg) | ![Goal! Confetti falls on the page](docs/goal.jpg) |

## Run it yourself

You need [Node.js](https://nodejs.org) 22.12 or newer and a desktop browser.

```bash
git clone https://github.com/chirag-mehta/paper-football.git
cd paper-football
npm install
npm run dev
```

Then open the address it prints.

## How to play

1. Take turns placing five players each, or let the game place them for you.
2. When you have the ball, grab the top of your pencil and drag. The ball shoots out the **opposite** way to the lean.
   To see the angle better, drag the paper (or use the left and right arrow keys) to turn it around the ball.
3. Whoever the ball reaches first has it next, on either team.

Stuck? Wait a moment and a drawn hand shows you what to do, or press **?** to practise without touching your match.

Kick-offs must go backwards, and you can't score straight from a kick-off or a throw-in. Own goals always count, so mind your own net. The match saves itself, so you can close the tab and carry on later.

## Look around the code

Built with Three.js, TypeScript and Vite, without a game engine.

| Where | What |
| --- | --- |
| `src/main.ts` | The game, turn by turn |
| `src/rules.ts` | The rules, with no drawing in them |
| `src/brain.ts`, `src/rival.ts` | The computer: how it thinks, and how it holds the pencil |
| `src/objects/` | Everything on the desk: paper, pencils, ball, crowd |
| `src/sound.ts` | The sounds, and when they play |
| `src/story.ts`, `src/commentary.ts` | What the commentator notices and remembers, and when he says it |
| `tools/` | How the crowd and the commentary were made, and a league where the computer plays itself |

The crowd is real and the commentator is not. His voice is **Built with Fish Audio**: see the [sound credits](public/sounds/CREDITS.md).
