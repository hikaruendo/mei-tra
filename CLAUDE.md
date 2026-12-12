# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## AI Documentation Reading Policy

- Use `README.md`, `AGENTS.md`, and the actual source code as the default context for implementation work.
- Do not read all of `docs/developer-guide/` by default. It is a human onboarding series; open only the chapter that matches the task: frontend (`02`), backend (`03`), realtime flow (`04`), data/auth/persistence (`05`), or dev/ops (`06`).
- `docs/archive/2025-06-zenn-meitra-project-memo.md` is a historical Zenn article archive from 2025-06. Do not treat it as current implementation guidance unless the user asks about project history.
- Prefer targeted `rg` searches over loading large Markdown trees. If documentation and code disagree, trust the code and update the relevant documentation.

## Project Overview

This is an online multiplayer card game called "明専トランプ (Mei-Tra)" - a 4-player, 2-team card game. The project consists of:

- **Frontend**: Next.js application (`mei-tra-frontend/`)
- **Backend**: NestJS WebSocket server (`mei-tra-backend/`)
- **Database**: Supabase PostgreSQL with environment separation
- **Deployment**: Frontend on Vercel, Backend on Fly.io

## Development Commands

### Initial Setup

```bash
# First time only: Start Supabase
supabase start

# Create test users for development
cd mei-tra-backend
bash scripts/create-test-users.sh
```

### Backend (mei-tra-backend/)
```bash
# Development with local Supabase
supabase start                    # Start local Supabase environment
npm run start:dev                # Start backend in development mode
supabase stop                    # Stop local Supabase when done

# Database migrations
supabase db reset                # Reset database and apply latest schema
supabase db push                 # Apply current migrations

# Testing
npm test                         # Run unit tests
npm run test:watch              # Run tests in watch mode
npm run test:cov                # Run tests with coverage
npm run test:e2e                # Run end-to-end tests (WebSocket, API integration)

# Code quality
npm run lint                    # Lint and fix TypeScript
npm run format                  # Format code with Prettier

# Production deployment management
npm run deploy:production       # Switch to production mode (1 machine always running)
npm run deploy:standby         # Switch to standby mode (0 machines when idle)
```

### Frontend (mei-tra-frontend/)
```bash
npm run dev                     # Start development server with Turbopack
npm run build                   # Build for production
npm run start                   # Start production server
npm run lint                    # Lint code

# E2E Testing (Playwright) - requires frontend to be running
npx playwright test                              # Run all E2E tests
npx playwright test __tests__/tutorial.e2e.test.ts  # Run specific test file
npx playwright test --headed                     # Run with browser UI
npx playwright test --debug                     # Run in debug mode
```

## Architecture

### Backend Architecture (NestJS + Repository Pattern)

The backend does not implement full Clean Architecture across the whole app. It uses NestJS's module/provider/DI/controller/gateway structure for ordinary framework concerns, and keeps the correctness-critical game rules in dedicated domain-layer services.

- **WebSocket Gateways**: Two separate gateways for different concerns
  - `game.gateway.ts` (namespace: `/`): Game logic and room management
  - `social.gateway.ts` (namespace: `/social`): Chat and social features
- **Use Cases Layer** (`src/use-cases/`): Application-specific business rules (e.g., `JoinRoomUseCase`, `PlayCardUseCase`)
- **Domain Layer Services** (`src/services/card.service.ts`, `src/services/blow.service.ts`, `src/services/play.service.ts`, `src/services/score.service.ts`, `src/services/chombo.service.ts`, `src/services/game-phase.service.ts`): Source of truth for game-rule judgment, scoring, and phase legality
- **Session / State Services** (`src/services/game-state.service.ts`, `src/services/game-state-manager.service.ts`, `src/services/player-connection-manager.service.ts`, `src/services/com-session.service.ts`, `src/services/turn-monitor.service.ts`): State persistence, connection metadata, reconnect, COM replacement, and realtime exception handling
- **Repository Pattern** (`src/repositories/`): Data persistence abstraction with interfaces and Supabase implementations
- **Database Module** (`src/database/`): Supabase configuration and connection management

#### NestJS Module System

The project uses NestJS's dependency injection and module system with the following hierarchy:

```
AppModule (root)
├── ConfigModule.forRoot() (global config)
├── ScheduleModule.forRoot() (global scheduler for chat cleanup)
├── RepositoriesModule
│   └── DatabaseModule (Supabase client initialization)
├── AuthModule (authentication & authorization)
│   └── RepositoriesModule (shared)
├── SocialModule (chat features via WebSocket)
│   └── RepositoriesModule (shared)
└── GameModule (game logic via WebSocket)
    ├── RepositoriesModule (shared)
    ├── AuthModule (shared)
    └── SocialModule (for creating chat rooms when game rooms are created)
```

