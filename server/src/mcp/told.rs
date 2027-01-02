//! Claude에게 보이는 글. 화면이 그림으로 보이는 것을 글로 옮긴다.

use std::fmt::Write as _;

use time::OffsetDateTime;
use time::format_description::well_known::Rfc3339;
use time::macros::{format_description, offset};

use crate::types::{Ask, DesignState, Guide, Mark, Step, Use, UseKind, Verdict};
use crate::work::{Page, Seen, changed, done_of, nth};

/// 붙을 때 알려 주는 쓰는 법. Claude Code는 2 KB까지만 읽는다
pub fn how(photos: &str) -> String {
    format!(
        "로봇 조립 가이드. 사용자는 PC에 가이드를 띄우고 조립하다가, 막히면 폰으로 사진과 물음을 보낸다.
1. 먼저 now로 지금 단계와 맞게 된 모습의 그림을 본다. 다른 단계를 말하면 step으로 본다.
2. 사진을 그 그림과 견준다. 사진으로 알 수 없으면 짐작하지 말고, 어디를 어떻게 찍어 달라고 한 줄로 말한다.
3. 짧게 한국어로 답한다. 첫 줄은 \"맞습니다\"나 \"아닙니다: 다른 곳\", 다음 줄은 지금 할 일 하나.
4. 같은 답을 answer로 적는다. PC의 그 단계에 뜬다. 사진은 먼저 올리고 받은 번호를 photos에 넣는다:
   curl -sS --data-binary @<파일> {photos}
   폰으로 보낸 사진은 ~/.claude/uploads 아래에 있다. 사람, 집 안, 화면, 문서가 찍힌 사진은 올리지 않는다.
완료는 사용자만 화면에서 누른다. 가이드가 틀려 보이면 그렇게 말한다. 고칠 것은 notes에 모여 있고, 설계를 고치면 가이드는 저절로 새로 만들어진다."
    )
}

/// 단계 하나
pub fn step(seen: &Seen, now: OffsetDateTime) -> String {
    let Seen {
        page: Page {
            entry,
            guide,
            state,
        },
        at,
        still,
    } = seen;
    let step = nth(guide, *at);
    let places = places(guide);
    let mut text = Text::default();
    text.line(&format!("{}: {}", places[*at], step.title));
    text.line(&format!(
        "{} ({}/{})의 단계 `{}`, 전체 {}단계 가운데 {}번째",
        guide.title,
        guide.robot,
        guide.guide,
        step.id,
        places.len(),
        at + 1
    ));
    match &state.here {
        Some(here) if here.step == step.id => {
            text.line(&format!("이 단계를 보기 시작한 때: {}", ago(&here.at, now)));
        }
        Some(here) => text.line(&format!(
            "사용자가 지금 보는 단계는 이것이 아니라 {}이다",
            named(guide, &places, &here.step)
        )),
        None => text.line("사용자는 이 가이드를 아직 열지 않았다"),
    }
    if let Some(line) = designed(&entry.state) {
        text.line(&line);
    }
    if !step.todo.is_empty() {
        text.line(&format!("할 일: {}", step.todo));
    }
    if let Some(caution) = &step.caution {
        text.line(&format!("조심: {caution}"));
    }
    if !step.uses.is_empty() {
        let uses: Vec<String> = step.uses.iter().map(used).collect();
        text.line(&format!("이번에 쓰는 것: {}", uses.join(", ")));
    }
    if step.removes {
        text.line("떼는 단계다: 그림의 화살표는 빠져나오는 쪽이다");
    }
    if step.flips {
        text.line("앞 단계에서 손에 든 것을 뒤집어 이어 간다");
    }
    let words: Vec<String> = step.marks.iter().filter_map(marked).collect();
    if !words.is_empty() {
        text.line(&format!("그림의 표: {}", words.join(", ")));
    }
    text.line(&match done_of(state, step) {
        None => "완료: 아직".to_owned(),
        Some(done) if changed(done, step) => format!(
            "완료: {}에 했지만 그 뒤 설계가 바뀌어 다시 봐야 한다",
            when(&done.at)
        ),
        Some(done) => format!("완료: {}", when(&done.at)),
    });
    if let Some(note) = state.notes.iter().find(|note| note.step == step.id) {
        text.line(&format!("사용자의 메모: {}", note.text));
    }
    let asks: Vec<&Ask> = state
        .asks
        .iter()
        .filter(|ask| ask.step == step.id)
        .collect();
    if !asks.is_empty() {
        text.line("이 단계의 지난 물음과 답:");
        for ask in asks {
            text.line(&format!("- {}", asked(ask)));
        }
    }
    let beside = |at: Option<usize>| {
        at.filter(|at| *at < places.len())
            .map(|at| format!("{} {}", places[at], nth(guide, at).title))
    };
    if let Some(before) = beside(at.checked_sub(1)) {
        text.line(&format!("앞 단계: {before}"));
    }
    if let Some(after) = beside(Some(at + 1)) {
        text.line(&format!("다음 단계: {after}"));
    }
    if still.is_none() {
        text.line("그림: 이 판의 단계 그림을 아직 찍지 않았다");
    }
    text.0
}

