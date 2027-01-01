# Retro Lax — Product Requirements Document

Nov 26, 2026 · @Haritha Muthoju

## 1. Overview

Retro Lax is a pixel-art, arcade-style field lacrosse game for the browser. You control your offense possession by possession with simple drag-and-release controls, then run the franchise between games. It takes the feel of retro arcade sports management games and applies it to lacrosse. All names, teams, art and branding are original.

### 1.1 Vision

A game you can pick up for 5 minutes and still be playing an hour later. Each match lasts about 5–8 minutes. A season lasts a few hours. The franchise keeps you coming back.

### 1.2 Design pillars

1. **One-finger feel**: every action (move, pass, shoot, dodge) works with a drag, a tap or a swipe. Keyboard is a bonus, not a requirement.
2. **Fast and continuous**: lacrosse doesn't stop between plays, so the game shouldn't either. No menus mid-game except pause.
3. **Readable chaos**: 6v6 action stays easy to read at a glance, with clear player highlights, a ball shadow and an aim line.
4. **Stories from a franchise**: drafting a star, losing them in free agency, winning the title on an overtime goal.
5. **Charming, not realistic**: chunky pixel sprites, punchy sounds and big celebrations.

### 1.3 Target platform

- Web browser, desktop and mobile (iOS Safari, Android Chrome)
- **Landscape only** (16:9 layout), with letterboxing on desktop. On a phone held upright, the game is drawn sideways so the player has to tilt it
- Offline-capable after the first load; no accounts and no server
- Target: 60 fps on a mid-range phone from 2021

### 1.4 Tech stack

| Area | Choice | Why |
| --- | --- | --- |
| Language | TypeScript | Type safety for game state and franchise data |
| Build tool | Vite | Fast dev server and simple static build |
| Rendering | HTML5 Canvas 2D, nearest-neighbor scaling | Crisp pixel art, no engine overhead |
| Game loop | Fixed timestep (60 Hz) update, render on requestAnimationFrame | Consistent physics on any device |
| Audio | Web Audio API | Low-latency sound effects |
| Saving | localStorage (JSON, versioned) | No server needed |
| Testing | Vitest | Unit tests for rules, sim and franchise logic |
| Hosting | Static files (GitHub Pages, Netlify or similar) | Free and easy |

No game engine or framework is required. If the team prefers one, Phaser 3 is an acceptable substitute for the rendering and input layers.

### 1.5 Out of scope for version 1

- Online multiplayer
- Real teams, leagues, players or logos
- 3D graphics
- Women's lacrosse rules (a possible later mode)
- In-app purchases or ads

## 2. Core gameplay

The player controls whoever has the ball on offense. The view is top-down at a slight tilt (about 3/4), and the field scrolls horizontally toward the opponent's goal on the right of the screen.

### 2.1 Controls

| Action | Touch | Keyboard / mouse |
| --- | --- | --- |
| Move ball carrier | Drag anywhere on the left half of the screen (floating virtual joystick) | WASD or arrow keys |
| Pass | Press anywhere on the right half (off the goal view when in range), slide back like a slingshot, release | Click anywhere off the goal view, drag back, release |
| Shoot | In range, press the right half and hold still for a moment, keep holding for power, slide to aim, release. Holding on the goal view aims at that spot | Same with the left button, right-click drag, or Space to charge and mouse to aim |
| Dodge | Tap the right side; goes the way the joystick is pushing | Left click or E |
| Ground ball scoop | Tap when the prompt appears | F |
| Pause | Pause button, top corner | Esc or P |

### 2.2 Movement and cradling

- Ball carrier speed = base speed × the player's Speed rating, minus 10% while cradling
- Momentum: players take about 0.15 s to reach full speed and to stop, so movement feels weighty but responsive
- Keep the ball away from defenders: a defender within check range rolls a check every 0.5 s (see 2.6)

### 2.3 Passing

1. Player presses the right side of the screen and slides back; the throw goes the opposite way. No teammate has to be tapped. Time slows to 40% while aiming (a "bullet time" aim window lasting up to 2 s).
2. A dotted arc shows the pass path. The slide sets distance and power together: a longer slide throws farther and harder. The teammate who can best reach the landing spot is highlighted and runs to it. Letting go with almost no slide cancels.
3. On release the ball flies toward the aim point, not the receiver. Leading a cutting teammate is the skill.
4. **Catch check**: catch chance depends on distance from the ball's landing spot, pass speed and the receiver's Stick Skill rating. A miss leaves a loose ball.
5. **Interception**: a defender in the ball's path can knock it down or pick it off, based on their Defense rating.

