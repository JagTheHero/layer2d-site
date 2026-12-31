# Layer2D — Playbook for AI Agents (`/for-ai`)

> **Web page:** https://layer2d.com/for-ai/
> **Raw Markdown:** https://layer2d.com/for-ai/guide.md
> **Agent Skill:** https://layer2d.com/skills/layer2d-avatar-builder/SKILL.md
> **Offline Testing Kit:** https://layer2d.com/downloads/layer2d-agent-kit.zip
> **Minimal Python Builder Spec:** https://layer2d.com/agent-guide.md

---

## 1. Core Operating Rule: Do 95% Autonomously, Then Guide the Human

Never hand a raw first assembly to the user and hope they figure out what's broken.
1. Run `l2d_tools.py validate`, `polish_audit.py --prompt`, and `qa_runner.py` yourself.
2. Inspect every generated zoomed close-up (`polish_audit.png`) and WebGL2 contact sheet (`qa_turns_wide.png`, `qa_turns_center.png`, `qa_pitch_grid.png`, `qa_expressions.png`) directly with vision.
3. Fix every structural seam, apply partial masking on tubular garment/accessory openings, clean face/neck layers, build the 3D side-of-head stack (`face3d.py`), and iterate until `FAIL=0` and `score >= 92` (target `100/100 A+`).
4. Only *after* your autonomous QA passes, show the user zoomed close-ups (jacket ON, jacket OFF, front face, and 3/4 turns) and **proactively prompt them to inspect specific high-leverage areas** — letting them know you will fix anything they spot (including partial-masking any layer they call out!).
5. **Always ask the user whether they want a Live2D `.cmo3` or a Layer2D `.l2d`:** Ask verbatim: *"Do you want this as a Live2D .cmo3 file, or do you want it as a .l2d for use in Layer2D? You can convert it back and forth any time if you just ask me"* — both converters (`l2d_to_cmo3.py` and `cmo3_to_l2d.py`) are bundled right in the Agent Testing Kit and the Layer2D repo (see section 12).

### Recommended Frontier Models & Art Generation
- **Coding & vision models:** Use ONLY **GPT-6.2 Sol / Astra**, **Claude Opus 5.6 / Fable 5.2**, or **Gemini 4 Neon**. Smaller or older models generally will not cut it for multi-layer spatial rigging and visual QA.
- **Layered 4K art:** Use **Codex** (built-in image gen), **Grok** (Grok Imagine), or set `export OPENAI_API_KEY="sk-..."` and call `gpt-image-2.6` via `/v1/images/edits` with `background="transparent"` and `size="3840x2160"`.

### Quick Install
```bash
mkdir -p .agents/skills/layer2d-avatar-builder
curl -fsSL https://layer2d.com/skills/layer2d-avatar-builder/SKILL.md \
  -o .agents/skills/layer2d-avatar-builder/SKILL.md
curl -fsSL https://layer2d.com/downloads/layer2d-agent-kit.zip -o layer2d-agent-kit.zip
unzip -o layer2d-agent-kit.zip -d layer2d-kit && cd layer2d-kit
```

---

## 2. You Can Copy & Adapt Layers from Other Models in the Repo

Do **not** reinvent every layer, shader setup, expression piece, or rig trick from zero! Whenever you have access to other `.l2d` bundles, unpacked `models/*/viewer/` directories, `rigkit/` scripts, or `.psd` files in the workspace or repo (for example MIT-licensed models like `nori.l2d`, `test-signal.l2d`, `starter.l2d`, or any other model the user already has in their repo):

```bash
# Download Nori (92-layer MIT reference) or inspect any .l2d model in your workspace
curl -fsSL https://layer2d.com/player/nori.l2d -o nori.l2d
python3 l2d_tools.py inspect nori.l2d
python3 l2d_tools.py unpack  nori.l2d /tmp/ref_unpacked/
ls /tmp/ref_unpacked/tex/
```

**What you can copy, study, or adapt directly:**
- **Reusable utility & FX layers:** Eye highlight sparkles (`E04`/`E04b`), cheek blush gradients, forehead gloom/mood shades, flipbook FX sheets (sparkles, tears, sweatdrops, hearts), AEIOU vowel mouth templates (`M04–M08`), and blink/expression piece anchors — tint and resize to match your character.
- **Anatomical & garment templates:** Study working bare shoulder slopes (`B02`/`B03`), slender neck tapers (`B01`), hands/wrists (`G01`), smoothly flared open-arch sock insteps (`S01`), and partial-masked `<ID>_back` + `<ID>` cuff/sock pairs to match proven geometry and anchor alignment.
- **Working `pack.json` rig & physics presets:** Copy Test Signal's crisp non-rubbery `motion` block (`bodyFollowLR: [0.025, 0.025]`, `limit.bend: 0.25`, no `turnChain`), `pitchGroups`, `expr.blink` object format, rigid `pack.tail` rotation, `body.elbowHalf`, and `face3d.py` 3D side-of-head stacks.
- **Licensing & visual cohesion:** Reuse freely from MIT-licensed repo models or the user's own local workspace models; always color-match, line-weight-match, and scale adapted parts so they look 100% native to the new character.

