#!/bin/sh
# 정문을 띄우고, 인증서가 바뀌면 다시 읽힌다. Caddy는 파일로 준 인증서가 갱신된 것을 스스로 모르고, NAS는 끝나기
# 30일 전부터 갱신한다. 하던 연결은 끊기지 않는다.
print() { sha256sum /certs/home.pem 2>/dev/null; }
(
    before=$(print)
    while sleep "${CERT_CHECK:-3600}"; do
        now=$(print)
        if [ -n "$now" ] && [ "$now" != "$before" ]; then
            # 읽지 못하는 파일이면 쓰던 것을 그대로 쓰고, 다음에 다시 읽힌다
            caddy reload --config /etc/caddy/Caddyfile --force && before=$now
        fi
    done
) &
exec caddy run --config /etc/caddy/Caddyfile
