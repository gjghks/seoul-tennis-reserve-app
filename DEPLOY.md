# 배포 / 운영 가이드 (자체 호스팅)

2026-11-10부터 seoul-tennis.com은 **Oracle Cloud ARM VM + Cloudflare Tunnel**에서 운영된다.
(이전: Vercel Hobby — 사용량 한도 초과로 계정 정지, AdSense 사용 시 Hobby 약관상 불가)

## 구성

```
브라우저 ─HTTPS─▶ Cloudflare (DNS·CDN·TLS, Free) ─Tunnel─▶ cloudflared ─▶ app:3000 (Next.js standalone)
                                                         └─ Oracle VM (ap-osaka-1, A1 ARM, Ubuntu 24.04)
```

| 항목 | 값 |
|------|----|
| 서버 | Oracle Cloud `seoul-tennis-app` (VM.Standard.A1.Flex, Always Free 범위), 공인 IP는 GitHub secret `ORACLE_HOST` |
| 인바운드 | SSH(22)만 허용. 웹 트래픽은 Tunnel(아웃바운드 연결)로만 들어옴 |
| 앱 경로 | `/opt/seoul-tennis` (이 저장소의 clone) |
| 컨테이너 | `deploy/docker-compose.yml` — `app`(127.0.0.1:3000) + `cloudflared` |
| 도메인 | 등록: Vercel registrar(자동 갱신 켜짐, 매년 2월 2일 만료) / 네임서버: Cloudflare. **Vercel 계정을 지우면 도메인을 잃는다** |
| 예전 Vercel 주소 | `seoul-tennis-reserve-app.vercel.app`은 `deploy/vercel-redirect/`만 올려 두어 모든 요청을 새 주소로 보낸다. 앱 코드와 비밀값은 2027-01-01에 모두 지웠다. 다시 올릴 때는 그 폴더에서 `npx vercel@latest link` 후 `deploy --prod` |
| 크론 | cron-job.org → `https://seoul-tennis.com/api/cron/*` (`Authorization: Bearer $CRON_SECRET`) |
| 알림 확인 | 서버 `seoul-tennis-alerts.timer` → `deploy/check-alerts.sh` (06:02~22:52 KST, 10분마다). 정각의 cron-job.org 실행과 겹치지 않게 2분부터 돈다. 서울시 공개 자료의 상태값은 하루 두 번만 바뀌므로, 막 시작됐거나 새로 열린 코트는 이때 yeyak.seoul.go.kr 페이지에서 상태를 확인한다(`lib/receptionStatus.ts`, 앱 로그 `[official-status]`). 결과: `journalctl -u seoul-tennis-alerts.service -n 20` |
| 공식 상태 확인 | 알림 확인(10분마다)이 `yeyak.seoul.go.kr` 상세 페이지를 읽어 상태를 바로잡는다. 막 열린 코트와 회원이 기다리는 코트는 매번, 접수 기간인 나머지는 한 번에 36곳씩 돌아가며(1시간쯤에 한 바퀴) 읽는다. 양을 줄이려면 `lib/receptionStatus.ts`의 `ROTATION_PER_RUN`을 낮춘다(0이면 끔). 로그: `docker logs deploy-app-1 \| grep official-status` |
| 매일 정리 | 서버 `seoul-tennis-daily.timer` → `deploy/daily-jobs.sh` (00:07 KST): 날짜가 지난 매칭·양도 글 마감, 90일 지난 예약 현황과 쓰이지 않는 사진 삭제. 실패하면 1분 간격으로 3번까지 시도한다. cron-job.org가 같은 작업을 또 불러도 문제없다. 결과: `journalctl -u seoul-tennis-daily.service -n 20` |
| 상태 확인 | GitHub Actions `Server health`(매일 10:17 KST로 예약하지만 GitHub이 몇 시간 늦게 시작할 수 있다. 2026-12-31과 2027-01-01에는 17시 무렵 시작했다. 메일이 없다고 정상으로 보기 전에 `gh run list --workflow server-health.yml --limit 3`으로 마지막 실행을 확인한다) → `deploy/check-health.sh`: 사이트, DB 연결, 백업, 알림 확인, 매일 정리, 디스크, 3일 넘게 밀린 재부팅, 외부 코트 수집(같은 시설이 연속 3회 실패. 로그 `docker logs deploy-app-1 \| grep -i scrape`에 `UNABLE_TO_VERIFY_LEAF_SIGNATURE`가 있으면 그 사이트가 인증서를 바꾼 것이니 `lib/scrapers/intermediateCerts.ts`를 고친다), 공식 예약 페이지 확인(`official`, 연속 3회 실패), 날씨 지수, 현재 날씨(`weather`)와 미세먼지 경보(`dust alert`)(70초 간격으로 세 번 모두 실패. 앱이 마지막 값을 각각 2시간, 3시간 보여 주므로 짧은 장애는 지나간다. 계속되면 `WEATHER_API_KEY`, `AIRKOREA_API_KEY`의 만료를 확인한다), 예약 현황 기록(`snapshots`, 13시간)과 인기 코트 순위(`popular`, 26시간)의 마지막 갱신. 실패하면 GitHub이 메일을 보낸다. 메일 시험: `gh workflow run server-health.yml -f test_failure=true`. 전용 키(`ORACLE_HEALTH_SSH_KEY`)는 이 스크립트만 실행할 수 있다. 저장소에 60일간 활동이 없으면 GitHub이 예약 실행을 끈다 |

