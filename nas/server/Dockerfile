# 저장 서버의 이미지: 실행 파일 하나뿐이다. 실행 파일(site)은 집 PC에서 만들어 이 폴더에 넣는다 (README.md).
FROM scratch
COPY --chmod=755 site /site
ENV SITE_LISTEN=0.0.0.0:8000 SITE_BUNDLES=/bundles SITE_STILLS=/stills SITE_PHOTOS=/photos
HEALTHCHECK --interval=30s --timeout=6s --start-period=30s CMD ["/site", "health"]
ENTRYPOINT ["/site"]
CMD ["serve"]