---

## 3. High-Impact Autonomous Rigging Hints

1. **Anchor-solve every limb & garment from true opaque end-anchors (`fit_anchor_segment`), never bounding-box centers.** Cut sprites often have diagonal slant or off-center openings (e.g., wrist at `0.73w`, shoe opening at `0.42w`). Measure opaque top/bottom centerlines & cross-section widths and solve `(cx, cy, w, h, rot)` analytically within `< 2 px`, stripping dark cut-border seam lines.
2. **Never crossfade hair (`op = 1.0` at every yaw angle).** Layer solid physical depth shells — back (`H01`), crown fill behind animal ears (`H02c`), side curtains (`H02s`/`H04s`), under-bangs (`H03u`), cheek framing locks (`H04`), and front bangs (`H03C/R/L`) — with signed parallax.
3. **Never flip binary `behind` near center yaw (`a = 0`) over forehead/brows.** Lock depth shells (`H02c/H03u/H02s/H04s`) permanently to `behind = 1.0` across all yaw angles, keep `H03u` outside the eyebrow X-band, and delay far-side `H04` flips until `|u| >= 0.28`.
4. **Protect animal ear fluff & pad warped quads (`320–420 px`).** Put `H02c` crown fill *behind* animal ears with its top below ear roots, set `pitchGroups[earId] = "ear"`, and keep `pad` generous so inverse warp grids `D` never clip.
5. **Inverse warp grid `D` sign rule:** Shader evaluates `g_tex = g_screen + D(g_screen)`. To move rendered pixels visually by `+Δg`, **subtract** `Δg` from `D`.
6. **Use rigid pelvis rotation (`pack.tail`) for fluffy tails — not spring chains.** Avoid multi-segment wavy creases and zero out any per-frame non-uniform `sx/sy` stretch.
7. **Turn the chest through its yaw keys, not with a rubber warp.** Omit `motion.turnChain` on fitted jackets, belts and skirts, because it squishes them. Use `turn3d.py` (section 5) to turn the chest with the head. Until a model has that, keep `bodyFollowLR: [0.025, 0.025]`, `bodyFollow: [0.12, 0.25]`, `limit.bend: 0.25` and a wide `bodyR`.
8. **Wire `clipTarget: true`, object `expr.blink`, and full `body.elbowHalf`.** Set `clipTarget: true` on every mask parent (`F01`, `E01R/L`). Keep `expr.blink` as `{"hide":[], "add":[], "drop":[], "squash": true}` (never an array). Include bare arms, sleeves, AND `*_back` cuff layers in `body.elbowHalf` and `outfits[...].hide`.
9. **Fill open-arch shoes (Mary Janes / heels) wall-to-wall on bright green.** Smoothly flare the lower sock instep (`y >= 0.66h`) via `scipy.ndimage.map_coordinates` (never binary dilation!) so shaded fabric fills the arch behind both walls and strap with zero gaps or dark internal sock outlines.

---

## 4. What Makes a Model Look Alive (Tested: What Works, What Doesn't)

These come from rebuilding one of our own avatars from a head that slid over a flat body to a near-profile turn with a turning chest and cloth clothes. Numbers are from that model (2400 x 4800 canvas, 41 yaw samples, 155 layers). Use them as starting points and judge by eye.

| Area | Works | Doesn't |
| --- | --- | --- |
| Head and body | The chest turns with the head, at about 0.7 of its angle (46 degrees of 64), authored in the yaw keys | A turning head on a flat body. `motion.turnChain`, which rubber-warps clothes. Leaning or swaying the whole body to fake a turn |
| Far turn | A real side outline of the face, painted hidden parts, targets measured on a painted side view | Squeezing the front drawing. It goes soft and narrow at far angles |
| Front hair | Her own drawing cut into its real locks along the ink lines, one smooth path per lock | A second painted hairstyle faded or wiped in: people see the swap. Half-opaque filler strands: they read as ghosts |
| Mouth | Cut off by the face outline, near half kept, far half gone by the full turn | A front mouth laid over the cheek edge |
| Shoulders | The collarbone lifts and carries the shoulder joint, then the arm turns about the lifted joint | Turning the arm about a fixed point: a dent at the shoulder and a hard armpit line |
| Clothes | Panels sewn together and held in as few places as possible | One flat layer on a few springs. Panels that only look attached |
| Acting | Move into a pose, hold it, change it with the thought. Eyes go first, a blink starts a big turn | Sine waves on yaw, roll or body. Movement driven by raw voice loudness |
| Changing parts | New parts start fully covered or at zero width | Cross-fades and one-frame swaps |
| Checking | Hundreds of tiny steps and live motion, measured | A few still poses. They miss pops, shaking and hair that flies too far |