### 2.4 Shooting

1. The ball carrier must be inside shooting range (roughly 15 yards from goal, marked by a subtle arc).
2. A large goal view sits in the center of the screen, faint when in range and solid while aiming. The player presses anywhere on the right half and holds still for 0.25 s; the press becomes a shot instead of a pass, and sliding then moves the reticle. Sliding first makes it a pass, and a quick tap dodges. Holding on the goal view itself aims at that spot.
3. A shot let go right away has medium power. A power meter fills as they hold and waits at 100% for 0.6 s. Holding longer overcharges: no extra speed, and a wider accuracy spread.
4. **Accuracy spread**: a circle around the reticle, shrunk by the shooter's Accuracy rating and widened by power, movement and nearby defenders.
5. **Shot types**: overhand (fast, high), sidearm (lower, curves slightly) and bounce shot (aim low; it skips off the turf and is harder for the goalie to read). The type is chosen automatically by where the player aims.
6. **Goalie save**: the goalie reacts after a delay based on their rating. Corners and bounce shots beat the goalie more often. Shots on the goalie's stick side are easier to save.

### 2.5 Dodges

| Dodge | Effect | Risk |
| --- | --- | --- |
| Split dodge | Quick change of direction, shakes a defender for 0.4 s | Low |
| Roll dodge | Spins past a defender, longer shake (0.7 s) | Higher chance to lose the ball if the timing is off |
| Face dodge | Fakes a pass, freezes the defender briefly | Only works when the defender is directly in front |

Each dodge has a 1 s cooldown. A successful dodge shows a quick "juke" text pop and a small screen effect.

### 2.6 Checks and turnovers

- Defenders near the ball carrier attempt checks. Check success is the defender's Defense rating vs. the carrier's Stick Skill rating.
- A successful check knocks the ball loose, creating a ground ball.
- Big body checks cause a short screen shake and can knock the carrier down for 0.5 s.

### 2.7 Ground balls

- A loose ball rolls and slows with friction.
- The nearest player on each team runs to it automatically. The player's side gets a **timing prompt**: a shrinking ring around the ball. Tapping inside the sweet spot wins the scoop.
- If the CPU wins, possession changes.

### 2.8 Faceoffs

- Happen at the start of each quarter and after every goal.
- **Timing minigame**: "SET..." shows, then "GO!" after a random delay (0.5–2 s), with a whistle once there is sound. The player taps anywhere as soon as they see it. Their reaction time is compared to the CPU's, modified by both faceoff specialists' Faceoff ratings.
- The winner knocks the ball back toward their own side, and it's loose: both teams' wings race in and play goes on from wherever it's scooped. Winning usually gets you the ball, and losing it isn't always the end.
- Tapping early counts as losing it.

### 2.9 Defense (CPU possessions)

Team B attacks toward the left of the screen, with 14 s on the shot clock. You control whoever is guarding the ball, and switch by yourself when they pass. With your thumb off the stick, your defender stays in front, but slowly.

| Input (right side) | Move | Good for | Beaten by |
| --- | --- | --- | --- |
| Tap | Poke check | Knocking the ball loose, best while they plant or wind up | A miss leaves you off balance |
| Hold | Body up | Slowing them and pushing them wide | A roll dodge, if you don't let go |
| Swipe | Lunge | Cutting off a dodge, picking off a pass, blocking a shot | Going too early |
| Swipe at the ball carrier | Body check | Knocking them down, and often the ball loose. Best while they plant or wind up | A miss takes you out of the play longer than anything else. From behind it does nothing |

- Team B's dodges and shots have a visible tell (a flashing ring and "!").
- If you get beaten, a teammate slides over late and you switch to them.
- **Saves:** when they shoot, the view switches to your goalie's eyes and everything but the shooter and ball dims for about half a second. Then the ball comes, in slow motion, with a bright tail, while a ring closes in on where it will land. Slide whichever thumb is down, anywhere: a little goal appears around it, and where your thumb is in that goal is where the net is in the real one. A ball that lands inside the net is nearly always saved.
- **Winning the ball:** a scoop or pick-off turns the play around on the spot. After a save your goalie has it and your teammates break upfield: slide back to throw it like any other pass, but with more range. After 4 s without a throw, the goalie picks somebody. A ball that went out or was left by the shot clock is picked up there by your nearest player. Either way you get 30 s on the shot clock.
- **Team B's turn starts the same way:** they bring it up from wherever they won it, with 20 s, and you can check them all the way. Only goals and the ends of quarters reset everyone.
- In the open field everyone sprints, so a run upfield takes about 4 to 7 seconds.
- Target: Team B scores on about 3 in 10 possessions against a good player, 4 or 5 against a beginner.
- The pause screen can switch to **quick text**: a short sequence you tap through, with the outcome rolled from the balance file.

