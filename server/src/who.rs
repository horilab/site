//! 모든 요청이 지나는 검사 한 곳. 지금은 우리 주소로 온 것인지, 우리 화면이 보낸 것인지를 본다. 밖에서 열 때는 로그인한
//! 사람을 여기에서 본다 (docs/decisions/0001-site-build.md의 11).
//!
//! 브라우저는 어느 사이트가 보낸 요청인지를 적어 준다(`Origin`, `Sec-Fetch-Site`). 다른 사이트에 심은 글이 사용자의
//! 브라우저로 우리 서버에 적거나 읽지 못하게 한다. 브라우저가 아닌 것(Claude, curl)은 이것을 적지 않는다.

use std::sync::Arc;

use axum::Json;
use axum::extract::{Request, State};
use axum::http::header::{HOST, ORIGIN};
use axum::http::{HeaderMap, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};

use crate::types::Refusal;

/// 이 서버의 이름들. 이 PC에서 부르는 이름은 늘 받는다
pub type Names = Arc<[String]>;

const HERE: [&str; 3] = ["localhost", "127.0.0.1", "[::1]"];

pub async fn check(State(names): State<Names>, request: Request, next: Next) -> Response {
    match right(&names, request.headers()) {
        Ok(()) => next.run(request).await,
        Err(why) => {
            let why = why.to_owned();
            (StatusCode::FORBIDDEN, Json(Refusal { why })).into_response()
        }
    }
}

fn right(names: &[String], headers: &HeaderMap) -> Result<(), &'static str> {
    let text = |name| headers.get(name).and_then(|value| value.to_str().ok());
    // 우리 이름이 아닌 주소로 왔다: 남의 이름을 이 서버로 돌려 붙인 것이다 (DNS 리바인딩)
    let host = text(HOST).ok_or("주소(Host)가 없다")?;
    let name = host.rsplit_once(':').map_or(host, |(name, port)| {
        if port.bytes().all(|b| b.is_ascii_digit()) {
            name
        } else {
            host
        }
    });
    if !HERE.contains(&name) && !names.iter().any(|known| known.eq_ignore_ascii_case(name)) {
        return Err("이 서버의 주소가 아니다");
    }
    if let Some(origin) = headers.get(ORIGIN) {
        let from = origin
            .to_str()
            .ok()
            .and_then(|origin| origin.split_once("://"));
        if from.is_none_or(|(_, from)| !from.eq_ignore_ascii_case(host)) {
            return Err("다른 사이트에서 온 요청이다");
        }
    }
    if text(axum::http::HeaderName::from_static("sec-fetch-site"))
        .is_some_and(|site| site != "same-origin" && site != "none")
    {
        return Err("다른 사이트에서 온 요청이다");
    }
    Ok(())
}
