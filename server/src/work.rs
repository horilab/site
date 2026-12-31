//! 할 일과 규칙. 화면의 문과 Claude의 문이 같은 함수를 부르므로 둘이 보는 것과 지키는 것이 늘 같다.
//!
//! - 적는 것은 화면이 붙인 번호로 한 번만 적힌다. 때는 누른 때이고, 앞날이 적혀 있으면 지금으로 본다.
//! - 적고 나면 그 가이드의 전체 상태를 열려 있는 화면에 알린다. 적기, 읽기, 알리기를 한 줄로 세워 옛 상태가 새 상태를
//!   덮지 않는다.
//! - 완료는 사람만 바꾼다: `mcp`에는 `done`을 부르는 도구가 없다.

use std::collections::VecDeque;
use std::fmt;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, SystemTime};

use time::OffsetDateTime;
use time::format_description::well_known::Rfc3339;
use tokio::sync::{Mutex, OwnedSemaphorePermit, Semaphore};
use tokio::time::timeout;
use tokio::{fs, task};

use crate::bundle::rule::{is_name, is_print};
use crate::bundle::{self, Fault, guide, shelf};
use crate::live::{Heard, Listener, Live};
use crate::photo::{self, Kind};
use crate::store::{Down, NewAsk, NewPhoto, Store};
use crate::types::{
    Ask, Done, DoneChange, DoneKind, Event, Guide, GuideEntry, GuideState, Health, HereChange,
    Index, NoteChange, PhotoKept, Step, Verdict,
};

/// 메모, 물음, 답 하나의 끝 [글자]
pub const TEXT_LIMIT: usize = 4000;
/// 물음 하나에 붙는 사진의 끝
const PHOTOS_LIMIT: usize = 8;
/// 같은 물음과 답이 이 안에 또 오면 한 번만 적는다: Claude는 답을 못 받으면 다시 부른다
const SAME_ASK: Duration = Duration::from_secs(10 * 60);
/// 알림을 듣는 화면의 끝
const SCREENS: usize = 64;
/// 사진 한 장이 다 오기를 기다리는 끝. 기다리는 동안 다른 사진은 줄을 선다
const PHOTO_WAIT: Duration = Duration::from_secs(60);
/// 묶음의 표가 바뀌었는지 보는 사이
const LOOK_AGAIN: Duration = Duration::from_secs(3);

/// 왜 안 되나
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum No {
    /// 보낸 것이 잘못됐다. 다시 보내도 같다
    Wrong(String),
    /// 그런 것이 없다
    Missing(String),
    /// 저장이나 묶음에 닿지 않는다. 나중에 다시 하면 된다
    Down(String),
}

impl fmt::Display for No {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Wrong(why) | Self::Missing(why) | Self::Down(why) => f.write_str(why),
        }
    }
}

impl From<Down> for No {
    fn from(Down(why): Down) -> Self {
        Self::Down(format!("저장에 닿지 않는다: {why}"))
    }
}

/// 묶음과 사진이 있는 폴더
#[derive(Debug, Clone)]
pub struct Folders {
    /// 묶음의 선반 (읽기만)
    pub bundles: PathBuf,
    /// 단계마다 정지 그림 (읽기만). `<로봇>/<가이드>/<지문>/<단계>.webp`
    pub stills: PathBuf,
    /// 받은 사진
    pub photos: PathBuf,
}

pub struct Work {
    store: Store,
    folders: Folders,
    live: Live,
    /// 적기, 읽기, 알리기를 한 줄로 세운다
    turn: Mutex<()>,
    seats: Arc<Semaphore>,
    photo_seat: Semaphore,
}

/// 가이드 하나와 거기에 적힌 것
pub struct Page {
    /// 표에 적힌 것: 지금 판과, 설계와 견준 상태
    pub entry: GuideEntry,
    pub guide: Guide,
    pub state: GuideState,
}

/// 단계 하나를 보는 데 드는 것 모두
pub struct Seen {
    pub page: Page,
    /// 몇 번째 단계 (0부터, 가이드 전체에서)
    pub at: usize,
    /// 그 단계의 정지 그림 (WebP). 아직 찍지 않았으면 없다
    pub still: Option<Vec<u8>>,
}

/// Claude가 적는 물음과 답
pub struct Answer {
    /// 비우면 마지막으로 보던 가이드
    pub guide: Option<String>,
    pub step: String,
    pub question: String,
    pub answer: String,
    pub verdict: Verdict,
    pub photos: Vec<i64>,
}

