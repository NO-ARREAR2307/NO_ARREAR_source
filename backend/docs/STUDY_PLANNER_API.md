# Study Planner API (Phase 1)

All routes need `Authorization: Bearer <token>`. Another student's record returns 404.
Responses use the usual `{ success, message, data, meta }` envelope. Dates are `YYYY-MM-DD`, times are 24-hour `HH:mm`.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | /api/study-plans | Create a plan |
| GET | /api/study-plans?page=&limit= | List my plans |
| GET | /api/study-plans/:planId | Get a plan |
| PUT | /api/study-plans/:planId | Update (send only what changes; arrays are replaced whole) |
| DELETE | /api/study-plans/:planId | Delete a plan and its sessions |
| POST | /api/study-plans/:planId/sessions | Add a session |
| GET | /api/study-plans/:planId/sessions | List (`status`, `sessionType`, `subjectId`, `from`, `to`, `page`, `limit`) |
| GET | /api/study-plans/:planId/sessions/:sessionId | Get a session |
| PUT | /api/study-plans/:planId/sessions/:sessionId | Update a session (not its status) |
| PATCH | /api/study-plans/:planId/sessions/:sessionId/status | `{ "status": "completed" }` or `"pending"` |
| DELETE | /api/study-plans/:planId/sessions/:sessionId | Delete a session |

## Example bodies

Create a plan:

```json
{
  "name": "Semester 3 revision",
  "subjects": [{ "name": "DBMS", "examDate": "2027-04-12" }, { "name": "Operating Systems" }],
  "availability": [{ "day": "monday", "hours": 2 }, { "day": "saturday", "hours": 4 }],
  "startDate": "2027-01-04",
  "endDate": "2027-04-20"
}
```

A subject may also carry `subjectId` (an active academic Subject; `name` is then optional).

Add a session (`subjectId` here is the `_id` of an entry in the plan's `subjects`):

```json
{ "subjectId": "<plan subject _id>", "date": "2027-01-04", "startTime": "18:00", "endTime": "19:00", "sessionType": "Learning" }
```

`sessionType`: `Learning`, `Practice` or `Revision`.

## Rules

- The student is taken from the token; sending `student` is rejected.
- A plan lasts at most 366 days, has 1-20 subjects, and each weekday appears once (0.5-16 hours).
- A session must fall inside the plan dates and end after it starts.
- Removing a subject that has sessions, or moving plan dates so sessions fall outside, returns 409.
- When updating subjects, send each existing `_id` back (matching by name also keeps it).
- Limits: 50 plans per student, 500 sessions per plan.
- Not enforced: overlapping sessions, or daily totals against available hours.

## Database

- `studyplans`: student, name, subjects[{_id, name, subject, examDate}], availability[{day, hours}], startDate, endDate, timestamps.
- `studysessions`: student, plan, planSubject, date, startTime, endTime, sessionType, status, completedAt, timestamps.

## Manual testing (Postman)

1. `npm run dev`, log in as a student and copy the token.
2. Create a plan; note `_id` and a `subjects[]._id`.
3. Add a session, list with `?status=pending`, mark it completed, then pending again.
4. Try `endTime` before `startTime` (400) and a date outside the plan (400).
5. Use a second student's token on the first student's plan (404).
6. Delete the plan and confirm its sessions URL returns 404.

## AI timetable preview (Phase 2)

`POST /api/study-plans/generate` returns a preview and saves nothing. Limit: 10 requests per 15 minutes per student.

Send either an existing plan (`{ "planId": "...", "startDate"?, "durationDays"? }`) or the details:

```json
{
  "subjects": [{ "name": "DBMS", "examDate": "2027-02-01" }, { "name": "Operating Systems" }],
  "availability": [{ "day": "monday", "hours": 2 }],
  "startDate": "2027-01-04",
  "durationDays": 28
}
```

Optional: `preferredStartTime` (default 18:00, earlier for long days), `sessionMinutes` (30-90, default 50), `breakMinutes` (5-30, default 10).
At most 90 days and 300 sessions per request.

Each `days[].sessions[].session` is the body of `POST /api/study-plans/:planId/sessions`. Without `planId` its `subjectId` is null:
create the plan from `data.plan`, then fill `subjectId` by matching `subjectName`.

Saved question sets appear as `resources` on Revision sessions for subjects linked with an academic `subjectId`.
