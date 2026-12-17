# Mini SAT student REST API v1

Build a native client that shares student accounts, the question bank, the running timer and all scores with the [web app](https://asymmetri.co/minisat).

| Environment | Base URL |
| --- | --- |
| Mini Study reference · same live service | `https://asymmetri.co/ministudy/api/v1/` |
| Original website · real student data | `https://asymmetri.co/minisat/api/v1/` |
| Local server · disposable development data | `http://127.0.0.1:5187/minisat/api/v1/` |

[OpenAPI 3.0.3](openapi.yaml) includes all request and response models. [Download the live contract](https://asymmetri.co/minisat/api/v1/openapi.yaml) or use `GET /` to discover it. Paths below are relative to the base URL. For your own deployment change the server URL. Use a [local installation](../README.md#run-locally) for test signups and submissions.

## First request on iPhone

Both paths share the same student authentication, questions, tests and history. Each discovery response and Location header uses the matching API path. The reference page is [Mini Study](https://asymmetri.co/ministudy). A client can test the conventional `api/v1/` subpath when a manually entered HTTPS website returns HTML. Do not follow arbitrary links.

Start with an empty address and ask the student to enter a trusted HTTPS API base URL or scan the public QR on the host's `/minisat/connect` page. The QR contains only the public base URL. Test it with an unauthenticated `GET /` before requesting credentials. Expect `version` equal to `v1` and an `openapi` path. Since 1.2, discovery also advertises `apiBaseURL` for QR generation. Older servers can omit it. Never follow a redirect or send a session to an advertised address automatically. Confirm the exact server, including its path, and scope credentials to it.

Use HTTPS in production. Send JSON with `Content-Type: application/json` and the session token in `Authorization: Bearer <accessToken>`. The app needs no shared API secret, browser cookie, Origin or user ID header. Never put a password, bearer token or recovery code in a URL or log. Keep the bearer token in [iOS Keychain](https://developer.apple.com/documentation/security/keychain-services) and remove it on logout. See [Bearer token usage](https://www.rfc-editor.org/rfc/rfc6750.html#section-2.1).

This Swift example signs in an existing student and reads their progress. Supply the username and password from the sign-in screen. Swift can ignore extra JSON fields.

```swift
import Foundation

struct Credentials: Encodable { let username, password: String }
struct Session: Decodable { let accessToken: String; let expiresAt: Int64 }
struct Progress: Decodable {
    let completedTests, tests: Int
    let activeAttemptId: String?
    let nextTestId: Int?
}

func signIn(base: URL, credentials: Credentials) async throws -> (Session, Progress) {
    let http = URLSession(configuration: .ephemeral)
    var request = URLRequest(url: base.appendingPathComponent("sessions"))
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = try JSONEncoder().encode(credentials)
    let (data, response) = try await http.data(for: request)
    guard (response as? HTTPURLResponse)?.statusCode == 201 else {
        throw URLError(.userAuthenticationRequired)
    }
    let session = try JSONDecoder().decode(Session.self, from: data)
    var me = URLRequest(url: base.appendingPathComponent("me"))
    me.setValue("Bearer \(session.accessToken)", forHTTPHeaderField: "Authorization")
    let (profile, status) = try await http.data(for: me)
    guard (status as? HTTPURLResponse)?.statusCode == 200 else {
        throw URLError(.badServerResponse)
    }
    return (session, try JSONDecoder().decode(Progress.self, from: profile))
}
```

All timestamps are **Unix milliseconds**. A session lasts 12 hours. Check `expiresAt` and sign in again on expiry. There is no refresh token. When changing credentials, replace the stored session immediately. On an account switch clear private caches, cancel pending saves and discard outstanding responses.

## Accounts

| Method and resource | JSON body fields | Success |
| --- | --- | --- |
| `POST /accounts` | `username`, `password`, `confirmPassword` | 201, session and recovery code |
| `POST /sessions` | `username`, `password` | 201, session |
| `GET /sessions/current` | — | 200, username and expiry |
| `DELETE /sessions/current` | — | 204, no body |
| `GET /me` | — | 200, personal progress |
| `DELETE /me` | `currentPassword` | 204, no body |
| `PUT /me/username` | `currentPassword`, `username` | 200, replacement session and code |
| `PUT /me/password` | `currentPassword`, `newPassword`, `confirmPassword` | 200, replacement session and code |
| `POST /me/recovery-codes` | `currentPassword` | 201, replacement code, same session |
| `POST /recoveries` | `username`, `recoveryCode`, `password`, `confirmPassword` | 201, replacement session and code |
| `POST /password-resets` | `username`, `token`, `password`, `confirmPassword` | 201, replacement session and code |

Sign-up, sign-in, recovery and reset do not require authentication. Each issued session has `accessToken`, `tokenType`, `expiresAt` and `username`. Admin accounts, uploads, the roster and issuing reset links stay on the website. Students see their own records. Tell them the administrator sees usernames, progress and scores.

Before `DELETE /me`, explain that deletion is permanent and ask the student to confirm. Send only the current password as a JSON body and the student's bearer token in the header. Cookie sessions alone cannot authorize it. The server deletes the student's credentials, sessions, unfinished practice and history in one transaction. Other students and the shared bank are unaffected. Clear local credentials and drafts after success. An older server may lack this endpoint. Direct the student to its operator if so.

- Usernames are case-insensitive, with 3–32 ASCII letters, numbers, periods, underscores or hyphens. Passwords have 12–128 UTF-16 code units. Every new password needs a matching `confirmPassword`. Do not trim passwords.
- Show `recoveryCode` once and ask the student to save it privately with the username. A student who loses the code while signed in can generate a new one using their password. Codes work once. A recovery, reset, rename or password change invalidates other sessions, old codes and outstanding reset links. A rename preserves the student's history and releases the former username.
- If a student loses both the password and code, the admin can provide a private link. Let the student use it on the website or extract the token locally from the fragment `#reset=…` of a trusted Mini SAT link. Send only the token value in the JSON body. Links expire after 30 minutes. Use `#activate=…` only for student setup with an admin-issued link. Admin setup and recovery require the website.
- `GET /me` reports your short `accountId`, `tests`, distinct `completedTests`, `submittedAttempts`, `averageAccuracy` (rounded percent across attempts including retakes, or null), `activeAttemptId` and `nextTestId`. Resume an active attempt first. When all tests are complete and none is active, `nextTestId` is null.

## Bank and preview

| GET resource | Result |
| --- | --- |
| `/tests` | Bank version, `rw` and `math` totals, `waiting` count, test duration, and each test's active attempt ID and latest submitted summary |
| `/tests/1` | Test 1 with 16 ordered question references |
| `/questions?section=math&waiting=true&limit=20&offset=0` | A page of questions awaiting a complete test |
| `/questions/{questionId}` | Question metadata and Markdown `prompt` with choices, without the answer key |

Section codes are `rw` and `math`. Omit `section` to include both. Omit `waiting` for all questions, use `false` for assigned questions or `true` for preview-only questions. Pages include `total`, `offset` and `limit`. Both questions and attempts default to 50 items, with up to 100 per page. Restart paging if the bank version changes.

Question IDs are opaque internal references. Show the question's position to students. `responseType` determines the control, either `choice` with A–D buttons or `numeric` with a signed decimal or fraction input. The Markdown includes the actual choice text. Render [tables, emphasis, embedded PNGs, inline math and underlining](markdown-import.md#equations-tables-and-diagrams). See [the web renderer](../app/render.js) for equivalent formatting. Disable remote requests, arbitrary HTML and scripts in student content. The reference bank is entirely Markdown. Legacy `pdf` entries on older installations require the website and return 409 for native content or start requests.

## Timed practice and review

1. `POST /attempts` with `{"testId":1}` starts a test or retake and returns 201 with the new attempt. Test IDs start at **1**. Check `GET /me` after a lost response before starting again. Only one attempt may be open per account.
2. `GET /attempts/{attemptId}` reads the saved attempt without changing its timer. Use its ordered `questions` to fetch prompts. Previewing a prompt never starts the timer. Eight Reading and Writing questions precede eight Math questions.
3. `PUT /attempts/{attemptId}/draft` saves the complete state below. Serialize writes, use the latest server `revision` and replace your local revision after each successful write. `index` runs from **0 to 15**. An empty string means unanswered. Flags mark items for review. Numeric answers are strings, including fractions.
4. `PUT /attempts/{attemptId}/submission` uses the same body with the latest revision. A repeated submission returns the existing immutable result. Check `status` after **every** save. A late save returns the submitted result and ignores late answers.
5. `GET /attempts?status=submitted&limit=20&offset=0` lists history newest first. Omit `status` for all attempts or use `in_progress` to find a draft. Load a completed attempt by ID to see its results. Start another attempt with the same test ID to retake it.

Example draft or submission body for a test whose ninth question accepts a number. Replace the sample state with the active attempt's actual fields.

```json
{
  "revision": 0,
  "index": 8,
  "answers": ["B","","","","","","","","1/2","","","","","","",""],
  "flags": [true,false,false,false,false,false,false,false,false,false,false,false,false,false,false,false]
}
```

### Pause and resume

Save any outstanding answers first. Send `PUT /attempts/{attemptId}/timer` with `{"revision":3,"paused":true}` to pause. Use the returned revision and `"paused":false` to resume. The response is the full attempt. Wait for confirmation before displaying the new timer state.

- A paused attempt remains `in_progress` with a non-null `pausedAt`. Freeze the clock at `deadline - pausedAt` milliseconds. Hide the questions and disable edits and submission until resumed. Draft and submission writes while paused return 409.
- A running attempt has `pausedAt: null`. Count down from `deadline - serverTime`. Resuming moves the deadline forward by the length of the break. Use the new deadline even after multiple breaks. Working time on a submitted attempt is `durationSeconds * 1000 - (deadline - submittedAt)`.
- Only an explicit pause stops the clock. Backgrounding the app or signing out leaves a running timer running. Reload the attempt after reconnecting, returning to the foreground, a lost response or a 409. A repeated request with the current revision and the same state leaves the timer unchanged.
- At expiry the server scores the last draft it received on time. A late pause returns the submitted result. A completed attempt cannot be reopened.

**Results.** A submitted attempt has `score` with `rw` and `math` each out of 8, `total` out of 16 and `accuracy` as a rounded percentage. Each ordered result has `questionId`, `answer`, `flagged`, `correct` and `acceptedAnswers`. Filter on `correct == false` for missed items. Only the owner can read `GET /attempts/{attemptId}/explanations/{questionId}` for an item in that submitted attempt. It returns the Markdown prompt and explanation.

## Error handling

Application errors return JSON with `code` and `message`. Use HTTP status and code for decisions. Handle transport failures separately. A reverse proxy may return a non-JSON error.

| Status | Client action |
| --- | --- |
| 400 | Correct invalid fields or check a recovery credential. |
| 401 | Check credentials or sign in again. |
| 403 | Check permissions, request origin or submission state. |
| 404 / 405 | Check the path, resource ownership and method. |
| 409 | For stale saves, reload the attempt and reconcile changes. For start conflicts, check `/me`. For a taken username, choose another. |
| 413 / 415 | Keep request JSON under 4 KiB and set Content-Type to `application/json`. |
| 429 | Pause before retrying. Avoid automatic sign-in or recovery loops. |
| 500 | Reconnect and reload authoritative state before retrying a write. |

The web client's existing unversioned endpoints use cookie sessions. The REST API accepts only its own bearer sessions. Use the [Nginx configuration](../ops/nginx.conf.example) when upgrading an older deployment that previously discarded the Authorization header.
