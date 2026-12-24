# Gathering facts and photos

A film needs two things from its sources: true facts and pictures of the real product that the image model can copy into new scenes. Everything lands in `<out>/context/`. Never copy secrets, customer names or private contact details into it. A business's own published contact details are fine.

## Website

1. Fetch `/robots.txt` and `/sitemap.xml`, then collect the same-site links from the home page. Drop logins, carts, legal pages, query-string copies and asset files.
2. Read up to 30 pages: the home page, every page in the main menu, then the rest by depth. Note each page's purpose, headline, products, prices, materials, delivery times, location, hours and calls to action.
3. Capture the home page once: `"$HF" capture <url> --skip-vision -o <out>/context/capture`. Strip tracking scripts from anything captured.
4. Save every product photo the site serves at its largest size into `<out>/context/photos/`. Product pages, the shop grid and Open Graph images (`og:image`) are the usual places.
6. Brand: the logo (SVG first), the colours from the CSS custom properties and the favicon.

## A code folder

Read the product data where the site gets it (a database seed, a JSON catalogue, the product components) for names, prices and colours. Photos are usually under `public/`, `static/` or an image CDN path in the data.

## Photos the user supplies

Copy them into `<out>/context/photos/` with descriptive names. Look at each one and note what it shows and its size (`ffprobe -v error -show_entries stream=width,height <file>`).

## Which pictures make good product references

The edit model keeps what it can see in the reference, so the reference decides whether the product in the film is the real one.

- The whole product is in the frame, large and sharp, seen from the angle the shots need.
- One reference for each state the film shows: empty and in use, closed and open.
- A product with only a 3D model: render it cleanly from the site's own model (a snapshot of a small Three.js scene, or the site's viewer) and use that render. The edit model relights it into a photograph.
- No usable picture at all: tell the user. Ask for one phone photo of the product on a plain surface. Never let the model invent the product from words alone: it will look like a different product.

## PDF

Read the text (`pdftotext -layout`), render the pages (`pdftoppm -r 150 -png`) and crop product photos out of the pages. Quote facts exactly.

## A brief or an idea

The user's words are the only facts. Describe the product as it works today, but never fill a gap with a number, price, customer or date they did not give. With no brand, choose a light and a grade for the film and say in the fact sheet that they were chosen for this film.

## The fact sheet: `<out>/context.md`

```markdown
# <Name>
One line in the business's own words: what it is and who it is for.

## Facts
- <fact> (<url or file and page>)

## Photos
| File | Shows | Size | Good reference? |

## Brand
Logo: ... | Colours: ... | Tone: ...

## Call to action
The address, phone or booking link exactly as published.

## Claims the film must not make
- ...
```

When sources disagree, the newest wins and the conflict goes under "Claims the film must not make".
