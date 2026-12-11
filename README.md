# Gather
social media
# Gather — Posts & 20s Flash

**Gather** is a frontend social media web application designed with a blend of **Instagram** (visual media cards, photo previews, and dedicated short-video grid) and **X** (three-column layout, `@handles`, character-limited posts, segmented feed filters, and live search). Users can create accounts with email and password, add/remove friends, share posts with **Everyone** or **Friends only**, and upload **Flash** short videos strictly capped at **20 seconds**.

---

## Features

- **Account Creation & Login (`email` + `password`)**
  - Sign up with display name, `@handle`, email, and password (minimum 6 characters), or log in with an existing account.
  - Includes a **Quick Demo Login (Maya Lin)** button for instant testing.
  - Pre-seeded demo accounts use `password123` (e.g., `maya@gather.app`, `leo@gather.app`, `sofia@gather.app`).
- **Posts & Audience Controls**
  - Compose text posts up to **280 characters**, attach a photo, or attach a **Flash** video.
  - Choose post visibility: **Everyone** (`public`) or **Friends only** (`friends`).
  - Like posts and leave replies/comments.
- **Flash (20-Second Short Videos)**
  - Inspects selected video metadata in the browser and rejects any video longer than **20 seconds**.
  - Displays Flash clips in both the main feed and a dedicated **Flash (20s)** grid with looping playback and duration badges.
- **Friends & Discovery**
  - Add or remove friends from the **Friends** tab or the **People on Gather** sidebar.
  - Filter the Home Feed by **All**, **Friends**, or **Flash Only**, and search across posts, names, and `@handles`.
- **Profile View**
  - View your own profile banner, post count, Flash clip count, friend count, and personal post history.

---

## Project Structure

```text
gather/
├── index.html   # App layout, auth forms, composer, navigation, and view containers
├── styles.css   # Instagram + X inspired styling, 3-column desktop & mobile responsive layout
├── app.js       # Auth, localStorage persistence, 20s video validation, friends, feed & Flash logic
└── README.md    # Project documentation
