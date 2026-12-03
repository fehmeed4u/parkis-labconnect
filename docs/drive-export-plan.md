# Plan: export new practicals to the school Google Drive

**Status:** idea agreed, not built yet. Waiting on the open questions below.

## The request
When a teacher adds a new practical from scratch, it is saved in the practical library (as now).
It should **also** be exported to the right folder in the school Google Drive.

## Feasibility: yes
- The backend is the Apps Script web app in `apps-script/Code.gs`. Every library save goes through
  `upsert_(table, row, me)` (table `Library`), so the export can hook in there.
- `apps-script/appsscript.json` already has the full `drive` scope. The script already writes to Drive
  (see `linkHazcards`, `linkSds`, nightly backup), so the pattern is established.
- It runs as the deploying account (`executeAs: USER_DEPLOYING`). Shared drives work if that account
  is a member with Contributor access or higher.
- Each practical has `course`, `grade` and `subject`, enough to choose the folder.

## Proposed design
1. **Folder mapping:** a new sheet tab `DriveFolders` with columns `course, grade, subject, folderUrl`,
   kept up to date by the Head of Department. If no row matches, the file goes into a fallback folder
   ("New practicals – to sort", set as a script property) so a save never fails.
2. **Make the file:** when a practical is saved, build a Google Doc (or PDF) with title, grade/subject/course,
   topic, kit list per group, method, risks, prep notes and sources.
3. **Keep in step:** store the file's ID/link on the Library row (new column, e.g. `driveUrl`).
   Edits in the app update the same file, not a new copy. Show an "Open in Drive" link in the library.
4. **Teacher access:** the file is owned by the deploying account; add the teacher as an editor.
5. **Errors:** a failed export must not block the save. Log it and show a small warning.

## Trade-offs
- Saving takes about 2–5 s longer. Can be moved to a background trigger if that's too slow.
- A Google Doc needs the extra `documents` OAuth scope (one-off re-approval on redeploy). A PDF doesn't.
- The app is the master copy: edits made directly in the Drive file don't come back into the app and are
  overwritten on the next save from the app.
- Only new or edited practicals export. A one-off bulk export of the existing library would be separate.

## Open questions for the user
1. Google Doc (editable) or PDF (fixed copy)?
2. Are the target folders on a shared drive or in someone's My Drive? Does the layout match
   `practical-files-for-libraries/` (e.g. "3 - Practicals (Grade 6)", "g11g12IB Chem Practicals")?
3. Export every saved practical, or only those created by teachers (not technicians/admins)?