### 2.10 Penalties (simplified)

- A rough check has a small chance to draw a penalty (slashing, cross-check).
- Penalties cause a 30-second man-up or man-down: the penalized team plays with 5.
- An offsides violation happens if the player carries the ball back past midfield with too many players over. This is rare and is mostly handled by the AI.

## 3. Rules, game flow and AI

Rules are simplified men's field lacrosse: 10 players a side in real life, reduced to **6 on the field per team in Retro Lax** (3 attack-zone players, 2 midfielders, 1 goalie on offense) so the action stays readable on a phone.

### 3.1 Match structure

| Setting | Default | Options |
| --- | --- | --- |
| Quarters | 4 | 4 |
| Quarter length (game clock) | 1:25 playing defense, 2:15 with quick text; either way a game takes about 5 real minutes | To be decided |
| Real-time speed | Game clock runs 1.5× real time during live play | Fixed |
| Shot clock | 20 s (30 s when you win it on defense, 14 s for Team B) | On / off |
| Overtime | Sudden death with no game clock: faceoff, then the next goal wins | Fixed |
| Ties in the regular season | Not allowed (overtime always) | Fixed |

### 3.2 Possession flow (player offense)

1. **Start**: faceoff win, ground ball win, save, CPU turnover or CPU shot out of bounds.
2. **Clear**: the ball starts in the defensive half. The player has 20 s to carry or pass it over midfield, or it is a turnover.
3. **Settle**: teammates move into an offensive set (see 3.5).
4. **Attack**: the player dodges, passes and looks for a shot before the shot clock expires.
5. **End**: goal, save, miss, turnover or shot clock violation.

### 3.3 Shots that miss

A shot that goes wide and out of bounds goes to whichever team has a player closest to where it left the field, matching real lacrosse. A shot that hits the post makes a loud clank and creates a ground ball.

### 3.4 CPU possessions

CPU possessions are simulated (see 2.9). The outcome is rolled from:

- CPU offense rating vs. player team's defense rating
- Player goalie's rating (affects save chance)
- Difficulty setting

A CPU possession takes about the same game-clock time as a real one (20–40 s), so scores stay realistic: a typical final is around 10–8.

### 3.5 Teammate AI (offense)

- **Formation**: a 2-2-1 set (2 attackers behind or beside the goal area, 2 midfielders up top, 1 crease attacker) when settled
- **Getting open**: each teammate picks a target spot and moves to it. Every 2–4 s, one teammate makes a cut toward the goal. Cutting players are highlighted so the player can see the pass opportunity.
- **Spacing**: teammates keep at least 5 yards from each other and from the ball carrier
- **Backing up shots**: after a shot, the nearest teammate runs to the end line to try to win possession if the shot misses
- **Calling for the ball**: an open teammate briefly shows a "!" icon

### 3.6 Defender AI

- **Man-to-man**: each defender is assigned one attacker and stays goal-side of them
- **Ball pressure**: the defender on the ball carrier closes in and attempts checks
- **Slides**: if the ball carrier beats their defender (after a dodge), the nearest other defender slides to them, leaving someone open. This is the main way players create good shots.
- **Recovery**: defenders who get beaten sprint back toward their assignment
- **Reaction delay**: 0.1–0.4 s depending on difficulty and ratings, so defense isn't perfect

### 3.7 Goalie AI

- Stays on an arc in front of the goal, positioned between the ball and the center of the goal
- On a shot, waits for a reaction delay (based on rating and difficulty), then moves the stick toward the predicted ball position
- Save chance is higher for shots near the body and lower for corners and bounce shots
- After a save, the goalie clears the ball, starting the player's next possession or the CPU's

### 3.8 Difficulty levels