**Key Points**:
- **Singleton Pattern**: NestJS creates only one instance per module, even when imported multiple times
- **Dependency Injection**: Uses interface tokens (e.g., `'IRoomRepository'`) with `@Inject()` decorator
- **Repository Pattern**: Interfaces in `src/repositories/interfaces/`, implementations in `src/repositories/implementations/`
- **forRoot() vs forFeature()**:
  - `forRoot()`: Called once in AppModule for global configuration
  - `forFeature()`: Called in feature modules for module-specific configuration

Key services:
- `RoomService`: Room management and player lifecycle
- `GameStateService`: Core game state persistence and retrieval
- `CardService`, `BlowService`, `PlayService`: Game phase implementations
- `ScoreService`: Scoring calculations and team management
- `ChatService`: Chat room and message management
- `ChatCleanupService`: Scheduled cleanup of expired chat messages

### Database Environment Setup

**Development Environment**: Uses local Supabase via Docker
- URL: `http://localhost:54321`
- Studio: `http://localhost:54323`
- Migrations in `supabase/migrations/`

**Production Environment**: Uses cloud Supabase
- Environment variables set via Fly.io secrets
- Automatic environment switching based on `NODE_ENV`

### WebSocket Communication

Real-time communication using Socket.IO with **two separate gateways**:

#### GameGateway (namespace: `/`)
- Game room management (create, join, leave)
- Game phase transitions (deal → blow → play → scoring)
- Card play and blow mechanics
- Player state synchronization
- Reconnection handling with tokens

#### SocialGateway (namespace: `/social`)
- Chat room management (join, leave)
- Real-time messaging
- Typing indicators
- Message history retrieval

**Architecture Decision**: GameModule imports SocialModule to automatically create a chat room when a game room is created (`game.gateway.ts:621`).

### REST vs WebSocket Decision Guide

**Use REST (Controllers)** when:
- Large binary data (e.g., avatar uploads with image processing)
- Single-shot operations
- Complex multipart form data
- File validation and processing
- Example: `UserProfileController` for avatar upload (Sharp.js image optimization to 128x128 WebP, max 50KB)

**Use WebSocket (Gateways)** when:
- Real-time bidirectional communication required
- Small, frequent data exchanges (text messages)
- Server-push notifications needed
- Maintained connection for presence/status
- Broadcast to multiple clients simultaneously
- Example: `SocialGateway` for chat, `GameGateway` for game events

### Backend Health Monitoring & Autoscaling System

The backend includes a sophisticated health monitoring and autoscaling system designed for cost optimization on Fly.io:

#### Activity Tracking (`ActivityTrackerService`)
- **Idle Threshold**: 30 minutes (1,800,000ms) - consistent across all components
- **Activity Recording**: Only records **game actions**, NOT WebSocket connection maintenance
  - Game actions: room creation, join, start game, card play, blow declarations
  - `incrementConnections()` deliberately does NOT call `recordActivity()`
- **Idle Detection**: `isIdle()` returns true when `lastActivityAgo > 30min AND activeConnections === 0`

#### Health Endpoint (`/api/health`)
- **Controller**: `HealthController` at `/api/health` (note: `/health` is 404 due to `setGlobalPrefix('api')`)
- **Response Format**:
  ```typescript
  {
    status: 'ok' | 'degraded',  // 'degraded' when idle
    timestamp: number,
    uptime: number,
    activity: {
      lastActivity: number,
      lastActivityAgo: number,
      activeConnections: number,
      isIdle: boolean
    }
  }
  ```
- **Always returns 200 OK** - status is in the response body, not HTTP status code
- **IMPORTANT**: Never throws 503 errors; monitoring tools should read `status` field

#### GitHub Actions Autoscaling (`.github/workflows/auto-scale.yml`)
- **Runs every 5 minutes** via cron schedule
- **Script**: `mei-tra-backend/scripts/auto-scale.sh`
- **Scaling Logic**:
  ```bash
  if [ "$IS_IDLE" = "true" ] && [ "$ACTIVE_CONNECTIONS" -eq 0 ]; then
    fly scale count 0 --min 0  # Scale to standby (cost-efficient)
  else
    fly scale count 1 --min 1  # Scale to active (fast response)
  fi
  ```

