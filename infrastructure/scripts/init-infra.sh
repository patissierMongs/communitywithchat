#!/bin/bash
# 인프라 초기화 스크립트
# 모든 모니터링 스택을 시작합니다

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INFRA_DIR="$(dirname "$SCRIPT_DIR")"

echo "=========================================="
echo "인프라 스택 초기화"
echo "=========================================="

# Docker 네트워크 생성
echo "Docker 네트워크 확인..."
docker network create app-network 2>/dev/null || true
docker network create infra-network 2>/dev/null || true

# 필요한 디렉토리 생성
echo "디렉토리 생성..."
mkdir -p "$INFRA_DIR/logstash/pipeline"
mkdir -p "$INFRA_DIR/logstash/config"
mkdir -p "$INFRA_DIR/prometheus/rules"
mkdir -p "$INFRA_DIR/grafana/provisioning/datasources"
mkdir -p "$INFRA_DIR/grafana/provisioning/dashboards"
mkdir -p "$INFRA_DIR/grafana/dashboards"
mkdir -p "$INFRA_DIR/alertmanager"

# 시스템 설정 (Elasticsearch용)
echo "시스템 설정 조정..."
sudo sysctl -w vm.max_map_count=262144 2>/dev/null || echo "vm.max_map_count 설정 필요 (관리자 권한)"

# Docker Compose 실행
echo "서비스 시작..."
cd "$INFRA_DIR"
docker-compose -f docker-compose.infra.yml up -d

echo ""
echo "=========================================="
echo "서비스 시작 완료!"
echo "=========================================="
echo ""
echo "서비스 URL:"
echo "- GitLab:        http://localhost (초기 root 비밀번호 확인 필요)"
echo "- Grafana:       http://localhost:3001 (admin / admin123!)"
echo "- Kibana:        http://localhost:5601"
echo "- Prometheus:    http://localhost:9090"
echo "- Alertmanager:  http://localhost:9093"
echo ""
echo "GitLab 초기 root 비밀번호 확인:"
echo "docker exec -it gitlab grep 'Password:' /etc/gitlab/initial_root_password"
echo ""
echo "GitLab Runner 등록:"
echo "./scripts/setup-gitlab-runner.sh <REGISTRATION_TOKEN>"
echo ""
echo "서비스 상태 확인: docker-compose -f docker-compose.infra.yml ps"
echo "로그 확인: docker-compose -f docker-compose.infra.yml logs -f [서비스명]"