| Level | Defender reaction | Goalie reaction | CPU sim boost |
| --- | --- | --- | --- |
| Rookie | 0.4 s | 0.35 s | −15% |
| Varsity | 0.25 s | 0.25 s | 0% |
| All-American | 0.15 s | 0.18 s | +10% |
| Legend | 0.1 s | 0.12 s | +20% |

## 4. Franchise mode

The player is the coach and general manager of one team in a fictional 16-team league. They play every game on their schedule, and between games they manage the roster, money and facilities.

### 4.1 League structure

- 16 fictional teams in 2 conferences of 8, with procedurally generated city names, nicknames and color schemes (the player's team is created by them)
- **Regular season**: 14 games (play each conference rival once, plus 7 cross-conference games)
- **Playoffs**: top 4 in each conference; single elimination; conference semifinal, conference final, then the championship game (the "Retro Cup")
- One season is about 2–3 hours of play

### 4.2 Roster

- **Roster size**: 18 players
- **Starting lineup on field**: 2 attackers, 1 crease attacker, 2 midfielders, 1 goalie (the player picks starters in the roster screen)
- **Faceoff specialist (FOGO)**: 1 dedicated player, used only for faceoffs
- **Defensemen**: on the roster and rated, used in the CPU possession sim

### 4.3 Player attributes

Every player has ratings from 1 to 10 (shown as pixel stars, half stars allowed).

| Attribute | Affects | Used by |
| --- | --- | --- |
| Speed | Movement speed, chasing ground balls | All |
| Stick Skill | Catching, cradling under pressure, check resistance | Attack, Mid |
| Shot Power | Shot speed | Attack, Mid |
| Accuracy | Shot and pass accuracy spread | Attack, Mid |
| Defense | Checks, interceptions, sim defense strength | Defense, Mid |
| Goaltending | Reaction time, save chance | Goalie |
| Faceoff | Faceoff minigame bonus | FOGO |
| Stamina | How fast performance drops late in games | All |

Other player fields: name, number, position, age (18–35), overall rating, potential (hidden until scouted), contract (salary + years), morale, XP, injury status and career stats.

### 4.4 Player development

- Players earn XP from games: goals, assists, saves, ground balls, caused turnovers and wins
- At an XP threshold, a player gains a **skill point** the player can spend on any attribute (up to their potential cap)
- **Aging**: players under 25 improve faster; players over 30 lose 0–1 points of Speed and Stamina each offseason; most players retire between 32 and 36

### 4.5 Morale and chemistry

- Each player has morale from 0 to 100
- Morale goes up with wins, playing time, team success and good facilities
- Morale goes down with losses, being benched, low salary compared to their rating, and losing a teammate they're close to
- Low morale (below 30) lowers performance and makes contract renewal hard
- **Team captain**: one player chosen by the player. A high-rated, high-morale captain gives a small morale boost to the whole team
- Random events between games, such as a player asking for more playing time or a rookie wanting a mentor, where the player picks a response

### 4.6 Contracts and salary cap

- **Salary cap**: a fixed league-wide cap, for example 100 "cap points"; salaries range from 1 to 15
- Contracts last 1–4 seasons
- **Re-signing**: in the offseason, players with expiring contracts ask for a new deal based on rating, age and morale. The player can accept, negotiate once or let them leave
- **Free agency**: unsigned players from other teams are available in the offseason
- **Releasing a player**: costs part of their remaining salary against the cap that season

### 4.7 Draft

- Happens every offseason. 3 rounds, order based on reverse standings
- **Draft class**: about 60 generated prospects with partly hidden ratings
- **Scouting**: the player has scouting points to reveal ratings and potential for chosen prospects
- Drafted players start on cheap 3-year rookie contracts

### 4.8 Facilities and money

- The team earns money from wins, playoff runs and fan support
- Money is spent on facility upgrades, each with levels 1–5:

| Facility | Effect per level |
| --- | --- |
| Training field | +XP gain for all players |
| Stadium | +fan support and money per home game |
| Medical center | Shorter injuries, fewer injuries |
| Film room | +scouting points for the draft |
| Locker room | +morale recovery |

- **Fan support** (0–100): goes up with wins and exciting games; lowers if the team keeps losing. If it gets very low, the owner warns the player, and two straight bad seasons can get them fired (game over for that save)

### 4.9 Injuries

- Small chance of injury after hard checks, higher with low stamina
- Injuries last 1–6 games; the medical center shortens them
- Injured players can't play, which forces lineup changes

### 4.10 Records and history

- Season stats and career stats for every player
- League leaders (goals, assists, saves, ground balls)
- Season awards: MVP, Rookie of the Year, Goalie of the Year
- A **trophy room** with past championships and a list of franchise records
- A hall of fame for retired players who reach career milestones

## 5. Screens, art, audio and saving

### 5.1 Screen list

| Screen | Contents |
| --- | --- |
| Title | Logo, "Tap to start", animated field background |
| Main menu | New franchise, continue, quick match, settings, how to play |
| Team creation | City, nickname, 2 team colors, logo pick (from \~20 pixel icons), difficulty |
| Franchise hub | Next game card, record, standings preview, buttons for roster, schedule, facilities, finances, league |
| Roster | Player list with stars, position filter, lineup editor, player detail card (ratings, contract, morale, stats, spend skill points) |
| Schedule | All games with results and upcoming opponents |
| Standings | Both conferences, playoff line marked |
| Pre-game | Matchup card (records, key players), "Play" button |
| In-game HUD | Score, quarter, game clock, shot clock, possession arrow, pause button |
| Pause | Resume, settings, quit to hub (counts as a forfeit in franchise mode) |
| Post-game | Final score, player-of-the-game, box score, XP earned, morale changes |
| Offseason | Steps in order: awards, retirements, re-signing, draft, free agency, new season |
| Facilities | 5 facility cards with level and upgrade cost |
| League | League leaders, awards history, trophy room, hall of fame |
| Settings | Music volume, SFX volume, haptics, controls (touch layout), quarter length, difficulty |
| How to play | Short illustrated tutorial cards |

### 5.2 Art direction

- **Resolution**: internal canvas 320×180 pixels, scaled up by whole numbers with nearest-neighbor filtering
- **Palette**: a limited 32-color palette, with team colors swapped in via palette mapping
- **Field**: bright green turf with white lines, goals with mesh nets, creases, the midfield line and the restraining lines
- **Players**: 16×16 sprites with a helmet, stick and jersey; the jersey and helmet use the team's 2 colors
- **Animations** (frames): idle (2), run (4), cradle-run (4), pass (3), shoot (4), dodge (3), check (3), fall (3), celebrate (4); goalie stance (2), save left/right/high/low (3 each), clear (3)
- **Effects**: ball shadow, shot trail, net ripple on goals, dust on hard checks, confetti for championships
- **UI**: chunky pixel font (an open-licensed one), rounded pixel buttons, stars for ratings
- **Placeholder rule**: milestones 1–3 may use colored shapes; final art comes in milestone 6

### 5.3 Audio

| Sound | When |
| --- | --- |
| Stick clack | Pass released, catch, check |
| Shot whoosh | Shot released |
| Net swish | Goal |
| Post clank | Shot hits the post |
| Goalie thud | Save |
| Whistle | Faceoffs, penalties, end of quarter |
| Horn | End of game, goals |
| Crowd | Ambient loop; rises during attacks; cheer on goals |
| UI clicks | Menus |
| Music | Chiptune loop for menus; a short victory tune |

All sounds are original or from open-licensed libraries (CC0). Sounds can be generated with a chiptune tool such as jsfxr.

### 5.4 Saving

- Auto-save after every game and every offseason step
- 3 save slots
- Save data is versioned JSON in localStorage, with a migration function for each new version
- Export / import save as a file (backup)
- In-game state is not saved mid-match; quitting a franchise match counts as a loss

## 6. Architecture, data models and milestones

Keep game logic separate from rendering, so rules, AI and the franchise sim can be unit-tested without a canvas.

### 6.1 Folder structure

```
retro-lax/
  index.html
  src/
    main.ts              # boot, canvas setup, scene manager
    core/                # game loop, input, camera, audio, save system, RNG (seeded)
    match/               # on-field game: entities, physics, rules, match state machine
      ai/                # teammate, defender, goalie AI
      sim/               # CPU possession simulation
    franchise/           # league, schedule, roster, contracts, draft, development, morale, facilities
    ui/                  # screens, HUD, buttons, pixel font rendering
    data/                # name lists, team name parts, balance constants (one tuning file)
    assets/              # sprites, sounds, fonts
  tests/                 # Vitest unit tests
```

### 6.2 Core data models (TypeScript sketch)

```ts
type Position = 'ATT' | 'CREASE' | 'MID' | 'DEF' | 'GOALIE' | 'FOGO';

interface Ratings {
  speed: number; stickSkill: number; shotPower: number; accuracy: number;
  defense: number; goaltending: number; faceoff: number; stamina: number;
}

interface Player {
  id: string; firstName: string; lastName: string; number: number;
  position: Position; age: number; ratings: Ratings; potential: number;
  contract: { salary: number; yearsLeft: number };
  morale: number; xp: number; skillPoints: number;
  injuryGamesLeft: number; stats: SeasonStats[];
}

interface Team {
  id: string; city: string; nickname: string;
  colors: [string, string]; logoId: number; conference: 'EAST' | 'WEST';
  roster: string[]; lineup: Record<string, string>; // slot -> playerId
  facilities: { training: number; stadium: number; medical: number; film: number; locker: number };
  money: number; fanSupport: number; isPlayerTeam: boolean;
}

interface Game {
  id: string; week: number; homeId: string; awayId: string;
  result?: { home: number; away: number; overtime: boolean; boxScore: BoxScore };
}

interface FranchiseSave {
  version: number; seed: number; season: number; week: number;
  phase: 'REGULAR' | 'PLAYOFFS' | 'OFFSEASON';
  teams: Team[]; players: Record<string, Player>; schedule: Game[];
  history: SeasonHistory[]; settings: Settings;
}
```

### 6.3 Match state machine

`PRE_GAME → FACEOFF → LIVE_PLAYER_OFFENSE | CPU_POSSESSION_SIM → (GOAL_CELEBRATION → FACEOFF) | (TURNOVER → next possession) → QUARTER_BREAK → … → OVERTIME? → FINAL`

### 6.4 Technical requirements

- All balance numbers (speeds, ranges, probabilities, timings) live in one `data/balance.ts` file for easy tuning
- Seeded RNG for the franchise sim so bugs can be reproduced
- Other teams' games are simulated instantly with the same sim as CPU possessions, run over a whole game
- Touch input must support at least 2 simultaneous touches (move + pass)
- Respect `prefers-reduced-motion`: turn off screen shake
- No external network calls at runtime

### 6.5 Milestones

1. **Prototype**: one player vs. a goalie and 2 defenders. Movement, passing to 1 teammate, shooting, goalie saves. Colored shapes for art. *Done when shooting and passing feel good.*
2. **Full possession**: 5v5 + goalies, teammate and defender AI, checks, ground balls, dodges, shot clock.
3. **Full match**: faceoffs, quarters, clock, CPU possession sim, scoring, overtime, HUD, pause, post-game screen. A complete quick match is playable.
4. **Menus and team creation**: title, main menu, settings, team creation, quick match setup.
5. **Franchise mode**: league generation, schedule, standings, roster, lineup, XP and skill points, morale, contracts, draft, free agency, facilities, playoffs, offseason, saving.
6. **Art, audio and polish**: final sprites and animations, sounds and music, celebrations, goal replays (last 3 s in slow motion), tutorial, goalie mode, achievements.
7. **Balance and release**: playtest tuning, performance pass on mobile, bug fixing, static deploy.

### 6.6 Acceptance criteria for version 1

- [ ] A quick match can be played start to finish on a phone in landscape with touch only
- [ ] A quick match can be played start to finish on desktop with mouse and keyboard
- [ ] Runs at 60 fps on a mid-range phone during 6v6 play
- [ ] A full franchise season, playoffs and offseason can be completed, saved, closed and resumed
- [ ] 5 seasons can be simulated in a row without errors or broken saves
- [ ] Typical final scores fall between 6 and 16 total goals on Varsity difficulty
- [ ] Unit tests cover the rules engine, possession sim, contracts and cap, draft and save migration
- [ ] No real team names, logos or player names appear anywhere in the game

### 6.7 Notes for Claude Code (plan mode)

- Build one milestone at a time, and stop after each one so I can playtest before continuing
- Start milestone 1 with placeholder shapes. Don't build menus or the franchise until the on-field game feels fun
- Ask before adding any dependency beyond Vite, TypeScript and Vitest
- After each milestone, list what was built, how to run it (`npm run dev`), and the balance numbers worth tweaking

### 6.8 Open questions

- Should the player also control defense from the start (goalie mode), or keep it in milestone 6?
- Box lacrosse (indoor, walls, smaller field) as a second mode after version 1?
- Name for the championship trophy: "Retro Cup" is a placeholder
