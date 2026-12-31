//! Claude의 문 (`/mcp`). 받아서 `work`를 부르고, 읽기 쉬운 글과 그림으로 돌려준다. 화면의 문과 같은 함수를 부르므로
//! Claude가 보는 것은 화면이 보는 것과 늘 같다.
//!
//! 연결을 기억하지 않는다: 서버를 껐다 켜도 Claude가 다시 붙을 것이 없다. 완료를 바꾸는 도구는 두지 않는다.

mod told;

use std::sync::Arc;

use axum::Router;
use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::{CallToolResult, ContentBlock, Implementation, ServerCapabilities, ServerConfig};
use rmcp::transport::streamable_http_server::session::never::NeverSessionManager;
use rmcp::transport::streamable_http_server::{StreamableHttpServerConfig, StreamableHttpService};
use rmcp::{ServerHandler, tool, tool_handler, tool_router};
use schemars::JsonSchema;
use serde::Deserialize;
use time::OffsetDateTime;

use crate::types::Verdict;
use crate::work::{Answer, No, Seen, Work};

/// 물음과 답은 짧다. 사진은 이 문으로 오지 않는다
const BODY_LIMIT: usize = 64 << 10;

/// 주소가 맞는지는 `who`가 이미 봤다
pub fn routes(work: Arc<Work>, photos: Arc<str>) -> Router {
    let config = StreamableHttpServerConfig::default()
        .disable_allowed_hosts()
        .with_legacy_session_mode(false)
        .with_json_response(true)
        .with_max_request_body_bytes(BODY_LIMIT);
    let door = Door { work, photos };
    let service = StreamableHttpService::new(
        move || Ok(door.clone()),
        Arc::new(NeverSessionManager::default()),
        config,
    );
    Router::new().route_service("/mcp", service)
}

#[derive(Clone)]
struct Door {
    work: Arc<Work>,
    /// 사진을 올리는 주소
    photos: Arc<str>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct WhichGuide {
    /// 가이드의 이름 (예: horibot/season-2). 비우면 마지막으로 보던 가이드
    #[serde(default)]
    guide: Option<String>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct WhichStep {
    /// 단계의 이름(예: j4-bearing), 장과 번호(예: 받침 3), 전체에서의 번호(예: 57) 가운데 하나
    step: String,
    /// 가이드의 이름. 비우면 마지막으로 보던 가이드
    #[serde(default)]
    guide: Option<String>,
}

#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct NewAnswer {
    /// 어느 단계의 물음인가. now나 step이 준 단계의 이름
    step: String,
    /// 사용자가 물은 것, 한두 줄
    question: String,
    /// 사용자에게 한 답 그대로
    answer: String,
    /// right: 맞게 됐다, fix: 고쳐야 한다, look_more: 사진으로 알 수 없어 더 봐야 한다
    verdict: Verdict,
    /// 올려 둔 사진의 번호
    #[serde(default)]
    photos: Vec<i64>,
    /// 가이드의 이름. 비우면 마지막으로 보던 가이드
    #[serde(default)]
    guide: Option<String>,
}

#[tool_router]
impl Door {
    /// 사용자가 PC의 조립 가이드에서 지금 보는 단계: 할 일, 쓰는 것, 메모, 지난 물음과 답, 맞게 된 모습의 그림.
    /// 조립을 묻는 사진이나 글을 받으면 먼저 부른다.
    #[tool(annotations(title = "지금 단계", read_only_hint = true, open_world_hint = false))]
    async fn now(
        &self,
        Parameters(WhichGuide { guide }): Parameters<WhichGuide>,
    ) -> CallToolResult {
        shown(self.work.seen(guide.as_deref(), None).await)
    }

    /// 단계 하나를 골라 본다. 답하는 꼴은 now와 같다.
    #[tool(annotations(title = "단계 보기", read_only_hint = true, open_world_hint = false))]
    async fn step(
        &self,
        Parameters(WhichStep { step, guide }): Parameters<WhichStep>,
    ) -> CallToolResult {
        shown(self.work.seen(guide.as_deref(), Some(&step)).await)
    }

    /// 물음과 답을 그 단계에 적는다. PC의 가이드에 바로 뜨고 남는다. 사용자에게 답한 뒤 같은 답을 적는다.
    #[tool(annotations(
        title = "답 적기",
        read_only_hint = false,
        destructive_hint = false,
        idempotent_hint = true,
        open_world_hint = false
    ))]
    async fn answer(&self, Parameters(new): Parameters<NewAnswer>) -> CallToolResult {
        let new = Answer {
            guide: new.guide,
            step: new.step,
            question: new.question,
            answer: new.answer,
            verdict: new.verdict,
            photos: new.photos,
        };
        said(
            self.work
                .answer(&new)
                .await
                .map(|ask| format!("적었다. PC의 {} 단계에 떴다.", ask.step)),
        )
    }

    /// 가이드 전체의 형편: 어디까지 했나, 메모와 물음과 답 모두, 완료한 뒤 하는 일이 바뀐 단계.
    #[tool(annotations(title = "적어 둔 것", read_only_hint = true, open_world_hint = false))]
    async fn notes(
        &self,
        Parameters(WhichGuide { guide }): Parameters<WhichGuide>,
    ) -> CallToolResult {
        said(
            self.work
                .page(guide.as_deref())
                .await
                .map(|page| told::notes(&page)),
        )
    }
}

#[tool_handler]
impl ServerHandler for Door {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
            .with_server_info(Implementation::new("site", env!("CARGO_PKG_VERSION")))
            .with_instructions(told::how(&self.photos))
    }
}

fn shown(seen: Result<Seen, No>) -> CallToolResult {
    match seen {
        Ok(seen) => {
            let mut content = vec![ContentBlock::text(told::step(
                &seen,
                OffsetDateTime::now_utc(),
            ))];
            if let Some(still) = &seen.still {
                content.push(ContentBlock::image(STANDARD.encode(still), "image/webp"));
            }
            CallToolResult::success(content)
        }
        Err(no) => failed(&no),
    }
}

fn said(text: Result<String, No>) -> CallToolResult {
    match text {
        Ok(text) => CallToolResult::success(vec![ContentBlock::text(text)]),
        Err(no) => failed(&no),
    }
}

/// 도구가 못 한 까닭을 Claude가 읽게 준다
fn failed(no: &No) -> CallToolResult {
    CallToolResult::error(vec![ContentBlock::text(no.to_string())])
}
