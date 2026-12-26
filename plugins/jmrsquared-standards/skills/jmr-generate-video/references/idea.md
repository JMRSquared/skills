# One idea, planned as a shot list

The adverts people remember carry one idea each. Apple's "1984" sold the Macintosh without showing it. Squatty Potty made an awkward product funny. GoPro built its adverts from footage its buyers shot. Dollar Shave Club put the offer in one spoken sentence. Agencies that study shop adverts agree on two more points: the first three seconds decide whether anyone keeps watching. 15 to 30 seconds is the useful length on social feeds.

A film made here follows from that. It has one idea, its first shot makes the viewer wonder and it ends on an offer that holds long enough to read.

## Choose the idea

Write one sentence a customer would agree with, taken from `context.md`. Then choose the type that shows it best:

| Type | The film shows | Good for |
|---|---|---|
| **The job** | the product doing its one job: things land on it, fit into it, get sorted by it | objects, tools, stands, bags |
| **Before and after** | the mess, then one cut, then the same place with the product | anything that tidies, saves or fixes |
| **The count** | one real number from the facts, built up item by item | colours, sizes, days, steps |
| **The swap** | what people use now (never another brand), pulled off, the product in its place | a cheaper or simpler option |
| **The question** | a question the viewer answers yes to, then the answer | services, apps, subscriptions |
| **The deadpan** | a plain sentence with a small visual joke, never at the customer's expense | only when the brand's own tone is playful |
| **The countdown** | a safe staged visual countdown or unresolved action starts on frame 0 and runs under the product message between the setup and the payoff (resolving on the offer or cutting right before the payoff) | social feed ads and brand drops where stopping the scroll is the main goal |

Check the series log: two films in a row for one client should not use the same type.

## The shape of the film

The shots and the music set the length: `sync` lays the lines on the music, gives the silent shots their beats and adds the ending. Six to nine shots and 20 to 45 spoken words make a film of about 20 to 35 s.

| Part | Lines | What happens |
|---|---|---|
| **Open** | none | a shot of the world or the problem, with only the music |
| **Hook** | 1 | the voice names the problem over a close shot of it |
| **Idea** | 1 or 2 | the product appears in a real place and does its one thing; a shot of it being made can sit between the lines |
| **Proof** | 1 | one real fact proves it: a material, a delivery time, a count (consider a short graphic-motion stat or dot-matrix counter beat from [graphic-motion.md](graphic-motion.md) when a real number carries the proof) |
| **Offer** | 1 | the price and the address land as they are said |
| **Hold** | none | the last shot settles, the logo and address appear and the music plays its ending |

### Open and close loops

Chain the lines so each beat pulls the viewer into the next one. The hook opens a small question in the viewer's head. The idea line answers that question and opens the next one (how it works or why it matters). The proof line answers that with one real fact from `context.md` and leads straight into the offer. Keep every loop honest and grounded in the facts on `context.md`, with no clickbait or invented mystery. You can also run a visual countdown hook underneath the spoken lines: start a clear, safe staged visual tension on frame 0 and place the product message between the setup and the expected payoff so the unresolved moment carries viewers through the offer.

## Words

- The voice says 20 to 45 words; the screen shows 4 to 15 of them, at most six at a time. The words on screen are the words that carry the line, in the order they are said.
- Each line is a short sentence a person would say out loud: "Your controller needs a stand." Not a slogan and not a fragment. `words` checks the script and the screen with the plain-language rules.
- Every fact, price and address is copied exactly from `context.md`. No invented numbers, reviews, ratings or customers.
- The address is the call to action. Write it as the business publishes it, without `https://` or `www.` unless they use it.

## SPEC.md

```markdown
# <Film name>

Idea: <one sentence>
Type: <the job | before and after | the count | the swap | the question | the deadpan | the countdown>
Format: story 1080x1920
Voice: <film.json voice> because <why it suits the brand's customers>
Music: <mood and search words>

## Board

| Scene | Line (spoken) or beats | Shot (size, subject, light, camera move) | Words on screen |
|---|---|---|---|
| open | 4 beats | wide: living room at night, controllers on the sofa in TV light; slow dolly in | none |
| hook | Every night, the remote goes missing. | close: the remote lost between cushions in lamp light; slow push in | the remote *vanishes.* |

## Devices
- opening: <the first shot>
- idea: <the idea type and how it is shown>
- transitions: <hard cuts on the beat, or what else and why>
- end card: <what holds at the end>
- call to action: <the words of the ask>
```

`"$SCRIPT" series <out>` reads the five devices and refuses a film that repeats the last films of the same series.
