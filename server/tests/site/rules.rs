//! 완료, 메모, 보는 단계, 답의 규칙. 어느 문으로 읽어도 같다.

use axum::http::StatusCode;
use serde_json::{Value, json};
use site_server::types::Verdict;

use crate::doors::{DOORS, GUIDE, STEPS, Site, copy, key, line, minute, small};

/// 시험용 가이드의 단계 지문
const PRINT: &str = "0000000000000002";

fn done(step: &str) -> Value {
    json!({ "kind": "done", "step": step, "print": PRINT })
}

fn undone(step: &str) -> Value {
    json!({ "kind": "undone", "step": step })
}

fn restart() -> Value {
    json!({ "kind": "restart" })
}

#[tokio::test]
async fn done_is_what_was_pressed_last() {
    let site = Site::new().await;
    site.done(done(STEPS[1]), &minute(1)).await;
    site.done(done(STEPS[0]), &minute(2)).await;
    site.done(undone(STEPS[0]), &minute(3)).await;
    site.done(done(STEPS[2]), &minute(4)).await;
    for door in DOORS {
        assert_eq!(site.done_by(door).await, [STEPS[1], STEPS[2]], "{door:?}");
    }
    let state = site.state().await;
    assert_eq!(state.done[0].print, PRINT);
    assert_eq!(state.done[0].at, minute(1));
}

#[tokio::test]
async fn what_comes_late_does_not_undo_what_was_pressed_later() {
    let site = Site::new().await;
    site.done(done(STEPS[0]), &minute(10)).await;
    // 서버가 멈춘 동안 다른 화면에서 누른 것이 늦게 왔다
    site.done(undone(STEPS[0]), &minute(5)).await;
    site.done(done(STEPS[1]), &minute(6)).await;
    for door in DOORS {
        assert_eq!(site.done_by(door).await, [STEPS[0], STEPS[1]], "{door:?}");
    }
}

#[tokio::test]
async fn the_same_key_is_written_once() {
    let site = Site::new().await;
    let first = json!({ "key": key(), "guide": GUIDE, "change": done(STEPS[0]), "at": minute(1) });
    site.sent("/api/done", &first).await;
    site.done(undone(STEPS[0]), &minute(2)).await;
    // 답을 못 받은 화면이 다시 보냈다
    site.sent("/api/done", &first).await;
    let note =
        json!({ "key": key(), "guide": GUIDE, "step": STEPS[0], "text": "하나", "at": minute(3) });
    site.sent("/api/note", &note).await;
    site.note(STEPS[0], "둘", &minute(4)).await;
    site.sent("/api/note", &note).await;
    for door in DOORS {
        assert!(site.done_by(door).await.is_empty(), "{door:?}");
        let note = site.note_by(door, STEPS[0]).await;
        assert_eq!(note.as_deref(), Some("둘"), "{door:?}");
    }
}

#[tokio::test]
async fn starting_over_clears_what_was_done_but_not_the_notes() {
    let site = Site::new().await;
    site.done(done(STEPS[0]), &minute(1)).await;
    site.done(done(STEPS[1]), &minute(2)).await;
    site.note(STEPS[1], "3번 나사가 뻑뻑함", &minute(3)).await;
    site.done(restart(), &minute(4)).await;
    site.done(done(STEPS[1]), &minute(5)).await;
    // 다시 하기 전에 누른 것이 늦게 왔다
    site.done(done(STEPS[3]), &minute(3)).await;
    for door in DOORS {
        assert_eq!(site.done_by(door).await, [STEPS[1]], "{door:?}");
        let note = site.note_by(door, STEPS[1]).await;
        assert_eq!(note.as_deref(), Some("3번 나사가 뻑뻑함"), "{door:?}");
    }
}

#[tokio::test]
async fn the_last_note_is_the_note_and_an_empty_one_removes_it() {
    let site = Site::new().await;
    site.note(STEPS[0], "처음", &minute(1)).await;
    site.note(STEPS[0], "나중", &minute(3)).await;
    site.note(STEPS[0], "늦게 온 처음", &minute(2)).await;
    site.note(STEPS[1], "지울 것", &minute(1)).await;
    site.note(STEPS[1], "", &minute(2)).await;
    for door in DOORS {
        let note = site.note_by(door, STEPS[0]).await;
        assert_eq!(note.as_deref(), Some("나중"), "{door:?}");
        assert_eq!(site.note_by(door, STEPS[1]).await, None, "{door:?}");
    }
}

