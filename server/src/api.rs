//! 화면의 문 (`/api`). 받아서 `work`를 부르고 돌려주기만 한다.

use std::convert::Infallible;
use std::sync::Arc;
use std::time::Duration;

use axum::body::{Body, to_bytes};
use axum::extract::{DefaultBodyLimit, Path, Query, State};
use axum::http::StatusCode;
use axum::http::header::{CACHE_CONTROL, CONTENT_TYPE, X_CONTENT_TYPE_OPTIONS};
use axum::response::sse::{self, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use futures_util::{Stream, StreamExt as _, stream};
use serde::Deserialize;

use crate::photo::PHOTO_LIMIT;
use crate::types::{DoneChange, GuideState, Health, HereChange, NoteChange, PhotoKept, Refusal};
use crate::work::{No, Work};

/// 글을 보내는 문이 받는 크기의 끝 [바이트]
const BODY_LIMIT: usize = 64 << 10;
/// 알릴 것이 없어도 이만큼마다 신호를 보내 길이 끊기지 않게 한다
const BEAT: Duration = Duration::from_secs(15);

type Desk = State<Arc<Work>>;

pub fn routes(work: Arc<Work>) -> Router {
    Router::new()
        .route("/state", get(state))
        .route("/done", post(done))
        .route("/here", post(here))
        .route("/note", post(note))
        .route("/events", get(events))
        .route("/health", get(health))
        .route("/photo/{id}", get(photo))
        .layer(DefaultBodyLimit::max(BODY_LIMIT))
        .route("/photo", post(keep_photo))
        .with_state(work)
}

impl IntoResponse for No {
    fn into_response(self) -> Response {
        let status = match self {
            Self::Wrong(_) => StatusCode::BAD_REQUEST,
            Self::Missing(_) => StatusCode::NOT_FOUND,
            Self::Down(_) => StatusCode::SERVICE_UNAVAILABLE,
        };
        let why = self.to_string();
        if status.is_server_error() {
            eprintln!("{why}");
        }
        (status, Json(Refusal { why })).into_response()
    }
}

#[derive(Deserialize)]
struct Which {
    /// `<로봇>/<가이드>`
    guide: String,
}

async fn state(
    State(work): Desk,
    Query(Which { guide }): Query<Which>,
) -> Result<Json<GuideState>, No> {
    work.state(&guide).await.map(Json)
}

async fn done(State(work): Desk, Json(change): Json<DoneChange>) -> Result<StatusCode, No> {
    work.done(&change).await.map(|()| StatusCode::NO_CONTENT)
}

async fn here(State(work): Desk, Json(change): Json<HereChange>) -> Result<StatusCode, No> {
    work.here(&change).await.map(|()| StatusCode::NO_CONTENT)
}

async fn note(State(work): Desk, Json(change): Json<NoteChange>) -> Result<StatusCode, No> {
    work.note(&change).await.map(|()| StatusCode::NO_CONTENT)
}

async fn events(
    State(work): Desk,
) -> Result<Sse<impl Stream<Item = Result<sse::Event, Infallible>>>, No> {
    let listening = work.listen().await?;
    // 붙자마자 한 줄을 보낸다. 가운데의 정문은 첫 글이 와야 화면에 "붙었다"를 넘기기도 한다
    let hello = stream::iter([Ok(sse::Event::default().comment("붙었다"))]);
    let events = stream::unfold(listening, async |mut listening| {
        let event = listening.next().await?;
        let event = sse::Event::default()
            .json_data(event)
            .expect("알릴 것은 JSON이 된다");
        Some((Ok(event), listening))
    });
    Ok(Sse::new(hello.chain(events)).keep_alive(KeepAlive::new().interval(BEAT)))
}

async fn health(State(work): Desk) -> (StatusCode, Json<Health>) {
    let health = work.health().await;
    let status = if health.database && health.bundles {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    };
    (status, Json(health))
}

async fn keep_photo(State(work): Desk, body: Body) -> Result<Json<PhotoKept>, No> {
    let coming = async {
        let data = to_bytes(body, PHOTO_LIMIT).await.map_err(|_| {
            let most = PHOTO_LIMIT >> 20;
            No::Wrong(format!(
                "사진이 끝까지 오지 않았거나 너무 크다 ({most} MB까지)"
            ))
        })?;
        Ok(data.into())
    };
    work.photo(coming).await.map(Json)
}

async fn photo(State(work): Desk, Path(id): Path<i64>) -> Result<Response, No> {
    let photo = work.photo_bytes(id).await?;
    let headers = [
        (CONTENT_TYPE, format!("image/{}", photo.kind)),
        // 번호가 가리키는 사진은 바뀌지 않는다
        (
            CACHE_CONTROL,
            "private, max-age=31536000, immutable".to_owned(),
        ),
        (X_CONTENT_TYPE_OPTIONS, "nosniff".to_owned()),
    ];
    Ok((headers, photo.bytes).into_response())
}