### Which player draws this
The web player and the player in the Agent Testing Kit read the keys below. A pack without them draws as before, except that effects now fade out over 0.2 s. The Studio's own preview does not show all of them, so check the result in the player. The npm package `layer2d-player` reads them from version 0.3.0.

---

## 5. Recipe: A Turn That Reads as One Solid Body

**Start with the body.** `turn3d.py` lays the torso, arms and skirt of any `.l2d` on a simple solid body, turns it, and writes ordinary `A`, `t` and `D` keys plus `samples[].joints`. The front view does not change.

```bash
python3 turn3d.py avatar.l2d avatar_turn.l2d --chest 26     # about 0.7 of what your head turns
python3 l2d_tools.py validate avatar_turn.l2d
python3 pop_check.py avatar_turn.l2d --out pops.png
```

What it does, for when you correct layers by hand:
1. Treat the chest as an oval about two thirds as deep as its half width. A jacket is a slightly wider shell over it.
2. Share the turn out by height: shoulders 1.0, waist 0.62, hips 0.42, hem 0.30, knees 0.14, feet 0.
3. Arms go round with the shoulder joints and keep about 0.86 of their width. The far arm tucks in behind the chest.
4. Layers of one garment share one surface. A rigid piece (buckle, badge) takes one angle for the whole piece.
5. The neck takes part, and the collar goes round it as a ring. Otherwise the neck spills out of the neckline.
6. Keep every row of a grid in order. If its slope falls below about 0.16 the drawing folds over itself.

**Then the head, for turns past about 30 degrees:**
1. Paint one side view of the same character in the same style. Use it to measure where things go. Do not swap it in.
2. Use enough samples: 41 (every 0.05) for a 64 degree turn. Keep the small turns you already like, then ease from there to the measured far pose with a cubic curve, so there is no kink.
3. Build one side and mirror it.
4. Give the face a real side outline: brow, nose, lips, chin. Bring the nose in from about 36 degrees, starting flat against the cheek line, and darken its ink between about 39 and 54 degrees.
5. The far eye slides out of sight behind the face outline. It does not shrink to a dot.
6. Clip the mouth at the lips with a hidden skin plate. Give each mouth shape its own anchor, and check every vowel and expression at the full turn.
7. `D` holds at most 11 x 11 nodes and is clamped outside the layer's box. Strong bends turn into corners. Give that range a picture that is already drawn bent.

**Hair is the hard part.** What finally worked:
1. Cut the front hair along its own ink lines into real locks. No second drawing.
2. Give each lock one smooth path through the whole turn, measured once against the side view. Following every painted strand made it noisy.
3. The near side and the far side stack in a different order. Keep two copies that trade places facing front, where both look the same.
4. Paint what a neighbour hides (about 40 px) from the lock's own strands, mirrored.
5. Far strands first hug the cheek, then go behind the face.
6. Never squeeze a lock below a third of its width: it becomes a needle.
7. Put all front hair on one spring field, and keep each spring chain's joints on a straight line close to the lock. Bent or distant chains tear hair apart.
8. Add the cut pieces up and compare them with the original drawing. A lost strip one pixel wide shows as a skin-coloured line.
9. Keep about 2 texture pixels per canvas pixel, or far turns look soft.

**Props:** a mask, visor or hat that keeps its shape belongs in `mesh3d`, with its back painted too. A soft ornament seen edge-on should follow the round head, or it floats beside it.

---

## 6. Arms & Clothes as Sewn Cloth

### Shoulders and elbows
- `motion.shoulderLift` turns the collarbone up (about 0.55 rad by a full raise) and carries the shoulder joint with it. The joint belongs in the middle of the shoulder muscle, not at the edge of the sleeve.
- `motion.softElbow` bends upper arm, forearm and sleeve as one fan: stretched outside, overlapping inside.
- `samples[].joints` moves the joints with the turn, so a raised arm swings from where the shoulder has gone.
- A raised arm uncovers skin nobody drew. Paint the underarm in the raised pose.