### Cloudflare 캐시 규칙 (zone `seoul-tennis.com`)

`http_request_cache_settings` 1개 규칙: **GET + 공용 데이터 API 8개 경로**만 엣지 캐시 허용
(`/api/tennis`, `air-quality`, `city-data`, `dust-alert`, `living-weather`, `popular-courts`, `trends`, `visit`).
Edge TTL은 `bypass_by_default` — 원본 `Cache-Control`(s-maxage)을 따르고, 헤더가 없으면 캐시하지 않는다.
사용자별 API는 헤더가 없으므로 `DYNAMIC` 유지. **새 API에 `public, s-maxage`를 붙일 때는 사용자별 데이터가 아닌지 확인하고,
엣지 캐시가 필요하면 이 규칙의 경로 목록에 추가**한다. 존 API 토큰: 로컬 `~/.oci/cloudflare-ops.env`(Cache Rules·Zone Settings·DNS Edit).

존 설정 **Always Use HTTPS: on** (2026-12-30) — `http://` 요청은 Cloudflare가 301로 `https://`에 보낸다.

### 서버에만 있는 파일 (git에 없음, 권한 600)

| 파일 | 용도 |
|------|------|
| `/opt/seoul-tennis/.env.production` | 앱 환경변수. **빌드 시 `NEXT_PUBLIC_*` 인라인 + 런타임 `env_file`** 양쪽에 쓰임 |
| `/opt/seoul-tennis/.env.tunnel` | `TUNNEL_TOKEN=` (Cloudflare Tunnel `seoul-tennis`) |

> `NEXT_PUBLIC_*`(예: VAPID 공개키)를 바꾸면 **재빌드**가 필요하다 — 재시작만으로는 반영되지 않는다.
> VAPID 키는 반드시 기존 운영 값을 유지할 것(바꾸면 기존 푸시 구독이 모두 무효화됨).

## 배포

**`master`에 push하면 자동 배포된다.**

1. GitHub Actions `Deploy (Oracle)`(`.github/workflows/deploy-oracle.yml`)가 SSH로 서버에 접속
2. 서버의 `deploy/deploy.sh master` 실행:
   - `origin/master`로 동기화 → 지금 응답 중인 컨테이너의 이미지를 `seoul-tennis:prev`로 태깅(앱이 내려가 있으면 기존 `prev` 유지) → 빌드 → 재기동
   - `http://127.0.0.1:3000/robots.txt` 헬스체크(보통 60초 이내, 앱이 응답 없이 멈추면 최대 3분 30초)
   - **재기동이나 헬스체크 실패 시 `prev` 이미지로 자동 롤백**, 최대 3번 시도 (빌드 실패면 기존 컨테이너가 계속 서비스)
3. 로그는 서버 `~/seoul-tennis-logs/`(build-<sha>.log, failed-<sha>.log)에만 남는다.
   공개 저장소라 Actions 로그에는 앱 로그를 출력하지 않는다.

- 배포 중 앱 재기동 동안 수 초간 502가 날 수 있다. 롤백까지 가면 약 1분, 앱이 응답 없이 멈춘 경우 약 4분.
- 메시지가 `the app is serving, but docker compose still fails`면 앱은 살아 있고 터널 등 다른 서비스 갱신만 실패한 것이다. `failed-<sha>.log`를 확인한다.
- 단계마다 제한 시간이 있다(빌드 10분). SSH 접속이 끊겨도 확인과 롤백은 끝까지 진행된다.
- `deploy.sh` 자체를 수정하면 **다음 배포부터** 반영된다(실행 중인 건 이전 버전).
- GitHub 배포 키는 서버 `authorized_keys`의 forced command로 `deploy.sh master`만 실행 가능.