/// 받아 둔 사진 파일
pub struct PhotoBytes {
    pub kind: String,
    pub bytes: Vec<u8>,
}

impl Work {
    pub fn new(store: Store, folders: Folders) -> Self {
        Self {
            store,
            folders,
            live: Live::default(),
            turn: Mutex::default(),
            seats: Arc::new(Semaphore::new(SCREENS)),
            photo_seat: Semaphore::new(1),
        }
    }

    // 화면이 적는 것

    /// 완료를 바꾼다
    pub async fn done(&self, change: &DoneChange) -> Result<(), No> {
        let at = moment(&change.at)?;
        key(&change.key)?;
        self.known(&change.guide).await?;
        if let DoneKind::Done { step, .. } | DoneKind::Undone { step } = &change.change {
            step_name(step)?;
        }
        if let DoneKind::Done { print, .. } = &change.change
            && !is_print(print)
        {
            return Err(No::Wrong(format!(
                "단계의 지문 '{print}'이 16진수 열여섯 자리가 아니다"
            )));
        }
        let turn = self.turn.lock().await;
        self.store.done(change, at).await?;
        self.tell(&change.guide, turn).await
    }

    /// 보는 단계를 바꾼다
    pub async fn here(&self, change: &HereChange) -> Result<(), No> {
        let at = moment(&change.at)?;
        step_name(&change.step)?;
        self.known(&change.guide).await?;
        let turn = self.turn.lock().await;
        if self.store.here(&change.guide, &change.step, at).await? {
            self.tell(&change.guide, turn).await?;
        }
        Ok(())
    }

    /// 메모를 적는다
    pub async fn note(&self, change: &NoteChange) -> Result<(), No> {
        let at = moment(&change.at)?;
        key(&change.key)?;
        step_name(&change.step)?;
        short("메모", &change.text)?;
        self.known(&change.guide).await?;
        let turn = self.turn.lock().await;
        self.store.note(change, at).await?;
        self.tell(&change.guide, turn).await
    }

    // Claude가 적는 것

    /// 물음과 답을 그 단계에 적는다
    pub async fn answer(&self, new: &Answer) -> Result<Ask, No> {
        for (what, text) in [("물음", &new.question), ("답", &new.answer)] {
            if text.trim().is_empty() {
                return Err(No::Wrong(format!("{what}이 비었다")));
            }
            short(what, text)?;
        }
        if new.photos.len() > PHOTOS_LIMIT {
            return Err(No::Wrong(format!("사진은 {PHOTOS_LIMIT}장까지 붙인다")));
        }
        for id in &new.photos {
            if self.store.photo_file(*id).await?.is_none() {
                return Err(No::Missing(format!(
                    "{id}번 사진이 없다: 먼저 올리고 받은 번호를 쓴다"
                )));
            }
        }
        let (key, _, guide) = self.guide(new.guide.as_deref()).await?;
        let at = place(&guide, &new.step)?;
        let step = nth(&guide, at).id.clone();
        let row = NewAsk {
            guide: &key,
            step: &step,
            question: new.question.trim(),
            answer: new.answer.trim(),
            verdict: new.verdict,
            photos: &new.photos,
        };
        let turn = self.turn.lock().await;
        let id = match self
            .store
            .asked(&row, OffsetDateTime::now_utc() - SAME_ASK)
            .await?
        {
            Some(id) => id,
            None => self.store.ask(&row).await?,
        };
        let state = self.store.state(&key).await?;
        let ask = state.asks.iter().find(|ask| ask.id == id).cloned();
        self.live.tell(Event::State { guide: key, state });
        drop(turn);
        ask.ok_or_else(|| No::Down("방금 적은 답을 읽지 못했다".to_owned()))
    }

    // 읽는 것

    /// 가이드 하나에 적힌 것 전부
    pub async fn state(&self, guide: &str) -> Result<GuideState, No> {
        self.known(guide).await?;
        Ok(self.store.state(guide).await?)
    }

    /// 가이드 하나와 적힌 것. 이름을 비우면 마지막으로 보던 것
    pub async fn page(&self, guide: Option<&str>) -> Result<Page, No> {
        let (key, entry, guide) = self.guide(guide).await?;
        let state = self.store.state(&key).await?;
        Ok(Page {
            entry,
            guide,
            state,
        })
    }

