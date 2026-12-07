#!/bin/sh
# 갱신된 인증서를 다시 읽는다. nginx는 다시 읽기(reload) 때만 인증서를 바꾸고, NAS는 끝나기 30일 전부터 갱신한다.
# 공식 이미지가 nginx를 띄우기 전에 부르는 자리(/docker-entrypoint.d)에서, 뒤에서 도는 고리 하나를 남긴다.
(
    while :; do
        sleep 21600
        nginx -s reload
    done
) &
