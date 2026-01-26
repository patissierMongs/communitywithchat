#!/bin/bash
set -e

# Rollback Script - Reverts to previous deployment
# Usage: ./rollback.sh

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log_info() { echo -e "${GREEN}[INFO]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }

# Get current active color
get_active_color() {
    if docker ps --filter "name=community-blue" --filter "status=running" -q | grep -q .; then
        echo "blue"
    elif docker ps --filter "name=community-green" --filter "status=running" -q | grep -q .; then
        echo "green"
    else
        echo "none"
    fi
}

main() {
    log_info "Starting rollback..."

    # Check if previous image exists
    if [ ! -f .previous_image ]; then
        log_error "No previous deployment found to rollback to"
        exit 1
    fi

    PREVIOUS_IMAGE=$(cat .previous_image)
    log_info "Rolling back to: $PREVIOUS_IMAGE"

    # Get current active color
    CURRENT_COLOR=$(get_active_color)

    if [ "$CURRENT_COLOR" == "none" ]; then
        log_error "No running container found"
        exit 1
    fi

    # Determine target color
    if [ "$CURRENT_COLOR" == "blue" ]; then
        TARGET_COLOR="green"
    else
        TARGET_COLOR="blue"
    fi

    log_info "Current: $CURRENT_COLOR -> Target: $TARGET_COLOR"

    # Start previous version
    export DOCKER_IMAGE=$(echo $PREVIOUS_IMAGE | cut -d: -f1)
    export DOCKER_TAG=$(echo $PREVIOUS_IMAGE | cut -d: -f2)

    if [ "$TARGET_COLOR" == "green" ]; then
        docker-compose --profile green up -d app-green
    else
        docker-compose up -d app-blue
    fi

    # Wait for health
    log_info "Waiting for rollback container to be healthy..."
    sleep 15

    # Health check
    if ! docker exec "community-$TARGET_COLOR" wget -q --spider http://localhost:3000/health 2>/dev/null; then
        log_error "Rollback container is not healthy"
        docker-compose stop "app-$TARGET_COLOR"
        exit 1
    fi

    # Switch traffic
    log_info "Switching traffic to $TARGET_COLOR..."

    if [ "$TARGET_COLOR" == "blue" ]; then
        sed -i 's/server community-green:3000/# server community-green:3000 backup/g' nginx/nginx.conf
        sed -i 's/# server community-blue:3000/server community-blue:3000/g' nginx/nginx.conf
    else
        sed -i 's/server community-blue:3000/# server community-blue:3000 backup/g' nginx/nginx.conf
        sed -i 's/# server community-green:3000/server community-green:3000/g' nginx/nginx.conf
    fi

    docker exec community-nginx nginx -s reload

    # Wait and stop old
    sleep 5
    docker-compose stop "app-$CURRENT_COLOR"

    log_info "Rollback completed successfully!"
    log_info "Active container: community-$TARGET_COLOR with image $PREVIOUS_IMAGE"
}

main "$@"
