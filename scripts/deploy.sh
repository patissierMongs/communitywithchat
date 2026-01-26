#!/bin/bash
set -e

# Blue-Green Deployment Script
# Usage: ./deploy.sh <image:tag> <environment>

IMAGE=$1
ENVIRONMENT=${2:-production}
COMPOSE_FILE="docker-compose.yml"
HEALTH_CHECK_URL="http://localhost:3000/health"
MAX_RETRIES=30
RETRY_INTERVAL=2

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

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

# Health check function
health_check() {
    local container=$1
    local retries=0

    log_info "Waiting for $container to be healthy..."

    while [ $retries -lt $MAX_RETRIES ]; do
        if docker exec $container wget -q --spider http://localhost:3000/health 2>/dev/null; then
            log_info "$container is healthy!"
            return 0
        fi

        retries=$((retries + 1))
        log_warn "Health check attempt $retries/$MAX_RETRIES failed, retrying in ${RETRY_INTERVAL}s..."
        sleep $RETRY_INTERVAL
    done

    log_error "$container failed health check after $MAX_RETRIES attempts"
    return 1
}

# Update nginx upstream to point to new container
switch_traffic() {
    local new_color=$1
    local nginx_config="nginx/conf.d/default.conf"

    log_info "Switching traffic to $new_color..."

    # Update nginx upstream
    if [ "$new_color" == "blue" ]; then
        sed -i 's/server community-green:3000/# server community-green:3000 backup/g' nginx/nginx.conf
        sed -i 's/# server community-blue:3000/server community-blue:3000/g' nginx/nginx.conf
    else
        sed -i 's/server community-blue:3000/# server community-blue:3000 backup/g' nginx/nginx.conf
        sed -i 's/# server community-green:3000/server community-green:3000/g' nginx/nginx.conf
    fi

    # Reload nginx
    docker exec community-nginx nginx -s reload

    log_info "Traffic switched to $new_color"
}

# Main deployment logic
main() {
    if [ -z "$IMAGE" ]; then
        log_error "Usage: $0 <image:tag> [environment]"
        exit 1
    fi

    log_info "Starting deployment of $IMAGE to $ENVIRONMENT"

    # Get current active color
    CURRENT_COLOR=$(get_active_color)
    log_info "Current active: $CURRENT_COLOR"

    # Determine new color
    if [ "$CURRENT_COLOR" == "blue" ]; then
        NEW_COLOR="green"
    else
        NEW_COLOR="blue"
    fi

    log_info "Deploying to: $NEW_COLOR"

    # Save current image for rollback
    echo "$IMAGE" > .last_deployed_image
    if [ "$CURRENT_COLOR" != "none" ]; then
        docker inspect --format='{{.Config.Image}}' "community-$CURRENT_COLOR" > .previous_image 2>/dev/null || true
    fi

    # Pull new image
    log_info "Pulling image $IMAGE..."
    docker pull $IMAGE

    # Update environment file
    export DOCKER_IMAGE=$(echo $IMAGE | cut -d: -f1)
    export DOCKER_TAG=$(echo $IMAGE | cut -d: -f2)

    # Start new container
    log_info "Starting community-$NEW_COLOR..."

    if [ "$NEW_COLOR" == "green" ]; then
        docker-compose --profile green up -d app-green
    else
        docker-compose up -d app-blue
    fi

    # Wait for health check
    if ! health_check "community-$NEW_COLOR"; then
        log_error "Deployment failed - new container is not healthy"
        docker-compose stop "app-$NEW_COLOR"
        exit 1
    fi

    # Switch traffic
    switch_traffic $NEW_COLOR

    # Wait for connections to drain from old container
    log_info "Waiting for connections to drain..."
    sleep 10

    # Stop old container
    if [ "$CURRENT_COLOR" != "none" ]; then
        log_info "Stopping community-$CURRENT_COLOR..."
        docker-compose stop "app-$CURRENT_COLOR"
    fi

    log_info "Deployment completed successfully!"
    log_info "Active container: community-$NEW_COLOR"

    # Clean up old images
    log_info "Cleaning up old images..."
    docker image prune -f --filter "until=24h"
}

main "$@"
