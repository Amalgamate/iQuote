#!/usr/bin/env bash
# =============================================================
# iQuote — Production Deployment Script
# =============================================================
# Run ON the production server.
#
# Usage:
#   bash deploy/deploy.sh
#
# This script:
#   1. Pulls the iQuote repo
#   2. Validates .env.prod configuration
#   3. Builds and starts Docker containers with health checks
#   4. Runs Prisma database migrations (migrate deploy, not db push)
#   5. Enables Nginx reverse proxy with security headers
#   6. Reports deployment status and deployed commit
# =============================================================

set -euo pipefail

# ---- Configuration ----
REPO_URL="https://github.com/Amalgamate/iQuote.git"
REPO_DIR="/srv/iquote"
BRANCH="main"
COMPOSE_FILE="docker-compose.prod.yml"
ENV_FILE=".env.prod"

echo "=== iQuote Production Deployment ==="
echo ""

# ---- 1. Clone or update repo ----
echo "[1/6] Fetching latest code..."
if [ -d "$REPO_DIR/.git" ]; then
    cd "$REPO_DIR"
    git fetch origin "$BRANCH"

    # Never discard work sitting on the server. A hard reset here used to wipe
    # hand-edits and hotfixes with no warning; instead we refuse, back up whatever
    # is dirty, and tell the operator exactly how to reconcile it.
    #
    # Ignored files (.env.prod and friends) are never touched by any of this —
    # deploy.sh only ever changes tracked files.
    if [ -n "$(git status --porcelain)" ]; then
        DIRTY_STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
        DIRTY_ARCHIVE="/srv/iquote-dirty-${DIRTY_STAMP}.tar.gz"
        echo "  ERROR: $REPO_DIR has uncommitted changes on the server."
        echo ""
        git status --short | sed 's/^/    /'
        echo ""
        # Capture the diff and the untracked files so nothing is lost even if the
        # operator wipes the checkout to recover. Paths are NUL-separated so names
        # with spaces survive.
        git diff > "/tmp/iquote-dirty-${DIRTY_STAMP}.patch" 2>/dev/null || true
        git ls-files --others --exclude-standard -z > "/tmp/iquote-untracked-${DIRTY_STAMP}.list" 2>/dev/null || true
        if tar --null -czf "$DIRTY_ARCHIVE" \
                --files-from="/tmp/iquote-untracked-${DIRTY_STAMP}.list" 2>/dev/null; then
            echo "  Backup written to $DIRTY_ARCHIVE (plus /tmp/iquote-dirty-${DIRTY_STAMP}.patch)"
        else
            echo "  Backup written to /tmp/iquote-dirty-${DIRTY_STAMP}.patch"
        fi
        echo "  Refusing to deploy: a hard reset would destroy these changes."
        echo ""
        echo "  To keep them, commit and push from the server, then deploy again:"
        echo "    git -C $REPO_DIR add -A && git -C $REPO_DIR commit -m 'hotfix: describe it'"
        echo "    git -C $REPO_DIR push origin $BRANCH"
        echo ""
        echo "  To discard them once the backup above is safe:"
        echo "    git -C $REPO_DIR reset --hard origin/$BRANCH && git -C $REPO_DIR clean -fd"
        echo ""
        echo "  Nothing was built or restarted; the current release is still serving."
        exit 1
    fi

    # Clean tree: fast-forward only. If local commits exist (someone committed
    # straight on the server), a merge would silently rewrite history, so stop.
    # The ancestry check is needed because a fast-forward also succeeds when HEAD
    # is already ahead of origin; that would deploy an unpushed server commit.
    if ! git merge-base --is-ancestor HEAD "origin/$BRANCH" || ! git merge --ff-only "origin/$BRANCH" 2>/dev/null; then
        echo "  ERROR: $REPO_DIR has commits that are not on origin/$BRANCH."
        echo "  Deploying them would ship code nobody reviewed and then lose it on the next deploy."
        echo "  Unpushed commits on this server:"
        git log --oneline "origin/$BRANCH..HEAD" 2>/dev/null | sed 's/^/    /' || true
        echo ""
        echo "  Push them so the deploy has a record, then run this script again:"
        echo "    git -C $REPO_DIR push origin $BRANCH"
        echo ""
        echo "  To drop them deliberately:"
        echo "    git -C $REPO_DIR reset --hard origin/$BRANCH"
        echo ""
        echo "  Nothing was built or restarted; the current release is still serving."
        exit 1
    fi
    echo "  Updated existing repo at $REPO_DIR"
