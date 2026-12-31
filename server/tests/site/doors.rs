//! 시험하는 서버 하나와, 그것을 두 문으로 부르는 법.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Duration;

use axum::Router;
use axum::body::{Body, Bytes};
use axum::http::{Request, StatusCode};
use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use http_body_util::BodyExt as _;
use serde_json::{Value, json};
use site_server::serve::routes;
use site_server::store::Store;
use site_server::types::{Event, GuideState};
use site_server::work::{Folders, Work};
use tempfile::TempDir;
use tokio::time::timeout;
use tower::ServiceExt as _;

use crate::database;

pub const GUIDE: &str = "boxarm/boxes";
/// 시험용 가이드의 단계 넷. 장은 둘("아래", "위")이고 둘씩이다
pub const STEPS: [&str; 4] = [
    "servo-into-base",
    "lid-on-servo",
    "lid-screw",
    "lead-to-base",
];

/// 떠 있는 서버 하나. 문을 거쳐서만 부른다
pub struct Site {
    pub work: Arc<Work>,
    app: Router,
    database: String,
    folder: TempDir,
}

/// 읽는 문. 규칙은 어느 문으로 읽어도 같아야 한다
#[derive(Debug, Clone, Copy)]
pub enum Door {
    Screen,
    Claude,
}

pub const DOORS: [Door; 2] = [Door::Screen, Door::Claude];

/// 시험용 작은 선반
pub fn small() -> PathBuf {
    PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/../fixtures/small"))
}

/// 폴더를 통째로 옮긴다
pub fn copy(from: &Path, to: &Path) {
    fs::create_dir_all(to).expect("폴더");
    for entry in fs::read_dir(from).expect("폴더") {
        let entry = entry.expect("폴더");
        let to = to.join(entry.file_name());
        if entry.file_type().expect("갈래").is_dir() {
            copy(&entry.path(), &to);
        } else {
            fs::copy(entry.path(), to).expect("옮기기");
        }
    }
}

impl Site {
    pub async fn new() -> Self {
        Self::with_shelf(small()).await
    }

    pub async fn with_shelf(shelf: PathBuf) -> Self {
        let folder = tempfile::tempdir().expect("임시 폴더");
        for name in ["photos", "stills"] {
            fs::create_dir(folder.path().join(name)).expect("폴더");
        }
        Self::over(database::fresh().await, folder, shelf).await
    }

    /// 껐다 켠다: 같은 DB와 같은 폴더로 새로 띄운다
    pub async fn again(self) -> Self {
        self.work.close();
        Self::over(self.database, self.folder, small()).await
    }

    async fn over(database: String, folder: TempDir, shelf: PathBuf) -> Self {
        let store = Store::open(&database).await.expect("DB");
        let folders = Folders {
            bundles: shelf,
            stills: folder.path().join("stills"),
            photos: folder.path().join("photos"),
        };
        let work = Arc::new(Work::new(store, folders));
        let hosts = Arc::from(["site.example".to_owned()]);
        let app = routes(&work, "https://site.example:8443", hosts);
        Self {
            work,
            app,
            database,
            folder,
        }
    }

    pub fn folder(&self, name: &str) -> PathBuf {
        self.folder.path().join(name)
    }

    /// 요청 하나를 그대로 넣는다. 머리에 주소가 없으면 이 PC에서 부른 것으로 한다
    pub async fn call(&self, mut request: Request<Body>) -> (StatusCode, Bytes) {
        request
            .headers_mut()
            .entry("host")
            .or_insert("localhost".parse().expect("주소"));
        let response = self.app.clone().oneshot(request).await.expect("답");
        let status = response.status();
        let body = response.into_body().collect().await.expect("답의 몸");
        (status, body.to_bytes())
    }

    pub async fn get(&self, path: &str) -> (StatusCode, Bytes) {
        let request = Request::get(path).body(Body::empty()).expect("요청");
        self.call(request).await
    }

    pub async fn post(&self, path: &str, body: &Value) -> (StatusCode, String) {
        let request = Request::post(path)
            .header("content-type", "application/json")
            .body(Body::from(body.to_string()))
            .expect("요청");
        let (status, body) = self.call(request).await;
        (status, String::from_utf8_lossy(&body).into_owned())
    }

    // 화면이 적는 것

    pub async fn done(&self, change: Value, at: &str) {
        let body = json!({ "key": key(), "guide": GUIDE, "change": change, "at": at });
        self.sent("/api/done", &body).await;
    }

    pub async fn here(&self, step: &str, at: &str) {
        let body = json!({ "guide": GUIDE, "step": step, "at": at });
        self.sent("/api/here", &body).await;
    }

    pub async fn note(&self, step: &str, text: &str, at: &str) {
        let body = json!({ "key": key(), "guide": GUIDE, "step": step, "text": text, "at": at });
        self.sent("/api/note", &body).await;
    }

    pub async fn sent(&self, path: &str, body: &Value) {
        let (status, why) = self.post(path, body).await;
        assert_eq!(status, StatusCode::NO_CONTENT, "{path} {body}: {why}");
    }

    pub async fn state(&self) -> GuideState {
        let (status, body) = self.get(&format!("/api/state?guide={GUIDE}")).await;
        assert_eq!(status, StatusCode::OK);
        serde_json::from_slice(&body).expect("상태")
    }

    // Claude가 부르는 것

