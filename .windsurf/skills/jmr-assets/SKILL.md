---
name: jmr-assets
description: Find and download photographs, transparent cutouts, 3D models and HDRI lighting, with a licence check and credits. Searches Unsplash, Pexels, pngimg, Poly Haven and Sketchfab. Use when the user or another skill needs a photo, a transparent PNG, a glTF or GLB model or an HDRI, or runs /jmr-assets, /jmr-image or /gltf-assets.
version: 2.0.0
---

# /jmr-assets

`<skill-dir>` is the folder holding this file.

```bash
IMG=<skill-dir>/scripts/jmr-image.sh          # photos and cutouts (bash, curl, jq)
GLTF="python3 <skill-dir>/scripts/gltf.py"    # 3D models and HDRIs (Python 3 only)

"$IMG" search "mountain sunrise" --limit 10                 # Unsplash, then Pexels, then pngimg
"$IMG" search "batman logo" --source pngimg                 # transparent cutouts
"$IMG" download pexels --index 4 --out public/images        # a number from the last search in this folder
"$IMG" get <page or file url> --out public/images

$GLTF search "chair" --limit 10                             # Poly Haven, then Sketchfab
$GLTF download "chair" --index 2 --out public/models
$GLTF get ArmChair_01 --source polyhaven --out public/models
$GLTF search "studio small" --type hdris
$GLTF download "studio small" --type hdris --index 1 --res 1k --out public/hdris
```

`--help` on either script lists every option.

## Which source, and may we use it

| Source | Has | Licence | Key |
|---|---|---|---|
| Unsplash | photos | commercial use allowed, always credit | `UNSPLASH_ACCESS_KEY` |
| Pexels | photos | commercial use allowed, credit anyway | `PEXELS_API_KEY` |
| pngimg | transparent cutouts | CC BY-NC: **never for client work, SaaS or anything that earns money** | none |
| Poly Haven | realistic models, HDRIs | CC0 | none |
| Sketchfab | almost any object | differs per model | `SKETCHFAB_TOKEN` to download |

- The image script also looks for its keys in `~/.zshrc`. Without the two photo keys it searches pngimg only, so check the licence before using those results.
- For paid work, the Sketchfab download allows only CC0, CC-BY and CC-BY-SA. Pass `--allow-nc` only for something internal or non-commercial.
- Put every shipped file in `CREDITS.md` with its address, author and licence.

## Steps

1. Know what the file is for and whether the work is commercial.
2. Search with one to three nouns, like a filename. A full sentence finds nothing.
3. Show the numbered results and let the user pick. When you work unattended or for another skill, look at the candidates and choose. Never download all results of a broad search.
4. Open what arrived. Check its size and that it shows the right thing: pngimg mixes in tiny and off-topic files.
5. Save it in the project's asset folder, never the repo root. Shrink photos before you commit, since originals are often 5 to 20 MB.

Give each spot on a page its own file. When the page is about a category (pets, tools, food), get at least three different ones.

## 3D

- Never use a low-poly toy as the main object of a real product or place. The script skips them unless you pass `--allow-lowpoly`. With no believable model, use photography.
- Never present a similar model as the client's own product.
- Poly Haven unpacks to `<out>/<slug>/`. Point `useGLTF` at the `.gltf` file inside it, not at the folder. Sketchfab saves one `.glb` and refuses files over 40 MB unless you pass `--force`.
- 1k textures are enough for most uses. Take 2k for a close-up. On phones keep 1k and `dpr={[1, 1.5]}`. Show a still frame under `prefers-reduced-motion`.
