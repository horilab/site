//! 저장. SQL은 여기에만 있다 (구조 검사가 막는다).
//!
//! 무엇을 받고 무엇을 막는지는 `work`가 정하고, 여기는 적고 읽기만 한다. 지금 상태는 쌓인 줄에서 화면에서 누른
//! 때(`at`)가 가장 나중인 것이다: 서버가 멈춘 동안 누른 것이 늦게 와도 그 뒤에 누른 것을 덮지 않는다.

use std::time::Duration;

use sqlx::PgPool;
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use time::OffsetDateTime;
use time::format_description::well_known::Rfc3339;

use crate::types::{Ask, Done, DoneChange, DoneKind, GuideState, Here, Note, NoteChange, Verdict};

/// DB 연결 수의 끝. 화면 몇과 Claude 하나가 쓴다
const CONNECTIONS: u32 = 4;
/// 연결이 비기를 기다리는 시간과 SQL 하나가 도는 시간의 끝
const WAIT: Duration = Duration::from_secs(3);
const LONGEST: &str = "5s";

pub struct Store(PgPool);

/// DB가 답하지 않거나 거절했다. 나중에 다시 하면 된다
#[derive(Debug)]
pub struct Down(pub String);

impl From<sqlx::Error> for Down {
    fn from(error: sqlx::Error) -> Self {
        Self(error.to_string())
    }
}

/// 마지막으로 보던 자리
pub struct Latest {
    pub guide: String,
    pub step: String,
}

/// 새로 적을 물음과 답
pub struct NewAsk<'a> {
    pub guide: &'a str,
    pub step: &'a str,
    pub question: &'a str,
    pub answer: &'a str,
    pub verdict: Verdict,
    pub photos: &'a [i64],
}

/// 폴더에 둔 사진 파일 하나
pub struct PhotoFile {
    /// 내용의 지문이자 파일 이름
    pub sha: String,
    pub kind: String,
}

/// 새로 적을 사진
pub struct NewPhoto<'a> {
    pub sha: &'a str,
    pub kind: &'a str,
    pub width: i32,
    pub height: i32,
    pub bytes: i32,
}

impl Store {
    /// DB에 붙고, 표를 이 판의 꼴로 맞춘다
    pub async fn open(url: &str) -> Result<Self, Down> {
        let options: PgConnectOptions = url.parse()?;
        let options = options
            .application_name("site")
            .options([("statement_timeout", LONGEST)]);
        let pool = PgPoolOptions::new()
            .max_connections(CONNECTIONS)
            .acquire_timeout(WAIT)
            .connect_with(options)
            .await?;
        sqlx::migrate!()
            .run(&pool)
            .await
            .map_err(|e| Down(e.to_string()))?;
        Ok(Self(pool))
    }

    pub async fn ping(&self) -> Result<(), Down> {
        sqlx::query!("SELECT 1 AS one").fetch_one(&self.0).await?;
        Ok(())
    }

    /// 적힌 것이 있는 가이드 전부
    pub async fn guides(&self) -> Result<Vec<String>, Down> {
        let guides = sqlx::query_scalar!(
            r#"SELECT guide AS "guide!" FROM here UNION SELECT guide FROM done_log
               UNION SELECT guide FROM note_log UNION SELECT guide FROM ask_log ORDER BY 1"#
        )
        .fetch_all(&self.0)
        .await?;
        Ok(guides)
    }

    /// 마지막으로 보던 가이드와 단계
    pub async fn latest(&self) -> Result<Option<Latest>, Down> {
        let latest = sqlx::query_as!(
            Latest,
            "SELECT guide, step FROM here ORDER BY at DESC LIMIT 1"
        )
        .fetch_optional(&self.0)
        .await?;
        Ok(latest)
    }

