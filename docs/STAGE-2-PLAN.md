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
- **Shot clock:** 20 seconds. If it runs out, the other team gets the ball.

## Build steps

### 1. HUD upgrade (first)

- [x] Face-off style scoreboard: slanted team banners, scores, quarter, game clock and pause
- [x] Possession marker
- [x] Big centered goal view: hold still on the right side to shoot, slide to aim, hold for power, with clear GOAL, SAVED and WIDE results
- [x] Shot clock
- [ ] "CLEAR IT" prompt, and dodge and check prompts (added along with those features)

**Done when:** you can tell at a glance who has the ball, the score, and what you can do next.

### 2. 3v3 and bot defense

**The feel:** a fair fight. A new player loses the ball sometimes but still scores in most games, and smart passing beats the defense.

**Teams**
- Three runners per team, with a choice of two teammates to pass to
- Each bot guards one attacker and stays goal-side

**Pokes**
- Bots poke when you're careless: standing still, running straight into them, or holding the ball too long near them. Keep moving and you're mostly safe.
- Every poke has a small visible warning first: the bot's stick pulls back and flashes for about 0.3 seconds *(proposed)*. Dodging or passing in that window beats it.

**Losing the ball**
- A poke knocks the ball loose near the spot where it was hit, in the direction of the poke. It never just lands halfway between the two players.
- On a lucky poke, the ball pops out on the bot's side, so the bot has the better chance at it. About 1 in 3 pokes that connect *(proposed)*.
- Otherwise it's a real scramble. The nearest player on each team goes for it.

**Slides**
- When you beat your defender, the nearest bot slides over a beat late, after about 0.5 seconds *(proposed)*
- Shoot in that window, or wait for the slide and pass to the teammate it left open

**Dodges**
- One button in the bottom right corner. You dodge in the direction your left thumb is pushing.
- Tap for a split dodge: quick and low risk
- Hold briefly for a roll dodge: beats your defender by more, but bad timing can cost you the ball
- The button always wins over shooting, so a dodge never fires a shot

**When the other team has the ball** (until step 3)
- A simulated attack shown as 3 or 4 quick actions, then the result: they score, miss, get saved or lose it, and you get the ball back
- Tap to jump to the next action, or wait about a second and it moves on by itself
- Team B's score starts to count

**Build order**
1. **Done:** 3v3 teams, with passing to either teammate
2. **Done:** possession changes, shot clock and the simulated attack
3. Pokes, warnings and loose balls
4. Dodge button
5. Slides, then tuning for a fair fight

**Done when:** you can dodge a defender, draw a slide and hit the open teammate for a shot, and careless play gets punished.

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
| Split dodge | Tap the dodge button | E |
| Roll dodge | Hold the dodge button | Hold E |
| Poke check | Tap the right side | E |
| Body check | Swipe on the right side | Q |
| Switch defender | Tap a teammate | Tab |

Moving, passing and shooting stay the same. The dodge button is confirmed; the defense controls are still proposals.

**Later:** the goal is a very minimal HUD. Buttons are there to make things clear for now.

## Code that has to change

- `match.ts` assumes you are always on offense, only have one teammate, and that every play ends in a reset. This is the main rework.
- Player roles are fixed as attacker or defender. They need to follow possession instead.
- New checks, dodges and clock numbers go in `balance.ts`. New rules get unit tests.

## Not in this stage

Player sprites (players stay as circles), sound, quarter breaks and faceoffs, menus, and franchise mode.

## Questions to settle

1. What happens when Q4 runs out? The clock runs through four 3-minute quarters, then stops at 0:00 and play carries on.
