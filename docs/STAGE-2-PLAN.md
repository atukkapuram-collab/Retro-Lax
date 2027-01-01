# Stage 2 Plan: 3v3, Both Ways

**Goal:** turn the shooting prototype into a back-and-forth 3v3 game where you attack, lose the ball, and have to win it back.

Items marked *(proposed)* are suggested defaults that haven't been confirmed yet. Where this plan differs from the [PRD](PRD.md), this plan wins for this stage: 3v3 instead of 6v6, and playable defense instead of simulated.

## Screen

- **Landscape only**, like a phone tilted on its side. You attack from left to right.
- On a phone held upright, the game is drawn sideways, so it can't be played vertically.

## Rules

- **Teams:** 3 runners and a bot goalie per side.
- **One goal:** both teams attack the same goal. The defending team's goalie is in net.
- **After a goal:** faceoff. So does every quarter.
- **Turnovers:** play stays live. The team that wins the ball must carry or pass it past the clear line before it can shoot.
- **Clear line:** the existing restraining line, 20 yards out from the goal line. *(proposed)*
- **After a save:** the goalie passes to a teammate, who then clears it.
- **Shot clock:** 20 seconds. If it runs out, the other team gets the ball.

## Build steps

### 1. HUD upgrade (first)

- [x] Face-off style scoreboard: slanted team banners, scores, quarter, game clock and pause
- [x] Possession marker
- [x] Big centered goal view: hold still on the right side to shoot, slide to aim, hold for power, with clear GOAL, SAVED and WIDE results
- [x] Shot clock
- [ ] "CLEAR IT" prompt, and check prompts (added along with those features)

**Done when:** you can tell at a glance who has the ball, the score, and what you can do next.

### 2. 3v3 and bot defense

**The feel:** a fair fight. A new player loses the ball sometimes but still scores in most games, and smart passing beats the defense.

**Teams**
- Three runners per team, with a choice of two teammates to pass to
- Each bot guards one attacker and stays goal-side

**The mind game**
- Your defender gives you space, guards the middle and leaves the outside open. Stand still and they step up on you.
- Careless play tempts them to poke: standing still, running straight at them, or winding up a shot right in front of them. Keep moving and you're mostly safe.
- Every poke has a visible warning first: the stick pulls back and flashes for 0.45 seconds. Dodge, pass or get out of reach to beat it.

**Losing the ball**
- A poke knocks the ball loose near where it was hit. A bit under half the time it pops out on the bot's side.
- Then it's a real scramble. The nearest player on each team goes for it. With your thumb off the joystick, your player chases it for you.
- Shooting with a defender squarely in the way can get blocked, so beat them first.
- Defenders leave their man to jump slow lobs, and passes to the same player over and over.

**Dodges**
- No button: tap the right side. You dodge in the direction your left thumb is pushing.
- Time it to the poke and the defender stumbles for a second, in brief slow motion.
- Dodge at nothing and you're slow and open for a moment, and a nearby defender pokes right away. There's a 1 second cooldown.

**Slides**
- When you beat your defender, the nearest bot slides over about half a second late and swaps men with them
- Shoot in that window, or pass to the teammate the slide left open. They call for the ball with a "!"

**Later:** a style for each defender, body checks by Team B, and changing plays.

**When the other team has the ball** (until step 3)
- A simulated attack shown as 3 or 4 quick actions, then the result: they score, miss, get saved or lose it, and you get the ball back
- Tap to jump to the next action, or wait about a second and it moves on by itself
- Team B's score starts to count

**Build order**
1. **Done:** 3v3 teams, with passing to either teammate
2. **Done:** possession changes, shot clock and the simulated attack
3. **Done:** pokes, warnings and loose balls
4. **Done:** tap to dodge
5. **Done:** slides, tuned with simulated players so a newcomer scores on about 3 of 10 possessions

**Done when:** you can dodge a defender, draw a slide and hit the open teammate for a shot, and careless play gets punished.

### 3. You on defense

**Done.** You guard the ball, then become the goalie when Team B shoots, then run it up yourself after a stop. The rules and moves are in PRD §2.9. The pause screen can switch back to the simulated attack.

## Controls *(proposed)*

| Action | Touch | Keyboard |
| --- | --- | --- |
| Dodge | Tap the right side | E |
| Poke check (on defense) | Tap the right side | Click or E |
| Body up (on defense) | Hold the right side | Hold click or Space |
| Lunge (on defense) | Swipe the right side | Drag or Shift |
| Body check (on defense) | Swipe at the ball carrier | Drag at them, or Shift while pushing at them |
| Goalie's throw after a save | Slide back, like a pass | Drag back, or Space for the most open teammate |
| Save | Slide either thumb, wherever it is, to move the goalie's net | Hold click and drag, or the movement keys |

Moving, passing and shooting stay the same. Dodging and the defense controls are confirmed.

**Later:** the goal is a very minimal HUD. Buttons are there to make things clear for now.

## Code that has to change

- `match.ts` assumes you are always on offense, only have one teammate, and that every play ends in a reset. This is the main rework.
- Player roles are fixed as attacker or defender. They need to follow possession instead.
- New checks, dodges and clock numbers go in `balance.ts`. New rules get unit tests.

## Not in this stage

Player sprites (players stay as circles), sound, menus, and franchise mode.

## Questions to settle

1. **Settled:** when Q4 runs out, the game ends with a final screen. If it's tied, sudden-death overtime decides it.
