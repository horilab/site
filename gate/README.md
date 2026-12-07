# 정문 (NAS)

horibot [0052](https://github.com/horilab/horibot/blob/main/docs/decisions/0052-internal-pages.md)의 5·6과 jenga [0010](https://github.com/horilab/jenga/blob/main/docs/decisions/0010-annotation-tool.md)의 2의 정문이다. NAS의 Docker(Container Manager)에서 nginx 하나가 집 안 이름(`*.home.<도메인>`)의 HTTPS를 받아 이름마다 넘기거나 낸다.

| 이름 | 하는 일 |
|---|---|
| `cvat.home.<도메인>` | 집 PC의 CVAT로 넘긴다 |
| 그 밖 | TLS 인사에서 끊는다 |

- NAS 자리: `/volume1/docker/horilab-site/`에 이 폴더의 파일과 `.env`(꼴은 [.env.example](.env.example))를 둔다. `nginx/reload-certs.sh`는 실행 권한이 있어야 공식 이미지가 부른다 (`chmod 755`).
- 띄우기와 고치기: 파일을 NAS 자리에 덮어쓰고, 그 폴더에서 `sudo docker compose up -d`. 템플릿만 바꿨으면 `sudo docker compose restart`. 이미지 판을 올릴 때는 판과 올린 때를 먼저 확인하고 허락받는다.
- 인증서: NAS가 Let's Encrypt에서 받아 갱신하는 `*.home.<도메인>` 파일 하나를 읽기로만 건다 (horibot [setup.md](https://github.com/horilab/horibot/blob/main/docs/setup.md#10-집-안-이름의-인증서-nas)의 10). 정문은 6시간마다 다시 읽는다.
- 이름: Route 53에 `<이름>.home.<도메인>` A 레코드를 NAS의 집 랜 주소로 둔다 (파이 이름과 같은 꼴). 지금 `cvat`, `guide`, `architecture`가 있다.
- 집 밖: NAS의 Tailscale이 NAS 주소 하나만 내준다 (0052의 6). 그래서 집 안과 밖에서 같은 주소로 열린다.
- CVAT 쪽: 집 PC는 CVAT 문(8080)을 NAS에서 오는 연결에만 열고, CVAT의 traefik은 정문이 보낸 X-Forwarded-*를 믿는다 (jenga [base/annotate/cvat](https://github.com/horilab/jenga/blob/main/base/annotate/cvat/README.md)).
- 확인: 집 안에서 `curl https://cvat.home.<도메인>:8443/api/server/about`이 CVAT의 판을 낸다.
