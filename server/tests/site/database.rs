//! 시험에 쓰는 PostgreSQL. 화면 쪽 도구(tools/src/postgres.ts)와 같은 컨테이너를 쓰고, 30분 동안 아무도 쓰지 않으면 스스로 끝난다.

use std::process::{self, Command};
use std::sync::OnceLock;
use std::sync::atomic::{AtomicU32, Ordering};
use std::thread::sleep;
use std::time::Duration;

use sqlx::{AssertSqlSafe, Connection, PgConnection};

const NAME: &str = "site-test-db";
/// tools/src/postgres.ts의 RUN과 같다
const RUN: [&str; 11] = [
    "run",
    "--detach",
    "--rm",
    "--name=site-test-db",
    "--publish=127.0.0.1::5432",
    "--tmpfs=/var/lib/postgresql",
    "--env=POSTGRES_HOST_AUTH_METHOD=trust",
    "postgres:18.7-alpine",
    "sh",
    "-c",
    "touch /tmp/used
docker-entrypoint.sh postgres -cfsync=off -cmax_connections=400 &
while [ $(($(date +%s) - $(stat -c %Y /tmp/used))) -lt 1800 ]; do sleep 5; done",
];

/// 빈 데이터베이스를 새로 만들고 주소를 준다
pub async fn fresh() -> String {
    static PORT: OnceLock<String> = OnceLock::new();
    static COUNT: AtomicU32 = AtomicU32::new(0);
    let port = PORT.get_or_init(up);
    let at = |name: &str| format!("postgres://postgres@127.0.0.1:{port}/{name}");
    let count = COUNT.fetch_add(1, Ordering::Relaxed);
    let now = time::OffsetDateTime::now_utc().unix_timestamp_nanos();
    let name = format!("rust_{}_{count}_{now}", process::id());
    let mut connection = PgConnection::connect(&at("postgres")).await.expect("DB");
    sqlx::query(AssertSqlSafe(format!("CREATE DATABASE {name}")))
        .execute(&mut connection)
        .await
        .expect("새 데이터베이스");
    at(&name)
}

fn docker(args: &[&str]) -> Result<String, String> {
    let done = Command::new("docker")
        .args(args)
        .output()
        .map_err(|e| format!("이 시험은 Docker가 있어야 한다: {e}"))?;
    let text = |bytes: &[u8]| String::from_utf8_lossy(bytes).into_owned();
    if done.status.success() {
        Ok(text(&done.stdout))
    } else {
        Err(text(&done.stderr))
    }
}

/// 떠 있지 않으면 띄운다. 듣는 문의 번호를 준다
fn up() -> String {
    if docker(&["port", NAME]).is_err()
        && let Err(why) = docker(&RUN)
    {
        // 다른 시험이 그 사이에 띄웠으면 그것을 쓴다
        assert!(
            why.contains("already in use"),
            "PostgreSQL을 띄우지 못했다. Docker가 떠 있나?\n{why}"
        );
    }
    for _ in 0..60 {
        // 처음 뜰 때 잠깐 섰다 다시 뜨므로, 밖에서 붙는 문으로 묻는다
        let ready = docker(&[
            "exec",
            NAME,
            "sh",
            "-c",
            "touch /tmp/used && psql -h127.0.0.1 -Upostgres -c 'SELECT 1'",
        ]);
        if ready.is_ok()
            && let Ok(port) = docker(&["port", NAME, "5432/tcp"])
            && let Some((_, port)) = port.lines().next().and_then(|line| line.rsplit_once(':'))
        {
            return port.trim().to_owned();
        }
        sleep(Duration::from_millis(500));
    }
    panic!("PostgreSQL이 30초 안에 뜨지 않았다");
}