GitHub secrets: `ORACLE_HOST`, `ORACLE_HOST_FINGERPRINT`, `ORACLE_SSH_KEY`(배포), `ORACLE_HEALTH_SSH_KEY`(상태 확인)
(지문은 서버의 **ECDSA** 호스트 키 SHA256 — Actions의 Go SSH 클라이언트가 ECDSA를 우선 협상한다.)

### 수동 배포 / 롤백

```bash
ssh ubuntu@<ORACLE_HOST>                       # 운영자 키
/opt/seoul-tennis/deploy/deploy.sh master      # 수동 배포

# 직전 이미지로 즉시 되돌리기
cd /opt/seoul-tennis/deploy
docker tag seoul-tennis:prev seoul-tennis:latest
docker compose --env-file ../.env.tunnel up -d app
```

## 운영 점검

```bash
cd /opt/seoul-tennis/deploy
docker compose --env-file ../.env.tunnel ps
docker compose --env-file ../.env.tunnel logs --tail 100 app
docker compose --env-file ../.env.tunnel logs --tail 20 cloudflared   # "Registered tunnel connection" 확인
df -h / && free -h
```

| 증상 | 원인/조치 |
|------|-----------|
| Cloudflare **Error 1033 / 530** | Tunnel 미연결 → `cloudflared` 컨테이너 상태·`TUNNEL_TOKEN` 확인 |
| **502** | app 컨테이너 다운/재기동 중 → `logs app`, 필요 시 위 롤백 |
| 크론 401 | cron-job.org의 Bearer 값과 `.env.production`의 `CRON_SECRET` 불일치 |
| `Server health`에서 `snapshots`·`popular` 실패 | cron-job.org에서 `/api/cron/snapshot`·`/api/cron/popular-courts`가 켜져 있고 최근 응답이 200인지 확인. 응답에 `skipped`가 있으면 서울시 API 장애이므로 복구되면 저절로 풀린다. 빠진 예약 현황은 나중에 채울 수 없다 |
| 크론 자동 비활성화 메일 | cron-job.org는 연속 실패 시 작업을 끈다 → 원인 해결 후 대시보드에서 Enable |

## 서버 업데이트와 재부팅

- **보안 업데이트**: `unattended-upgrades`가 매일 자동 설치한다. 재부팅이 필요한 경우에만 **05:00 KST**에 자동 재부팅한다
  (`deploy/52seoul-tennis-reboot` → `/etc/apt/apt.conf.d/`). 백업(04:30)과 알림 시작(06:02) 사이이며, 사이트는 몇 분 멈춘다.
- **Docker 엔진**은 자동 대상이 아니다. 설치하면 컨테이너가 재시작되므로 한가한 시간에 직접 한다:
  `sudo apt-get update && sudo apt-get upgrade`
- **cloudflared**는 `deploy/docker-compose.yml`의 버전을 올려 배포한다. 배포 전에 새 버전을 같은 토큰으로 잠시 함께 띄워 연결을 확인한다.
- 예약된 재부팅 취소: `sudo shutdown -c`. 재부팅 후 서버가 돌아오지 않으면 Oracle 콘솔의 인스턴스 → Console connection으로 확인한다.

## DB 백업

Supabase 쪽 자동 백업이 없으므로(2026-12-30 확인: 목록 비어 있음) 서버에서 매일 **04:30 KST**에 직접 백업한다.

| 항목 | 값 |
|------|----|
| 실행 | `seoul-tennis-backup.timer` → `deploy/backup-db.sh` |
| 대상 | `public`, `auth`, `storage`(목록 정보), `supabase_migrations`. **사진 파일 자체와 Vault는 포함하지 않는다** |
| 저장 | 서버 `~/seoul-tennis-backups/*.dump.age`, 30일 보관(새 백업이 성공했을 때만 오래된 파일 삭제) |
| DB 계정 | `backup_reader` — 읽기 전용(`pg_read_all_data`, `BYPASSRLS`) |
| 서버 설정 | `~/.config/seoul-tennis-backup/`(권한 600): `db.env`, `supabase-ca.crt`, `age-recipient.txt`(공개키) |
| 복호화 키 | 서버에 없음. 운영자 PC `~/.oci/seoul-tennis-backup-age.key` — **잃어버리면 모든 백업을 열 수 없다** |

