# CI/CD 배포 가이드

## 개요
이 프로젝트는 GitLab CI/CD와 Blue-Green 무중단 배포를 지원합니다.

## GitLab.com 사용하기

GitLab은 별도로 설치하는 것이 아니라, GitLab.com에서 무료로 사용할 수 있습니다.

### 1. GitLab 계정 생성
1. https://gitlab.com 접속
2. "Register now" 클릭하여 계정 생성 (GitHub/Google 계정으로도 가능)

### 2. 새 프로젝트 생성
1. 로그인 후 "New project" 버튼 클릭
2. "Create blank project" 선택
3. 프로젝트 이름 입력 (예: `community`)
4. Visibility Level 선택 (Private 권장)
5. "Create project" 클릭

### 3. 로컬 저장소 연결
```bash
# 기존 프로젝트 폴더에서
cd /path/to/community

# Git 초기화 (아직 안했다면)
git init

# GitLab 원격 저장소 추가
git remote add origin https://gitlab.com/YOUR_USERNAME/community.git

# 첫 커밋 및 푸시
git add .
git commit -m "Initial commit"
git push -u origin main
```

### 4. GitLab Container Registry 활성화
1. 프로젝트 페이지 > Settings > General
2. "Visibility, project features, permissions" 섹션 확장
3. "Container registry" 활성화
4. "Save changes" 클릭

### 5. GitLab Runner 설정 (선택사항)
GitLab.com에서는 공유 Runner가 기본 제공되므로 별도 설정이 필요 없습니다.
자체 Runner가 필요한 경우:
1. Settings > CI/CD > Runners
2. "New project runner" 클릭
3. 안내에 따라 서버에 Runner 설치

## 사전 요구사항

### 서버 환경
- Docker & Docker Compose 설치
- Nginx (리버스 프록시)
- SSH 접근 가능

### GitLab 설정
1. GitLab 저장소 생성
2. GitLab Container Registry 활성화

## GitLab CI/CD 변수 설정

GitLab > Settings > CI/CD > Variables에서 다음 변수들을 설정하세요:

| 변수명 | 설명 | 예시 |
|--------|------|------|
| `SSH_PRIVATE_KEY` | 서버 접속용 SSH 개인키 | `-----BEGIN RSA PRIVATE KEY-----...` |
| `SSH_KNOWN_HOSTS` | 서버 호스트 키 | `ssh-keyscan` 결과 |
| `SSH_USER` | SSH 사용자명 | `ubuntu` |
| `STAGING_SERVER` | 스테이징 서버 주소 | `staging.example.com` |
| `PRODUCTION_SERVER` | 프로덕션 서버 주소 | `prod.example.com` |

## 서버 초기 설정

### 1. 프로젝트 디렉토리 생성
```bash
sudo mkdir -p /opt/community
sudo chown $USER:$USER /opt/community
cd /opt/community
```

### 2. 환경 변수 파일 생성
```bash
cp .env.example .env
nano .env
```

필수 환경 변수:
```env
NODE_ENV=production
SESSION_SECRET=랜덤한-시크릿-키-생성
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret
REDIS_URL=redis://redis:6379
VAPID_PUBLIC_KEY=your-vapid-public-key
VAPID_PRIVATE_KEY=your-vapid-private-key
DOMAIN=your-domain.com
```

### 3. VAPID 키 생성
```bash
npx web-push generate-vapid-keys
```

### 4. Docker 네트워크 생성
```bash
docker network create app-network
```

### 5. 배포 스크립트 권한 설정
```bash
chmod +x scripts/deploy.sh scripts/rollback.sh
```

## 배포 파이프라인

### 자동 배포 흐름
```
코드 푸시 → 테스트 → 빌드 → 스테이징 자동 배포 → 프로덕션 수동 승인
```

### 수동 배포
```bash
# 이미지 빌드
docker build -t community:latest .

# 배포 실행
./scripts/deploy.sh community:latest production
```

### 롤백
```bash
./scripts/rollback.sh
```

## 무중단 배포 원리 (Blue-Green)

1. **현재 상태**: Blue 컨테이너가 트래픽 처리 중
2. **새 버전 배포**: Green 컨테이너 시작
3. **헬스체크**: Green 컨테이너 정상 확인
4. **트래픽 전환**: Nginx 업스트림을 Green으로 변경
5. **이전 버전 종료**: Blue 컨테이너 중지

## 헬스체크 엔드포인트

- `GET /health` - 상세 상태 정보 (DB 연결, 메모리, 업타임)
- `GET /ready` - 준비 상태 확인 (Kubernetes용)

```bash
curl http://localhost:3000/health
```

응답 예시:
```json
{
  "status": "healthy",
  "timestamp": "2024-01-26T10:00:00.000Z",
  "uptime": 3600,
  "memory": {...},
  "version": "1.0.0"
}
```

## SSL 인증서 설정 (Let's Encrypt)

```bash
# Certbot 설치
sudo apt install certbot python3-certbot-nginx

# 인증서 발급
sudo certbot --nginx -d your-domain.com

# 자동 갱신 테스트
sudo certbot renew --dry-run
```

## 모니터링

### 로그 확인
```bash
# 앱 로그
docker logs -f community-blue

# Nginx 로그
docker logs -f community-nginx
```

### 컨테이너 상태
```bash
docker ps
docker stats
```

## 문제 해결

### 배포 실패 시
1. 헬스체크 실패: `docker logs community-green` 확인
2. 포트 충돌: `docker ps` 및 `netstat -tlnp` 확인
3. 이미지 풀 실패: GitLab Registry 로그인 확인

### 긴급 롤백
```bash
./scripts/rollback.sh
```

## 브라우저 푸시 알림 설정

푸시 알림이 작동하려면:
1. HTTPS 필수 (localhost 제외)
2. VAPID 키 설정 필수
3. Service Worker 등록 필요

브라우저에서 알림 권한을 허용해야 합니다.