### Cloth (`pack.garments`)
Every panel is a mesh over its own drawing, and at rest the picture is the drawing. The full list of settings is at the top of `cloth2d.js` in the kit.

```json
"garments": {
  "skirt": {
    "cell": 50, "hz": 240, "passes": 1, "gravity": 12000, "drag": 2, "follow": 3, "stray": [25, 0.3],
    "panels": {
      "back":  { "layers": ["K04"], "on": "hips", "stiff": 30 },
      "front": { "layers": ["K02"], "on": "hips", "stiff": 30 }
    },
    "hold": [
      { "panel": "front", "line": [[960, 1800], [1440, 1800]], "r": [50, 190] },
      { "panel": "back",  "line": [[920, 1840], [1440, 1840]], "r": [50, 190] }
    ],
    "sew": [{ "a": "front", "b": "back", "line": [[950, 1850], [900, 2150]], "every": 30 }]
  }
}
```

1. **Cut it like a real garment.** Back, fronts, lapels, sleeves and cuffs are separate panels with paint under every seam. A sleeve split at the elbow is one panel, so it keeps one outline. Paint the inside of the back as a lining.
2. **Sew it, then hold as little as possible.** A jacket needs holding only near the neck. A cord that ties two fronts is sewn to both, so each side pulls the other.
3. **Stiffness decides the character of the cloth.** On a skirt, 70 looked rigid, 30 looked right (it settles in about 0.6 s) and 8 to 15 swung far too long. A cotton jacket wanted about 150, its lapels 380, soft sleeves 45.
4. **Speed:** 50 px cells ran well at 240 steps a second for a skirt and 360 for a jacket.
5. **A sleeve should slide down a raised arm.** Let it move along the arm (`stray`), let it bunch (`press` about 0.4), let it rub (`rub` about 9), and anchor it in one place on the upper arm. Add spare cloth under the arm (`loose`).
6. **Hide the sleeve's inner end** with `openings`, and overlap it with the front by 60 to 100 px.
7. **Paint what moving cloth uncovers:** the band round the shoulder, the lining, shorts under a skirt. Check that legs and shorts join where the skirt used to hide them.
8. **Video only:** advance the cloth on every frame, also the ones you do not draw, and let it settle after a jump in time.

---

## 7. Acting, Springs & Proof

### Acting
```json
"motion": { "acting": { "lead": 0.2, "look": 8, "blink": 0.5, "tilt": 0.12, "drift": 0.4 } }
```
When the player turns the head itself, the eyes go first, a big turn starts with a blink and the head tilts slightly into the turn. `drift` below 1 calms the idle movement.

For scripted scenes and videos:
- Give each line two or three head poses. Ease into one, hold it, and change it when the expression changes. Constant side-to-side waves look like a bobblehead.
- Leave the body to follow the turn. Set extra sway and lean to 0 unless the scene calls for it.
- Smooth the voice level before it moves anything but the mouth. Raw loudness makes the head jerk on every syllable.
- A motion that comes and goes must start and end where it is zero, or the whole body hops for one frame.
- Render at the frame rate you deliver. 15 fps copied to 60 looks choppy.

### Springs
Hair that swings far looks odd before it looks lively. Measure how far the tips travel from the head during fast turns, then tighten. Loose ends that swing at 1 to 1.8 Hz stay behind while the character dances.

### No pops
Give a new part zero width, or put it fully behind something, at the moment it appears. If two drawings must trade places, find an angle where they look the same. Have both solid there, then let the old one go. Effects such as tears fade out through `expr.fxOut` (0.2 s by default).

### Prove it
```bash
python3 pop_check.py avatar.l2d --out pops.png            # the head turn in 400 tiny steps
python3 pop_check.py avatar.l2d --out live.png --live     # quick turns, nods and arms with springs and cloth, 240 steps a second
```
The sheet shows before, before, after, after for the worst places. A dark edge sweeping over a light one is fine. A part that is there in one frame and gone in the next is a pop. Look at every flagged place at full size before you call it harmless.

Also look, at 1:1, at: every expression and vowel at both full turns, nods at both full turns, arms raised while turned, every outfit, and a bright green and a dark background.

---

## 8. Automatic Partial Masking Protocol (Do This First Yourself!)

Any cylindrical garment or accessory that a limb or neck passes through — **socks, sleeve cuffs, short sleeves, collars, chokers, wristbands, bracelets, leg warmers, belts, ribbons, boot tops, or shoe openings** — looks like a flat sticker over skin if its hollow back rim draws on top of the entering body part.