```bash
systemctl list-timers seoul-tennis-backup.timer          # 다음 실행 시각
journalctl -u seoul-tennis-backup.service -n 20          # 결과("backup OK" / 오류)
sudo systemctl start seoul-tennis-backup.service         # 지금 백업 (DB 마이그레이션 직전에 권장)
```

백업이 하루 넘게 없으면 `Server health`가 실패하고 GitHub이 메일을 보낸다.

### 복원

**1. 먼저 매일 정리를 멈춘다.** 정리 작업은 어떤 글에도 없는 사진을 지우므로, 글이 사라진 채로 돌면 복원할 글의 사진까지 지운다. 사진은 백업에 없어 되살릴 수 없다.

```bash
# 서버에서. 재부팅해도 다시 켜지지 않도록 stop이 아니라 disable을 쓴다
sudo systemctl disable --now seoul-tennis-daily.timer
sudo systemctl stop seoul-tennis-daily.service      # 지금 돌고 있으면 멈춘다
```

cron-job.org에 `/api/cron/cleanup` 작업이 있으면 그것도 끈다. 멈춰 둔 동안 `Server health`는 `daily`로 실패한다(정상).

정리 작업은 사진 저장소에 파일이 있는데 해당 표(`reviews`, `game_records`)에 사진이 달린 글이 하나도 없으면 사진을 지우지 않고 앱 로그에
`[post-images] sweep kept …`를 남긴다. **표의 사진 글이 모두 사라진 경우만 막는다.** 일부만 사라졌거나, 모두 사라진 뒤 사진이 달린 새 글이 하나라도 생겼거나,
회원 자체가 사라진 경우(탈퇴한 회원의 사진 폴더로 보고 지움)는 막지 못하므로 위 순서를 건너뛰지 않는다.

**2. 백업을 내려받아 임시 DB에서 내용을 확인한다.** 운영자 PC에서 복호화한다.

```bash
ssh ubuntu@<ORACLE_HOST> 'cat ~/seoul-tennis-backups/<파일>.dump.age' | age -d -i ~/.oci/seoul-tennis-backup-age.key > db.dump
pg_restore --list db.dump                                              # 내용 확인 (PostgreSQL 17 이상)
```

**3. 필요한 표만 트리거 없이 넣는다.** 트리거가 켜진 채로 넣으면 래더에 반영되지 않던 경기가 반영되는 등 값이 백업과 달라진다.

```bash
pg_restore --data-only --schema=public --table=reviews -f reviews.sql db.dump   # 예: 표 하나의 데이터만 파일로
psql -v ON_ERROR_STOP=1 --single-transaction \
  -c 'set session_replication_role = replica' -f reviews.sql "<DB URL>"          # 이 접속에서만 트리거를 끈다
```

`psql`과 `pg_restore`는 같은 최신 17 버전을 쓴다(오래된 `psql`은 파일의 `\restrict` 줄을 읽지 못한다). 한계:

- **이미 있는 행**: id가 같은 행이 하나라도 남아 있으면 `duplicate key` 오류로 멈추고 아무것도 들어가지 않는다. 덮어쓰거나 빠진 행만 골라 넣지 않는다.
- **외래 키를 검사하지 않는다**: 회원이나 부모 글이 없어도 그대로 들어간다. 부모 표(`auth.users` → `public.users` → 글 → 신청·연락처)부터 넣고, 끝나면 주인 없는 행이 0인지 본다:
  `select count(*) from public.reviews r left join auth.users u on u.id = r.user_id where u.id is null;`
- **함께 넣을 표**: 트리거가 맞춰 주던 값이 맞춰지지 않으므로 같은 백업에서 묶어서 넣는다.
  매칭 `match_posts`·`match_applications`·`match_post_contacts`, 양도 `court_transfers`·`transfer_interests`·`transfer_contacts`,
  대회 `tournaments`·`tournament_participants`·`tournament_matches`.
- **경기 기록**: `game_records`를 넣은 뒤 점수와 이력을 다시 계산한다(`player_profiles`에 회원 행이 있어야 한다. `elo_history`는 넣지 않아도 된다):
  `select public.ladder_recompute(user_id) from (select distinct user_id from public.game_records where ladder_rated) r;`
- **사라진 회원**: `auth.users`를 넣을 때도 트리거를 꺼야 한다. 켜져 있으면 `public.users` 행이 자동으로 생겨 뒤이은 복원이 `duplicate key`로 실패한다.

