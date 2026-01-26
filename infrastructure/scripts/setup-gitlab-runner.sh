#!/bin/bash
# GitLab Runner 등록 스크립트
# Usage: ./setup-gitlab-runner.sh <REGISTRATION_TOKEN>

set -e

REGISTRATION_TOKEN=$1
GITLAB_URL=${2:-"http://gitlab"}

if [ -z "$REGISTRATION_TOKEN" ]; then
    echo "=========================================="
    echo "GitLab Runner 등록"
    echo "=========================================="
    echo ""
    echo "Usage: $0 <REGISTRATION_TOKEN> [GITLAB_URL]"
    echo ""
    echo "등록 토큰 확인 방법:"
    echo "1. GitLab 웹 UI 접속 (http://localhost)"
    echo "2. Admin Area > Overview > Runners"
    echo "3. 'Register an instance runner' 클릭"
    echo "4. Registration token 복사"
    echo ""
    echo "또는 프로젝트별 Runner 등록:"
    echo "1. 프로젝트 > Settings > CI/CD > Runners"
    echo "2. 'New project runner' 클릭"
    echo "3. 토큰 복사"
    exit 1
fi

echo "GitLab Runner 등록 중..."

# Runner 등록
docker exec gitlab-runner gitlab-runner register \
    --non-interactive \
    --url "$GITLAB_URL" \
    --registration-token "$REGISTRATION_TOKEN" \
    --executor "docker" \
    --docker-image "docker:latest" \
    --docker-privileged \
    --docker-volumes "/var/run/docker.sock:/var/run/docker.sock" \
    --docker-volumes "/cache" \
    --description "community-runner" \
    --tag-list "docker,community" \
    --run-untagged="true" \
    --locked="false"

echo "=========================================="
echo "GitLab Runner 등록 완료!"
echo "=========================================="
echo ""
echo "Runner 상태 확인: docker exec gitlab-runner gitlab-runner list"
echo "Runner 로그 확인: docker logs gitlab-runner"
