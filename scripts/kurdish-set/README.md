# The Kurdish 3D set and the Zagros view

Everything here is made by code in this folder. No outside models, photos or paid services.

- `clay.py`: a small sculpting kit. Figures are built as volumes, so limbs, cloth and carving melt into one surface, then meshed and simplified.
- `figures.py`: the six figures, after the 2D artwork in `public/kurdish/pieces`. Writes `public/kurdish/figures/*.bin`, each in a full and a light weight.
- `panorama.py`: the mountain view round the terrace, day and night. Writes `public/kurdish/zagros-*.webp`.

```sh
pip install numpy scipy scikit-image fast-simplification pillow
python figures.py            # or: python figures.py k q
python panorama.py           # add --draft for a quick look (saved in $TMPDIR/zagros)
npx tsx src/components/spatial/kurdishFigures.test.ts   # from the project root
```

The app reads the figures with `src/components/spatial/kurdishFigures.ts` and shows the view in `src/components/room/terrace.ts`.
