# Mentor characters: what to deliver

The Learn page can show each mentor as a modelled, rigged 3D character. Until a mentor has a model, or if its file fails to load, the built-in figure shows instead. Nothing breaks while the models are being made.

## Why the mentors look basic today

`src/components/coach/CoachAvatar3D.tsx` doesn't load models. It builds each mentor at runtime from about 40 spheres, cylinders and boxes with a cartoon (toon) shader. This means:
- There's no face topology, so the eyes, brows and mouth are painted-on shapes.
- There's no real skeleton: the arms are two-segment tubes, and there are no hands or fingers.
- There's no hair or cloth geometry, and no skin or cloth materials.

Tuning that code can't produce realistic humans. It needs real modelled characters, which this pipeline is built to load.

## The pipeline (done)

- **Loader:** `src/components/coach/CoachModel3D.tsx`. It loads only when a mentor has a model: 75 KB of code, 23 KB compressed.
- **Rendering:**
  - PBR materials as exported, including the glTF extensions three.js supports (clearcoat, sheen for cloth, specular, transmission).
  - Image-based light from a generated studio environment (no files to download).
  - A soft key light with shadows (desktop), a fill light, and a restrained blue rim light.
  - ACES tone mapping in sRGB, and a contact shadow under the feet.
- **Animation:**
  - Skeletal clips are chosen by mood and crossfaded.
  - Irregular blinks, sometimes double.
  - Head and eyes follow the pointer.
  - An expression for each mood.
  - The mouth moves while the coach speaks.
- **Performance:**
  - A lighter file on phones and low-memory devices.
  - 30 fps on touch screens.
  - Nothing is drawn while the stage is off screen or the tab is hidden.
  - With reduced motion, the body clips stop; blinks and the mouth stay.
- **Fallback:** while a model loads, the built-in figure shows and fades over to the model. If the file is missing or broken, the built-in figure stays.

### Wiring a finished model

1. Put the files in `public/models/coaches/`.
2. In `src/coach/characters.ts`, add to the mentor:
   ```ts
   model: { url: '/models/coaches/morphy.glb', mobileUrl: '/models/coaches/morphy-mobile.glb' },
   ```

### Checking a model before wiring it

Open the site with `?coachModel=/models/coaches/<file>.glb` and go to Learn. In this preview mode, the browser console prints a `[coach model]` line listing:
- the clips found,
- the mood clips missing,
- the face shapes missing,
- the head and eye bones found.

Only same-site paths under `/models/` are accepted.

## The models in use now

All three mentors use characters from the [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox) (MIT licence; notice in `public/models/coaches/LICENSE-Rocketbox.txt`). The built-in figures remain as the loading and fallback view.

| Mentor | Source avatar | Desktop file | Phone file |
|---|---|---|---|
| Morphy | `Professions/Business_Male_01` | `morphy.glb`, 6.1 MB (3.7 MB gzipped) | `morphy-mobile.glb`, 3.3 MB (1.7 MB gzipped) |
| Capablanca | `Professions/Business_Male_03` | `capablanca.glb`, 5.6 MB (3.1 MB gzipped) | `capablanca-mobile.glb`, 3.2 MB (1.5 MB gzipped) |
| Mamosta Zagros | `Adults/Male_Adult_03`, adapted | `zagros.glb`, 7.0 MB (4.1 MB gzipped) | `zagros-mobile.glb`, 4.2 MB (2.2 MB gzipped) |

- **Geometry:** about 7,500–7,800 triangles and an 81-bone skeleton with fingers and eye bones.
- **Textures:**
  - Desktop: 1024 px JPEG (colour, normal, roughness), with PNG for the hair cards.
  - Phone: 512 px of the same.
- **Face shapes:**
  - Desktop: 33 (the ARKit set above plus the five visemes).
  - Phone: 17 (blinks, squints, jaw, smile, frown, brows and the visemes). On phones the eye bones turn the eyes.
- **Clips:** from the library's motion set, trimmed to 10 s and blended back to the first pose so they loop. Sampled at 15 fps on desktop and 10 fps on phones.

  | Mood | Clip |
  |---|---|
  | Idle | `m_idle_breathe_01` |
  | Explaining (Morphy) | `m_gestic_talk_excited_01` |
  | Explaining (Capablanca) | `m_gestic_talk_relaxed_01` |
  | Explaining (Zagros) | `m_gestic_talk_neutral_01` |
  | Happy | `m_claphands_01` |
  | Celebrate | `m_cheer_01` |
  | Concerned | `m_gestic_talk_sad_01` |
  | Thinking | `m_idle_scratch_head_01` (Zagros: `m_gestic_thoughtful_01`) |
- **Load:** ready about 2.5 s after the mentor is chosen, in a headless test browser on a local server. Real phones on mobile data will take longer; the built-in figure shows meanwhile.

**Mamosta Zagros, adapted for Cheskys:** the library has no Kurdish clothing, so the base character was changed:
- **Clothes:** the tweed jacket and trousers recoloured into one brown wool set, and the shirt made cream.
- **Sash:** a striped red sash painted at the waist, placed from the model's own waist triangles.
- **Beard:** a grey beard, painted on the face plus three alpha-tested shell layers that carry the face's skin weights and face shapes, so it moves with the jaw.
- **Headwrap:** a jamadani-style wrap with a black-on-white pattern and a dark tassel fringe, attached to the head bone.