    /// 단계 하나. `step`을 비우면 지금 보는 단계다
    pub async fn seen(&self, guide: Option<&str>, step: Option<&str>) -> Result<Seen, No> {
        let (key, entry, guide) = self.guide(guide).await?;
        let state = self.store.state(&key).await?;
        let at = match (step, &state.here) {
            (Some(step), _) => place(&guide, step)?,
            // 보던 단계가 새 판에서 없어졌으면 아직 안 한 첫 단계다 (화면의 "이어서 하기"와 같다)
            (None, Some(here)) => guide
                .steps()
                .position(|step| step.id == here.step)
                .unwrap_or_else(|| first_left(&guide, &state)),
            (None, None) => {
                return Err(No::Missing(format!(
                    "아직 열지 않은 가이드다: {}. PC에서 가이드를 열고 단계에 2초 넘게 머물면 보인다",
                    guide.title
                )));
            }
        };
        let still = self
            .still(&key, &entry.now.print, &nth(&guide, at).id)
            .await;
        let page = Page {
            entry,
            guide,
            state,
        };
        Ok(Seen { page, at, still })
    }

    /// 괜찮은가
    pub async fn health(&self) -> Health {
        Health {
            version: env!("CARGO_PKG_VERSION").to_owned(),
            database: self.store.ping().await.is_ok(),
            bundles: self.index().await.is_ok(),
        }
    }

    // 사진

    /// 사진에서 그림이 아닌 것을 떼고 둔다
    pub async fn photo(
        &self,
        coming: impl Future<Output = Result<Vec<u8>, No>>,
    ) -> Result<PhotoKept, No> {
        // 한 장씩 받는다: 큰 사진 여럿을 한꺼번에 들면 메모리의 상한을 넘는다
        let _seat = self.photo_seat.acquire().await;
        let data = timeout(PHOTO_WAIT, coming)
            .await
            .map_err(|_| No::Wrong("사진이 끝까지 오지 않았다".to_owned()))??;
        let clean = task::spawn_blocking(move || photo::clean(&data))
            .await
            .map_err(|e| No::Down(e.to_string()))?
            .map_err(|why| No::Wrong(why.to_owned()))?;
        let sha = bundle::sum(&clean.bytes);
        let side = |side: u32| i32::try_from(side).unwrap_or(i32::MAX);
        let row = NewPhoto {
            sha: &sha,
            kind: clean.kind.name(),
            width: side(clean.width),
            height: side(clean.height),
            bytes: i32::try_from(clean.bytes.len()).unwrap_or(i32::MAX),
        };
        // 다 쓴 뒤 이름을 바꾸고, 파일이 있을 때만 적는다: 적힌 번호의 파일은 늘 있다
        let _turn = self.turn.lock().await;
        let path = self.photo_path(&sha, clean.kind.name());
        let fresh = path.with_extension("new");
        let kept = async {
            fs::write(&fresh, &clean.bytes).await?;
            fs::rename(&fresh, &path).await
        };
        kept.await
            .map_err(|e| No::Down(format!("사진을 두지 못했다: {e}")))?;
        let id = self.store.photo(&row).await?;
        Ok(PhotoKept { id })
    }

    pub async fn photo_bytes(&self, id: i64) -> Result<PhotoBytes, No> {
        let missing = || No::Missing(format!("{id}번 사진이 없다"));
        let file = self.store.photo_file(id).await?.ok_or_else(missing)?;
        let bytes = fs::read(self.photo_path(&file.sha, &file.kind))
            .await
            .map_err(|_| missing())?;
        Ok(PhotoBytes {
            kind: file.kind,
            bytes,
        })
    }

    fn photo_path(&self, sha: &str, kind: &str) -> PathBuf {
        let end = if kind == Kind::Jpeg.name() {
            "jpg"
        } else {
            kind
        };
        self.folders.photos.join(format!("{sha}.{end}"))
    }

    // 바로 알리기

    /// 화면 하나가 듣기 시작한다. 적힌 것이 있는 가이드의 전체 상태가 먼저 온다
    pub async fn listen(self: &Arc<Self>) -> Result<Listening, No> {
        let seat = Arc::clone(&self.seats)
            .try_acquire_owned()
            .map_err(|_| No::Down("열려 있는 화면이 너무 많다".to_owned()))?;
        let mut listening = Listening {
            later: self.live.listen(),
            first: VecDeque::new(),
            work: Arc::clone(self),
            _seat: seat,
        };
        listening.again().await?;
        Ok(listening)
    }

