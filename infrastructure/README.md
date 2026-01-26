# 인프라 스택

자체 호스팅 GitLab + ELK + Prometheus + Grafana 모니터링 스택

## 아키텍처

```
┌─────────────────────────────────────────────────────────────────────┐
│                         인프라 스택                                  │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────┐            │
│  │   GitLab    │    │   GitLab    │    │  Container  │            │
│  │     CE      │◄──►│   Runner    │◄──►│  Registry   │            │
│  │  :80/:443   │    │             │    │   :5050     │            │
│  └─────────────┘    └─────────────┘    └─────────────┘            │
│                                                                     │
│  ┌─────────────────────────────────────────────────────────────┐  │
│  │                    로그 수집 (ELK)                           │  │
│  │  ┌───────────┐   ┌───────────┐   ┌───────────┐             │  │
│  │  │ Logstash  │──►│Elasticsearch│◄──│  Kibana   │             │  │
│  │  │   :5044   │   │   :9200    │   │   :5601   │             │  │
│  │  └───────────┘   └───────────┘   └───────────┘             │  │
│  └─────────────────────────────────────────────────────────────┘  │
│                                                                     │
│  ┌─────────────────────────────────────────────────────────────┐  │
│  │                   메트릭 수집 (Prometheus)                    │  │
│  │  ┌───────────┐   ┌───────────┐   ┌───────────┐             │  │
│  │  │Prometheus │──►│  Grafana  │   │Alertmanager│             │  │
│  │  │   :9090   │   │   :3001   │   │   :9093   │             │  │
│  │  └───────────┘   └───────────┘   └───────────┘             │  │
│  │        ▲               ▲                                     │  │
│  │  ┌─────┴─────┐   ┌─────┴─────┐                              │  │
│  │  │  Node     │   │  cAdvisor │                              │  │
│  │  │ Exporter  │   │   :8080   │                              │  │
│  │  │   :9100   │   └───────────┘                              │  │
│  │  └───────────┘                                               │  │
│  └─────────────────────────────────────────────────────────────┘  │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

## 시스템 요구사항

| 구성요소 | 최소 | 권장 |
|---------|------|------|
| CPU | 4 cores | 8 cores |
| RAM | 16GB | 32GB |
| 디스크 | 100GB SSD | 200GB SSD |

## 빠른 시작

### 1. 인프라 시작

```bash
cd infrastructure