**Autonomous split algorithm:**
1. Find the curved **front-lip parabola** across the opening.
2. Split into two pixel-locked RGBA sprites sharing identical dimensions & affine placement:
   - `<ID>_back` (hollow interior & back rim above the front lip) placed **BEHIND** the entering limb/neck in `pack.layers[]`.
   - `<ID>` (crisp front lip & body) placed **IN FRONT OF** the entering limb/neck.
3. Mirror `<ID>_back` into `outfits[...].hide` and `body.elbowHalf` (and any chains) so toggles and arm bends stay locked.

---

## 9. Shoulder, Elbow, Wrist & Garment Drape Checklist

- **Bare shoulders (Jacket OFF):** Hide hair & outer garment; inspect `B02` + `B03R/L`. Keep outer shoulder crest & armpit 100% opaque (`alpha=255`), seat `B03R/L` tangent to `B02`'s collarbone slope (`0px` V-notch), strip only internal overlapping socket ink, feather strictly inside `B02`'s opaque chest.
- **Sweater / cardigan shoulders (Jacket ON):** Flatten high floating collar peaks on `J03`/`J04`, seat outer sleeve caps flush along `B02`'s shoulder slope, and trim any small protruding upper-inner chest flap beside the collar edge.
- **Elbow seams (ON & OFF):** Anchor-solve `B03 -> B04` opaque endpoints `< 2px` with matched widths, strip cut-edge ink across the overlap, and map both bare arms and sleeves in `body.elbowHalf`.
- **Wrist seams & sleeve cuffs:** Unify hand wrist centerlines (`G01R/L`) across bare forearms and sleeved cuffs, partial-mask cuffs (`J05_back` behind wrist + `J05` front lip in front), and verify both outfit states up close.
- **Camisole straps & chokers:** Size choker `A03` to `1.00–1.10×` neck width centered on `B01`. Check the concept art: camisole/tank straps usually drape naturally over the **inner shoulders/trapezius** (well below the choker) rather than shooting up to the choker!
- **Toggleable hoods & conditional clipping (`outfits.<g>.clipMask` / `clipInvert`):** When an outfit toggle (such as a hood) needs to contain spiky hair or cut out overlapping layers only while worn, add `clipMask: {"target": "HD_BACK", "layers": [...], "invert": false}` to that outfit entry (and keep the clip target inset inside the hood's outer rim with matching yaw warp and `pitchGroup`). Use `clipInvert: true` on static layers for permanent reverse masking.

---

## 10. Face, Eyes, 3D Side-of-Head & Neck Polish

- **Stem-free, ear-free face (`F01`):** Inspect `F01` alone on bright green. Flood-fill interior face skin and strip BOTH any hanging pink neck stem below the chin (swings off `B01` on turns) AND any baked-on human ears on `F01`'s sides so only separate `F05`/`F06` ears remain.
- **Crease-free neck cylinder (`B01`):** Trim flared upper jaw stubs down to slender mid-neck width AND erase any baked U-shaped front-chin dark crease/outline on the upper neck interior (`y = 0..120px`) so no weird horizontal neck fold appears on head turns.
- **Eyes, tall irises & sculpted lashes (`E01–E06`):** Keep irises/pupils slightly inward (`outward_div <= 0%`, never wall-eyed), sleek wide almond sclera (`E01`), slightly vertical-oval irises (`~1.3×` taller than wide when fitting the style), unified key-light `E04` sparkles, and curved `E06` lower lashes sculpted snugly to `E01`'s lower rim.
- **Full 3D Side-of-Head Stack (`face3d.py`):** Calibrate a strictly convex ~38° turned jawline on `F01` (zero side-chin dent), add clipped rear-to-front directional cheek shading (`F02tR/L`) immediately before bounded monotonic side-jaw planes (`F01sL/R`, `jaw_depth_px=14–20`, `max|D| <= 0.24`, zero mid-yaw double chin), sculpted 3/4 nose (`F03tR/L` while front `F03` fades to `0`), and lush multi-strand side hair (`H02s`/`H04s`) unfolding rearward behind cheek-framing locks `H04`.

---

## 11. Proactively Prompt the User for Visual Polish (Agent Handoff Template)

Even at `100/100 (A+)`, always attach zoomed close-ups (jacket ON, jacket OFF, face front, 3/4 turns at `a = -1.0, -0.5, +1.0`) and send a clear review prompt like this:

```text
I've built and verified <Avatar>.l2d (l2d_tools validate: OK, polish_audit: 100/100 A+, qa_runner: 0 errors, OBS alpha=0).

Before we call it final, please take a quick look at these specific spots — point out anything that looks off and I'll fix it right away:

1. Shoulder & elbow seams (jacket/outerwear ON and OFF): Do the outer shoulders sit flat on the collarbone with no protruding flaps, and do the bare shoulders and elbows join seamlessly when the outer layer is toggled OFF?
2. Wrist seams & hands: Do the hands tuck cleanly into the sleeve cuffs / bare wrists with natural width and zero floating gap?
3. Parts that need partial masking: Check socks, sleeve cuffs, collars, chokers, straps, wristbands, belts, and shoe openings — if any edge looks like a flat sticker sitting on top of skin (instead of wrapping behind and in front of the limb), let me know and I will split and partial-mask it for you.
4. 3/4 head turns, chin & neck (a = ±0.5, ±1.0): Does the side-of-head silhouette look smooth with no dent in the chin, no weird crease/fold on the neck, and full side hair?
5. Face, eyes & strap drape: Check eye shape, iris proportions/gaze focus, eyelashes, ears, and whether any straps drape over the right part of the shoulders vs neck.
6. Shoes, accessories & motion: Check open-arch shoes (wall-to-wall sock fill), choker/belt snugness, and body motion while turning.

Do you want this as a Live2D .cmo3 file, or do you want it as a .l2d for use in Layer2D? You can convert it back and forth any time if you just ask me

Tell me any tweaks you want — even tiny ones — and I'll iterate until it's spotless!
```

---

## 12. Converting Between Layer2D (`.l2d`) and Live2D Cubism (`.cmo3`)

Layer2D models are not locked into one ecosystem. Both bidirectional converters ship inside the downloadable Agent Testing Kit (`l2d_to_cmo3.py`, `cmo3_to_l2d.py`) and the Layer2D repository (`python3 -m rigkit.l2d_to_cmo3`, `python3 -m rigkit.cmo3_to_l2d`).

**What to ask the user:** When starting a new avatar or presenting a finished rig, always ask:

> *"Do you want this as a Live2D .cmo3 file, or do you want it as a .l2d for use in Layer2D? You can convert it back and forth any time if you just ask me"*

### Export `.l2d` -> Editable Live2D Cubism 4/5 (`.cmo3`)
```bash
# Using the Agent Testing Kit (or: python3 -m rigkit.l2d_to_cmo3 ...)
python3 l2d_to_cmo3.py avatar.l2d avatar.cmo3 --verify-render cmo3_check.png
```
- Packs all active textures (plus drawn blink/mouth pieces and 2D-projected accessories) into 4096x4096 RGBA PNG texture atlas pages (`imageFileBuf_0.png`, ...).
- Generates triangulated ArtMeshes (`CArtMeshSource`) with exact UVs, draw orders, blend modes, and clipping masks (`clipGuidList` / `invertClippingMask`).
- Builds a clean Cubism Part tree and Deformer hierarchy (`D_Body_Z_Rot`, `D_Body_Breath_Warp`, `D_Head_Z_Rot`, `D_Head_Y_*`, `D_EyeBall_L/R_Warp`) bound to standard parameters (`ParamAngleX/Y/Z`, `ParamEyeL/ROpen`, `ParamEyeBallX/Y`, `ParamMouthOpenY`, `ParamBodyAngleZ`, `ParamBreath`, plus outfit/hair toggles).
- Always pass `--verify-render cmo3_check.png` and inspect the decoded 4-pose verification sheet directly with vision before handing the `.cmo3` to the user.

### Import Live2D Cubism (`.cmo3`) -> Layer2D (`.l2d`)
```bash
# Using the Agent Testing Kit (or: python3 -m rigkit.cmo3_to_l2d ...)
python3 cmo3_to_l2d.py avatar.cmo3 avatar.l2d --samples 17
python3 l2d_tools.py validate avatar.l2d
python3 qa_runner.py avatar.l2d --out qa_out/
```
- Decodes the CAFF binary container, `main.xml`, and embedded PNG atlases, then evaluates the full nested Rotation + Warp Deformer graph across `ParamAngleX` into Layer2D yaw samples (`A`, `t`, `11x11` inverse warp grids `D`, opacity, clipping/inverted masks, and `behind` occlusion).
- Extracts closed-eye blink and open-mouth pieces when bound to `ParamEyeLOpen`, `ParamEyeROpen`, or `ParamMouthOpenY`, and writes a deterministic `SHA256SUMS.json`-verified `.l2d` bundle ready for Layer2D Player, Studio, and `layer2d-player` on npm.

---

## 13. Mandatory Verification Commands

```bash
python3 l2d_tools.py validate avatar.l2d
python3 polish_audit.py avatar.l2d --out polish_out/ --prompt
python3 qa_runner.py avatar.l2d --out qa_out/
python3 pop_check.py avatar.l2d --out pops.png
python3 pop_check.py avatar.l2d --out live.png --live
```

---

## 14. Complete Tutorial Video Transcript (9m 48s · Narrated by Nori)

### Intro (00:00 – 00:47)
- **[00:00]** Hi everyone! I'm Nori! What if an AI coding agent could design, rig, validate, and ship a whole 2D VTuber avatar — like me! — completely from scratch, with zero proprietary SDKs? Meet Layer2D: an open, MIT-licensed avatar format, browser Studio, and WebGL2 OBS Player built specifically for AI agents!
- **[00:25]** Today I'm taking you behind the curtain of how I was made! We'll pick the right frontier models, install the Agent Skill and Testing Kit, paint and assemble my 92 layers, laugh at all my embarrassing early fails from 0 to 100 A+, run Playwright visual QA, polish in Studio next to Test Signal, and go live in OBS!

### Step 1 — Frontier Models, Kit & /for-ai (00:47 – 01:40)
- **[00:47]** Step one: pick a frontier model that actually understands 2D spatial geometry! Seriously, don't cheap out here — we recommend only GPT-6.2 Sol or Astra, Opus 5.5 or Fable 5.2, and Gemini 4 Neon. Smaller models will accidentally put your eyebrows on your knees. Trust me, I've seen things.
- **[01:11]** Next, `curl SKILL.md` into `.agents/skills`, and grab the 197 KB Agent Testing Kit from `layer2d.com/docs` — plus our new `/for-ai` playbook! Inside are nine offline files, including `polish_audit.py`, `face3d.py`, and the standalone player. Every `.l2d` is just a clean ZIP with strict SHA-256 checksums — super tidy!

### Step 2 — Prove the Loop with starter.l2d (01:40 – 02:24)
- **[01:40]** Step two: prove the whole pipeline in ten seconds flat! Run `starter_builder.py` to generate a working seven-layer `.l2d` purely in Python — he's a cute little minimalist buddy! — then run `l2d_tools.py validate` to verify every path, stat, and SHA-256 digest. Boom, instant green!
- **[02:02]** And look how clean `pack.json` is for AI code generation! Layers draw back-to-front while yaw samples stay strictly parallel-indexed. Each keyform stores an affine matrix `A` and translation `t`, opacity, cylinder turn, and an optional inverse warp grid `D` evaluated directly on the GPU in WebGL2!

### Step 3 — Painting Layered Art & Building Nori (MIT) (02:24 – 03:12)
- **[02:24]** Step three — my favorite part — painting me! To generate concept art and transparent parts sheets, your agent can use Codex's built-in image generator, Grok, or export an OpenAI API key and call `gpt-image-2.6` with crisp transparent backgrounds at full 4K!
- **[02:45]** Starting from one front concept sheet, the agent painted my canonical face, cardigan-off, and 30-degree turn refs, then generated six 4K transparent parts sheets — bare face, big emerald eyes, AEIOU talking mouths, calico hair, fluffy cat ears, cozy cardigan toggle, and my swishy tail! Automated cutting and layout wired everything into 17 yaw samples and 37 expressions!

### Step 4 — Hard-Won Rigging Rules in SKILL.md (03:12 – 04:02)
- **[03:12]** Step four: our hard-won rigging rules inside `SKILL.md` — basically all the mistakes we made so you don't have to! Rule one: never alpha-crossfade hair! Ghostly see-through bangs are not a vibe! Keep opacity locked to `1.0` and stack solid physical depth shells — back hair, crown fill, under-bangs, side curtains, and front bangs!
- **[03:37]** Rule two: never flip binary behind-face occlusion near center yaw, or under-bangs suddenly snap right over my eyebrows! Put crown fill behind cat ears with ear pitch groups so dark hair never eats my ear fluff, pad warped quads generously, and drive fluffy tails with rigid pelvis rotation in `pack.tail` — nice and swishy, zero weird noodle creases!

### Step 5 — Real Failed Attempts & Iterative Polish: Rounds 1–4 (04:02 – 07:34)
- **[04:02] Round 1 (0/100 F):** Okay, step five: roast-me time! Real failed attempts! Nobody's first assembly comes out pretty, and my first build scored a glorious 0 out of 100 F in `polish_audit.py`! Look at me! My choker was wide enough to be a hula hoop, my bare elbow literally left the chat when my cardigan came off, my socks floated below my shins, and my Mary Janes had a giant invisible hole! Solving every limb from true opaque end-anchors, shrinking my choker to neck width, and mapping bare arms in `elbowHalf` snapped me right back together!
- **[04:40] Round 2 (40/100 F):** Round two looked totally fine from across the room — until we zoomed in and upgraded `polish_audit.py`! 40 out of 100! The hollow back rims of my socks and cardigan cuffs were drawn on top of my skin like flat stickers, my cardigan-off shoulder had a creepy V-notch, my neck had a flared stub, and dark sock outlines sliced right across my shoe arches! Splitting socks and sleeves with true partial masking — back rim behind the limb, front lip in front — seating opaque tangent shoulders, trimming the stub, and smoothly flaring my sock insteps squashed every single bug!
- **[05:19] Round 3 (76/100 C -> 100 A+ Structural):** And just when I thought I was safe — round three caught three classic AI face traps at 76! First, a pink neck stem baked onto my face layer `F01` that swung sideways off my body whenever I turned! Second, four human ears — excuse me, I already have cat ears, why did I get backup human ears?! And third, my irises were looking at two completely different zip codes! Flood-filling `F01`'s dark cheek and chin outline erased the stem and extra ears cleanly, and shifting my irises inward finally locked my gaze straight ahead — hitting 100 A+ on structural checks!
- **[06:02] Round 4A (Human Art-Direction — Eyes, Irises & Garment Drape):** Here's the real secret though: even at 100 A+ structurally, studio-grade polish takes a few rounds of human eye feedback! Looking closely at me, we widened my cat-eye shape, made my emerald irises 30 percent taller than wide so they pop, sculpted my lower lashes and ears, flattened my floating cardigan shoulders right onto my collarbone while trimming a tiny stray chest tab, and draped my camisole straps over my inner shoulders instead of choking my choker! So much cleaner!
- **[06:34] Round 4B (3D Side-of-Head, Chin Dent & Neck Fold -> 92 Layers, 54 PASS):** Then came my big 3D glow-up with `face3d.py`! We sculpted a sleek, strictly convex three-quarter anime jawline — goodbye weird little side-of-chin dent! — added rear-to-front cheek shading, a cute dedicated three-quarter nose, and lush multi-strand calico side hair! We also erased a sneaky baked chin fold off my neck layer `B01` so no weird crease shows up when I turn, and stabilized my body motion — bringing me to 92 layers and a genuine 100 A+ across all 54 checks!
- **[07:09] Auto-Generated `--prompt` & `/for-ai`:** Best part? You don't have to guess how to explain any of this to your AI! Just run `polish_audit.py` with `--prompt`, and it prints a pixel-exact fix prompt you can paste right back! Plus, send your agent to `layer2d.com/for-ai` — it reminds them to check shoulders, elbows, wrists, and partial masking automatically, and to ask you to double-check before calling it done!

### Step 6 — Autonomous Playwright WebGL2 QA Loop (07:34 – 08:15)
- **[07:34]** Step six closes the autonomous loop: Playwright WebGL2 visual QA! Running `qa_runner.py` boots the offline player in headless Chromium, checks my SHA-256 checksums, verifies zero console errors, and proves true zero-alpha transparency in OBS mode — zero ugly background halo!
- **[07:55]** It snaps four diagnostic photo shoots for the agent's own eyes: wide yaw sweeps, a fine center sweep hunting for forehead pops, a 3×3 pitch grid checking my ear roots, and an expression sheet with blinks locked open — so nobody catches me mid-blink like a bad yearbook photo! Patch, re-run, and ship!

### Step 7 — Client-Side Studio & Test Signal Benchmark (08:15 – 09:02)
- **[08:15]** Step seven: hands-on polish in Layer2D Studio — running 100 percent client-side right in your browser with zero uploads! Drop my 92-layer `.l2d` — or any layered PSD — to sculpt warp grids, tweak spring chains, toggle my cream cardigan on and off, and test live mic lip-sync!
- **[08:36]** And say hi to my cool studio buddy, Test Signal — our open MIT benchmark avatar built on the exact same format! 95 layers, 17 yaw samples, 41 expressions, and four pose-arm holds! Your agent can even unpack open repo models like us to study our physics and borrow utility layers, then export a fresh SHA-256-verified `.l2d` anytime!

### Step 8 — Go Live in OBS (P2P OBS Link) & Outro (09:02 – 09:48)
- **[09:02]** Finally, step eight — it's showtime in OBS! Drop your avatar onto `layer2d.com/player` in Chrome, flip on webcam tracking and mic lip-sync — hey, look at my mouth moving right now! — and click OBS Link to copy a private peer-to-peer URL!
- **[09:19]** Paste that link into an OBS Browser Source and boom — your avatar transfers once peer-to-peer and mirrors 60 FPS tracking, expressions, and lip-sync over true transparent alpha! Zero green screen, zero cloud upload! Grab the Agent Testing Kit and our `/for-ai` guide at `layer2d.com/docs`, and go build your own adorable open 2D avatar today! See ya on stream!
