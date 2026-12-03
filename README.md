# Science Practicals

A small website for a science department:

- **Teachers** order practicals in three steps: (1) pick the lesson on their own weekly timetable — green means it can still be booked on time, red means the deadline has passed (they can still send a late request), and any practical already ordered for that lesson is shown on it; (2) choose a **new lab request**, start **from the practical library** and adapt it, or **bring a practical from AI** — copy the app's prompt into ChatGPT, Gemini, Claude or Copilot with a worksheet/PDF, paste the answer back, and the app checks every item against the inventory (we have it / not enough / missing) and offers a “rethink” prompt to redo it with only the kit we have (the built-in *Use AI* option is shown as coming soon); (3) check and send the request form, with the lesson already filled in. A request sent **on time is booked straight away** — there is no accept step. A **late** request shows in **blue** (“waiting for approval”) until a technician approves it. Teachers see the same colours as the technicians on their timetable: blue waiting for approval, red not started, amber in prep, green ready. They can **change or cancel** a request only while it is red (or blue); once the technicians have started preparing it they have to talk to them. They can **postpone** a practical to another lesson on their timetable only while it is blue or red (nobody has started preparing it). A later lesson is always fine; an earlier one must still meet the booking deadline (they should talk to the technicians first). Once it is amber or green, only the technicians can move it — teachers talk to them. The technicians are told of every move and can postpone any booked practical to any day. Questions from the technicians show up under *Needs your action*. **Order again from an earlier order:** every order in *My requests*, on *Home* and in *My calendar* has **View order** (the whole order — equipment, chemicals, method, hazcards, risk assessment, notes, and how it went) and **Use again**. *Use again* asks for the new lesson and opens the form with everything copied from that order, ready to change (e.g. the number of groups) before sending; more lessons can be ticked there too. When ordering, *How do you want to start?* also offers **From one of your earlier orders**, listing the teacher's latest order of each practical to preview and pick. Unlike the library, this copies the teacher's own order exactly as they sent it. **One order, several lessons:** while ordering, a teacher can tick their other sections of the same grade, or the next lessons with the same class when a practical runs over more than one lesson (all their other lessons in the next four weeks are listed too). Each lesson gets its own linked copy of the order — same practical, kit, method and risk assessment — checked on its own against the booking deadline (late ones wait for approval), with a lab picked for lessons in a classroom. Each copy can be changed, postponed or cancelled on its own. The technicians see on the board and the prep sheet which other lessons use the same order and when a practical carries on, so the kit can stay set up. **My calendar** shows every lesson on their timetable, by **week** or by **month** (past and future), with each practical they have ordered on it in the same colours — dashed for a draft not yet sent, blue waiting for approval, red not started, amber in prep, green ready, pale green done, grey struck-through for rejected or cancelled — and a **?** where the technicians asked a question. A count for the week or month is shown at the top. Clicking a practical shows its status and lets them change, postpone or cancel it; clicking an empty future lesson starts an order for it. Lessons with nothing ordered can be hidden. They can pick from a library of past practicals and see straight away if equipment clashes with another booking. If their lesson is in a classroom, they can see which labs are free, have a lesson without a practical, or already have a practical booked (and by whom).
- **Needs attention (⚠):** a practical with an item we don't have, equipment we're short of at that time, or a change, postponement or cancellation by the teacher shows the same ⚠ on the week board, in the request queue and on the prep sheet. On the prep sheet each problem has **Ask the teacher** and **Sorted**. *Sorted* (technicians only) removes the flag; it comes back if the teacher asks for more of that item, and a new missing item is flagged again. Teachers don't see what was sorted.
- **Lab technicians** work from a request queue with the prep sheet beside it (query, reject, or accept and reserve stock; pick list with where-to-find-it; shortages flagged). They also see the week as colour blocks (red = not started, amber = in progress, green = prepared). They can choose from five layouts and three colour schemes. Each request has an accept / change day-time / reject option and a prep sheet with a pick list, where-to-find-it and print labels. The **Prep sheet** button on the week board opens the sheet in a new tab, so the board stays open and several sheets can be open at once. On an iPad, the request queue opens each prep sheet as its own page, and inventory items open in a panel that slides in from the right.
- **The HOD** gets a department overview: late requests and purchases waiting for approval, stock alerts, technician prep load and how busy each lab is.
- **Everyone** can see the inventory: room by room, with the cabinet position and a picture. Technicians and the HOD can change it; teachers can only view it. Technicians can **add a new room or lab** (with its building, e.g. a new building) from the room list when editing an item; a new lab can be booked straight away. Rooms are grouped by building. When adding a **chemical**, the *Safety* section suggests hazcards from the hazcard list and from the same chemical already in the inventory (filled in automatically when it's the same chemical), and takes the storage group, shelf life and the SDS — a link, or a PDF uploaded to the SDS folder in Drive (needs `SDS_FOLDER_ID`). A chemical can be saved with no hazcard or SDS, after a warning.
- **Booking rule:** requests are due a set number of working days ahead (default 3). On-time requests are booked automatically; late requests wait (blue) for a technician to approve, change the day or time, or reject them. The teacher chooses to talk to the technicians first or to send it anyway.
- **Changes the technicians must see:** when a teacher changes, postpones or cancels a request, it is flagged on the week board, the queue and the prep sheet until a technician clicks *Seen*. A cancelled practical stays on the board, struck through, until then — with a warning if another teacher has the same practical that day and may be sharing the trolley.
- **Hazcards and safety data sheets:** the CLEAPSS hazcards for every chemical in an order pop up for the teacher when ordering and for the technician when preparing. Each chemical in the inventory, the order form and the prep sheet links to its safety data sheet (SDS). A **Safety report** lists every chemical that still has no hazcard or SDS.
- **Solutions:** for each chemical the teacher gives the concentration and the volume per group. The prep sheet lists the chemicals as a table and works out, from the school’s CLEAPSS Recipe Sheets, how much to weigh or measure for the volume to make up (the next flask size above what is needed, plus about 10 %). The full recipe and any instructions the teacher wrote (e.g. from a past paper) are under **Show / Hide how to make them**.
- **Risk assessment:** an order can’t be sent until the teacher has ticked *I have checked this risk assessment*. The table (hazard · how to reduce the risk · if it happens) fills itself in: glassware always, one row for each hazcard in the kit (from the school’s CLEAPSS Hazcards) and one for each activity found in the title, method and kit (titration, heating, dissection, microbiology, electricity …). Teachers can change, remove or add rows. Before sending they see the whole practical — equipment, chemicals, method, hazcards and risk assessment — on one page. **Get help from AI:** once the equipment, chemicals and method are in, the teacher can click *Get help from AI*. The app writes a prompt with the practical, the students' age, the kit, the chemicals with their concentrations and hazcards, the method and the rows already filled in, and asks for the essential risks only (usually 3–8 rows, no generic filler, following CLEAPSS). They paste it into ChatGPT, Gemini, Claude or Copilot, paste the answer back, untick any row they don't want, and either replace the rows in the form (their own added rows stay) or add the AI's rows to them. The rows are marked *AI*, stay editable, and the risk assessment must still be ticked as checked. *Bring the automatic rows back* undoes a replace. Nothing is sent from the site itself. The risk assessment is saved with the request (shown on the prep sheet) and in the practical library.
- **Records:** every request is kept with its date and time, so the practical library grows by itself. Every table can be exported and imported as JSON or CSV (CSV opens in Excel).

It is a plain static site (HTML, CSS, JavaScript; no build step). The landing page is the sign-in page. Where the data lives depends on `assets/js/config.js`:

| `API_URL` in config.js | Where data lives | Use it for |
|---|---|---|
| empty (as shipped) | This browser only (local storage), seeded from the anonymised sample data in `data/demo/` | Setting up and testing. Nothing is shared between computers. |
| your Apps Script URL | A Google Sheet in your school Google Workspace, through a Google Apps Script web app | Real use. Staff sign in with the username and password the HOD gives them (or, optionally, their school Google account). |

The sample data is anonymised (Teacher A–L). Your real timetable, inventory, staff names and library are **not** in this repository. They are in the separate `school-data` folder, which you load through **Import & export** once the site is connected to the Google Sheet. Do not commit that folder to a public repository.

---

## 1. Put the site on GitHub Pages

1. Create a new repository on GitHub (it can be public; there is no private data in it).
2. Upload **the contents** of this folder (so `index.html` is at the top level of the repository): **Add file → Upload files**, drag everything in, commit.
3. Go to **Settings → Pages**. Under *Build and deployment* choose **Deploy from a branch**, branch `main`, folder `/ (root)`, and save.
4. After a minute the site is at `https://<your-user>.github.io/<repo-name>/`.

The site opens on the sign-in page. Until you connect the Google Sheet (section 2), it keeps its data in your browser only, and these **test sign-ins** work:

| Role | Username | Password |
|---|---|---|
| Teacher (“Teacher C” on the sample timetable) | `test.teacher` | `Teacher-Test-2026` |
| Lab technician | `test.labtech` | `LabTech-Test-2026` |
| Head of department | `test.hod` | `Hod-Test-2026` |

They exist only in that browser-only setup; they do not work once the site is connected. For the live site, see *Test accounts* in 2.6.

## 2. Connect it to Google (live mode)

You need a school Google account that can create Sheets and Apps Script projects. Steps 2.1 to 2.4 are done once, by the HOD.

### 2.1 The Google Sheet and the script

1. Create a new Google Sheet, e.g. *Science Practicals data*.
2. **Extensions → Apps Script.** Delete what is in `Code.gs` and paste in `apps-script/Code.gs` from this repository.
3. Click the gear (**Project Settings**), tick **Show "appsscript.json" manifest file in editor**, then replace that file’s contents with `apps-script/appsscript.json`.
4. Back in the editor, choose the function **`setup`** in the toolbar and click **Run**. Accept the permission prompts. This creates one tab per table (Settings, Users, Labs, Timetable, Inventory, InventoryLog, Hazcards, Library, Requests).

### 2.2 (Optional) A Google sign-in client ID

Skip this if staff will only use usernames and passwords.

1. Open <https://console.cloud.google.com/>, create (or pick) a project for the school.
2. **APIs & Services → OAuth consent screen**: choose **Internal** (only your school domain), give it a name, save.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID** → *Web application*.
   Under **Authorised JavaScript origins** add `https://<your-user>.github.io` (no path, no trailing slash). Create it and copy the **Client ID** (it ends in `.apps.googleusercontent.com`).

### 2.3 Script properties

In Apps Script, **Project Settings → Script properties → Add**:

| Property | Value |
|---|---|
| `CLIENT_ID` | the Client ID from 2.2 (leave out if you skipped it) |
| `SCHOOL_DOMAIN` | your email domain, e.g. `yourschool.pt` (only these accounts can sign in) |
| `ADMIN_EMAILS` | the HOD’s email or username; separate several with commas. These people are always admins. |
| `ADMIN_USERNAME` | (optional) the HOD’s username for the first sign-in, default `hod` |
| `HAZCARD_FOLDER_ID` | (optional, see 2.6) the Drive folder ID of your hazcard PDFs |
| `SDS_FOLDER_ID` | (optional, see 2.6) the Drive folder ID of your safety data sheet (SDS) PDFs |

### 2.4 Deploy the web app

1. **Deploy → New deployment → Select type: Web app.**
2. *Execute as:* **Me**. *Who has access:* **Anyone**. (The site checks every request against a Google sign-in token, the domain and the Users tab, so “Anyone” only means the address is reachable.)
3. Deploy and copy the **Web app URL** (ends in `/exec`).

When you change `Code.gs` later, use **Deploy → Manage deployments → edit (pencil) → Version: New version** so the URL stays the same.

> **Updating from an earlier version:** recent updates added columns (`passwordHash`, `salt`, `mustChange` on Users; `query`, `reply`, `hodApproved`, `flag`, `postponedFrom`, `method`, `risks`, `activities`, `prepNotes` on Requests; `risks`, `prepNotes` on Library; new tabs Recipes and RiskCards; `orderApproved`, `sds`, `sdsNote`, `altNames` on Inventory). Paste the new `Code.gs`, deploy a new version, then run **`setup`** once — it adds the missing column headers to your existing tabs without touching the data.

### 2.5 Connect the site to the Google Sheet

Edit `assets/js/config.js` on GitHub:

```js
export const CONFIG = {
  API_URL: 'https://script.google.com/macros/s/…/exec',
  GOOGLE_CLIENT_ID: '…apps.googleusercontent.com',   // or '' for usernames and passwords only
  SCHOOL_DOMAIN: 'yourschool.pt'
};
```

Commit.

**First sign-in as the HOD.** In Apps Script choose the function **`makeFirstAdmin`** and click **Run**. Open **Execution log**: it shows the username (`hod`, or your `ADMIN_USERNAME`) and a temporary password. Sign in with them on the site; you’ll be asked to choose your own password straight away. (If you set up Google sign-in and put your email in `ADMIN_EMAILS`, you can use the Google button instead.)

### 2.6 Load your school’s data

In the site, go to **Admin → Import & export → Import**, choose a table, choose the matching file from the `school-data` folder and click **Import** (Replace). Do this for each file:

| Table | File |
|---|---|
| Settings | `settings.json` |
| Labs | `labs.json` |
| Timetable | `timetable.json` |
| Inventory | `inventory.json` |
| Hazcards | `hazcards.json` |
| Library | `library.json` |
| Recipes | `recipes.json` (from your CLEAPSS Recipe Sheets) |
| RiskCards | `riskcards.json` (hazards, control measures and emergency action from your CLEAPSS Hazcards) |
| Users | `users.json` |

**Building the library from Google Drive.** `apps-script/drive-practicals-scan` scans a Drive folder and writes one JSON file (see its README). Turn that file into `library.json` with:

```
python3 tools/build_library.py practicals-all-grades.json school-data/inventory.json school-data/
```

The tool leaves out exam papers, mark schemes, answer and guidance sheets, rubrics, IA samples, purchase requests and templates. It merges the copies of each practical (Word, PDF, "(1)", "old" and its requisition sheet). It reads the equipment from requisition-sheet tables and "Equipment / Apparatus" sections and matches each item to the inventory. It also writes `library-review.csv`, with every practical and the files it came from, and `excluded.csv`, with every file it left out and why. A practical used in both years gets the grade `11-12`, and it shows under G11 and under G12 in the library.

Then open **People & roles** and click **+ Add person** for each member of staff: their name (exactly as on the timetable, so teachers see their own lessons), a username, and their role (*Teacher*, *Lab technician* or *Head of department*). The app makes a **temporary password** and shows it once — copy it and give it to the person with their username. The first time they sign in they must choose their own password (at least 8 characters).

- Forgotten password? **People & roles → Reset password** makes a new temporary one; the old password stops working at once.
- Untick **Can sign in** to lock someone out without deleting their history.
- Passwords are stored only as salted hashes in the Users tab (`passwordHash`, `salt`) — nobody, including the HOD, can read them. Importing or exporting the Users table never includes or overwrites passwords.
- Five wrong passwords in a row lock that username for 10 minutes. A sign-in lasts 12 hours (or until the browser tab is closed).
- **Test accounts:** in Apps Script run **`makeTestAccounts`**. The execution log lists `test.teacher`, `test.labtech` and `test.hod` with a random password each (no change needed at first sign-in), so you can try every role. Set the script property `TEST_TEACHER_NAME` to a teacher’s name from the timetable first if you want the test teacher to see that teacher’s lessons. Run **`removeTestAccounts`** when you are done. (The live passwords are random on purpose — fixed ones would be public in this repository.)
- If you also set up Google sign-in, use the person’s school email as their username and they can use either way to sign in.

**Recipes and risk cards.** The CLEAPSS Recipe Sheets and Hazcards are copyright CLEAPSS and for members only, so they are not in this repository either. Their contents go into the Sheet as two tables, **Recipes** and **RiskCards**, imported like the other files above. Until you import them, the app uses a few sample recipes and risk cards written for testing (`data/demo/recipes.json`, `data/demo/riskcards.json`). Technicians and the HOD can correct any row in the Sheet.

**Hazcards.** CLEAPSS hazcards are copyright CLEAPSS and for members only, so they are not in this repository. To make them pop up:

1. Upload the hazcard PDFs to one folder in the school Google Drive. Leave it shared with the school only, not public. File names must start with the card number, e.g. `91A - Sodium Hydroxide.pdf`, as they do already.
2. Copy the folder ID (the part of the folder’s URL after `/folders/`) into the `HAZCARD_FOLDER_ID` script property.
3. In Apps Script run **`linkHazcards`**. The Hazcards tab now holds a preview link for each card. Staff signed in to the school Google account see the card itself in the pop-up.

**Other names of chemicals.** `data/alternative-names.csv` holds the *Alternative name(s)* column of the school inventory (110 chemicals, e.g. propanone = acetone, Epsom salts = magnesium sulfate). To load it:

1. In the Sheet, **File → Import → Upload** `alternative-names.csv` → **Insert new sheet(s)**, and rename the tab **Alternative names**. (You can instead paste the *Name* and *Alternative name(s)* columns straight from the inventory spreadsheet.)
2. In Apps Script run **`linkAltNames`**. Each row is matched by the chemical's id, or by its name. Names already typed into the app are kept; `linkAltNames(true)` replaces them. The log lists any names it could not find.
3. Run **`linkSds`** again so it also searches the SDS folder by the other names.

Teachers and technicians can then find a chemical by any of its names: in the inventory search, in the order form's *Type to search the inventory* box and when the AI import matches an AI's list. The prep sheet shows *also called …* under each chemical. Technicians can edit the names on each item (**More details → Other names**, separated by `;`).

**Safety data sheets (SDS).** Every chemical should have its hazcard, its SDS, or both. To link the SDS files:

1. Put the SDS PDFs in one folder in the **school** Google Drive (the account that owns the Apps Script must be able to open it), shared with the school only. Name each file after the chemical, e.g. `Sodium hydroxide.pdf`. A file that covers two names can list both, separated by a comma: `methanoic acid, formic acid.pdf`.
2. Copy the folder ID into the `SDS_FOLDER_ID` script property.
3. In Apps Script run **`linkSds`**. It matches each chemical by name, by its *Other names* (`altNames`, separated by `;`) and by common old/IUPAC pairs (ethanoic acid = acetic acid, propanone = acetone, potassium manganate(VII) = potassium permanganate …). It ignores hydrates, grades and concentrations only as a last resort, and marks those links *“Close match — check it is the right one”*. Technicians see that note on the item and click **It’s right** once they have checked it.
   For chemicals with **no file in the folder**, `linkSds` also uses free SDS PDFs from the suppliers’ own websites: import `data/sds-web-links.csv` from this repository into the Sheet first (**File → Import → Upload → Insert new sheet(s)**) and rename that tab **SDS web links**. Each link in it was downloaded and its product name checked (Fisher Scientific/Thermo Fisher and Lovibond). Links used for a close substitute, e.g. the iron-wire SDS for iron wool, are marked *check*.
4. Open the new **SDS report** tab in the Sheet: every chemical with its file and match, the files nothing matched, and files that look like the same chemical (keep one).

Links typed in by hand (**Inventory → item → More details → Safety data sheet link**) are kept when you run `linkSds` again; `linkSds(null, true)` redoes them all. In the app, **Inventory → Chemicals missing safety info** lists every chemical without a hazcard or SDS (and the SDS still to check), and **Safety report** downloads the whole list for a health and safety check.

### 2.7 Backups

In Apps Script run **`installBackup`** once. Every night a copy of the whole Sheet is saved to a Drive folder called *Practicals backups*. You can also download a full JSON backup at any time from **Admin → Import & export**.

## 3. Day-to-day

- **New timetable (e.g. January, new building):** export the new timetable to CSV with the columns `id, teacher, day, start, end, subject, code, class, grade, course, room` (day is Mon–Fri, times like 08:30) and import it into Timetable with *Replace*. Add or rename rooms in Labs (`type` is `lab`, `classroom` or `store`).
- **Holidays and the booking deadline:** **Admin → Settings**.
- **Editing the data directly:** the Google Sheet is the database. You can edit cells there. Columns holding lists (`rooms`, `storage`, `hazcards`, `kit`, `history`) are JSON, so take care with them.
- **Photos:** paste an image link into an item’s **Photo link** field (Inventory → item → edit). Items without a photo show a free icon, or “No picture yet”.

## 4. Files

```
index.html                 the page
assets/css/app.css         styles (three colour schemes + print)
assets/js/config.js        Apps Script URL (empty = data kept in this browser)
assets/js/app.js           sign-in, header, routing
assets/js/store.js         talks to Apps Script, or to local storage when not connected
assets/js/logic.js         deadlines, lab status, clashes, CSV
assets/js/ui.js            dialogs, hazcard viewer, toasts
assets/js/views/*.js       one file per screen (aiimport.js: the copy-a-prompt AI import)
assets/icons/              item icons (see assets/icons/LICENSES.md)
data/demo/*.json           anonymised sample data used before the site is connected
apps-script/               the Google back end (Code.gs + manifest)
```

To run it locally: `python3 -m http.server` in this folder, then open <http://localhost:8000>. (Opening `index.html` straight from disk will not work, because browsers block module scripts from `file://`.)
