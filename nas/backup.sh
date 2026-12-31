#!/bin/sh
# DB를 날마다 한 번 덤프 파일로 뜬다. 사진과 같은 공유 폴더에 두어, 04:00에 찍는 NAS의 스냅샷에 같이 든다.
#
#     sh /backup.sh          늘 돈다: 03:30이 지났는데 오늘 것이 없으면 뜬다. 꺼졌다 켜져도 그날 것을 뜬다
#     sh /backup.sh now      지금 한 번 뜬다 (서버를 바꾸기 전에)
#
# 되살리는 법은 README.md에 있다.
KEEP=60

# 옆에 다 뜬 뒤 이름을 바꾼다: 이름이 맞는 파일은 다 뜬 것이다
dump() {
    pg_dump --format=custom --file=/dumps/.new && mv /dumps/.new "/dumps/$1" || return 1
    ls -1 /dumps/site-*.dump | sort -r | tail -n "+$((KEEP + 1))" | xargs -r rm --
    echo "떴다: $1"
}

if [ "${1:-}" = now ]; then
    dump "site-$(date +%F-%H%M%S).dump"
    exit
fi
trap "exit 0" TERM INT
while :; do
    today="site-$(date +%F).dump"
    if [ "$(date +%H%M)" -ge "${DUMP_AT:-0330}" ] && [ ! -e "/dumps/$today" ]; then
        dump "$today" || echo "뜨지 못했다. 다시 뜬다: $today"
    fi
    # 끄라는 말을 바로 듣게 뒤에서 잔다
    sleep "${CHECK:-300}" &
    wait $!
done
