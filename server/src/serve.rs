//! 설정을 읽고 저장, 규칙, 두 문을 엮어 띄운다. 설정은 모두 환경 변수다.
//!
//! | 이름 | 무엇 | 없으면 |
//! |---|---|---|
//! | `DATABASE_URL` | PostgreSQL의 주소 | 띄우지 않는다 |
//! | `SITE_BUNDLES` | 묶음의 선반 | 띄우지 않는다 |
//! | `SITE_STILLS` | 단계마다 정지 그림이 있는 폴더 | 띄우지 않는다 |
//! | `SITE_PHOTOS` | 받은 사진을 두는 폴더 | 띄우지 않는다 |
//! | `SITE_URL` | 밖에서 부르는 주소 (Claude에게 사진 올리는 자리를 알려 준다) | 듣는 자리 |
//! | `SITE_HOSTS` | 받는 이름들, 쉼표로 | 이 PC에서 부르는 이름만 |
//! | `SITE_LISTEN` | 듣는 자리 | `127.0.0.1:8000` |

use std::env;
use std::future::IntoFuture;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use axum::{Router, middleware};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::time::{sleep, timeout};

use crate::store::Store;
use crate::who::{self, Names};
use crate::work::{Folders, Work};
use crate::{api, mcp};

const LISTEN: &str = "127.0.0.1:8000";
/// DB가 뜨기를 기다리며 다시 붙는 사이
const RETRY: Duration = Duration::from_secs(2);
/// 끄라는 말을 듣고 하던 일을 마치는 시간
const FAREWELL: Duration = Duration::from_secs(5);

pub struct Settings {
    pub database: String,
    pub folders: Folders,
    pub url: String,
    pub hosts: Vec<String>,
    pub listen: String,
}

impl Settings {
    pub fn read() -> Result<Self, String> {
        let must = |name: &str| env::var(name).map_err(|_| format!("환경 변수 {name}이 없다"));
        let listen = env::var("SITE_LISTEN").unwrap_or_else(|_| LISTEN.to_owned());
        Ok(Self {
            database: must("DATABASE_URL")?,
            folders: Folders {
                bundles: must("SITE_BUNDLES").map(PathBuf::from)?,
                stills: must("SITE_STILLS").map(PathBuf::from)?,
                photos: must("SITE_PHOTOS").map(PathBuf::from)?,
            },
            url: env::var("SITE_URL").unwrap_or_else(|_| format!("http://{listen}")),
            hosts: env::var("SITE_HOSTS")
                .map(|hosts| {
                    hosts
                        .split(',')
                        .map(|host| host.trim().to_owned())
                        .filter(|host| !host.is_empty())
                        .collect()
                })
                .unwrap_or_default(),
            listen,
        })
    }
}

/// 두 문을 한 주소에 엮는다. 모든 요청은 `who`를 먼저 지난다
pub fn routes(work: &Arc<Work>, url: &str, hosts: Names) -> Router {
    let photos = format!("{}/api/photo", url.trim_end_matches('/'));
    Router::new()
        .nest("/api", api::routes(Arc::clone(work)))
        .merge(mcp::routes(Arc::clone(work), photos.into()))
        .layer(middleware::from_fn_with_state(hosts, who::check))
}

/// 끄라는 말(SIGTERM, Ctrl+C)을 들을 때까지 돈다
pub async fn run(settings: Settings) -> Result<(), String> {
    let store = tokio::select! {
        store = open(&settings.database) => store,
        () = told_to_stop() => return Ok(()),
    };
    let work = Arc::new(Work::new(store, settings.folders));
    let listener = TcpListener::bind(&settings.listen)
        .await
        .map_err(|e| format!("{}: {e}", settings.listen))?;
    println!("{}에서 듣는다", settings.listen);
    let app = routes(&work, &settings.url, settings.hosts.into());
    let (stop, stopped) = tokio::sync::oneshot::channel::<()>();
    let server = axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = stopped.await;
        })
        .into_future();
    let mut server = tokio::spawn(server);
    let watching = {
        let work = Arc::clone(&work);
        tokio::spawn(async move { work.watch().await })
    };
    tokio::select! {
        ended = &mut server => {
            return Err(format!("서버가 스스로 멈췄다: {ended:?}"));
        }
        () = told_to_stop() => {}
    }
    println!("끈다");
    watching.abort();
    work.close();
    let _ = stop.send(());
    if timeout(FAREWELL, server).await.is_err() {
        println!("하던 일을 다 기다리지 않고 끈다");
    }
    Ok(())
}

/// DB는 서버보다 늦게 뜰 수 있다. 뜰 때까지 다시 붙는다
async fn open(url: &str) -> Store {
    loop {
        match Store::open(url).await {
            Ok(store) => return store,
            Err(down) => eprintln!("DB에 붙지 못했다. 다시 붙는다: {}", down.0),
        }
        sleep(RETRY).await;
    }
}

#[cfg(unix)]
async fn told_to_stop() {
    use tokio::signal::unix::{SignalKind, signal};
    let mut term = signal(SignalKind::terminate()).expect("신호를 듣는다");
    tokio::select! {
        _ = term.recv() => {}
        _ = tokio::signal::ctrl_c() => {}
    }
}

#[cfg(not(unix))]
async fn told_to_stop() {
    let _ = tokio::signal::ctrl_c().await;
}

/// 떠 있는 서버에 괜찮은지 묻는다. 이미지에 실행 파일 하나뿐이라 컨테이너의 건강 확인도 이것으로 한다
pub async fn health() -> Result<(), String> {
    let listen = env::var("SITE_LISTEN").unwrap_or_else(|_| LISTEN.to_owned());
    let port = listen.rsplit_once(':').map_or("8000", |(_, port)| port);
    let ask = async {
        let mut stream = TcpStream::connect(format!("127.0.0.1:{port}")).await?;
        stream
            .write_all(b"GET /api/health HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")
            .await?;
        let mut answer = String::new();
        stream.read_to_string(&mut answer).await?;
        Ok::<String, std::io::Error>(answer)
    };
    let answer = timeout(FAREWELL, ask)
        .await
        .map_err(|_| "답이 없다".to_owned())?
        .map_err(|e| e.to_string())?;
    if answer.starts_with("HTTP/1.1 200 ") {
        Ok(())
    } else {
        let body = answer.split("\r\n\r\n").nth(1).unwrap_or_default();
        Err(format!("괜찮지 않다: {body}"))
    }
}
