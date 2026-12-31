//! 다른 사이트가 사용자의 브라우저로 우리 서버를 부르지 못한다. 두 문이 같은 검사를 지난다.

use axum::body::Body;
use axum::http::{Request, StatusCode};
use serde_json::json;

use crate::doors::{GUIDE, STEPS, Site, key, minute};

async fn status(site: &Site, path: &str, headers: &[(&str, &str)]) -> StatusCode {
    let body = if path == "/mcp" {
        json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {} })
    } else {
        json!({ "key": key(), "guide": GUIDE, "step": STEPS[0], "text": "글", "at": minute(1) })
    };
    let mut request = Request::post(path)
        .header("content-type", "application/json")
        .header("accept", "application/json, text/event-stream");
    for (name, value) in headers {
        request = request.header(*name, *value);
    }
    let request = request.body(Body::from(body.to_string())).expect("요청");
    site.call(request).await.0
}

#[tokio::test]
async fn only_our_own_pages_and_tools_get_in() {
    let site = Site::new().await;
    for (path, fine) in [
        ("/api/note", StatusCode::NO_CONTENT),
        ("/mcp", StatusCode::OK),
    ] {
        let ours = ("host", "site.example:8443");
        let let_in: [&[(&str, &str)]; 5] = [
            // 브라우저가 아닌 것 (Claude, curl)
            &[],
            &[("host", "127.0.0.1:8000")],
            &[ours],
            // 우리 화면
            &[
                ours,
                ("origin", "https://site.example:8443"),
                ("sec-fetch-site", "same-origin"),
            ],
            &[
                ("host", "localhost:5180"),
                ("origin", "http://localhost:5180"),
            ],
        ];
        for headers in let_in {
            assert_eq!(
                status(&site, path, headers).await,
                fine,
                "{path} {headers:?}"
            );
        }
        let kept_out: [&[(&str, &str)]; 6] = [
            // 남의 이름을 이 서버로 돌려 붙였다 (DNS 리바인딩)
            &[("host", "evil.example")],
            &[("host", "site.example.evil.example")],
            // 다른 사이트에 심은 글이 보냈다
            &[ours, ("origin", "https://evil.example")],
            &[ours, ("origin", "null")],
            // 같은 집의 다른 이름도 다른 사이트다
            &[
                ours,
                ("origin", "https://other.example:8443"),
                ("sec-fetch-site", "same-site"),
            ],
            &[ours, ("sec-fetch-site", "cross-site")],
        ];
        for headers in kept_out {
            let status = status(&site, path, headers).await;
            assert_eq!(status, StatusCode::FORBIDDEN, "{path} {headers:?}");
        }
    }
}