    /// 도구를 부른다. 못 했으면 까닭을 준다
    pub async fn tool(&self, name: &str, arguments: Value) -> Result<Told, String> {
        let told = self
            .mcp(
                "tools/call",
                json!({ "name": name, "arguments": arguments }),
            )
            .await;
        let content = told["content"]
            .as_array()
            .unwrap_or_else(|| panic!("{told}"));
        let text = content[0]["text"].as_str().expect("글").to_owned();
        if told["isError"] == json!(true) {
            return Err(text);
        }
        let picture = content.get(1).map(|picture| {
            assert_eq!(picture["mimeType"], "image/webp");
            STANDARD
                .decode(picture["data"].as_str().expect("그림"))
                .expect("그림")
        });
        Ok(Told { text, picture })
    }

    pub async fn mcp(&self, method: &str, params: Value) -> Value {
        let body = json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params });
        let request = Request::post("/mcp")
            .header("content-type", "application/json")
            .header("accept", "application/json, text/event-stream")
            .body(Body::from(body.to_string()))
            .expect("요청");
        let (status, body) = self.call(request).await;
        let text = String::from_utf8_lossy(&body);
        assert_eq!(status, StatusCode::OK, "{method}: {text}");
        let mut told: Value = serde_json::from_slice(&body).unwrap_or_else(|_| panic!("{text}"));
        assert!(told.get("error").is_none(), "{method}: {told}");
        told["result"].take()
    }

    // 어느 문으로 읽어도 같은 것

    /// 완료한 단계, 가이드의 차례대로
    pub async fn done_by(&self, door: Door) -> Vec<&'static str> {
        let state = self.state().await;
        let mut did = Vec::new();
        for step in STEPS {
            let done = match door {
                Door::Screen => state.done.iter().any(|done| done.step == step),
                Door::Claude => !self.told(step).await.contains("완료: 아직"),
            };
            if done {
                did.push(step);
            }
        }
        did
    }

    pub async fn note_by(&self, door: Door, step: &str) -> Option<String> {
        match door {
            Door::Screen => {
                let notes = self.state().await.notes;
                let note = notes.into_iter().find(|note| note.step == step);
                note.map(|note| note.text)
            }
            Door::Claude => line(&self.told(step).await, "사용자의 메모: "),
        }
    }

    /// 지금 보는 단계
    pub async fn here_by(&self, door: Door) -> Option<String> {
        match door {
            Door::Screen => self.state().await.here.map(|here| here.step),
            Door::Claude => {
                let told = self.tool("now", json!({})).await.ok()?;
                Some(told.text.split('`').nth(1)?.to_owned())
            }
        }
    }

    /// 그 단계에 적힌 물음과 답, 오래된 것부터
    pub async fn answers_by(&self, door: Door, step: &str) -> Vec<String> {
        match door {
            Door::Screen => {
                let asks = self.state().await.asks.into_iter();
                asks.filter(|ask| ask.step == step)
                    .map(|ask| ask.answer)
                    .collect()
            }
            Door::Claude => {
                let told = self.told(step).await;
                let answers = told.lines().filter(|line| line.starts_with("- ("));
                answers
                    .map(|line| line.rsplit_once("): ").expect("답").1.to_owned())
                    .collect()
            }
        }
    }

    pub async fn told(&self, step: &str) -> String {
        let told = self.tool("step", json!({ "step": step })).await;
        told.expect("단계").text
    }

    /// 바로 알리기를 듣기 시작한다
    pub async fn listen(&self) -> Ear {
        let request = Request::get("/api/events")
            .header("host", "localhost")
            .body(Body::empty())
            .expect("요청");
        let response = self.app.clone().oneshot(request).await.expect("답");
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers()["content-type"], "text/event-stream");
        Ear {
            body: response.into_body(),
        }
    }
}

/// 도구가 준 것
pub struct Told {
    pub text: String,
    pub picture: Option<Vec<u8>>,
}

/// 알림을 듣는 화면 하나
pub struct Ear {
    body: Body,
}

impl Ear {
    /// 다음 알림. 서버가 끊었으면 없다
    pub async fn hear(&mut self) -> Option<Event> {
        loop {
            let frame = timeout(Duration::from_secs(10), self.body.frame())
                .await
                .expect("알림이 오지 않는다")?;
            let data = frame.expect("알림").into_data().expect("글");
            let text = String::from_utf8(data.to_vec()).expect("글");
            if let Some(json) = text.strip_prefix("data: ") {
                return Some(serde_json::from_str(json.trim()).expect("알림"));
            }
        }
    }

    /// 다음 알림에 든 가이드의 상태
    pub async fn state(&mut self) -> GuideState {
        match self.hear().await {
            Some(Event::State { guide, state }) => {
                assert_eq!(guide, GUIDE);
                state
            }
            other => panic!("상태가 아니다: {other:?}"),
        }
    }
}

pub fn line(text: &str, head: &str) -> Option<String> {
    let mut lines = text.lines();
    lines.find_map(|line| line.strip_prefix(head).map(str::to_owned))
}

/// 화면이 붙이는 번호
pub fn key() -> String {
    static COUNT: AtomicU32 = AtomicU32::new(0);
    format!("00000000-{:04}", COUNT.fetch_add(1, Ordering::Relaxed))
}

/// 오늘 새벽 몇 분 [RFC 3339]. 시험의 때는 모두 지난 때다
pub fn minute(minute: u8) -> String {
    format!("2026-12-30T01:{minute:02}:00Z")
}