    /// 묶음의 표가 바뀌면 알린다. 서버가 도는 동안 돈다
    pub async fn watch(&self) {
        let path = self.folders.bundles.join(shelf::INDEX_FILE);
        let mut before = age(&path).await;
        loop {
            tokio::time::sleep(LOOK_AGAIN).await;
            let now = age(&path).await;
            if now.is_some() && now != before {
                before = now;
                self.live.tell(Event::Index);
            }
        }
    }

    /// 열려 있는 알림을 모두 끊는다. 서버를 끌 때 부른다
    pub fn close(&self) {
        self.live.close();
    }

    /// 가이드 하나의 지금 상태를 알린다. 차례(turn)를 쥔 채 읽고 알린다
    async fn tell(&self, guide: &str, turn: tokio::sync::MutexGuard<'_, ()>) -> Result<(), No> {
        let state = self.store.state(guide).await?;
        self.live.tell(Event::State {
            guide: guide.to_owned(),
            state,
        });
        drop(turn);
        Ok(())
    }

    // 묶음

    async fn index(&self) -> Result<Index, No> {
        let folder = self.folders.bundles.clone();
        read(move || shelf::load(&folder)).await
    }

    /// 선반에 있는 가이드의 이름인가
    async fn known(&self, guide: &str) -> Result<(), No> {
        find(&self.index().await?, guide).map(|_| ())
    }

    /// 가이드의 이름(`<로봇>/<가이드>`), 표에 적힌 것, 지금 판. 이름을 비우면 마지막으로 보던 것이고, 본 적이 없으면 선반의
    /// 첫 가이드다
    async fn guide(&self, name: Option<&str>) -> Result<(String, GuideEntry, Guide), No> {
        let index = self.index().await?;
        let latest = match name {
            Some(_) => None,
            None => self.store.latest().await?.map(|latest| latest.guide),
        };
        let name = match (name, latest) {
            (Some(name), _) => name.to_owned(),
            (None, Some(latest)) if find(&index, &latest).is_ok() => latest,
            (None, _) => first_guide(&index)
                .ok_or_else(|| No::Missing("조립 가이드가 하나도 없다".to_owned()))?,
        };
        let entry = find(&index, &name)?.clone();
        let folder = self.folders.bundles.join(&name).join(&entry.now.print);
        let guide = read(move || guide::load(&folder)).await?;
        Ok((name, entry, guide))
    }

    async fn still(&self, guide: &str, print: &str, step: &str) -> Option<Vec<u8>> {
        let folder = self.folders.stills.join(guide).join(print);
        fs::read(folder.join(format!("{step}.webp"))).await.ok()
    }
}

/// 듣는 화면 하나
pub struct Listening {
    later: Listener,
    first: VecDeque<Event>,
    work: Arc<Work>,
    _seat: OwnedSemaphorePermit,
}

impl Listening {
    /// 다음에 알릴 것. 서버가 닫히면 없다
    pub async fn next(&mut self) -> Option<Event> {
        loop {
            if let Some(event) = self.first.pop_front() {
                return Some(event);
            }
            match self.later.next().await {
                Heard::Event(event) => return Some(*event),
                // 놓친 것이 있으면 전체 상태부터 다시 준다. 저장이 닿지 않으면 끊어서 화면이 다시 붙게 한다
                Heard::Missed => self.again().await.ok()?,
                Heard::Closed => return None,
            }
        }
    }

    async fn again(&mut self) -> Result<(), No> {
        // 차례를 쥐고 읽는다: 읽는 사이에 바뀐 것은 이 뒤에 온다
        let work = Arc::clone(&self.work);
        let _turn = work.turn.lock().await;
        self.later = work.live.listen();
        for guide in work.store.guides().await? {
            let state = work.store.state(&guide).await?;
            self.first.push_back(Event::State { guide, state });
        }
        Ok(())
    }
}

/// 파일을 읽는 일은 다른 줄에서 한다
async fn read<T: Send + 'static>(
    load: impl FnOnce() -> Result<T, Fault> + Send + 'static,
) -> Result<T, No> {
    task::spawn_blocking(load)
        .await
        .map_err(|e| No::Down(e.to_string()))?
        .map_err(|fault| No::Down(format!("묶음을 읽지 못했다: {fault}")))
}

async fn age(path: &Path) -> Option<(SystemTime, u64)> {
    let found = fs::metadata(path).await.ok()?;
    Some((found.modified().ok()?, found.len()))
}