#### Frontend Status Display
- **Hook**: `useBackendStatus()` polls `/api/backend-status` every 10 seconds
- **UI Feedback**: Displays server status (Running/Idle/Starting) in `RoomList`
- **Button States**: All action buttons disabled when `backendStatus.isStarting === true`

### Deployment Strategy

**Cost Optimization on Fly.io**:
- **Production Mode**: `min_machines_running = 1` (always-on for active gaming)
- **Standby Mode**: `min_machines_running = 0` (scale-to-zero when idle, auto-start on first request)
- **Autoscaling**: GitHub Actions automatically adjusts based on activity (runs every 5 minutes)
- Use deployment scripts to manually override: `npm run deploy:production` or `npm run deploy:standby`

## Environment Configuration

The project uses environment-specific configuration:

- **Development**: `.env.development` with local Supabase settings
- **Production**: Environment variables injected via Fly.io secrets
- **Config files**: `src/config/supabase.config.ts` handles environment switching

## Key Files and Conventions

- `game.gateway.ts`: Central WebSocket event handler
- `game.types.ts`: TypeScript definitions for game entities
- `repositories/`: Data access layer with interface/implementation separation
- Versioned database schema in `mei-tra-backend/supabase/migrations/`; generated ER documentation in `mei-tra-backend/docs/database/`
- Deployment configuration in `fly.toml` and `DEPLOYMENT.md`

## Testing Strategy

- Unit tests for services and game logic
- E2E tests for WebSocket flows
- Coverage reporting available via `npm run test:cov`

## Development Workflow

1. Start local Supabase: `supabase start`
2. Run backend: `npm run start:dev`
3. Run frontend: `npm run dev`
4. Access Supabase Studio at `http://localhost:54323` for database inspection
5. Stop Supabase when done: `supabase stop`

## Styling Guidelines (Frontend)

**IMPORTANT**: This project uses **SCSS Modules**, NOT Tailwind CSS.

### Rules:
- **All components MUST use SCSS modules** (`.module.scss` files)
- **DO NOT use Tailwind CSS classes** - Tailwind is not configured in this project
- **Component structure**: Each component should have its own `.module.scss` file
  - Example: `Component.tsx` + `Component.module.scss`
- **Import pattern**: `import styles from './Component.module.scss';`
- **Class usage**: `className={styles.className}` or `className={\`\${styles.base} \${styles.modifier}\`}`

### SCSS Modules Constraints:
- **No global selectors**: `button:disabled` will fail - use `.myButton:disabled` instead
- **Pure selectors required**: Every selector must contain at least one local class or ID
- **Example fix**:
  ```scss
  // ❌ WRONG - will cause build error
  button:disabled {
    opacity: 0.6;
  }

  // ✅ CORRECT - scoped to local class
  .createButton:disabled {
    opacity: 0.6;
  }
  ```

### Example:
```tsx
// Component.tsx
import styles from './Component.module.scss';

export function Component() {
  return <div className={styles.container}>Content</div>;
}
```

```scss
// Component.module.scss
.container {
  max-width: 800px;
  padding: 20px;
  background-color: #fff;
}
```

## Code Quality Guidelines

- Use comments sparingly. Only comment complex code.
- The database schema is defined by `@mei-tra-backend/supabase/migrations/`. Use `@mei-tra-backend/docs/database/` for generated ER documentation, and trust migrations when generated docs are stale.
- **Always run lint and TypeScript checks after modifying code**: `npm run lint && npx tsc --noEmit`
- If bug fixes fail three or more times, analyse using Codex CLI.
- Architecture design consultations via Codex CLI.
- The standard implementation is Claude Code.

### TypeScript Configuration

- **Decorators**: Project uses TypeScript 5.7 with `experimentalDecorators: true` and `useDefineForClassFields: false` for NestJS compatibility
- **Strict Null Checks**: Enabled (`strictNullChecks: true`)
- **Target**: ES2023

### Testing Best Practices

- **Mock Repository Interfaces**: When testing, ensure all mock repositories implement the complete interface
  ```typescript
  mockRepository = {
    findById: jest.fn(),
    create: jest.fn(),
    // ... include ALL interface methods
  } as jest.Mocked<IRepository>
  ```
- **E2E Tests**: Use `Test.createTestingModule()` with `.overrideProvider()` to inject mocks
- **WebSocket Testing**: Connect clients to ephemeral ports during tests

## Agent skills

### Issue tracker

Issues are tracked in this repo's GitHub Issues via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