/// 가이드 하나의 형편과 적어 둔 것 모두
pub fn notes(
    Page {
        entry,
        guide,
        state,
    }: &Page,
) -> String {
    let places = places(guide);
    let did = |step: &Step| done_of(state, step).is_some_and(|done| !changed(done, step));
    let mut text = Text::default();
    text.line(&format!(
        "{} ({}/{}): {}단계 가운데 {}단계 완료",
        guide.title,
        guide.robot,
        guide.guide,
        places.len(),
        guide.steps().filter(|step| did(step)).count()
    ));
    let chapters: Vec<String> = guide
        .chapters
        .iter()
        .map(|chapter| {
            let count = chapter.steps.iter().filter(|step| did(step)).count();
            format!("{} {count} / {}", chapter.title, chapter.steps.len())
        })
        .collect();
    text.line(&format!("장마다 완료: {}", chapters.join(", ")));
    if let Some(here) = &state.here {
        text.line(&format!(
            "마지막으로 본 단계: {} ({})",
            named(guide, &places, &here.step),
            when(&here.at)
        ));
    }
    let other: Vec<String> = guide
        .steps()
        .filter(|step| done_of(state, step).is_some_and(|done| changed(done, step)))
        .map(|step| named(guide, &places, &step.id))
        .collect();
    if !other.is_empty() {
        text.line(&format!(
            "완료한 뒤 설계가 바뀌어 다시 볼 단계: {}",
            other.join(", ")
        ));
    }
    text.line(&format!(
        "이 판의 설계가 바뀐 때: {}",
        when(&entry.now.made_at)
    ));
    if let Some(line) = designed(&entry.state) {
        text.line(&line);
    }
    if !entry.remarks.is_empty() {
        text.line("설계나 가이드의 글에서 손볼 것 (새 판을 만들며 저절로 찾은 것):");
        for remark in &entry.remarks {
            text.line(&format!("- {remark}"));
        }
    }
    if state.notes.is_empty() {
        text.line("메모: 없음");
    } else {
        text.line("메모:");
        for note in &state.notes {
            let place = named(guide, &places, &note.step);
            text.line(&format!("- {place} ({}): {}", when(&note.at), note.text));
        }
    }
    if state.asks.is_empty() {
        text.line("물음과 답: 없음");
    } else {
        text.line("물음과 답:");
        for ask in &state.asks {
            let place = named(guide, &places, &ask.step);
            text.line(&format!("- {place} {}", asked(ask)));
        }
    }
    text.0
}

/// 한 줄씩 쌓는 글
#[derive(Default)]
struct Text(String);

impl Text {
    fn line(&mut self, line: &str) {
        if !self.0.is_empty() {
            self.0.push('\n');
        }
        self.0.push_str(line);
    }
}

/// 단계마다 화면이 부르는 자리: "받침 3 / 24"
fn places(guide: &Guide) -> Vec<String> {
    let place = |title: &str, nth, count| format!("{title} {nth} / {count}");
    guide
        .chapters
        .iter()
        .flat_map(|chapter| {
            let count = chapter.steps.len();
            (1..=count).map(move |nth| place(&chapter.title, nth, count))
        })
        .collect()
}

/// 단계를 자리와 이름으로 부른다. 새 판에서 없어진 단계도 적힌 것은 남아 있다
fn named(guide: &Guide, places: &[String], id: &str) -> String {
    match guide.steps().position(|step| step.id == id) {
        Some(at) => format!("{} (`{id}`)", places[at]),
        None => format!("`{id}` (지금 판에는 없다)"),
    }
}

fn used(using: &Use) -> String {
    let mut text = using.name.clone();
    if let Some(spec) = &using.spec {
        write!(text, " {spec}").expect("글에 쓴다");
    }
    // 공구는 세지 않는다
    if using.kind != UseKind::Tool && using.count > 0 {
        write!(text, " {}개", using.count).expect("글에 쓴다");
    }
    text
}

fn marked(mark: &Mark) -> Option<String> {
    match mark {
        Mark::Push { .. } => None,
        Mark::Avoid { .. } => Some("누르면 안 되는 자리".to_owned()),
        Mark::Hold { text, .. }
        | Mark::Word { text }
        | Mark::To { text, .. }
        | Mark::Span { text, .. } => Some(format!("\"{text}\"")),
    }
}

fn asked(ask: &Ask) -> String {
    let verdict = match ask.verdict {
        Verdict::Right => "맞음",
        Verdict::Fix => "고칠 것 있음",
        Verdict::LookMore => "더 봐야 함",
    };
    let photos = if ask.photos.is_empty() {
        String::new()
    } else {
        format!(", 사진 {}장", ask.photos.len())
    };
    let (question, answer) = (&ask.question, &ask.answer);
    format!(
        "({}{photos}) 물음: {question} / 답({verdict}): {answer}",
        when(&ask.at)
    )
}

/// 지금 판이 설계와 같지 않으면 그렇다고 말한다
fn designed(state: &DesignState) -> Option<String> {
    match state {
        DesignState::Same => None,
        DesignState::Making => Some(
            "설계가 바뀌어 새 판을 만드는 중이다. 지금 보이는 것은 앞 설계의 것이다".to_owned(),
        ),
        DesignState::Differs { reason } => {
            Some(format!("이 가이드는 지금 설계와 다르다. 까닭: {reason}"))
        }
    }
}

/// 때를 우리나라 시각으로. 서버의 시계는 UTC로 돈다
fn when(at: &str) -> String {
    let form = format_description!("[month padding:none]월 [day padding:none]일 [hour]:[minute]");
    OffsetDateTime::parse(at, &Rfc3339)
        .ok()
        .and_then(|at| at.to_offset(offset!(+9)).format(form).ok())
        .unwrap_or_else(|| at.to_owned())
}

fn ago(at: &str, now: OffsetDateTime) -> String {
    let Ok(then) = OffsetDateTime::parse(at, &Rfc3339) else {
        return at.to_owned();
    };
    let minutes = (now - then).whole_minutes();
    let ago = match minutes {
        ..1 => "방금".to_owned(),
        1..60 => format!("{minutes}분 전"),
        60..1440 => format!("{}시간 전", minutes / 60),
        _ => format!("{}일 전", minutes / 1440),
    };
    format!("{} ({ago})", when(at))
}