/// 선반에서 가이드를 찾는다
fn find<'a>(index: &'a Index, name: &str) -> Result<&'a GuideEntry, No> {
    let guides = || {
        index.robots.iter().flat_map(|robot| {
            let name = move |id| format!("{}/{id}", robot.id);
            robot
                .guides
                .iter()
                .map(move |guide| (name(&guide.id), guide))
        })
    };
    guides()
        .find(|(known, _)| known == name)
        .map(|(_, guide)| guide)
        .ok_or_else(|| {
            let known: Vec<String> = guides().map(|(known, _)| known).collect();
            No::Missing(format!(
                "'{name}' 가이드가 없다. 있는 것: {}",
                known.join(", ")
            ))
        })
}

fn first_guide(index: &Index) -> Option<String> {
    index.robots.iter().find_map(|robot| {
        let guide = robot.guides.first()?;
        Some(format!("{}/{}", robot.id, guide.id))
    })
}

/// 단계를 찾는다: 이름(`shoulder-bearing`), 장과 번호(`받침 3`), 전체에서의 번호(`13`)
fn place(guide: &Guide, text: &str) -> Result<usize, No> {
    let text = text.trim();
    let count = guide.steps().count();
    if let Some(at) = guide.steps().position(|step| step.id == text) {
        return Ok(at);
    }
    if let Some(at) = text.parse().ok().filter(|n| (1..=count).contains(n)) {
        return Ok(at - 1);
    }
    let mut before = 0;
    for chapter in &guide.chapters {
        let nth = text
            .strip_prefix(chapter.title.as_str())
            .and_then(|rest| rest.trim_matches([' ', '-', '단', '계']).parse().ok())
            .filter(|n| (1..=chapter.steps.len()).contains(n));
        if let Some(nth) = nth {
            return Ok(before + nth - 1);
        }
        before += chapter.steps.len();
    }
    let chapters: Vec<String> = guide
        .chapters
        .iter()
        .map(|chapter| format!("{} 1 ~ {}", chapter.title, chapter.steps.len()))
        .collect();
    Err(No::Missing(format!(
        "'{text}' 단계가 없다. 단계의 이름이나 장과 번호로 적는다: {}",
        chapters.join(", ")
    )))
}

/// 아직 안 한 첫 단계. 다 했으면 마지막 단계
fn first_left(guide: &Guide, state: &GuideState) -> usize {
    guide
        .steps()
        .position(|step| done_of(state, step).is_none_or(|done| changed(done, step)))
        .unwrap_or_else(|| guide.steps().count().saturating_sub(1))
}

/// 이 단계를 완료한 기록
pub fn done_of<'a>(state: &'a GuideState, step: &Step) -> Option<&'a Done> {
    state.done.iter().find(|done| done.step == step.id)
}

/// 완료한 뒤 설계가 바뀌어 하는 일이 달라졌나. 다시 볼 단계이고, 한 것으로 세지 않는다
pub fn changed(done: &Done, step: &Step) -> bool {
    done.print != step.print
}

/// `at`은 이 가이드에서 찾은 자리다
pub fn nth(guide: &Guide, at: usize) -> &Step {
    guide.steps().nth(at).expect("가이드에서 찾은 자리")
}

fn moment(text: &str) -> Result<OffsetDateTime, No> {
    let at = OffsetDateTime::parse(text, &Rfc3339)
        .map_err(|_| No::Wrong(format!("때 '{text}'를 읽지 못했다 (RFC 3339)")))?;
    Ok(at.min(OffsetDateTime::now_utc()))
}

fn key(key: &str) -> Result<(), No> {
    let fits = (8..=64).contains(&key.len())
        && key.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
    if fits {
        Ok(())
    } else {
        Err(No::Wrong(
            "번호(key)는 영어와 숫자 8 ~ 64자다 (UUID)".to_owned(),
        ))
    }
}

/// 이 판에 있는 단계인지는 보지 않는다: 설계가 바뀌는 사이에 누른 것도 남긴다
fn step_name(step: &str) -> Result<(), No> {
    if is_name(step) && step.len() <= 80 {
        Ok(())
    } else {
        Err(No::Wrong(format!("'{step}'는 단계의 이름이 아니다")))
    }
}

fn short(what: &str, text: &str) -> Result<(), No> {
    let length = text.chars().count();
    if length <= TEXT_LIMIT {
        Ok(())
    } else {
        Err(No::Wrong(format!(
            "{what}이 너무 길다: {length}자 ({TEXT_LIMIT}자까지)"
        )))
    }
}
