# [Drive Gallery](https://iamshika.github.io/imagegrid/index.html)
# [Scatter](https://iamshika.github.io/imagegrid/scatter-collage.html)

A website that shows the photos and videos from a Google Drive folder in a dark grid (like Adobe Lightroom's share pages). Your files stay in Google Drive, so there is nothing else to pay for.

**Where each piece lives**

| Piece | Where | Secret? |
|---|---|---|
| The website: `index.html`, `style.css`, `lang.js`, `app.js`, `config.js`, and the themes. Ethereal: `theme-ethereal.js`, `theme-ethereal.css`, `ethereal-leather.jpg`, `ethereal-paper.jpg`, `anuphan-latin.woff2`, `anuphan-thai.woff2`. Beach Volleyball: `theme-beach.js`, `theme-beach.css`, `beach-sand.jpg`, `beach-bark.jpg`, `beach-waves.mp3`, the five `chime….wav` files and the four `kanit-…woff2` files. Robin: `theme-robin.js`, `theme-robin.css` and the two `trirong-…woff2` files. Echo: `theme-echo.js`, `theme-echo.css`, the four `chakra-…woff2` files and `techmono-latin.woff2` | GitHub Pages (public) | No secrets in these files |
| `worker.js`, your Google API key, your PIN, your saved galleries | Cloudflare (Worker + KV) | Key and PIN are stored as **secrets** inside Cloudflare, never in a file |

**What your customer can do**
- See all photos in a grid (or Square / Column / One-up), click one to view it big, flip with arrow keys or swipe
- Tap the ♡ on the photos they like, then press the paper plane (**Send my picks**) to copy the list or open your Instagram, LINE or email
- Download **all photos** or **only their favorites**, every photo as its own file (no zip)
- Switch between **ENG | TH** (Thai is shown first for Thai visitors)

**What you can do** (in the gallery maker, protected by your PIN)
- Choose the layout, photos per row (computer and phone separately), spacing, background picture (any photo in the folder), darkness and blur
- Get a short link that shows a picture banner when pasted into LINE
- See all your galleries, edit them (the link stays the same), or delete them

Everything is free: Google Drive API, Cloudflare Workers (100,000 requests a day), Cloudflare KV, and GitHub Pages.

---

## Step 1 — Get a free Google API key (one time)

1. Go to https://console.cloud.google.com and sign in.
2. Project picker at the top → **New Project** → any name → **Create**.
3. Search **Google Drive API** → open it → **Enable**.
4. **APIs & Services → Credentials → Create credentials → API key**.
5. Copy the key (keep it private). Click **Edit API key** and set:
   - **API restrictions → Restrict key → Google Drive API**
   - **Application restrictions → None** (a "Websites" restriction would block your Worker)

> Never paste this key into any file or into GitHub. It only goes into Cloudflare (Step 2).
> If a real key ever ends up in a GitHub file, delete it in Google Cloud and make a new one.

## Step 2 — Set up Cloudflare (one time)

1. Free account at https://dash.cloudflare.com.
2. **Workers & Pages → Create → Create Worker** → choose the **Hello World** starter → name it (e.g. `gallery-proxy`) → **Deploy**.
   Only `worker.js` goes here. Do **not** upload your website files to Cloudflare.
   Do **not** connect this Worker to GitHub (Settings → Builds). Cloudflare would replace the Worker with your website files, and every customer link would stop working. If it happened: **Disconnect**, then **Deployments → ⋯ → Rollback** to an older version.
   *(If you already have the Worker from before, just open it and replace its code with the new `worker.js`.)*
3. **Edit code** → delete everything → paste all of `worker.js` → **Deploy**.
4. **Make the storage for your galleries (KV):**
   - Left menu → **Storage & Databases → KV → Create a namespace** → name it `gallery-data`.
   - Go back to your Worker → **Settings → Bindings → Add → KV namespace** → Variable name: `GALLERIES` → pick `gallery-data` → **Deploy**.
5. **Settings → Variables and Secrets → Add** (click **Deploy** after):
   - **Secret** named `GOOGLE_API_KEY` = your key from Step 1
   - **Secret** named `PIN` = your numbers, e.g. `482913` (**6 or more digits** is safer)
   - **Text** named `ALLOWED_ORIGINS` = `https://YOURNAME.github.io` (no `/` at the end, no repo name)
6. Copy your Worker address (`https://gallery-proxy.YOURNAME.workers.dev`).
7. Quick test: open `https://gallery-proxy.YOURNAME.workers.dev/out/test1234`. `Gallery not found` means the newest Worker is live. `badFolderId` means an old version is still running.
   Then open `https://gallery-proxy.YOURNAME.workers.dev/list?id=test1234`. You should see `{"error":{"status":404,"reason":"galleryNotFound"}}`. That means the Worker answers the website.

The names in Cloudflare's menus change from time to time, so they may look a little different. The steps are the same.

## Step 3 — Put the website on GitHub

1. Open `config.js` and check `WORKER_URL` is your Worker address. Fill in your studio name, Instagram, LINE and email.
2. Create a **Public** repository (e.g. `gallery`).
3. Upload `index.html`, `style.css`, `lang.js`, `app.js`, `config.js`, `README.md`, all `theme-…` files, the `ethereal-…` pictures, all `beach-…` files (two pictures and the sound) and all `.woff2` font files, then **Commit changes**. Do not upload `worker.js`.
4. **Settings → Pages → Branch: `main` / `(root)` → Save.**
5. After a minute your site is live at `https://YOURNAME.github.io/gallery/`.

## Step 4 — Share the Drive folder

Right-click the customer's folder → **Share** → **General access: Anyone with the link → Viewer**. Share each customer's folder on its own, not the big folder that holds all of them.

## Step 5 — Make a gallery

1. Open your website. Enter your **PIN**.
2. Paste the Drive folder link. The folder loads and a live preview appears (switch **Computer / Phone**).
3. Choose the look, then press **Save & get link**.
4. Send the **share link** (`…workers.dev/g/xxxxxxxx`) to your customer. In LINE it shows a banner with your chosen background picture, the title and your preview text.
5. Later: **My galleries** lets you **Edit** (same link, new look), **Copy link** or **Delete** (the link stops working).

---

## Downloading photos

The download button opens a window with two choices: **My favorites** and **All photos**. There is no zip. Every photo is saved as its own original file.

| Device | What the customer does | Where the photos go |
|---|---|---|
| **Computer** | Chooses **Allow** when the browser asks about downloading multiple files | Downloads folder |
| **Android** | The same | Gallery or Photos app (Download album), and the Files app |
| **iPhone, iPad** | Taps **Save**, then **Save Images**, for each group of 10 | Photos app |

- When it's done, the window says where to find the photos.
- iPhones get groups of 10 because Safari can't save many files after one tap.
- A photo that fails is tried 3 times. Then the window names it and shows **Try again**.
- The page must stay open while downloading. The screen is kept on where the browser allows it. **Cancel** stops it.
- If a customer chose **Block** by mistake, the photos don't arrive. In Chrome they can fix it in the site settings (the icon left of the address), under Automatic downloads.
- **Daily limits:** each photo is one Worker request and one storage read. Cloudflare's free plan allows 100,000 of each per day. A 2,800-photo gallery uses 2,800 for each customer who downloads everything. Google can also pause downloads for a while when very many are made.
- The window still has a small link to the Google Drive folder. Old long links only have that.
- If you turn **download buttons off** for a gallery, all download buttons disappear and the Worker refuses file requests for that gallery.

## LINE, Instagram and Facebook's own browsers

Photos can't be downloaded inside these apps, so the gallery helps the customer get out:

| Where the link was opened | What happens |
|---|---|
| **LINE** | The page asks LINE to open Chrome/Safari (`?openExternalBrowser=1`) |
| **Instagram, Android** | Instagram asks once by itself whether to open the browser. A yellow bar also has an **Open in browser** button. Both use a redirect to `intent://` |
| **Instagram, iPhone with iOS 17 or newer** | The same, using a redirect to `x-safari-https://` (**Open in Safari**) |
| **Instagram, iPhone below iOS 17** | No redirect is possible. The yellow bar has **Copy link** |
| **Facebook, Messenger, TikTok** | The yellow bar with the same buttons, but no automatic question |

- The redirect is made by your Worker at `/out/CODE`. It can only lead to your own website.
- If the website files are newer than the Worker, the page only offers **Copy link**, so nothing breaks.

**Favorites come along.** When the customer leaves the app, their picks travel inside the link itself (up to 250 photos), so nothing depends on what the app remembers. As a backup, the Worker also keeps each customer's list for 90 days (up to 3,000 photos). For more than 250 picks only that backup is used, and it can be up to a minute behind.

- A link copied with **Copy link** contains the customer's picks. Anyone who opens it sees the same picks. Always send customers your own original link.

## Overdriven Themes

In the gallery maker, turn on **Overdriven Theme** and choose one from the list. It replaces the whole customer page of that link. Every link has its own setting, and links without a theme don't change.

**Ethereal** (theme 1)
- **Intro, 5 seconds:** a leather photo album opens. The first three pages turn slowly, then the pages race by with motion blur, tinted with five colors taken from the photos. Loose prints and petals fly out. The book closes, drops away, and the photos are dealt into their places.
- The large photo on page 1 is the **Background picture** you choose. The others are spread over the whole folder: up to 26 small copies, only 4 when the customer's phone is set to save data. They come through your Worker, so one intro uses about 26 of your 100,000 free requests a day.
- It plays once per visit and can be skipped. It doesn't play inside LINE or Instagram, because those customers are sent to their own browser first.
- The layout, darkness and blur settings are not used while a theme is on. They are kept for when you turn it off.
- **Weak phones** get less motion blur and fewer petals. The page always stays sharp. If a phone can't draw the book at all, it goes straight to the photos. Phones set to "reduce motion" get a still page without the book. If the theme files are missing, the customer gets the normal page.
- The look is inspired by the mood of the song. No music is played, because the song is copyrighted.
- The letters are Anuphan (free, SIL Open Font License). The leather and paper are made from the texture packs `Leather031` and `Paper002`, made smaller for phones.

**Beach Volleyball** (theme 2)
- **Intro, 7 seconds:** one camera visits three spots of the same beach. First the shore from above, with the gallery's name written in the sand and the footsteps of the two people who wrote it, until a wave washes over it. Cut to a long 55 mm lens under the palm trees, with a black wind chime out of focus in front. Cut to the net, where the camera comes down to the ball and the photos slide in.
- Everything is drawn live by the phone's graphics chip. There is no video file, and the intro uses none of your Worker requests.
- **The page:** photos lie on the sand like prints. Scrolling down looks at the sand with moving leaf shadows, and at the end of the page the sea comes in.
- **Life in the background:** jet skis with riders and spray, a longtail boat with its captain and two guests, a parasail, buoys, parasols with sunbeds, a coconut to drink, seagulls and limestone islands. The net has the official beach size (8.5 m long, 1 m high, top at 2.43 m).
- **The film has sound:** waves, and one of your five wind chimes, picked at random (`chime5.wav`, `chime7.wav`, `Chime8.wav`, `chime9.wav`, `chime10.wav`, capital letters count). Most browsers only allow sound after a tap, so the film begins with a dark screen: "Tap to start", on a computer "Press any key or click anywhere" (words drawn with the font FC Mee Sakul Loop by Fontcraft: free for non-commercial use, 500 baht for commercial use, see fontcraftstudio.com). Then the dark fades and the shore appears. A browser that allows sound right away skips that screen. When the film ends, the sound fades away.
- **Sound of the sea on the page:** off, until the visitor presses the round button at the top. The waves get softer between the photos and stop while a video plays. Every 30 seconds one random chime rings quietly, with a soft start and end, never the same one twice in a row. The names and the loudness are in `CHIMES`, the seconds in `EVERY` in `theme-beach.js`. Off means really off: the sound engine is closed, so it costs no power. The sound (`beach-waves.mp3`, 330 KB) is only downloaded for the film or the button. It's a 40 second loop with a 3 second crossfade, made from "Sea gently lapping waves, far away seagulls" by jonathanslattermusic. For another sound, replace the file and set `LOOP` in `theme-beach.js` to its start and end in seconds, and `CREST` to the second where the film should begin.
- **The wind chime** moves with real physics (`shake(t)`): the wind pushes the leaf, the leaf swings the knocker, the knocker hits the tubes.
- **Sharp and light:** sand, sea and clouds are soft, so phones paint them in a smaller picture (`soil`). Everything with hard edges is painted sharp on top, and things outside the screen are not painted. A slow phone gets fewer dots, and gets them back when it runs well again.
- **Baked, so the phone has less work:** things that stand still are painted once and then only looked up. These are the islands with their bumps, trees and shadows (`BAKE_FS`), the shadows of the parasols and beds on the sand, and the shadow of every object on itself. Only the moving leaf shadows are painted again, every second picture.
- **The wings of the seagulls** use inverse kinematics: `wing(tipX, tipY)` gets the place of the wing tip, and the elbow finds its own place.
- **Small extras:** a tapped heart serves a small ball into the Favorites button. Tapping the big ball makes it jump.
- **Weak phones** get a slightly softer picture (never pixelated), then fewer pictures a second, then no light rays. If a phone can't draw the beach at all, it goes straight to the photos. Phones set to "reduce motion" get a still beach without the intro.
- To change the beach, open `theme-beach.js`: `LENGTH`, `CUT`, `DOLLY` and `PHOTOS` are the times in seconds, `life(s, flat)` places the boats and everything around them, `jetSki`, `longtail`, `sunbed`, `coconut` and `seagull` build their shapes, and `isle(...)` paints one island each.
- The letters are Kanit (free, SIL Open Font License). The sand and palm bark are made from the texture packs `sand_03` and `palm_bark`, made smaller for phones.

**Robin** (theme 3)
- **Intro, 8 seconds:** the camera lies on a dark lake, with the lens almost touching the water. Drops fall on the beat, splash, and send out rings. A white feather comes down while the lens slowly zooms in on it. It touches the water, the drops hang in the air, everything holds its breath. Then the light breaks through, the lens snaps open wide, and feathers and water rush up past you. Pearl flowers open, silk ribbons sweep in, the title appears, a thin line is written through it, and the photos float in.
- Every moment sits on the beat of the song that inspired it (129 beats a minute). No music is played, because the song is copyrighted. The theme takes the feeling of the song only: it shows no game character, logo or artwork.
- Everything is drawn live by the phone's graphics chip. There is no video file, and the intro uses none of your Worker requests.
- **The page:** flowers and ribbons stay in the corners at the top, feathers fall slowly in front of the photos, and two more bouquets open at the end of the page. When a photo is open, the feathers fall behind it.
- **Water on the page:** now and then a drop falls behind the photos and rings run out from it. Touching or clicking anywhere makes a ring too, also on the dark lake during the intro. Dew lies on the petals.
- **Small extra:** a tapped heart makes two rings of water and lets three feathers fly up.
- **Smooth and sharp:** the open bouquets are painted once as a picture and then only sway, so the page costs the phone very little and stays sharp. Before the intro, a hidden rehearsal measures how many pixels this phone can draw 60 times a second. If a phone still can't keep up, it first draws 30 pictures a second, and only then fewer pixels. If a phone can't draw the flowers at all, it goes straight to the photos on a soft pearl background. Phones set to "reduce motion" get a still page without the intro.
- To change it, open `theme-robin.js`: `BEAT` is the length of one beat, `TOUCH`, `BURST`, `PHOTOS` and `LENGTH` are counted in beats, `BOUQUET` is the list of flowers (place, size, how far open), `FIRST` is the list of falling drops, `SHORE` is how high the end of the lake sits in the picture, and `far` is how far the lens zooms in.
- The letters are Trirong (titles) and Anuphan (the rest), both free, SIL Open Font License.

**Echo** (theme 4)
- **The idea:** a computer reads everything as text, also photos. So every photo is letters first, and then turns into the real picture. The world is black and white, and the only color is the orange cursor.
- **Intro, 8.6 seconds:** a cursor types in a terminal and finds a locked gallery. A wall of letters stands on a grid floor, locked with chains and tape. The letters already show your customer's own photos. A small hooded figure made of letters walks up to it and carries the cursor like a lantern. The cursor runs along the chain, sits down on the lock and types `@echo on`. The lock opens, light leaks in, every letter flips over into a photo, and the title pours in as liquid chrome. The wall lands exactly where the real page is.
- The photos of the first screen (at most 16) go through your Worker for this, one request each. If they are slow, the terminal waits up to 3 seconds and then starts with grey letters.
- **The page:** new rows turn from letters into photos, line by line. The chain swings when you scroll. The figure stands on the first photo, and again at the end of the page. It looks at your mouse or finger, hops when a heart is tapped, and says something when it is tapped itself. The cursor flies to where you point, and a tap wakes up the letters around it. A tapped heart breaks into letters.
- **Weak phones:** the same hidden rehearsal and stopwatch as Robin. If a phone can't draw it at all, it goes straight to the photos in a still dark room. Phones set to "reduce motion" get a still page without the intro.
- To change it, open `theme-echo.js`: `WHO` is what the cursor answers to `whoami`, `WORD` is what it types on the lock, `SAY` is what the figure says (English and Thai), `CUT`, `TYPE`, `HIT` and `LAND` are the moments of the film in seconds, `ORANGE` is the color of the cursor, and the words on the tape are in `tapePicture`.
- The letters are Chakra Petch (titles and text) and Share Tech Mono (terminal), both free, SIL Open Font License.

When a new theme is added, only the website files change: `worker.js` accepts any theme name.

## The customer guide

- **First visit:** three short tips. 1: tap ♡ on photos you like. 2: the page goes dark and only the **Download** button stays bright. 3: the same for the paper plane (**Send my picks**). If downloads are off for a gallery, tip 2 is left out. They can be skipped and don't come back on that device.
- **The ? button** in the top bar opens the full guide at any time. It only shows what fits that customer: iPhone, Android or computer, inside an app or not, downloads on or off.
- To change the words, edit the lines starting with `tip.` and `g.` in `lang.js`. `{heart}`, `{send}`, `{dl}` and `{help}` become small pictures of the buttons.

## Big galleries (thousands of photos)

- The gallery draws about 48 photos first and more as the customer scrolls, so 2,800 photos open fast on a phone.
- Thumbnails are small (just big enough for the screen), so much less data is used.
- Videos and photos far off-screen are not drawn until needed.
- The first load of a big folder still needs Google to list every file (a few seconds for thousands). After that it is remembered for a few minutes.
- Tip: very large galleries are much easier on customers when split into several folders (for example one per event), but it is not required.

## Languages

- Visitors see **Thai** if their phone or computer language is Thai, or if they are in Thailand. Everyone else sees **English**.
- The **ENG | TH** switch in the top bar changes it, and the choice is remembered on that device.
- Every text is in `lang.js`. To fix a translation, change the text inside the quotes and upload the file again.

## About the LINE banner

- LINE reads the share link (`/g/…`) and draws a card: your background picture as the banner, the title as "title by studio", and your preview text.
- The banner is the background picture you chose ("First photo" if you chose none).
- LINE **remembers** previews. If you change the picture later, chats that already received the link may still show the old banner.
- The link's domain is your `workers.dev` address.

## How safe is this?

- Your Google API key and PIN are only inside Cloudflare.
- Only someone with your PIN can make, change or delete galleries. After 5 wrong PINs from one place, sign-in pauses for 15 minutes. A longer PIN is safer.
- Changing the PIN later does **not** break your customers' links.
- A customer's link only opens that one gallery. The codes are random, so they can't be guessed.
- Anyone who has a gallery link can see its photos. Don't post private links publicly.
- If you tick off download buttons, the buttons are hidden and the Drive folder address is not sent to the page, but the photos' own addresses still work.
- If you ever make a new Google key, just update the `GOOGLE_API_KEY` secret. Your links keep working.

## Good to know

- **Updating:** when you get new files, replace the Worker code in Cloudflare with the new `worker.js` and re-upload the website files. Keep your `config.js`.
- **Old links** (the long ones with `?f=…`) stop working once your Worker has a PIN. Make new links in the gallery maker. To keep old links alive for a while, add a **Text** variable `LEGACY_OPEN` = `1` in Cloudflare, then delete it when you're done.
- **Sub-folders** are not shown. Use one folder per gallery.
- **Videos** play in Google's own player.
- **Favorites** are saved on the customer's own device.
- **New photos** you add to the folder can take up to about 5 minutes to appear. In the gallery maker, **Load folder** always gets the latest list.
- **Starting look:** the `DEFAULTS` block in `config.js` sets what the gallery maker starts with.
- **Your config:** `config.js` is the only file with your own details. When you get updated files, keep your `config.js`.

## If something goes wrong

| What you see | What to do |
|---|---|
| "Not set up yet" | Paste your Worker address into `config.js` (Step 3) and upload it again |
| "Couldn't reach the gallery server" | `WORKER_URL` is wrong, or the Worker isn't deployed. Do the quick test in Step 2 |
| "That address isn't your Worker" | `WORKER_URL` points to something that isn't running `worker.js` |
| "This website isn't allowed" | `ALLOWED_ORIGINS` doesn't match your site address exactly (typo, trailing `/`, or `http` instead of `https`) |
| "The PIN is not set in Cloudflare yet" | Add the secret `PIN` (Step 2, part 5) and Deploy |
| "The gallery storage (KV) is not connected" | Bind the KV namespace as `GALLERIES` (Step 2, part 4) and Deploy |
| "Too many wrong tries" | Wait 15 minutes, then sign in again |
| "The gallery server isn't set up correctly" | The `GOOGLE_API_KEY` secret is missing or wrong, or the key still has a "Websites" restriction |
| "Drive API is not turned on" | Enable **Google Drive API** in your Google Cloud project |
| "Folder not found" / "This folder is private" | Share the folder as **Anyone with the link → Viewer** |
| "This link is outdated" | It's an old long link. Make a new one in the gallery maker |
| A photo could not be downloaded | Check the internet and press **Try again**. If it keeps happening, make sure the Worker has the newest `worker.js` and that the folder is still shared as "Anyone with the link" |
| "Gallery not found" | The code is wrong, or the gallery was deleted |
| LINE shows no banner picture | Open `https://YOUR-WORKER/img/CODE` in a browser. If it shows the picture, LINE may have cached an old preview. If not, tell me what you see |