else
    git clone -b "$BRANCH" "$REPO_URL" "$REPO_DIR"
    cd "$REPO_DIR"
    echo "  Cloned repo to $REPO_DIR"
fi
GIT_COMMIT=$(git rev-parse --short HEAD)
GIT_BRANCH=$(git rev-parse --abbrev-ref HEAD)
BUILD_TIME=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
echo "  Commit: $GIT_COMMIT (branch: $GIT_BRANCH)"
echo "  Build time: $BUILD_TIME"

# ---- 2. Configure environment ----
echo ""
echo "[2/6] Checking environment configuration..."
if [ ! -f "$ENV_FILE" ]; then
    if [ -f ".env.prod.example" ]; then
        cp .env.prod.example "$ENV_FILE"
        echo "  Created $ENV_FILE from template."
        echo "  >>> EDIT $REPO_DIR/$ENV_FILE with real secrets before continuing! <<<"
        echo "  >>> Required: POSTGRES_PASSWORD, JWT_SECRET, PLATFORM_URL, TRUSTED_ORIGINS <<<"
        echo ""
        echo "  Run this script again after editing."
        exit 1
    else
        echo "  ERROR: No .env.prod or .env.prod.example found!"
        exit 1
    fi
else
    echo "  $ENV_FILE exists."
fi

# Validate required vars are set (not placeholders)
for var in POSTGRES_PASSWORD JWT_SECRET PLATFORM_URL; do
    val=$(grep "^${var}=" "$ENV_FILE" 2>/dev/null | cut -d'=' -f2- || true)
    if [ -z "$val" ] || [[ "$val" == *"replace"* ]] || [[ "$val" == *"change"* ]]; then
        echo "  ERROR: $var is not set or still has a placeholder value in $ENV_FILE"
        exit 1
    fi
done

# Warn if TRUSTED_ORIGINS is not set
if ! grep -q "^TRUSTED_ORIGINS=" "$ENV_FILE" 2>/dev/null; then
    echo "  WARNING: TRUSTED_ORIGINS is not set in $ENV_FILE"
    echo "           CORS will reject all credentialed requests in production."
    echo "           Set it to: https://iquote.trendscore.co.ke"
else
    echo "  TRUSTED_ORIGINS is configured."
fi
echo "  All required variables are set."

# Export build args for docker compose
export GIT_COMMIT
export BUILD_TIME

# ---- 3. Build images (without starting the new code) ----
echo ""
echo "[3/7] Building Docker images..."
# Build first, but do NOT start the new containers yet. The new code may expect
# schema changes that are not applied yet; starting it first would serve a
# half-migrated schema. Migrations run in step 4, against the already-running
# old container, and only then do we swap in the new image.
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" build
echo "  Images built."

# ---- 4. Run database migrations using the NEW image ----
echo ""
echo "[4/7] Running database migrations (prisma migrate deploy)..."
# Migrations must come from the image we just built, not the running one: the
# Dockerfile bakes ./prisma into the image, so the old container only contains
# old migration folders and `exec` would silently apply nothing while printing
# "migrations applied".
#
# A one-off container from the new image is the correct tool here: it has the
# new prisma/ directory, it runs before any new code serves traffic, and it
# exits when done. It needs only the DB to be healthy, so `--no-deps` is safe
# for the api service's other dependencies.
MIGRATE_OUTPUT="$(docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" \
    run --rm --no-deps -T api npx prisma migrate deploy 2>&1)"
MIGRATE_STATUS=$?
echo "$MIGRATE_OUTPUT"

if [ "$MIGRATE_STATUS" -ne 0 ]; then
    echo "  FATAL: prisma migrate deploy failed (exit $MIGRATE_STATUS)."
    echo "  The new containers have NOT been started; the old release is still serving."
    echo "  Inspect the output above before retrying."
    exit 1
fi

# Fail loudly if a migration was reported pending but not applied. This is the
# exact silent-failure mode that previously let a release ship without its schema.
# Only the failure wording counts: the success banner also reads "The following
# migration(s) have been applied", so a looser match fails every real migration.
if echo "$MIGRATE_OUTPUT" | grep -qiE "following migrations? (have|has) not yet been applied"; then
    echo "  FATAL: pending migrations remain after migrate deploy."
    echo "  Already-applied migrations are listed under the banner; a pending one is named"
    echo "  after 'not yet been applied'. Re-run the step and read the output above."
    exit 1