#[tokio::test]
async fn here_is_where_the_user_turned_last() {
    let site = Site::new().await;
    for door in DOORS {
        assert_eq!(site.here_by(door).await, None, "{door:?}");
    }
    site.here(STEPS[2], &minute(5)).await;
    // 다른 화면에서 먼저 넘긴 것이 늦게 왔다
    site.here(STEPS[0], &minute(4)).await;
    for door in DOORS {
        let here = site.here_by(door).await;
        assert_eq!(here.as_deref(), Some(STEPS[2]), "{door:?}");
    }
}

#[tokio::test]
async fn an_answer_is_seen_at_both_doors() {
    let site = Site::new().await;
    site.here(STEPS[1], &minute(1)).await;
    let answer = json!({
        "step": STEPS[1],
        "question": "이렇게 눌러도 되나",
        "answer": "맞습니다\n가장자리 두 곳을 같이 누르세요",
        "verdict": "right",
    });
    // Claude가 답을 못 받아 다시 불렀다
    for _ in 0..2 {
        let told = site.tool("answer", answer.clone()).await.expect("적기");
        assert!(told.text.contains(STEPS[1]), "{}", told.text);
    }
    let again = json!({ "step": "아래 2", "question": "하나 더", "answer": "더 가까이", "verdict": "look_more" });
    site.tool("answer", again).await.expect("장과 번호로 적기");
    let state = site.state().await;
    let seen: Vec<_> = state
        .asks
        .iter()
        .map(|ask| (ask.step.as_str(), ask.verdict))
        .collect();
    assert_eq!(
        seen,
        [(STEPS[1], Verdict::Right), (STEPS[1], Verdict::LookMore)]
    );
    for door in DOORS {
        let answers = site.answers_by(door, STEPS[1]).await;
        assert_eq!(
            answers.last().map(String::as_str),
            Some("더 가까이"),
            "{door:?}"
        );
        assert_eq!(answers.len(), 2, "{door:?}");
        assert!(site.answers_by(door, STEPS[0]).await.is_empty(), "{door:?}");
    }
}

#[tokio::test]
async fn an_answer_needs_a_step_and_photos_that_exist() {
    let site = Site::new().await;
    let answer = |step: &str, photos: Value| json!({ "step": step, "question": "물음", "answer": "답", "verdict": "fix", "photos": photos });
    let why = site.tool("answer", answer("없는 단계", json!([]))).await;
    let why = why.err().expect("막혀야 한다");
    assert!(why.contains("아래 1 ~ 2, 위 1 ~ 2"), "{why}");
    let why = site.tool("answer", answer(STEPS[0], json!([7]))).await;
    assert!(why.err().expect("막혀야 한다").contains("7번 사진이 없다"));
    let empty = json!({ "step": STEPS[0], "question": " ", "answer": "답", "verdict": "fix" });
    assert!(site.tool("answer", empty).await.is_err());
    assert!(site.state().await.asks.is_empty());
}

