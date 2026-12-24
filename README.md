![A row of twelve wooden houses beside a harbour at night, every window lit, with fireworks above a tall Christmas tree](docs/twelve-houses.jpg)

# Twelve Houses

**A Christmas light show in your browser, performed by a harbour town.**

Each of the twelve houses is a note of the scale and each floor is an octave. The page listens to a whole song,
writes down what it heard, then plays it back as light: windows for the melody, the tree for loudness, the quay
for the beat. Pick one of six carols, drop in a song of your own, or play the houses yourself.

**[See it live](https://twelvehouses.buffcleb.com)**

There are no 3D models or image files in the show. The town, the snow, the people and the sky are all made from code when the
page opens.

![The town's windows changing with the music as fireworks open over the tree](docs/finale.gif)

## Run it on your computer

You need [Node.js](https://nodejs.org) 20 or later and [Git](https://git-scm.com).

```bash
git clone https://github.com/buffcleb/Twelves-Houses-Christmas-Light-Show.git
```

```bash
cd Twelves-Houses-Christmas-Light-Show
```

```bash
npm install
```

```bash
npm start
```

Open <http://localhost:8123>. Edit anything in `site/` and reload to see it.

If that port is taken, choose another with `PORT=8200 npm start` (in PowerShell: `$env:PORT=8200; npm start`).
It wants a computer with a decent graphics card, and lowers its sharpness by itself if it can't keep up.

## Play the houses

| Key | What it does |
| --- | --- |
| <kbd>Q</kbd> <kbd>W</kbd> <kbd>E</kbd> … <kbd>P</kbd> <kbd>[</kbd> <kbd>]</kbd> | Ring the twelve houses, left to right, on the middle floor |
| with <kbd>Shift</kbd> | The top floor, an octave higher |
| with <kbd>Control</kbd> on a Mac, <kbd>Alt</kbd> elsewhere | The bottom floor, an octave lower |
| <kbd>Space</kbd>, <kbd>←</kbd> <kbd>→</kbd> | Pause, skip five seconds |
| <kbd>M</kbd>, <kbd>Esc</kbd> | Mute, back to the programme |

You can also click a house, and drag to look around.

## How it works

![A song goes to a listener in a Web Worker, which writes a score. On every frame the clock reads the score, which lights the windows, tree, quay lights, boats and aurora](docs/how-a-song-becomes-light.png)

- **Listening.** A Web Worker finds the pitches, loudness, bass, tempo and bar lines of the whole song. The result is
  saved in your browser, so the next visit skips the wait.
- **Planning.** Camera cuts land on bar lines where the loudness changes most. Fireworks go to the biggest lifts and
  the last loud moment.
- **Performing.** Nothing is triggered. Each frame asks how far into the song you are and works out the whole town from
  that one number, so it can't drift out of step.

Your own songs are opened on your device and never uploaded. The **i** at the top right of the show tells the longer story.

![Six of the houses close up, some windows lit, with people standing on the snowy quay](docs/windows.jpg)

## Put it on Cloudflare

You need a free [Cloudflare](https://dash.cloudflare.com/sign-up) account. Sign in once:

```bash
npx wrangler@4 login
```

Try it in Cloudflare's own runtime on your computer first, if you like. It prints an address to open:

```bash
npm run preview
```

Then put it online. **It goes live straight away, for anyone with the link:**

```bash
npm run deploy
```

The address appears at the end, like `https://twelve-houses-public.<your-subdomain>.workers.dev`. Run the same command
again to publish changes.

![npm start serves this folder to your own browser. npm run deploy builds it and sends it to Cloudflare, where static files go straight to visitors and a Worker hands out songs but refuses pasted links and other sites](docs/where-it-runs.png)

- **The address:** change `name` in [`wrangler.jsonc`](wrangler.jsonc) before the first deploy.
- **Your own domain:** in the Cloudflare dashboard, open the Worker, then Settings, then Domains & Routes.
- **Sharing the link:** the preview that Facebook and others show comes from the `og:` lines at the top of `site/index.html` and
  the pictures in `site/share/`. Replace `twelvehouses.buffcleb.com` there with your own address.
- **Song links:** songs load only inside the show. A pasted link or another site is refused, so nobody else spends your
  allowance. It is a fence, not copy protection.
- **Cost:** the page and code are static files, which Cloudflare serves free. Only songs run the Worker and count towards
  its [request limits](https://developers.cloudflare.com/workers/platform/limits/).
- **Taking it down:** `npx wrangler@4 delete`.

## Change the songs

Put a file in `music/` and add its name to the list in [`site/js/songs.js`](site/js/songs.js). The title comes from the file
name, and everything else from the music. [The music README](music/README.md) has the sources of the six songs here and a
list of places to find more.

## What's in here

| Path | What it is |
| --- | --- |
| `site/` | The show: one page, one stylesheet and plain JavaScript modules |
| `site/js/analysis-worker.js`, `score.js` | Listening to a song, and planning its show |
| `site/js/conductor.js`, `camera.js` | Turning the score into light, and choosing the view |
| `site/js/town.js`, `people-sculptor.js`, `sky.js`, `textures.js`, `materials.js` | Building the town |
| `music/` | The songs |
| `server.mjs` | The local server. It answers your computer only |
| `build.mjs`, `worker.js`, `wrangler.jsonc` | Everything for Cloudflare |
| `docs/` | The pictures above. The diagrams are the `.html` files |

## Licence

The code and pictures are under the [MIT licence](LICENSE). The songs in `music/` are not covered by it: they are listed as
public domain, with the details in [the music README](music/README.md).

## Credits

Music by Starlifter and Roots in Blue, United States Air Force Band of Mid-America. See [the music README](music/README.md)
for sources and rights. 3D by [Three.js](https://threejs.org), under the MIT licence.
