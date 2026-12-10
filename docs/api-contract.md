# AI Engine API Contract

Base path: `/api/v1`

The API is local-only. In packaged builds, all routes except health/readiness require a per-session bearer token. The token is supplied by the Rust host and must not be embedded in frontend bundles.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Liveness and API version |
| GET | `/api/v1/capabilities` | Runtime and model capabilities |
| POST | `/api/v1/jobs/mock` | Development-only contract smoke test |

## Job lifecycle (planned)

The production processing API will use asynchronous jobs:

- `POST /api/v1/jobs` creates a job and returns `jobId`.
- `GET /api/v1/jobs/{jobId}` returns status and progress.
- `POST /api/v1/jobs/{jobId}/cancel` requests cancellation.
- `GET /api/v1/jobs/{jobId}/result` returns a project draft or result reference.

The job request/result schemas are in `packages/contracts/schemas/`. The mock endpoint is deliberately separate and must be removed or disabled in production.

## Compatibility

The engine health response includes `apiVersion`. The desktop must reject incompatible major API versions and show a user-readable diagnostic.