#[tokio::test]
async fn claude_reads_the_step_as_the_screen_shows_it() {
    let site = Site::new().await;
    let index = std::fs::read(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../fixtures/small/index.json"
    ));
    let index: Value = serde_json::from_slice(&index.expect("index.json")).expect("표");
    let print = &index["robots"][0]["guides"][0]["now"]["print"];
    let stills = site
        .folder("stills")
        .join(GUIDE)
        .join(print.as_str().expect("지문"));
    std::fs::create_dir_all(&stills).expect("폴더");
    std::fs::write(stills.join(format!("{}.webp", STEPS[1])), b"RIFF").expect("그림");
    site.here(STEPS[1], &minute(1)).await;
    site.done(
        json!({ "kind": "done", "step": STEPS[0], "print": "00000000000000ff" }),
        &minute(1),
    )
    .await;

    let now = site.tool("now", json!({})).await.expect("지금 단계");
    assert_eq!(now.picture.as_deref(), Some(&b"RIFF"[..]));
    let says = |words: &str| assert!(now.text.contains(words), "'{words}'가 없다:\n{}", now.text);
    says("아래 2 / 2: 뚜껑 누르기");
    says("상자 다섯 (boxarm/boxes)의 단계 `lid-on-servo`, 전체 4단계 가운데 2번째");
    says("보기 시작한 때: 12월 30일 10:01");
    says("할 일: 두 곳을 같이 누릅니다.");
    says("조심: 가운데는 누르지 않습니다.");
    says("이번에 쓰는 것: 뚜껑 1개");
    says("그림의 표: 누르면 안 되는 자리");
    says("앞 단계: 아래 1 / 2 서보 넣기");
    says("다음 단계: 위 1 / 2 뚜껑 조이기");

    // 단계는 이름, 장과 번호, 전체에서의 번호로 부른다
    for name in [STEPS[2], "위 1", "위 1단계", "3"] {
        let told = site.told(name).await;
        assert!(told.starts_with("위 1 / 2: 뚜껑 조이기"), "{name}: {told}");
        assert!(told.contains("볼트 M3 × 8 1개, 육각렌치 2 mm"), "{told}");
        assert!(told.contains("이것이 아니라 아래 2 / 2"), "{told}");
        assert!(told.contains("아직 찍지 않았다"), "{told}");
    }
    // 완료한 뒤 설계가 바뀐 단계는 다시 볼 것이고, 한 것으로 세지 않는다
    let first = site.told(STEPS[0]).await;
    assert!(first.contains("다시 봐야 한다"), "{first}");
    let notes = site
        .tool("notes", json!({}))
        .await
        .expect("적어 둔 것")
        .text;
    assert!(notes.contains("4단계 가운데 0단계 완료"), "{notes}");
    assert_eq!(
        line(&notes, "완료한 뒤 설계가 바뀌어 다시 볼 단계: ").as_deref(),
        Some("아래 1 / 2 (`servo-into-base`)")
    );
    // 설계와 같으면 그 말은 하지 않는다
    assert!(!now.text.contains("설계"), "{}", now.text);
    assert_eq!(
        line(&notes, "이 판의 설계가 바뀐 때: ").as_deref(),
        Some("12월 31일 05:51")
    );
}

#[tokio::test]
async fn claude_hears_that_the_design_moved_on() {
    let shelf = tempfile::tempdir().expect("임시 폴더");
    copy(&small(), shelf.path());
    let path = shelf.path().join("index.json");
    let mut index: Value =
        serde_json::from_slice(&std::fs::read(&path).expect("표")).expect("표의 꼴");
    let mut told = async |state: Value, remarks: Value| {
        let guide = &mut index["robots"][0]["guides"][0];
        guide["state"] = state;
        guide["remarks"] = remarks;
        std::fs::write(&path, index.to_string()).expect("쓰기");
        let site = Site::with_shelf(shelf.path().to_owned()).await;
        site.here(STEPS[0], &minute(1)).await;
        let mut said = Vec::new();
        for tool in ["now", "notes"] {
            said.push(site.tool(tool, json!({})).await.expect("도구").text);
        }
        said
    };
    for text in told(json!({ "kind": "making" }), json!([])).await {
        assert!(text.contains("새 판을 만드는 중이다"), "{text}");
        assert!(!text.contains("손볼 것"), "{text}");
    }
    let differs = json!({ "kind": "differs", "reason": "차례에 없는 부품: 새 고리" });
    let said = told(differs, json!(["글이 없는 단계: 받침-7"])).await;
    for text in &said {
        assert!(text.contains("까닭: 차례에 없는 부품: 새 고리"), "{text}");
    }
    assert!(said[1].contains("- 글이 없는 단계: 받침-7"), "{}", said[1]);
}

