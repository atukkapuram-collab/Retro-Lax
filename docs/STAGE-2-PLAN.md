# Stage 2 Plan: 3v3, Both Ways

**Goal:** turn the shooting prototype into a back-and-forth 3v3 game where you attack, lose the ball, and have to win it back.

Items marked *(proposed)* are suggested defaults that haven't been confirmed yet. Where this plan differs from the [PRD](PRD.md), this plan wins for this stage: 3v3 instead of 6v6, and playable defense instead of simulated.

## Screen

- **Landscape only**, like a phone tilted on its side. You attack from left to right.
- On a phone held upright, the game is drawn sideways, so it can't be played vertically.

## Rules

- **Teams:** 3 runners and a bot goalie per side.
- **One goal:** both teams attack the same goal. The defending team's goalie is in net.
- **After a goal:** the other team gets the ball, starting out top.
- **Turnovers:** play stays live. The team that wins the ball must carry or pass it past the clear line before it can shoot.
- **Clear line:** the existing restraining line, 20 yards out from the goal line. *(proposed)*
- **After a save:** the goalie passes to a teammate, who then clears it. *(proposed)*
- **Shot clock:** 30 seconds. If it runs out, the other team gets the ball. *(proposed)*

## Build steps

### 1. HUD upgrade (first)

- [x] Face-off style scoreboard: slanted team banners, scores, quarter, game clock and pause
- [x] Possession marker
- [x] Big centered goal view: touch a spot, hold for power, drag to re-aim, with clear GOAL, SAVED and WIDE results
- [ ] Shot clock, "CLEAR IT" prompt, and dodge and check prompts (added along with those features)

**Done when:** you can tell at a glance who has the ball, the score, and what you can do next.

### 2. 3v3 and bot defense

- Three runners per team, with a choice of two teammates to pass to
- Possession changes on goals, saves, turnovers and shot clock violations
- Bots stay goal-side and poke when you're careless
- When you beat your defender, the nearest bot slides over and leaves someone open
- Timed split and roll dodges; bad timing can cost you the ball
- Until step 3 is in, a bot possession is a short placeholder that gives the ball back to you

**Done when:** you can dodge a defender, draw a slide and hit the open teammate for a shot, and holding the ball too long gets punished.

### 3. You on defense

- Bot offense that can carry, clear, pass, cut, dodge and shoot (**the biggest piece of this stage**)
- You control the defender nearest the ball when the possession starts, and can switch
- **Poke:** quick and low risk
- **Body check:** more likely to jar the ball loose, but a miss leaves you out of the play
- Bots cover the other attackers and play goalie

**Done when:** you can force a turnover and turn it into a goal without play stopping, and bots can score on you if you defend badly.

## Controls *(proposed)*

| Action | Touch | Keyboard |
| --- | --- | --- |
| Split dodge | Quick swipe left or right on the right side | Q / E |
| Roll dodge | Double swipe | Shift + Q / E |
| Poke check | Tap the right side | E |
| Body check | Swipe on the right side | Q |
| Switch defender | Tap a teammate | Tab |

Moving, passing and shooting stay the same. **Watch out:** on touch, dodging and shooting both use the right side. A quick swipe will be a dodge, and a hold and pull will be a shot. This needs testing on a real phone.

## Code that has to change

- `match.ts` assumes you are always on offense, only have one teammate, and that every play ends in a reset. This is the main rework.
- Player roles are fixed as attacker or defender. They need to follow possession instead.
- New checks, dodges and clock numbers go in `balance.ts`. New rules get unit tests.

## Not in this stage

Player sprites (players stay as circles), sound, quarter breaks and faceoffs, menus, and franchise mode.

## Questions to settle

1. What happens when Q4 runs out? The clock runs through four 3-minute quarters, then stops at 0:00 and play carries on.
2. Is 30 seconds the right shot clock for 3v3, or should it be faster?
