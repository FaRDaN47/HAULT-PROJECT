# HaulIt Improvement Plan — Task Tracker

Approved improvements (all 5 areas):

## A. Automated test suite (backend)
- [ ] Add test runner setup (node:test + supertest) to backend package.json
- [ ] Create test DB setup helper (isolated schema, teardown)
- [ ] Write auth tests (register, login, timing-safe, logout, /me)
- [ ] Write bookings lifecycle tests (create, state machine, ownership/IDOR)
- [ ] Write escrow + payment tests (hold, release, refund, duplicate guard)
- [ ] Run tests and verify green

## B. Fix mover availability bug
- [x] Backend: gate `acceptBooking` on mover `is_available`
- [x] Backend: filter `listAvailable` to only show bookings to available movers
- [ ] Verify behavior

## C. Rating endpoints
- [ ] Backend: add ratings controller + routes (submit/read)
- [ ] Backend: update mover rating_avg/count on completion
- [ ] Frontend: add rating UI on completed bookings (TrackBooking)
- [ ] Verify

## D. Frontend resilience (error boundary + PWA groundwork)
- [ ] Add global ErrorBoundary component
- [ ] Wrap App routes in ErrorBoundary
- [ ] Verify

## E. Admin routes
- [ ] Backend: add admin controller + routes (disputes, mover verification)
- [ ] Backend: seed an admin demo user
- [ ] Frontend: add admin dashboard page + nav
- [ ] Verify

## Final
- [ ] Run backend tests
- [ ] Verify both services still healthy