fi
echo "  Database migrations applied."

# Seed the original industry packs in the same new image. The Phase 5 vertical
# packs are migration data; this idempotent seed fills any missing legacy packs
# without overwriting existing admin-managed records.
echo ""
echo "[4b/7] Seeding legacy industry packs..."
if ! docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" \
    run --rm --no-deps -T api node dist/seed-industry-packs.js; then
    echo "  FATAL: industry pack seed failed."
    echo "  The new containers have NOT been started; the old release is still serving."
    exit 1
fi
echo "  Legacy industry packs are present."

# ---- 5. Start the new containers and wait for health ----
echo ""
echo "[5/7] Starting the new containers..."
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d
echo "  Containers started."

# Wait for API to be healthy (with proper failure)
# The check requires the JSON body, not just any 200: the SPA fallback also
# answers 200 with HTML, which would hide a broken /health route.
echo "  Waiting for API health check..."
HEALTHY=false
for i in $(seq 1 30); do
    if curl -sf http://127.0.0.1:5180/health 2>/dev/null | grep -q '"status":"ok"'; then
        HEALTHY=true
        echo "  API is healthy (responded in ~$((i * 2))s)."
        break
    fi
    sleep 2
done

if [ "$HEALTHY" = "false" ]; then
    echo "  FATAL: API did not become healthy within 60 seconds."
    echo "  Check logs: docker compose -f $COMPOSE_FILE --env-file $ENV_FILE logs api"
    echo "  Rolling back: docker compose -f $COMPOSE_FILE --env-file $ENV_FILE restart api"
    exit 1
fi

# Verify deployed version
echo ""
echo "  Deployed version:"
curl -s http://127.0.0.1:5180/api/version || echo "  (version endpoint not available)"

# ---- 6. Enable Nginx reverse proxy ----
echo ""
echo ""
echo "[6/7] Configuring Nginx reverse proxy..."
if command -v nginx >/dev/null 2>&1; then
    # This host serves several sites on 443. Stage the new config, test it, and
    # only then make it live — a bad TLS block must never break the host.
    sudo cp deploy/nginx-iquote.conf /etc/nginx/sites-available/iquote.trendscore.co.ke.staged
    if sudo test -f /etc/letsencrypt/live/iquote.trendscore.co.ke/fullchain.pem; then
        sudo mv /etc/nginx/sites-available/iquote.trendscore.co.ke.staged /etc/nginx/sites-available/iquote.trendscore.co.ke
        sudo ln -sfn /etc/nginx/sites-available/iquote.trendscore.co.ke /etc/nginx/sites-enabled/
        if sudo nginx -t; then
            sudo systemctl reload nginx
            echo "  Nginx site enabled for iquote.trendscore.co.ke (HTTP + HTTPS)"
        else
            echo "  ERROR: staged Nginx config failed validation — NOT reloaded." >&2
            echo "  The server keeps running the previous config. Fix deploy/nginx-iquote.conf." >&2
            exit 1
        fi
    else
        echo "  WARNING: certificate for iquote.trendscore.co.ke is missing."
        echo "  Keeping the existing Nginx config so HTTPS does not fall back to another site."
        echo "  Run: sudo bash deploy/provision-ssl.sh"
        sudo rm -f /etc/nginx/sites-available/iquote.trendscore.co.ke.staged
    fi
else
    echo "  Nginx not found on this server. The web container is on port 5180."
fi

# ---- 7. Summary ----
echo ""
echo "[7/7] Deployment summary"
echo "  HTTP:      http://iquote.trendscore.co.ke"
echo "  API health: http://iquote.trendscore.co.ke/health"
echo "  Version:   http://iquote.trendscore.co.ke/api/version"
echo "  Commit:    $GIT_COMMIT"
echo ""
echo "  Next steps:"
echo "    1. SSL:     sudo bash deploy/provision-ssl.sh"
echo "    2. Backup:  bash deploy/backup-restore.sh backup"
echo "    3. Superadmin: docker compose -f $COMPOSE_FILE exec -T api node scripts/promote-superadmin.mjs your@email.com"
echo ""
echo "=== Deployment complete! ==="