2027-01-02에 저장소의 스키마로 만든 메모리 DB에서 `game_records`로 확인했다: `pg_dump`·`pg_restore` 17로 뽑은 데이터를 트리거를 끄고 넣으면 백업과 같고,
재계산하면 점수도 돌아온다. 중복 행과 외래 키도 위에 적은 대로였다. 데이터를 넣는 단계는 `psql`이 아니라 메모리 DB에 직접 실행했고, `psql` 옵션은 따로 확인했다.
**운영 Supabase에서는 시험하지 않았다.** `auth` 표에 쓸 권한이 있는지도 확인하지 않았다.
`session_replication_role`은 [Supabase 복원 문서](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)가 쓰는 방식이다.

**4. 행 수와 사이트 화면을 확인한 뒤 매일 정리를 다시 켠다.** 켜는 즉시 밀린 정리가 실행될 수 있으므로 반드시 마지막에 한다.

```bash
sudo systemctl enable --now seoul-tennis-daily.timer
systemctl list-timers seoul-tennis-daily.timer       # 다음 실행 시각이 나오는지 확인
```

1단계에서 끈 cron-job.org 작업도 다시 켠다.

#### 전체 복원

빈 PostgreSQL에 전체를 복원하려면 먼저 Supabase 역할(`anon`, `authenticated`, `service_role`, `supabase_auth_admin` 등)과
`extensions` 스키마(`uuid-ossp`, `pgcrypto`)를 만들고 기본 `public` 스키마를 지운다. 2026-12-30에 이 방식으로 63개 표의 행 수가 운영과 일치함을 확인했다.
새 Supabase 프로젝트로의 전체 복원은 시험하지 않았다.

## 서버 비밀값 사본

운영자 PC의 `~/.oci/seoul-tennis-secrets-<날짜>.tar.age`. DB 백업과 같은 키로 암호화하며, 평문은 디스크에 남기지 않는다.
**`.env.production`, `.env.tunnel`, `db.env` 중 하나라도 바꾸면 다시 만든다**(자동으로 갱신되지 않는다).
운영자 PC에 `age`가 필요하다(`sudo apt-get install age`).

```bash
set -o pipefail
KEY=~/.oci/seoul-tennis-backup-age.key
OUT=~/.oci/seoul-tennis-secrets-$(TZ=Asia/Seoul date +%Y%m%d).tar.age
# 만들기: 서버에서 암호화한 것만 내려받는다
ssh ubuntu@<ORACLE_HOST> 'set -o pipefail; tar -C / -cf - opt/seoul-tennis/.env.production opt/seoul-tennis/.env.tunnel home/ubuntu/.config/seoul-tennis-backup | age -R ~/.config/seoul-tennis-backup/age-recipient.txt' > "$OUT.part" && mv "$OUT.part" "$OUT" && chmod 600 "$OUT"
# 확인: 값 없이 파일 이름만 표시 (파일 5개)
age -d -i "$KEY" "$OUT" | tar -tvf -
# 새 서버에 풀기: 기존 파일을 덮어쓴다
age -d -i "$KEY" "$OUT" | ssh ubuntu@<새 서버> 'tar -C / -xpf -'
```

## 서버 새로 만들기 (재해 복구)

DB는 Supabase에, 도메인 연결은 Cloudflare Tunnel에 있으므로 서버만 새로 만들면 된다. DNS는 바꾸지 않는다(같은 `TUNNEL_TOKEN`으로 연결된다).
서버에 있던 백업 파일(`~/seoul-tennis-backups`)은 서버와 함께 사라진다.
**이전 서버가 아직 켜져 있으면 먼저 멈춘다.** 둘 다 켜져 있으면 접속이 두 서버로 나뉘고 푸시 알림이 두 번 갈 수 있다.

