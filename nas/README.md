# NAS에서 도는 것

이 폴더가 그대로 NAS의 `/volume1/docker/horilab-site/`가 되고, Docker(Container Manager)의 compose 하나로 뜬다. 짜임은 [0001](../docs/decisions/0001-site-build.md)의 1과 9, 이름과 여는 길은 horibot [0052](https://github.com/horilab/horibot/blob/main/docs/decisions/0052-internal-pages.md)의 5·6이다.

| 컨테이너 | 하는 일 |
|---|---|
| `gate` | 정문(Caddy). `*.home.<도메인>`의 HTTPS를 받아 이름마다 내거나 넘긴다. 밖에 문을 여는 것은 이것 하나다 |
| `server` | 저장 서버. 화면의 문(`/api`)과 Claude의 문(`/mcp`) |
| `db` | PostgreSQL. 완료, 보는 단계, 메모, 물음과 답. 자료는 Docker 볼륨 `horilab-site_db`에 있다 |
| `backup` | 날마다 03:30에 DB를 덤프 파일로 뜬다. 공유 폴더에 두어 04:00의 스냅샷에 같이 든다 |

| 이름 | 하는 일 |
|---|---|
| `site.home.<도메인>` | 이 레포의 화면과 저장 서버 |
| `cvat.home.<도메인>` | 집 PC의 CVAT로 넘긴다 (jenga [0010](https://github.com/horilab/jenga/blob/main/docs/decisions/0010-annotation-tool.md)의 2) |
| 그 밖 | 답 없이 끊는다. 남의 이름이면 인증서도 내지 않는다 |

## 자리

- 이 폴더의 파일과 `.env`(꼴은 [.env.example](.env.example)), 저장 서버의 실행 파일 `server/site`: `/volume1/docker/horilab-site/`
- 공유 폴더의 site 자리(`.env`의 `SHARE`)
  - 집 PC가 올리는 것: `web/`(화면), `bundles/`(묶음), `stills/`(단계마다 정지 그림). 다시 만들 수 있다
  - NAS가 쓰는 것: `photos/`(받은 사진), `db/`(덤프). 되살릴 수 없어 스냅샷이 도는 곳에 둔다
- 인증서: NAS가 Let's Encrypt에서 받아 갱신하는 파일 하나가 있는 폴더를 읽기로만 건다 (horibot [setup.md](https://github.com/horilab/horibot/blob/main/docs/setup.md#10-집-안-이름의-인증서-nas)의 10). 정문은 한 시간마다 바뀌었는지 보고 다시 읽는다. 파일이 아니라 폴더를 거는 까닭: 갱신은 파일을 새것으로 갈아 끼우는데, 파일 하나를 걸면 컨테이너는 옛것을 계속 본다.
- 이름: Route 53에 `<이름>.home.<도메인>` A 레코드를 NAS의 집 랜 주소로 둔다.
- 집 밖: NAS의 Tailscale이 NAS 주소 하나만 내준다 (0052의 6). 그래서 집 안과 밖에서 같은 주소로 열린다.

## 고치기

1. 이 PC에서 똑같이 띄워 본다: `corepack pnpm rehearse` (정문, 서버, DB, 백업을 그대로 띄워 쓰고, 끄고, 되살려 본다. 저장 서버의 실행 파일도 새로 만든다).
2. 표의 꼴이 바뀌는 판이면 덤프를 먼저 뜬다: NAS에서 `sudo docker compose exec backup sh /backup.sh now`.
3. 바뀐 파일을 NAS 자리에 덮어쓰고, 그 폴더에서 `sudo docker compose up -d --build`. 바뀐 컨테이너만 다시 뜬다. `caddy/`나 `backup.sh`만 바꿨으면 그 컨테이너를 `restart`한다.
4. 앞 판으로 되돌리기: 앞의 파일(`server/site.old` 따위)을 되돌려 놓고 3을 다시 한다.

이미지의 판을 올릴 때는 올린 때를 보고(일주일 규칙) 지문(@sha256)까지 바꾼다. 화면과 묶음은 파일만 올리면 되고 컨테이너는 그대로다 (`tools/src/upload.ts`).

## 되살리기

덤프는 공유 폴더의 `db/site-<날짜>.dump`에 60개까지 있다. NAS의 이 폴더에서:

```sh
sudo docker compose stop server
sudo docker compose exec backup sh /backup.sh now      # 지금 것도 떠 둔다
sudo docker compose exec db dropdb -Usite site
sudo docker compose exec db createdb -Usite site
sudo docker compose exec backup pg_restore -dsite /dumps/site-<날짜>.dump
sudo docker compose start server
```

## 확인

- `https://site.home.<도메인>:8443/api/health`가 `{"version":…,"database":true,"bundles":true}`를 낸다.
- `https://cvat.home.<도메인>:8443/api/server/about`이 CVAT의 판을 낸다 (집 PC의 CVAT가 켜져 있을 때).
