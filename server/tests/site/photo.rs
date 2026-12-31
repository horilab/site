//! 사진: 찍은 자리가 든 채로 올려도 남는 것에는 없고, 도는 방향은 그대로다.

use axum::body::Body;
use axum::http::{Request, StatusCode};
use serde_json::{Value, json};

use crate::doors::{GUIDE, STEPS, Site};

/// 찍은 자리가 적혔다는 표. 남은 파일에서 이것이 보이면 샌 것이다
const PLACE: &[u8] = b"37.5665N 126.9780E";

/// 도는 방향(6)과 찍은 자리가 든 EXIF
fn exif(little: bool) -> Vec<u8> {
    let two = |n: u16| {
        if little {
            n.to_le_bytes()
        } else {
            n.to_be_bytes()
        }
    };
    let four = |n: u32| {
        if little {
            n.to_le_bytes()
        } else {
            n.to_be_bytes()
        }
    };
    let mut tiff = if little {
        b"II*\0".to_vec()
    } else {
        b"MM\0*".to_vec()
    };
    tiff.extend(four(8));
    tiff.extend(two(2));
    // 도는 방향 (SHORT 하나)
    tiff.extend([two(0x0112), two(3)].concat());
    tiff.extend(four(1));
    tiff.extend([two(6), two(0)].concat());
    // GPS 칸
    tiff.extend([two(0x8825), two(4)].concat());
    tiff.extend([four(1), four(38)].concat());
    tiff.extend(four(0));
    tiff.extend(PLACE);
    tiff
}

fn segment(marker: u8, body: &[u8]) -> Vec<u8> {
    let length = u16::try_from(body.len() + 2).expect("길이").to_be_bytes();
    [&[0xff, marker], &length[..], body].concat()
}

fn jpeg() -> Vec<u8> {
    let sof = [8, 0, 30, 0, 40, 1, 1, 0x11, 0];
    [
        vec![0xff, 0xd8],
        segment(0xe0, b"JFIF\0\x01\x01\0\0\x01\0\x01\0\0"),
        segment(0xe1, &[b"Exif\0\0", &exif(true)[..]].concat()),
        segment(0xe1, &[b"http://ns.adobe.com/xap/1.0/\0", PLACE].concat()),
        segment(0xfe, PLACE),
        segment(0xc0, &sof),
        segment(0xda, &[1, 1, 0, 0, 63, 0]),
        // 그림 안의 0xff와 되돌림 표
        vec![1, 2, 0xff, 0, 3, 0xff, 0xd0, 4, 0xff, 0xd9],
        // 갤럭시는 끝 뒤에도 적는다
        PLACE.to_vec(),
    ]
    .concat()
}

fn webp() -> Vec<u8> {
    let chunk = |name: &[u8], body: &[u8]| {
        let length = u32::try_from(body.len()).expect("길이").to_le_bytes();
        let pad = if body.len() % 2 == 1 { &[0][..] } else { &[] };
        [name, &length[..], body, pad].concat()
    };
    let body = [
        b"WEBP".to_vec(),
        chunk(b"VP8X", &[0x0c, 0, 0, 0, 39, 0, 0, 29, 0, 0]),
        chunk(b"VP8L", &[0x2f, 39, 0x40, 0x07, 0, 1, 2]),
        chunk(b"EXIF", &exif(false)),
        chunk(b"XMP ", PLACE),
    ]
    .concat();
    let length = u32::try_from(body.len()).expect("길이").to_le_bytes();
    [b"RIFF", &length[..], &body].concat()
}

async fn keep(site: &Site, photo: Vec<u8>) -> (StatusCode, Value) {
    let request = Request::post("/api/photo")
        .body(Body::from(photo))
        .expect("요청");
    let (status, body) = site.call(request).await;
    (status, serde_json::from_slice(&body).unwrap_or_default())
}

fn holds(data: &[u8], words: &[u8]) -> bool {
    data.windows(words.len()).any(|part| part == words)
}

#[tokio::test]
async fn where_it_was_taken_is_gone_and_which_way_is_up_stays() {
    let site = Site::new().await;
    for (photo, turned) in [
        // 도는 방향(0x0112, SHORT, 하나, 6)만 든 EXIF
        (jpeg(), &b"\x01\x12\0\x03\0\0\0\x01\0\x06"[..]),
        (webp(), &b"\x01\x12\0\x03\0\0\0\x01\0\x06"[..]),
    ] {
        assert!(holds(&photo, PLACE));
        let (status, kept) = keep(&site, photo).await;
        assert_eq!(status, StatusCode::OK, "{kept}");
        let id = kept["id"].as_i64().expect("번호");
        let (status, photo) = site.get(&format!("/api/photo/{id}")).await;
        assert_eq!(status, StatusCode::OK);
        assert!(!holds(&photo, PLACE), "찍은 자리가 남았다");
        assert!(!holds(&photo, &PLACE[..7]), "찍은 자리의 조각이 남았다");
        assert!(holds(&photo, turned), "도는 방향이 없어졌다");
    }
    for file in std::fs::read_dir(site.folder("photos")).expect("폴더") {
        let kept = std::fs::read(file.expect("파일").path()).expect("읽기");
        assert!(!holds(&kept, PLACE), "둔 파일에 찍은 자리가 남았다");
    }
}

#[tokio::test]
async fn a_photo_hangs_on_an_answer_and_outlives_a_restart() {
    let site = Site::new().await;
    let (_, first) = keep(&site, jpeg()).await;
    let (_, same) = keep(&site, jpeg()).await;
    assert_eq!(first, same, "같은 사진은 같은 번호다");
    let id = first["id"].as_i64().expect("번호");
    let answer = json!({
        "step": STEPS[0], "question": "맞나", "answer": "맞습니다", "verdict": "right",
        "photos": [id], "guide": GUIDE,
    });
    site.tool("answer", answer).await.expect("적기");
    assert_eq!(site.state().await.asks[0].photos, [id]);
    assert!(site.told(STEPS[0]).await.contains("사진 1장"));
    let site = site.again().await;
    assert_eq!(
        site.get(&format!("/api/photo/{id}")).await.0,
        StatusCode::OK
    );
    assert_eq!(site.get("/api/photo/999").await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn what_is_not_a_photo_is_refused() {
    let site = Site::new().await;
    let whole = jpeg();
    let mut cut = whole.clone();
    cut.truncate(whole.len() / 2);
    for data in [
        vec![],
        b"<svg onload=alert(1)>".to_vec(),
        b"GIF89a".to_vec(),
        cut,
    ] {
        let (status, why) = keep(&site, data).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert!(
            why["why"].as_str().is_some_and(|why| why.contains("사진")),
            "{why}"
        );
    }
    let big = vec![0xff; (16 << 20) + 1];
    let (status, why) = keep(&site, big).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert!(
        why["why"].as_str().is_some_and(|why| why.contains("크다")),
        "{why}"
    );
    let left = std::fs::read_dir(site.folder("photos"))
        .expect("폴더")
        .count();
    assert_eq!(left, 0);
}