1. Oracle Cloud(ap-osaka-1)에서 인스턴스 생성: Ubuntu 24.04 aarch64, VM.Standard.A1.Flex 2 OCPU·12 GB, 부트 볼륨 100 GB, 인바운드 22만 허용, SSH 키는 운영자 공개키.
   이전 인스턴스와 부트 볼륨이 남아 있으면 무료 범위를 넘을 수 있다([비용 가드](#비용-가드))
2. 운영자 PC의 저장소 폴더에서 기본 설정을 실행한다 → Docker·fail2ban·자동 보안 업데이트와 재부팅·SSH 하드닝·4GB swap·clone
   ```bash
   scp deploy/bootstrap.sh ubuntu@<새 서버>: && ssh ubuntu@<새 서버> 'bash bootstrap.sh'
   ```
3. 운영자 PC에서 가장 최근 비밀값 사본을 푼다. `.env.production`, `.env.tunnel`, `~/.config/seoul-tennis-backup/`이 권한 그대로 놓인다
   ```bash
   OUT=$(ls ~/.oci/seoul-tennis-secrets-*.tar.age | tail -1); echo "$OUT"
   age -d -i ~/.oci/seoul-tennis-backup-age.key "$OUT" | ssh ubuntu@<새 서버> 'tar -C / -xpf -'
   ```
4. 서버에 **다시 접속해서**(docker 그룹 반영) 앱을 띄우고 예약 작업을 켠다. 첫 빌드는 3분쯤 걸린다
   ```bash
   cd /opt/seoul-tennis && deploy/deploy.sh master
   sudo apt-get install -y age      # 백업 암호화에 필요
   sudo cp deploy/seoul-tennis-{backup,alerts,daily}.{service,timer} /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now seoul-tennis-{backup,alerts,daily}.timer
   # 상태 확인은 최근 실행 기록을 보므로 한 번씩 실행해 둔다
   sudo systemctl start seoul-tennis-backup.service seoul-tennis-daily.service
   deploy/run-cron.sh snapshot; deploy/run-cron.sh popular-courts
   ```
5. GitHub Actions용 키 두 개를 등록한다. 배포 키는 운영자 PC의 `~/.ssh/seoul-tennis-gha-deploy`를 그대로 쓴다.
   **상태 확인 키는 사본이 없으므로**(개인키는 GitHub secret에만 있고 다시 읽을 수 없다) 새로 만든다. 운영자 PC의 저장소 폴더에서 실행하고, 끝에 "키 등록 완료"가 나오는지 본다:
   ```bash
   (  # 괄호째 붙여 넣는다: 중간에 실패하면 여기서만 멈추고 임시 키를 지운다
   set -euo pipefail
   HOST=<새 서버>
   gh auth status >/dev/null
   DEPLOY_PUB=$(cat ~/.ssh/seoul-tennis-gha-deploy.pub)
   FP=$(ssh "ubuntu@$HOST" 'ssh-keygen -lf /etc/ssh/ssh_host_ecdsa_key.pub' | awk '{print $2}')
   [[ $FP == SHA256:* ]]
   TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
   ssh-keygen -q -t ed25519 -N '' -C seoul-tennis-health -f "$TMP/health"
   LIMIT='no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty'
   {
     echo "command=\"/opt/seoul-tennis/deploy/deploy.sh master\",$LIMIT $DEPLOY_PUB"
     echo "command=\"/opt/seoul-tennis/deploy/check-health.sh\",$LIMIT $(cat "$TMP/health.pub")"
   } | ssh "ubuntu@$HOST" 'cat >> ~/.ssh/authorized_keys'
   gh secret set ORACLE_HEALTH_SSH_KEY < "$TMP/health"
   gh secret set ORACLE_HOST --body "$HOST"
   gh secret set ORACLE_HOST_FINGERPRINT --body "$FP"
   echo "키 등록 완료"
   )
   ```
   배포 키도 잃어버렸으면 같은 방법으로 새로 만들어 `ORACLE_SSH_KEY`에 넣는다.
6. 확인한다
   - cron-job.org: 사이트가 멈춘 동안 연속 실패한 작업은 꺼져 있을 수 있다. 모두 켜져 있는지 확인한다
   - `gh workflow run deploy-oracle.yml`과 `gh workflow run server-health.yml`이 모두 성공하는지 본다(`gh run list --limit 2`).
     `alerts`는 06:02~22:52 KST에 10분마다 도는 알림 확인이 한 번 끝나야 통과한다.
     `snapshots`·`popular`가 실패하면 4번의 `run-cron.sh` 두 줄을 다시 실행하고 응답을 본다

이 순서는 2027-01-02에 운영 서버의 설정과 대조했다. 새 서버를 만들어 처음부터 끝까지 시험하지는 않았다.

## 비용 가드

- Oracle 계정은 Pay As You Go(무료 범위 내 $0). 예산 `seoul-tennis-guard`: 월 $1, 실제 지출 1% / 예상 100% 초과 시 메일 알림.
- Always Free 범위: A1 월 1,500 OCPU-시간·9,000 GB-시간(상시 2 OCPU·12 GB 상당), 블록 스토리지 200 GB. 이 범위를 넘는 리소스는 과금된다.
