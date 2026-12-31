//! 바로 알리기: 한 화면에서 누른 것이 다른 화면에도 바로 보인다.

use std::fs;

use serde_json::json;
use site_server::types::Event;

use crate::doors::{STEPS, Site, minute};

#[tokio::test]
async fn both_screens_hear_what_one_pressed() {
    let site = Site::new().await;
    let (mut one, mut two) = (site.listen().await, site.listen().await);
    let done = json!({ "kind": "done", "step": STEPS[0], "print": "0000000000000001" });
    site.done(done, &minute(1)).await;
    for ear in [&mut one, &mut two] {
        assert_eq!(ear.state().await.done[0].step, STEPS[0]);
    }
    let answer =
        json!({ "step": STEPS[0], "question": "물음", "answer": "답", "verdict": "right" });
    site.tool("answer", answer).await.expect("적기");
    for ear in [&mut one, &mut two] {
        assert_eq!(ear.state().await.asks[0].answer, "답");
    }
}

#[tokio::test]
async fn a_screen_that_connects_gets_everything_first() {
    let site = Site::new().await;
    site.note(STEPS[2], "먼저 적은 것", &minute(1)).await;
    let mut ear = site.listen().await;
    assert_eq!(ear.state().await.notes[0].text, "먼저 적은 것");
}

#[tokio::test]
async fn a_screen_that_fell_behind_ends_up_with_the_last_state() {
    let site = Site::new().await;
    let mut ear = site.listen().await;
    for i in 0..80 {
        site.note(STEPS[0], &format!("{i}"), &minute(1)).await;
    }
    // 밀려서 놓친 것이 있어도 마지막에 보는 것은 지금 상태다
    let mut heard = 0;
    while ear.state().await.notes[0].text != "79" {
        heard += 1;
    }
    assert!(heard < 80, "놓친 것이 없다");
}

#[tokio::test]
async fn a_new_edition_is_told_and_closing_lets_the_screens_go() {
    let site = Site::new().await;
    let mut ear = site.listen().await;
    site.note(STEPS[0], "글", &minute(1)).await;
    assert_eq!(ear.state().await.notes.len(), 1);
    site.work.close();
    assert_eq!(ear.hear().await, None);

    // 표를 바꿔 끼우는 것은 선반을 옮겨 와서 본다
    let shelf = tempfile::tempdir().expect("임시 폴더");
    let small = concat!(env!("CARGO_MANIFEST_DIR"), "/../fixtures/small/index.json");
    fs::copy(small, shelf.path().join("index.json")).expect("옮기기");
    let site = Site::with_shelf(shelf.path().to_owned()).await;
    let mut ear = site.listen().await;
    let watching = tokio::spawn({
        let work = site.work.clone();
        async move { work.watch().await }
    });
    // 지켜보기가 앞의 것을 먼저 본 뒤에 바꾼다
    tokio::time::sleep(std::time::Duration::from_millis(300)).await;
    let text = fs::read_to_string(small).expect("읽기") + "\n";
    fs::write(shelf.path().join("index.json"), text).expect("새 표");
    assert_eq!(ear.hear().await, Some(Event::Index));
    watching.abort();
}