Known limits:
- The jacket keeps the cut of a Western blazer with lapels; a real *shal û şapik* is cut differently.
- The headwrap is an approximation, not a copy of a regional style.
- The face is the library's.

Have someone Kurdish review it; a properly made model can replace these files without code changes.

**What these models are not:**
- Morphy and Capablanca are generic library characters in modern business suits. They are not likenesses of the players, and they don't wear 1850s or 1920s clothing.
- The mentors share the same library motion set, apart from their talking and thinking clips.
- They are realistic game-quality characters, not photorealistic.

Period-accurate models still need the artist route below.

**Conversion notes**, for anyone redoing it:
- FBX UVs have V pointing up, so textures must be exported with `flipY = true`. Otherwise faces sample the wrong part of the texture.
- FBXLoader gives one vertex per triangle corner. Welding (`mergeVertices`) cut the vertices from 22,305 to 4,707 and the files by about a third.

## What each file must contain

**Format:** glTF 2.0 binary (`.glb`). Y-up, metres, the character standing on the origin and facing +Z.

**Skeleton:**
- A humanoid rig. Mixamo-style or Unreal-style bone names both work.
- The loader finds the head bone by a name containing `Head`, and the eyes by names like `LeftEye` / `RightEye` (or `eye_L` / `eye_R`).
- Fingers fully rigged.

**Face shapes (blend shapes / morph targets):**
- Use the ARKit names. The loader drives these:
  - `eyeBlinkLeft`, `eyeBlinkRight`, `eyeSquintLeft`, `eyeSquintRight`
  - `eyeLookUpLeft`, `eyeLookUpRight`, `eyeLookInLeft`, `eyeLookInRight`, `eyeLookOutLeft`, `eyeLookOutRight`
  - `jawOpen`
  - `mouthSmileLeft`, `mouthSmileRight`, `mouthFrownLeft`, `mouthFrownRight`, `mouthPressLeft`, `mouthPressRight`
  - `browInnerUp`, `browDownLeft`, `browDownRight`, `browOuterUpLeft`, `browOuterUpRight`
  - `cheekSquintLeft`, `cheekSquintRight`
- For better speech, also add the Oculus visemes `viseme_aa`, `viseme_E`, `viseme_I`, `viseme_O`, `viseme_U`. Without them, the loader uses `jawOpen`.

**Animation clips:**
- The name must contain the mood: `Idle` (required, loops), `Explaining`, `Happy`, `Celebrate`, `Concerned`, `Thinking`, `Pointing`.
- Missing moods fall back to similar ones, then to Idle.
- Clips should loop cleanly. Idle should include breathing and weight shifts, so it doesn't look frozen.
- Each mentor should have their own gestures, not shared ones.

**Materials:**
- PBR metallic-roughness, with base colour, normal, roughness/metal and occlusion maps.
- Use `KHR_materials_sheen` for wool and velvet, and `KHR_materials_clearcoat` only where it's real (polished buttons).
- Hair as cards with alpha-tested or alpha-blended textures.

**Budgets (per mentor):**

| | Desktop file | Phone file |
|---|---|---|
| Triangles | up to 60,000 | up to 20,000 |
| Textures | 2048 px, WebP or KTX2 | 1024 px |
| File size | up to 8 MB | up to 3 MB |

**Compression:** Meshopt (`gltfpack -cc`, or glTF-Transform `meshopt`) is supported; the site's security policy allows the WebAssembly decoder (`'wasm-unsafe-eval'`). Draco is not wired in. KTX2 textures need the Basis transcoder files added; WebP textures (`EXT_texture_webp`) work as they are.

## The three mentors

- **Paul Morphy:** an elegant gentleman of the 1850s, based on period photographs.
  - Dark frock coat or suit, waistcoat, white shirt, cravat or bow.
  - Neat period hair.
  - Composed, confident, intelligent expression.
  - Gestures: quick, precise, attacking.
- **José Raúl Capablanca:** a refined Cuban gentleman of the 1920s, based on period photographs.
  - Well-cut suit, tie.
  - Hair parted and combed back.
  - Calm, approachable, assured.
  - Gestures: economical and smooth.
- **Mamosta Zagros:** an original Cheskys character; mamosta means teacher in Kurdish.
  - Traditional Kurdish men's clothing: a *shal û şapik*-style jacket and trousers, a wide cloth sash, and a patterned *jamadani* headwrap.
  - Real fabric, stitching and folds.
  - Natural grey beard, wise and warm.
  - Gestures: welcoming, patient.
  - Have the clothing reviewed by someone Kurdish before release.

Morphy and Capablanca are historical people. Base them on public-domain photographs, and don't present them as endorsements.

## Limits to know

- **Speech:** the dialogue is text with no audio, so mouth movement follows "is speaking" with varied vowel shapes. It isn't phoneme-accurate.
- **Skin:** three.js has no true subsurface scattering. Skin realism comes from good textures, a roughness map and the lighting; `KHR_materials_transmission` and sheen can help.
- **Ambient occlusion:** must be baked into the occlusion texture. Screen-space AO is not used, to keep phones smooth.
- **Getting the models:** the models themselves are 3D-artist work, in Blender, Character Creator or similar, and can't be generated in code. Character Creator, MetaHuman (Unreal-only licence), or a commissioned artist are the realistic routes. Check that the licence allows use on the web.
