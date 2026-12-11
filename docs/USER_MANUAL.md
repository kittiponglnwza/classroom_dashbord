# User Manual

This guide covers day-to-day usage of CH Classroom Hub.

## 1. Signing In

CH Classroom Hub connects directly to your Google account.

1. Click **Connect Google Classroom** (or **Continue with Google** if an account is saved).
2. Choose your university email or personal Gmail account linked to Google Classroom.
3. Review the requested permissions:
   - Read courses, coursework, submissions, announcements, materials, and topics from Google Classroom
   - Store your personal settings, notes, and schedules in your private Google Drive App Data folder
   - Send reminder emails through Gmail when email alerts are enabled
   - Create, update, and clean up synced events in Google Calendar
4. Check **Remember me** if you want the app to remember your account on that device after closing the tab. On shared computers, leave it unchecked and always use **Disconnect** in Settings when finished so local caches are wiped.

## 2. Dashboard and Courses

- **Home**: Shows your active task summary, today's classes, next upcoming exam, and recent announcements.
- **Dashboard**: Lets you filter tasks by subject or status (`To Do`, `In Progress`, `Completed`, `Read (Material)`), search, switch between List, Grid, and Kanban views, create custom tasks, and write private notes inside any task.
- **Courses**: Displays materials, announcements, and assignments grouped by topic. You can pin important items to the top, hide finished courses using the eye icon or bulk selector, and open hidden courses anytime to restore them.

## 3. Schedule and Google Calendar Sync

- Go to **Schedule** to view your weekly or daily timetable.
- You can add classes manually or import your timetable from KMUTNB Reg (either by pasting from `reg.kmutnb.ac.th` or via the companion browser extension).
- The app warns if two classes overlap and automatically pauses recurring class events in Google Calendar during midterm/final exam weeks.
- Use **Settings > Google Calendar Sync** if you ever need to force a sync or wipe and rebuild Classroom Hub events on your calendar.

## 4. Exam Room

- Open **Exam Seating** from the sidebar.
- If automatic seating lookup is enabled, you can check seats by 13-digit Student ID. Note the yellow warning banner: the university's current exam site uses plain HTTP on the upstream connection, so only use automatic lookup if you accept sending your Student ID over an unencrypted upstream leg.
- You can always import exam dates from KMUTNB Reg or add/edit exams manually. When the university exam site still shows an older semester, the app automatically falls back to your current Reg exam dates while letting you toggle to inspect the SciBase data.

## 5. Academic and GPA

- Open **Academic & GPA** to import your grade report and current timetable from KMUTNB Reg.
- Track term GPA, cumulative GPAX, graduation credit categories, and simulate future grades with the **GPA Simulator** and **Target GPAX Calculator**.
- Use the blur toggle in the header if you want to hide grade numbers on screen.

## 6. Notifications and Google Calendar

The bell in the top bar keeps an in-app history of notification records, including unread status and links to related assignments. It no longer sends email or Discord messages.

- **Google Calendar reminders**: Use the Calendar tab in the bell popover to configure reminders for events synced by Classroom Hub and to run a manual Calendar sync.
- **Google Calendar account notifications**: Notifications for synced events are delivered according to the reminder settings in your Google Calendar account.

**Important for existing Google Apps Script installations:** Removing the web integration does not stop a script already installed in your Google account. Open [Google Apps Script](https://script.google.com/), locate any Classroom Hub notification project, and delete its time-driven trigger (or disable/delete the project) to stop independent Gmail or Discord messages.
## 7. Cloud Sync Across Devices

Preferences, hidden courses, pinned items, task statuses, personal notes, schedules, academic data, and custom exams sync automatically through your hidden Google Drive `appDataFolder`. Sign in with the same Google account on another browser or device to pull your data.