#[tokio::test]
async fn claude_has_no_tool_that_changes_what_is_done() {
    let site = Site::new().await;
    let tools = site.mcp("tools/list", json!({})).await;
    let mut names: Vec<_> = tools["tools"]
        .as_array()
        .expect("도구")
        .iter()
        .map(|tool| {
            (
                tool["name"].as_str().expect("이름"),
                tool["annotations"]["readOnlyHint"] == json!(true),
            )
        })
        .collect();
    names.sort_unstable();
    assert_eq!(
        names,
        [
            ("answer", false),
            ("notes", true),
            ("now", true),
            ("step", true)
        ]
    );
    let hello = json!({
        "protocolVersion": "2025-06-18",
        "capabilities": {},
        "clientInfo": { "name": "test", "version": "1" },
    });
    let hello = site.mcp("initialize", hello).await;
    let how = hello["instructions"].as_str().expect("쓰는 법");
    assert!(how.contains("https://site.example:8443/api/photo"), "{how}");
    // Claude Code가 읽는 끝
    assert!(how.len() < 2048, "{}바이트", how.len());
}

#[tokio::test]
async fn what_is_wrong_is_refused_with_a_reason() {
    let site = Site::new().await;
    let note = |key: &str, guide: &str, step: &str, text: &str, at: &str| json!({ "key": key, "guide": guide, "step": step, "text": text, "at": at });
    let (long, at) = ("가".repeat(4001), minute(1));
    let wrong = [
        (
            "/api/note",
            note("짧다", GUIDE, STEPS[0], "글", &at),
            "번호",
        ),
        (
            "/api/note",
            note(&key(), GUIDE, "Lid Screw", "글", &at),
            "단계의 이름",
        ),
        (
            "/api/note",
            note(&key(), GUIDE, STEPS[0], &long, &at),
            "너무 길다",
        ),
        (
            "/api/note",
            note(&key(), GUIDE, STEPS[0], "글", "어제"),
            "때",
        ),
        (
            "/api/done",
            json!({ "key": key(), "guide": GUIDE, "at": at,
            "change": { "kind": "done", "step": STEPS[0], "print": "xyz" } }),
            "지문",
        ),
        (
            "/api/here",
            json!({ "guide": GUIDE, "step": "..", "at": at }),
            "단계의 이름",
        ),
    ];
    for (path, body, word) in wrong {
        let (status, why) = site.post(path, &body).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{path} {body}");
        assert!(why.contains(word), "까닭에 '{word}'가 없다: {why}");
    }
    let body = note(&key(), "boxarm/other", STEPS[0], "글", &at);
    let (status, why) = site.post("/api/note", &body).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert!(why.contains("boxarm/boxes"), "{why}");
    let why = site.tool("now", json!({ "guide": "../secret" })).await;
    assert!(why.is_err());
    let state = site.state().await;
    assert!(state.done.is_empty() && state.notes.is_empty() && state.here.is_none());
}

#[tokio::test]
async fn a_clock_that_runs_ahead_does_not_lock_the_state() {
    let site = Site::new().await;
    // 시계가 앞선 화면이 완료했고, 그 뒤 다른 화면이 취소했다
    site.done(done(STEPS[0]), "2099-01-01T00:00:00Z").await;
    let now = time::OffsetDateTime::now_utc();
    let now = now
        .format(&time::format_description::well_known::Rfc3339)
        .expect("때");
    site.done(undone(STEPS[0]), &now).await;
    for door in DOORS {
        assert!(site.done_by(door).await.is_empty(), "{door:?}");
    }
}

#[tokio::test]
async fn everything_is_still_there_after_a_restart() {
    let site = Site::new().await;
    site.done(done(STEPS[0]), &minute(1)).await;
    site.note(STEPS[1], "메모", &minute(2)).await;
    site.here(STEPS[1], &minute(3)).await;
    let answer = json!({ "step": STEPS[1], "question": "물음", "answer": "답", "verdict": "fix" });
    site.tool("answer", answer).await.expect("적기");
    let before = site.state().await;
    let site = site.again().await;
    assert_eq!(site.state().await, before);
    for door in DOORS {
        assert_eq!(site.done_by(door).await, [STEPS[0]], "{door:?}");
        assert_eq!(site.answers_by(door, STEPS[1]).await, ["답"], "{door:?}");
    }
}
