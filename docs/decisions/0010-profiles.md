# 0010: Profiles, profile photos, and contact details on an issue

- **Status:** Accepted
- **Date:** 05/12/2026

## Context
Roadmap phase 5: tenants, landlords and workers get a profile page. Everyone can add a
phone number and a photo, and each role has its own details: a worker's bio and
availability, a landlord's company, a tenant's notes on how to get in and when to visit.
FixIt already decided that tenants and workers see each other only as "Pau V." and never
get each other's contact details: they talk on the issue's timeline (`nameFor()` in
`backend/src/utils/people.js`). The new fields must not undo that.

## Decision
- **One profile endpoint:** `PATCH /auth/me` takes the new fields. Another role's field
  is a `400` (a tenant can't set a company). Separate endpoints for what needs the current
  password: `POST /auth/me/password` and `POST /auth/me/email`.
- **New columns on `users`** (migration 005), with checks that each role-only field is
  empty for other roles.
- **Photos in their own table, `user_photos`**, in the database like issue photos (0009).
  Loading a user on every request never reads the photo. The browser crops it to a
  square of at most 512 px before uploading (`squarePhoto()`).
- **`photoUrl` carries a version** (`/api/users/7/photo?v=1733400000000`): a new photo is
  a new address, so it can be cached for a week and the old one is never shown.
- **Who may download a photo:** only someone who already sees that person in the app:
  themselves, landlords for workers (the directory), a landlord and their tenants, a
  landlord and worker linked by an offer or a job, and the people on a shared issue.
  Anyone else gets a `404`, as if there were no photo.
- **Contact details are only on the issue page** (`people` on `GET /issues/{id}`), only
  while the issue isn't closed, and only where the work needs them:
  - phone numbers between the landlord and the tenant, and the landlord and the worker;
  - never between the tenant and the worker (the existing rule stays);
  - the tenant's access notes and visit times for the landlord and the assigned worker.
- **The directory shows a worker's bio and availability**, and lists fully booked
  workers after those taking new jobs.
- **The worker's trade and area moved from the Team page to the profile,** so there is
  one place to edit your details.

## Alternatives considered
- **A public `GET /users/{id}` profile:** easy, but it would show details to people who
  have no reason to see them. Each place that shows people already knows the
  relationship, so it decides what to include.
- **Phone numbers between tenant and worker:** convenient for arranging a visit, but it
  breaks the existing privacy rule, and the access notes and visit times cover what the
  worker needs. The timeline stays the channel between them.
- **Photos as public files** (no sign-in needed, simple `<img src>`): anyone with the link
  could see a tenant's face. They are fetched with the token instead, like issue photos.

## Consequences
- The issue page shows a "People on this issue" panel, and photos on the timeline.
- More personal data is stored, all optional. Deleting it when someone closes their
  account is roadmap phase 6.
- Changing your email doesn't verify the new address yet: that needs the email service
  from phase 1.