# 초기화 스크립트 실행
chmod +x scripts/*.sh
./scripts/init-infra.sh
```

### 2. GitLab 초기 설정

```bash
# root 초기 비밀번호 확인 (5분 후 사라짐!)
docker exec -it gitlab grep 'Password:' /etc/gitlab/initial_root_password

# GitLab 접속
# URL: http://localhost
# ID: root
# PW: 위에서 확인한 비밀번호
```

### 3. GitLab Runner 등록

```bash
# GitLab Admin > Overview > Runners에서 토큰 확인
./scripts/setup-gitlab-runner.sh <REGISTRATION_TOKEN>
```

## 서비스 접속 URL

| 서비스 | URL | 기본 계정 |
|--------|-----|----------|
| GitLab | http://localhost | root / (초기 비밀번호) |
| Grafana | http://localhost:3001 | admin / admin123! |
| Kibana | http://localhost:5601 | - |
| Prometheus | http://localhost:9090 | - |
| Alertmanager | http://localhost:9093 | - |

## GitLab CI/CD 파이프라인

### 파이프라인 구성

GitLab Runner가 등록되면 `.gitlab-ci.yml`에 정의된 파이프라인이 자동 실행됩니다:

```
코드 푸시 → 테스트 → 빌드 → 스테이징 자동 배포 → 프로덕션 수동 승인
```

### 프로젝트 설정

1. GitLab에서 새 프로젝트 생성
2. 로컬 저장소 연결:

```bash
cd /path/to/community
git remote add origin http://localhost/root/community.git
git push -u origin main
```

3. CI/CD 변수 설정 (Settings > CI/CD > Variables):

| 변수 | 설명 |
|------|------|
| SSH_PRIVATE_KEY | 배포 서버 SSH 키 |
| SSH_USER | SSH 사용자명 |
| PRODUCTION_SERVER | 프로덕션 서버 주소 |

## Grafana 대시보드

기본 제공 대시보드:

### 1. 시스템 개요 (System Overview)
- CPU/메모리/디스크 사용률
- 네트워크 트래픽
- 디스크 I/O
- 서버 업타임

### 2. 컨테이너 메트릭 (Container Metrics)
- 컨테이너별 CPU/메모리 사용량
- 컨테이너 네트워크 트래픽
- 실행 중인 컨테이너 수

### 3. 앱 성능 (App Performance)
- 요청률 (RPS)
- 응답 시간 (P50/P90/P95/P99)
- HTTP 상태 코드 분포
- 에러율
- Node.js 메모리 사용량
- Redis 연결/명령 처리량

## 알림 설정

### Alertmanager 설정

`alertmanager/alertmanager.yml` 파일 수정:

```yaml
global:
  smtp_smarthost: 'smtp.gmail.com:587'
  smtp_from: 'your-email@gmail.com'
  smtp_auth_username: 'your-email@gmail.com'
  smtp_auth_password: 'your-app-password'

receivers:
  - name: 'default-receiver'
    email_configs:
      - to: 'admin@example.com'
```

### 주요 알림 규칙

| 알림 | 조건 | 심각도 |
|------|------|--------|
| HighCPUUsage | CPU > 80% (5분) | warning |
| CriticalCPUUsage | CPU > 95% (2분) | critical |
| HighMemoryUsage | Memory > 85% (5분) | warning |
| HighDiskUsage | Disk > 80% (5분) | warning |
| ContainerDown | 컨테이너 중지 | critical |
| RedisDown | Redis 응답 없음 | critical |
| HighHTTPErrorRate | 5xx > 5% | warning |

## Kibana 로그 분석

### 1. 인덱스 패턴 생성

1. Kibana 접속 > Stack Management > Index Patterns
2. `logs-*` 패턴 생성
3. Time field: `@timestamp` 선택

### 2. 로그 검색

Discover 메뉴에서:

```
# 에러 로그 검색
level: "error"

# 특정 서비스 로그
tags: "community-app"

# 5xx 에러
response_code: [500 TO 599]

# 느린 요청 (1초 이상)
request_time: >1
```

## 앱에서 로그 전송

### Node.js 앱 설정

```javascript
// winston + winston-logstash 사용
const winston = require('winston');
require('winston-logstash');

const logger = winston.createLogger({
  transports: [
    new winston.transports.Logstash({
      port: 5000,
      host: 'logstash',
      node_name: 'community-app'
    })
  ]
});
```

### 또는 Docker 로깅 드라이버

```yaml
# docker-compose.yml
services:
  app:
    logging:
      driver: gelf
      options:
        gelf-address: "udp://localhost:12201"
        tag: "community-app"
```

## 메트릭 수집 설정

### Node.js 앱에 Prometheus 메트릭 추가

```javascript
const promClient = require('prom-client');

// 기본 메트릭 수집
promClient.collectDefaultMetrics();

// 커스텀 메트릭
const httpRequestsTotal = new promClient.Counter({
  name: 'http_requests_total',
  help: 'Total HTTP requests',
  labelNames: ['method', 'path', 'status']
});

// /metrics 엔드포인트
app.get('/metrics', async (req, res) => {
  res.set('Content-Type', promClient.register.contentType);
  res.send(await promClient.register.metrics());
});
```

## 관리 명령어

```bash
# 서비스 상태 확인
docker-compose -f docker-compose.infra.yml ps

# 전체 로그 확인
docker-compose -f docker-compose.infra.yml logs -f

# 특정 서비스 로그
docker-compose -f docker-compose.infra.yml logs -f gitlab

# 서비스 재시작
docker-compose -f docker-compose.infra.yml restart [서비스명]

# 전체 중지
docker-compose -f docker-compose.infra.yml down

# 볼륨 포함 전체 삭제 (데이터 삭제!)
docker-compose -f docker-compose.infra.yml down -v

# GitLab 설정 재적용
docker exec -it gitlab gitlab-ctl reconfigure
```

## 문제 해결

### GitLab 502 에러

```bash
# GitLab 로그 확인
docker logs gitlab

# GitLab 상태 확인
docker exec -it gitlab gitlab-ctl status

# 서비스 재시작
docker exec -it gitlab gitlab-ctl restart
```

### Elasticsearch 시작 실패

```bash
# vm.max_map_count 설정
sudo sysctl -w vm.max_map_count=262144

# 영구 설정
echo "vm.max_map_count=262144" | sudo tee -a /etc/sysctl.conf
```

### GitLab Runner 연결 실패

```bash
# Runner 상태 확인
docker exec gitlab-runner gitlab-runner list

# Runner 재등록
docker exec gitlab-runner gitlab-runner unregister --all-runners
./scripts/setup-gitlab-runner.sh <NEW_TOKEN>
```

## 백업

### GitLab 백업

```bash
# 백업 생성
docker exec -t gitlab gitlab-backup create

# 백업 위치: /var/opt/gitlab/backups/
docker exec gitlab ls /var/opt/gitlab/backups/
```

### Grafana 백업

```bash
# 대시보드 내보내기
curl -H "Authorization: Bearer <API_KEY>" \
  http://localhost:3001/api/dashboards/uid/<DASHBOARD_UID> > dashboard.json
```

### Elasticsearch 스냅샷

```bash
# 스냅샷 저장소 등록 (S3, NFS 등)
curl -X PUT "localhost:9200/_snapshot/backup" -H 'Content-Type: application/json' -d'
{
  "type": "fs",
  "settings": {
    "location": "/usr/share/elasticsearch/backup"
  }
}'

# 스냅샷 생성
curl -X PUT "localhost:9200/_snapshot/backup/snapshot_1"
```