    /// 가이드 하나에 적힌 것 전부
    pub async fn state(&self, guide: &str) -> Result<GuideState, Down> {
        let done = sqlx::query!(
            r#"SELECT step AS "step!", print AS "print!", at FROM (
                 SELECT DISTINCT ON (step) id, step, what, print, at FROM done_log AS one
                 WHERE guide = $1 AND what <> 'restart' AND NOT EXISTS (
                   SELECT FROM done_log AS again
                   WHERE again.guide = $1 AND again.what = 'restart' AND (again.at, again.id) > (one.at, one.id)
                 )
                 ORDER BY step, at DESC, id DESC
               ) AS last WHERE what = 'done' ORDER BY at, id"#,
            guide
        )
        .fetch_all(&self.0)
        .await?;
        let here = sqlx::query!("SELECT step, at FROM here WHERE guide = $1", guide)
            .fetch_optional(&self.0)
            .await?;
        let notes = sqlx::query!(
            r#"SELECT step AS "step!", body AS "body!", at AS "at!" FROM (
                 SELECT DISTINCT ON (step) id, step, body, at FROM note_log
                 WHERE guide = $1 ORDER BY step, at DESC, id DESC
               ) AS last WHERE body <> '' ORDER BY at, id"#,
            guide
        )
        .fetch_all(&self.0)
        .await?;
        let asks = sqlx::query!(
            "SELECT id, step, question, answer, verdict, photos, at FROM ask_log WHERE guide = $1 ORDER BY id",
            guide
        )
        .fetch_all(&self.0)
        .await?;
        Ok(GuideState {
            done: done
                .into_iter()
                .map(|row| Done {
                    step: row.step,
                    print: row.print,
                    at: stamp(row.at),
                })
                .collect(),
            here: here.map(|row| Here {
                step: row.step,
                at: stamp(row.at),
            }),
            notes: notes
                .into_iter()
                .map(|row| Note {
                    step: row.step,
                    text: row.body,
                    at: stamp(row.at),
                })
                .collect(),
            asks: asks
                .into_iter()
                .map(|row| Ask {
                    id: row.id,
                    step: row.step,
                    question: row.question,
                    answer: row.answer,
                    verdict: verdict(&row.verdict),
                    photos: row.photos,
                    at: stamp(row.at),
                })
                .collect(),
        })
    }

    /// 완료를 바꾼 것을 쌓는다. 같은 번호가 또 오면 적지 않는다
    pub async fn done(&self, change: &DoneChange, at: OffsetDateTime) -> Result<(), Down> {
        let (what, step, print) = match &change.change {
            DoneKind::Done { step, print } => ("done", Some(step), Some(print)),
            DoneKind::Undone { step } => ("undone", Some(step), None),
            DoneKind::Restart => ("restart", None, None),
        };
        sqlx::query!(
            "INSERT INTO done_log (key, guide, what, step, print, at) VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (key) DO NOTHING",
            change.key,
            change.guide,
            what,
            step,
            print,
            at
        )
        .execute(&self.0)
        .await?;
        Ok(())
    }

    /// 메모를 쌓는다. 같은 번호가 또 오면 적지 않는다
    pub async fn note(&self, change: &NoteChange, at: OffsetDateTime) -> Result<(), Down> {
        sqlx::query!(
            "INSERT INTO note_log (key, guide, step, body, at) VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (key) DO NOTHING",
            change.key,
            change.guide,
            change.step,
            change.text,
            at
        )
        .execute(&self.0)
        .await?;
        Ok(())
    }

    /// 보는 단계를 바꾼다. 더 나중에 넘긴 것이 이미 적혀 있으면 그대로 둔다. 바뀌었으면 참
    pub async fn here(&self, guide: &str, step: &str, at: OffsetDateTime) -> Result<bool, Down> {
        let changed = sqlx::query!(
            "INSERT INTO here (guide, step, at) VALUES ($1, $2, $3)
             ON CONFLICT (guide) DO UPDATE SET step = EXCLUDED.step, at = EXCLUDED.at
             WHERE here.at < EXCLUDED.at",
            guide,
            step,
            at
        )
        .execute(&self.0)
        .await?;
        Ok(changed.rows_affected() > 0)
    }

    /// 이 때 뒤에 적힌 똑같은 물음과 답
    pub async fn asked(
        &self,
        new: &NewAsk<'_>,
        since: OffsetDateTime,
    ) -> Result<Option<i64>, Down> {
        let id = sqlx::query_scalar!(
            "SELECT id FROM ask_log
             WHERE guide = $1 AND step = $2 AND question = $3 AND answer = $4 AND at > $5
             ORDER BY id DESC LIMIT 1",
            new.guide,
            new.step,
            new.question,
            new.answer,
            since
        )
        .fetch_optional(&self.0)
        .await?;
        Ok(id)
    }

    pub async fn ask(&self, new: &NewAsk<'_>) -> Result<i64, Down> {
        let id = sqlx::query_scalar!(
            "INSERT INTO ask_log (guide, step, question, answer, verdict, photos)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
            new.guide,
            new.step,
            new.question,
            new.answer,
            verdict_name(new.verdict),
            new.photos
        )
        .fetch_one(&self.0)
        .await?;
        Ok(id)
    }

    /// 사진을 적고 번호를 준다. 같은 사진이면 앞의 번호다
    pub async fn photo(&self, new: &NewPhoto<'_>) -> Result<i64, Down> {
        let id = sqlx::query_scalar!(
            "INSERT INTO photo (sha, kind, width, height, bytes) VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (sha) DO UPDATE SET sha = EXCLUDED.sha RETURNING id",
            new.sha,
            new.kind,
            new.width,
            new.height,
            new.bytes
        )
        .fetch_one(&self.0)
        .await?;
        Ok(id)
    }

    pub async fn photo_file(&self, id: i64) -> Result<Option<PhotoFile>, Down> {
        let file = sqlx::query_as!(PhotoFile, "SELECT sha, kind FROM photo WHERE id = $1", id)
            .fetch_optional(&self.0)
            .await?;
        Ok(file)
    }
}

/// 때를 글로 (RFC 3339, UTC)
pub fn stamp(at: OffsetDateTime) -> String {
    at.format(&Rfc3339).expect("때를 글로 쓴다")
}

fn verdict_name(verdict: Verdict) -> &'static str {
    match verdict {
        Verdict::Right => "right",
        Verdict::Fix => "fix",
        Verdict::LookMore => "look_more",
    }
}

/// 표가 셋만 받으므로 모르는 이름은 없다
fn verdict(name: &str) -> Verdict {
    match name {
        "right" => Verdict::Right,
        "fix" => Verdict::Fix,
        _ => Verdict::LookMore,
    }
}
